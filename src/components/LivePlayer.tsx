"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import MuxVideo from "@mux/mux-video-react";
import { visibleComments, formatCop, type Campaign } from "@/lib/campaigns";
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
  const shown = visibleComments(campaign.comments, time);
  const storeHref = `/t/${campaign.slug}`;
  const slug = campaign.slug;
  const { playbackId, youtubeId, src, poster, startTime } = campaign.video;

  useEffect(() => track(slug, "view"), [slug]);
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
      }
    },
    onEnded: (e: Ev) => {
      setEnded(true);
      track(slug, "ended", e.currentTarget.currentTime);
    },
  };

  return (
    <main className="live">
      <div className="stage">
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
            🔇 Toca para activar el sonido
          </button>
        )}

        {!ended && paused && (played.current || !autoplayGrace) && (
          <button type="button" className="bigplay" onClick={togglePlay} aria-label="Reproducir">
            <svg viewBox="0 0 24 24" width="48" height="48" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z" /></svg>
          </button>
        )}

        {!ended && (
          <ul className="comments" aria-live="polite" aria-label="Mensajes de la marca">
            {shown.map((c) => (
              <li key={`${c.t}-${c.text}`}>
                <strong>{c.name}</strong>
                <span className="badge">Marca</span> {c.text}
              </li>
            ))}
          </ul>
        )}

        {!ended && duration > 0 && (
          <div className="progress" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.min(1, time / duration)})` }} />
          </div>
        )}

        {ended && (
          <div className="end" role="dialog" aria-label="El video terminó">
            <p>El video terminó</p>
            <button type="button" className="replay" onClick={replay} aria-label="Repetir video">
              <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
                <path fill="currentColor" d="M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" />
              </svg>
              Repetir
            </button>
            <Link href={storeHref} className="cta" onClick={() => track(slug, "store_click", time)}>
              🛍 Visitar tienda
            </Link>
          </div>
        )}
      </div>

      <footer className="productbar">
        <div>
          <p className="pname">{campaign.product.name}</p>
          <p className="price">{formatCop(campaign.product.priceCop)}</p>
        </div>
        <Link href={storeHref} className="cta small" onClick={() => track(slug, "store_click", time)}>
          Visitar tienda
        </Link>
      </footer>
    </main>
  );
}
