"use client";

import React, { useEffect, useRef, useState } from "react";
import MuxVideo from "@mux/mux-video-react";
import { formatCop, type Campaign } from "@/lib/campaigns";
import { flashExtraCop, flashLoopLeft } from "@/lib/experience";
import { ensureFlash, type FlashTicket } from "@/lib/flashClient";
import { dueComments, formatViewers, greetingMsg, joinMsg, nextJoinDelay, nextViewers, randomNumber, scheduledMsg, startViewers, viewerName, type FeedMsg } from "@/lib/liveFeed";
import { whatsappLink } from "@/lib/order";
import Sheet from "./Sheet";
import OrderForm from "./OrderForm";
import NotifyForm from "./NotifyForm";
import { Heart, HeartsLayer, type HeartsHandle } from "./Hearts";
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

  // Oferta con cuenta regresiva (P-28, D-60). «reinicia»: al llegar a cero vuelve a empezar, el precio no cambia.
  // «precio»: el servidor fija el fin de la oferta del visitante (permiso firmado); al vencer, sube el precio.
  const fl = exp.flash;
  const priceCop = campaign.product.priceCop;
  const fxMax = flashExtraCop(fl, priceCop);
  const precio = fxMax > 0;
  // undefined = pidiendo el permiso; null = no se obtuvo (límite o red): se muestra el precio que se cobrará.
  const [ticket, setTicket] = useState<FlashTicket | null | undefined>(undefined);
  useEffect(() => {
    if (precio) void ensureFlash(slug).then(setTicket);
  }, [precio, slug]);
  const [flashStart, setFlashStart] = useState<number | null>(null);
  useEffect(() => {
    if (!fl.enabled || precio || flashStart !== null || time < fl.startAt) return;
    const k = `lv_flash_${slug}`;
    let at = Date.now();
    try {
      // Una sola cuenta por visitante (también en otras pestañas) durante 24 h (A13-07).
      const v = Number(localStorage.getItem(k));
      if (v > 0 && v <= at && at - v < 86_400_000) at = v;
      else localStorage.setItem(k, String(at));
    } catch {}
    setFlashStart(at);
  }, [fl.enabled, precio, fl.startAt, time, flashStart, slug]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!fl.enabled) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [fl.enabled]);
  let flashSec: number | null = null;
  let flashOver = false;
  if (fl.enabled && precio && ticket) {
    const left = Math.ceil((ticket.endsAt - Date.now()) / 1000);
    if (left <= 0) flashOver = true;
    else if (time >= fl.startAt) flashSec = left;
  } else if (fl.enabled && !precio && flashStart !== null) flashSec = flashLoopLeft(fl.minutes, flashStart);
  const noOffer = fl.enabled && precio && ticket === null; // sin permiso: la tarjeta coincide con lo que cobra el servidor
  const sc = exp.showcase;
  const showCard = sc.card && time >= sc.cardAt;
  const shownPrice = flashOver || noOffer ? priceCop + fxMax : priceCop;
  const compareAt = !flashOver && !noOffer && sc.compareAtCop > priceCop ? sc.compareAtCop : 0;
  // Píxeles de la campaña (solo si tiene IDs). La vista del producto cuenta cuando el video arranca.
  useEffect(() => {
    // El enlace personal (?r=) se guarda y se quita de la URL antes de cargar los píxeles (A11-13).
    const url = new URL(window.location.href);
    const r = url.searchParams.get("r");
    if (r) {
      if (/^[a-z0-9]{10}$/.test(r)) {
        try {
          sessionStorage.setItem("lv_ref", r);
        } catch {}
        void fetch("/api/seguimiento/visita", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ r }) }).catch(() => {});
      }
      url.searchParams.delete("r");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    initPixels(campaign.experience.pixels);
  }, [campaign.experience.pixels]);
  // Si el navegador bloquea la reanudación (después del arranque), se muestra ▶ (A11-08).
  const [stuck, setStuck] = useState(false);
  const tryPlay = (el: PlayerHandle | undefined) => {
    if (!el) return;
    try {
      const p = el.play() as unknown as Promise<void> | undefined;
      p?.then?.(() => setStuck(false)).catch?.(() => setStuck(true));
    } catch {
      setStuck(true);
    }
  };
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
    tryPlay(el);
  }

  // El visitante no puede pausar (D-51): el live sigue siempre. Solo el arranque, si el navegador lo bloquea.
  function start() {
    const el = video.current;
    if (el && el.paused && !ended) tryPlay(el);
  }

  function toggleSound() {
    const el = video.current;
    if (!el) return;
    const next = !el.muted;
    el.muted = next;
    setMuted(next);
    if (el.paused && !ended) tryPlay(el);
  }

  // Si el sistema pausa el video (otra app, pestaña oculta), se reanuda solo al volver.
  const endedRef = useRef(false);
  endedRef.current = ended;
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible" && played.current && !endedRef.current) video.current?.paused && tryPlay(video.current);
    };
    document.addEventListener("visibilitychange", onVis);
    // iOS: sin zoom con pellizco en el live.
    const noZoom = (e: Event) => e.preventDefault();
    document.addEventListener("gesturestart", noZoom);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("gesturestart", noZoom);
    };
  }, []);

  // Doble toque sobre el video = corazón grande (como TikTok). Un toque no hace nada (ni pausa ni zoom).
  const hearts = useRef<HeartsHandle>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  function onShieldTap(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const prev = lastTap.current;
    if (prev && e.timeStamp - prev.t < 320 && Math.hypot(prev.x - x, prev.y - y) < 50) {
      if (exp.hearts.enabled) hearts.current?.burst(x, y);
      lastTap.current = null;
    } else lastTap.current = { t: e.timeStamp, x, y };
    start(); // por si el navegador bloqueó el arranque automático
  }
  const waPhoneNum = exp.waButton.phone || campaign.whatsapp;
  const waBtnHref = whatsappLink(waPhoneNum, exp.waButton.message.replaceAll("{producto}", campaign.product.name).replaceAll("{marca}", campaign.brand));

  const source = playbackId ? { playbackId } : { src };
  // Portada inmediata: la de la campaña o, con Mux, un fotograma del inicio (ligero, WebP).
  const cover = poster ?? (playbackId ? `https://image.mux.com/${playbackId}/thumbnail.webp?time=${startTime ?? 0}&width=480` : undefined);

  // Mismos eventos para Mux y YouTube: el reloj de los comentarios es el del reproductor.
  type Ev = { currentTarget: PlayerHandle };
  const handlers = {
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
    onPause: (e: Ev) => {
      setPaused(true);
      meter.current?.reset();
      // Nadie pausa el live: si se detuvo con la página visible (y no terminó), sigue.
      if (played.current && !endedRef.current && document.visibilityState === "visible") {
        const el = e.currentTarget;
        setTimeout(() => !endedRef.current && el.paused && tryPlay(el), 150);
      }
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

  // El mensaje se guarda para el panel (D-52). Si dejó su WhatsApp, se le pide autorización para escribirle.
  const [ask, setAsk] = useState<null | { token: string; text: string; consent: string; policyUrl?: string | null; busy?: boolean }>(null);
  function sendChat(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const input = ev.currentTarget.elements.namedItem("msg") as HTMLInputElement;
    const text = input.value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim().slice(0, 200);
    if (!text || !visitor) return;
    push({ id: uid(), kind: "me", name: visitor.name, text });
    input.value = "";
    input.blur();
    void fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug, text, name: visitor.name, atSecond: Math.floor(time) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.ask && setAsk(d.ask))
      .catch(() => {});
  }
  async function answerAsk(yes: boolean) {
    if (!ask) return;
    if (!yes) return setAsk(null);
    setAsk({ ...ask, busy: true });
    const res = await fetch("/api/chat/autorizar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: ask.token }) })
      .then(async (r) => (r.ok ? ((await r.json()) as { ya?: boolean }) : null))
      .catch(() => null);
    setAsk(null);
    if (res && !res.ya && exp.followUp.reply && visitor)
      push({ id: uid(), kind: "brand", name: exp.hostName || campaign.brand, text: exp.followUp.reply.replaceAll("{usuario}", visitor.name) });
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
      <div className={`stage${!ended && showCard ? " has-pcard" : ""}`}>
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

        {/* Capa sobre el video: bloquea pausar, zoom y los controles del reproductor. */}
        {!ended && <div className="tapshield" onPointerUp={onShieldTap} onContextMenu={(e) => e.preventDefault()} aria-hidden="true" />}
        {!ended && exp.hearts.enabled && <HeartsLayer ref={hearts} simulate={exp.hearts.simulate} running={!paused} />}

        {!ended && (
          <button type="button" className={muted ? "unmute" : "soundbtn"} onClick={toggleSound} aria-label={muted ? "Activar sonido" : "Silenciar"}>
            {muted ? "🔇 Activar sonido" : "🔊"}
          </button>
        )}

        {!ended && paused && ((!played.current && !autoplayGrace) || stuck) && (
          <button type="button" className="bigplay" onClick={start} aria-label="Reproducir">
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

        {!ended && ask && (
          <div className="askcard" role="dialog" aria-label="Autorización para escribirte por WhatsApp">
            <span className="hostav" aria-hidden="true">{campaign.brand.slice(0, 1).toUpperCase()}</span>
            <div className="askbody">
              <p className="asktext">{ask.text}</p>
              <p className="askconsent">
                {ask.consent}
                {ask.policyUrl && <> <a href={ask.policyUrl} target="_blank" rel="noopener noreferrer">Ver política</a></>}
              </p>
              <div className="askbtns">
                <button type="button" className="askyes" disabled={ask.busy} onClick={() => answerAsk(true)}>
                  {ask.busy ? "Un momento…" : "Sí, autorizo"}
                </button>
                <button type="button" className="askno" disabled={ask.busy} onClick={() => answerAsk(false)}>Ahora no</button>
              </div>
            </div>
          </div>
        )}

        {!ended && showCard && (
          <button type="button" className="pcard" onClick={openCta} aria-label={`${campaign.product.name}, ${formatCop(shownPrice)}. ${sc.buyLabel}`}>
            {flashOver && <span className="pflash over">{fl.endedText}</span>}
            {flashSec !== null && (
              <span className="pflash" role="timer">
                {fl.text} <b>{String(Math.floor(flashSec / 60)).padStart(2, "0")}:{String(flashSec % 60).padStart(2, "0")}</b>
              </span>
            )}
            <span className="pimg">
              {sc.images[0] ? <img src={sc.images[0]} alt="" /> : <span aria-hidden="true">🛍</span>}
              {compareAt > 0 && <em className="poff">-{Math.round((1 - priceCop / compareAt) * 100)}%</em>}
            </span>
            <span className="pinfo">
              {sc.badge && !flashOver && !noOffer && <span className="pbadge">{sc.badge}</span>}
              <span className="pname">{campaign.product.name}</span>
              <span className="pprice">
                {shownPrice > 0 && <b>{formatCop(shownPrice)}</b>}
                {compareAt > 0 && <s>{formatCop(compareAt)}</s>}
              </span>
            </span>
            <span className="pbuy">{sc.buyLabel}</span>
          </button>
        )}

        {!ended && (
          <div className="livebar">
            <button type="button" className="ctabtn" onClick={openCta}>{exp.cta.label}</button>
            {exp.chat.enabled ? (
              <form className="chat" onSubmit={sendChat}>
                <input name="msg" maxLength={200} placeholder={exp.chat.placeholder} aria-label="Escribe un comentario" autoComplete="off" />
              </form>
            ) : (
              <span className="chat" />
            )}
            {exp.waButton.enabled && waPhoneNum && (
              <a
                className="roundbtn wa"
                href={waBtnHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Escribir por WhatsApp"
                onClick={() => {
                  track(slug, "wa_click", time);
                  pixel("Contact", {});
                }}
              >
                <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.8 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1a17 17 0 0 1-1.8-.7 13.7 13.7 0 0 1-5.2-4.6 5.9 5.9 0 0 1-1.2-3.1 3.4 3.4 0 0 1 1-2.5 1.1 1.1 0 0 1 .8-.4h.6c.2 0 .4 0 .7.5l.9 2.2a.6.6 0 0 1 0 .6 2.3 2.3 0 0 1-.4.6c-.2.2-.4.4-.2.8a8.5 8.5 0 0 0 1.6 2 7.7 7.7 0 0 0 2.3 1.4c.3.1.5.1.7-.1l.9-1.1c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.2.6.4a2.6 2.6 0 0 1-.1 1.5Z" /></svg>
              </a>
            )}
            {exp.hearts.enabled && (
              <button type="button" className="roundbtn like" aria-label="Me gusta" onClick={(e) => { hearts.current?.like(); e.currentTarget.classList.remove("pop"); void e.currentTarget.offsetWidth; e.currentTarget.classList.add("pop"); }}>
                <Heart />
              </button>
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
          <OrderForm description={campaign.product.description} slug={slug} brand={campaign.brand} product={campaign.product.name} priceCop={campaign.product.priceCop} options={campaign.product.options} whatsapp={campaign.whatsapp} showForm={campaign.options.form} showWhatsapp={campaign.options.whatsapp} design={exp.form} images={sc.images} flash={fl} storeUrl={exp.end.storeUrl} storeLabel={exp.end.storeLabel} onDone={() => setSheet(null)} />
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
