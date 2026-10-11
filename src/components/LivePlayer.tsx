"use client";

import React, { useEffect, useRef, useState } from "react";
import MuxVideo from "@mux/mux-video-react";
import { formatCop, type Campaign } from "@/lib/campaigns";
import { dueComments, formatViewers, greetingMsg, joinMsg, nextJoinDelay, nextViewers, randomNumber, scheduledMsg, startViewers, viewerName, type FeedMsg } from "@/lib/liveFeed";
import { whatsappLink } from "@/lib/order";
import Sheet from "./Sheet";
import OrderForm from "./OrderForm";
import NotifyForm from "./NotifyForm";
import { initPixels, pixel } from "@/lib/pixels";
import { designStyle } from "@/lib/formStyle";
import { track } from "@/lib/track";
import { WatchMeter } from "@/lib/watchMeter";
import YouTubeVideo, { type PlayerHandle } from "./YouTubeVideo";

// Arranque rápido en móvil: empieza en calidad baja-media y sube sola según la red.
const HLS_CONFIG = { startLevel: 1, capLevelToPlayerSize: true, abrEwmaDefaultEstimate: 1_000_000, startFragPrefetch: true };

export default function LivePlayer({ campaign }: { campaign: Campaign }) {
  const video = useRef<PlayerHandle | undefined>(undefined);
  const played = useRef(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(true);
  // Si el navegador bloquea la reproducción automática (p. ej. ahorro de batería), mostrar el botón ▶.
  const [autoplayGrace, setAutoplayGrace] = useState(true);
  const exp = campaign.experience;
  const [sheet, setSheet] = useState<null | { kind: "form" | "notify" } | { kind: "url"; url: string; title: string }>(null);
  const slug = campaign.slug;
  const { playbackId, youtubeId, src, poster, startTime } = campaign.video;

  useEffect(() => track(slug, "view"), [slug]);
  // Píxeles de la campaña (solo si tiene IDs). La vista del producto cuenta cuando el video arranca.
  useEffect(() => initPixels(campaign.experience.pixels), [campaign.experience.pixels]);
  // Minutos vistos: bloques de 30 s reproducidos de verdad + el resto al salir de la página.
  const meter = useRef<WatchMeter | null>(null);
  useEffect(() => {
    const m = new WatchMeter((s) => track(slug, "watch", s));
    meter.current = m;
    const onHide = () => {
      if (document.visibilityState === "hidden") m.flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      m.flush();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [slug]);
  useEffect(() => {
    const t = setTimeout(() => setAutoplayGrace(false), 1500);
    return () => clearTimeout(t);
  }, []);

  function replay() {
    const el = video.current;
    if (!el) return;
    track(slug, "replay");
    setEnded(false);
    el.currentTime = startTime ?? 0;
    void el.play();
  }

  function togglePlay() {
    const el = video.current;
    if (!el || ended) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  function unmute() {
    const el = video.current;
    if (!el) return;
    el.muted = false;
    setMuted(false);
    if (el.paused) void el.play();
  }

  const source = playbackId ? { playbackId } : { src };
  // Portada inmediata: la de la campaña o, con Mux, un fotograma del inicio (ligero, WebP).
  const cover = poster ?? (playbackId ? `https://image.mux.com/${playbackId}/thumbnail.webp?time=${startTime ?? 0}&width=480` : undefined);

  // Mismos eventos para Mux y YouTube: el reloj de los comentarios es el del reproductor.
  type Ev = { currentTarget: PlayerHandle };
  const handlers = {
    onClick: togglePlay,
    onTimeUpdate: (e: Ev) => {
      setTime(e.currentTarget.currentTime);
      if (!e.currentTarget.paused) meter.current?.tick(e.currentTarget.currentTime);
    },
    onSeeking: (e: Ev) => {
      setTime(e.currentTarget.currentTime);
      meter.current?.reset();
    },
    onLoadedMetadata: (e: Ev) => setDuration(e.currentTarget.duration || 0),
    onVolumeChange: (e: Ev) => setMuted(e.currentTarget.muted),
    onPause: () => {
      setPaused(true);
      meter.current?.reset();
    },
    onPlay: (e: Ev) => {
      setPaused(false);
      setEnded(false);
      if (!played.current) {
        played.current = true;
        track(slug, "play", e.currentTarget.currentTime);
        pixel("ViewContent", { value: campaign.product.priceCop, contentName: campaign.product.name });
      }
    },
    onEnded: (e: Ev) => {
      setEnded(true);
      track(slug, "ended", e.currentTarget.currentTime);
    },
  };

  // ── Chat del live (D-33) ───────────────────────────────────────────────
  const [visitor, setVisitor] = useState<{ n: number; name: string } | null>(null);
  const [feed, setFeed] = useState<FeedMsg[]>([]);
  const seq = useRef(0);
  const shownIdx = useRef(new Set<number>());
  const lastTime = useRef(0);
  const push = (m: FeedMsg | null) => m && setFeed((f) => [...f.slice(-29), m]);
  const uid = () => `l${++seq.current}`;

  // Nombre genérico del visitante, estable en este navegador.
  useEffect(() => {
    // Almacenamiento bloqueado (modo privado, políticas): se usa un número nuevo (A-008 H-03).
    let n = 0;
    try {
      n = Number(localStorage.getItem("lv_viewer_n"));
    } catch {}
    if (!(n >= 100 && n <= 999)) {
      n = randomNumber();
      try {
        localStorage.setItem("lv_viewer_n", String(n));
      } catch {}
    }
    setVisitor({ n, name: viewerName(exp.viewerName, n) });
  }, [exp.viewerName]);

  // Comentarios programados: aparecen al llegar su segundo; al retroceder se reinician.
  useEffect(() => {
    if (!visitor) return;
    if (time < lastTime.current - 2) {
      shownIdx.current.clear();
      setFeed((f) => f.filter((m) => !m.id.startsWith("s")));
    }
    lastTime.current = time;
    const fresh = dueComments(campaign.comments, time).filter((i) => !shownIdx.current.has(i));
    if (!fresh.length) return;
    fresh.forEach((i) => shownIdx.current.add(i));
    setFeed((f) => [...f, ...fresh.map((i) => scheduledMsg(campaign.comments[i], i, visitor.n))].slice(-30));
  }, [time, visitor, campaign.comments]);

  // Entrada del visitante + saludo de la tienda, una vez, al empezar a reproducir.
  const greeted = useRef(false);
  useEffect(() => {
    if (!visitor || paused || greeted.current) return;
    greeted.current = true;
    push(joinMsg(exp, visitor.name, uid()));
    const t = setTimeout(() => push(greetingMsg(exp, campaign.brand, visitor.name, uid())), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visitor, paused]);

  // Entradas simuladas mientras el video corre (configurable por campaña).
  useEffect(() => {
    if (!exp.joins.enabled || paused || ended || !visitor) return;
    let t: ReturnType<typeof setTimeout>;
    let g: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const name = viewerName(exp.viewerName, randomNumber());
      push(joinMsg(exp, name, uid()));
      if (exp.joins.greet) g = setTimeout(() => push(greetingMsg(exp, campaign.brand, name, uid())), 2000);
      t = setTimeout(tick, nextJoinDelay(exp.joins.everySec));
    };
    t = setTimeout(tick, nextJoinDelay(exp.joins.everySec));
    return () => {
      clearTimeout(t);
      clearTimeout(g);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, ended, visitor, exp]);

  // Contador simulado de espectadores (D-47): se mueve cada 2–5 s dentro del rango configurado.
  const au = exp.audience;
  const [viewers, setViewers] = useState<number | null>(null);
  useEffect(() => {
    if (!au.enabled) return setViewers(null);
    setViewers(startViewers(au.min, au.max));
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      setViewers((v) => nextViewers(v ?? startViewers(au.min, au.max), au.min, au.max));
      t = setTimeout(tick, 2000 + Math.random() * 3000);
    };
    t = setTimeout(tick, 2500);
    return () => clearTimeout(t);
  }, [au.enabled, au.min, au.max]);

  function sendChat(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const input = ev.currentTarget.elements.namedItem("msg") as HTMLInputElement;
    const text = input.value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, 200);
    if (!text || !visitor) return;
    push({ id: uid(), kind: "me", name: visitor.name, text });
    input.value = "";
  }

  // ── Botón principal y pantalla final (D-34) ────────────────────────────
  const waHref = whatsappLink(campaign.whatsapp, `Hola, vi el live y quiero: ${campaign.product.name}`);
  function openCta() {
    if (exp.cta.action === "whatsapp") {
      track(slug, "wa_click", time);
      pixel("Contact", {});
      window.open(waHref, "_blank", "noopener");
      return;
    }
    track(slug, "store_click", time);
    if (exp.cta.action === "url" && exp.cta.url) setSheet({ kind: "url", url: exp.cta.url, title: exp.cta.label });
    else setSheet({ kind: "form" });
  }

  return (
    <main className="live" style={designStyle(exp.form)}>
      <div className="stage">
        <header className="livetop">
          <span className="host"><span className="hostav" aria-hidden="true">{campaign.brand.slice(0, 1).toUpperCase()}</span>{campaign.brand}</span>
          <span className="topright">
            {exp.replayBadge && <span className="rbadge">Repetición</span>}
            {viewers !== null && !ended && (
              <span className="viewers" aria-label={`${viewers} personas viendo`}>
                <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M12 5c5 0 9 4.5 10 7-1 2.5-5 7-10 7S3 14.5 2 12c1-2.5 5-7 10-7Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z" /></svg>
                <span key={viewers} className="vnum">{formatViewers(viewers)}</span>
              </span>
            )}
          </span>
        </header>
        {youtubeId ? (
          <YouTubeVideo ref={video} youtubeId={youtubeId} startTime={startTime} className="player" {...handlers} />
        ) : (
          <MuxVideo
            ref={video as React.Ref<HTMLVideoElement>}
            {...source}
            _hlsConfig={HLS_CONFIG}
            poster={cover}
            startTime={startTime}
            streamType="on-demand"
            autoPlay="muted"
            muted
            playsInline
            preload="auto"
            disableTracking
            disableCookies
            className="player"
            {...handlers}
          />
        )}

        {!ended && muted && (
          <button type="button" className="unmute" onClick={unmute}>
            🔇 Activar sonido
          </button>
        )}

        {!ended && paused && (played.current || !autoplayGrace) && (
          <button type="button" className="bigplay" onClick={togglePlay} aria-label="Reproducir">
            <svg viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z" /></svg>
          </button>
        )}

        {!ended && (
          <ul className="comments" aria-live="polite" aria-label="Chat del live">
            {feed.slice(-6).map((m) => (
              <li key={m.id} className={`c-${m.kind}`}>
                {m.kind === "join" ? (
                  <span className="joined">{m.text}</span>
                ) : (
                  <>
                    <strong>{m.name}</strong>
                    {m.kind === "brand" && <span className="badge">Marca</span>} {m.text}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {!ended && (
          <div className="livebar">
            <button type="button" className="ctabtn" onClick={openCta}>{exp.cta.label}</button>
            {exp.chat.enabled && (
              <form className="chat" onSubmit={sendChat}>
                <input name="msg" maxLength={200} placeholder={exp.chat.placeholder} aria-label="Escribe un comentario" autoComplete="off" />
              </form>
            )}
          </div>
        )}

        {!ended && duration > 0 && (
          <div className="progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.min(1, time / duration)})` }} />
          </div>
        )}

        {ended && (
          <div className="end" role="dialog" aria-label={exp.end.title}>
            <span className="hostav big" aria-hidden="true">{campaign.brand.slice(0, 1).toUpperCase()}</span>
            <p>{exp.end.title}</p>
            <p className="endbrand">{campaign.brand}</p>
            <div className="endbtns">
              <button type="button" className="eb primary" onClick={replay}>{exp.end.replayLabel}</button>
              <button type="button" className="eb buy" onClick={openCta}>{exp.cta.label}</button>
              {exp.end.storeUrl && (
                <button type="button" className="eb" onClick={() => { track(slug, "store_click", time); setSheet({ kind: "url", url: exp.end.storeUrl, title: exp.end.storeLabel }); }}>
                  {exp.end.storeLabel}
                </button>
              )}
              {exp.end.notify.enabled && (
                <button type="button" className="eb" onClick={() => setSheet({ kind: "notify" })}>{exp.end.notify.label}</button>
              )}
              {exp.end.visitUrl && (
                <a className="eb" href={exp.end.visitUrl} target="_blank" rel="noopener noreferrer">{exp.end.visitLabel}</a>
              )}
            </div>
          </div>
        )}
      </div>

      {sheet?.kind === "form" && (
        <Sheet title={campaign.brand} onClose={() => setSheet(null)} aside={<span className="sheetsafe">🔒 Pagas al recibir</span>}>
          <OrderForm description={campaign.product.description} slug={slug} brand={campaign.brand} product={campaign.product.name} priceCop={campaign.product.priceCop} options={campaign.product.options} whatsapp={campaign.whatsapp} showForm={campaign.options.form} showWhatsapp={campaign.options.whatsapp} design={exp.form} storeUrl={exp.end.storeUrl} storeLabel={exp.end.storeLabel} onDone={() => setSheet(null)} />
        </Sheet>
      )}
      {sheet?.kind === "notify" && (
        <Sheet title={exp.end.notify.label} onClose={() => setSheet(null)}>
          <NotifyForm slug={slug} ask={exp.end.notify.ask} consent={exp.end.notify.consent} />
        </Sheet>
      )}
      {sheet?.kind === "url" && (
        <Sheet
          title={sheet.title}
          tall
          onClose={() => setSheet(null)}
          aside={<a className="sheetopen" href={sheet.url} target="_blank" rel="noopener noreferrer">Abrir ↗</a>}
        >
          <iframe
            className="sheetframe"
            src={sheet.url}
            title={sheet.title}
            referrerPolicy="strict-origin-when-cross-origin"
            // Sin allow-top-navigation: la página externa no puede reemplazar el live (A-008 H-04).
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          />
        </Sheet>
      )}
    </main>
  );
}
