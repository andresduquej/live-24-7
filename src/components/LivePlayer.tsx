"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import MuxPlayer from "@mux/mux-player-react";
import type MuxPlayerElement from "@mux/mux-player";
import { visibleComments, formatCop, type Campaign } from "@/lib/campaigns";
import { track } from "@/lib/track";

const HLS_CONFIG = { startLevel: 1, capLevelToPlayerSize: true, abrEwmaDefaultEstimate: 1_000_000, startFragPrefetch: true };

export default function LivePlayer({ campaign }: { campaign: Campaign }) {
  const player = useRef<MuxPlayerElement>(null);
  const played = useRef(false);
  const [time, setTime] = useState(0);
  const [ended, setEnded] = useState(false);
  const shown = visibleComments(campaign.comments, time);
  const storeHref = `/t/${campaign.slug}`;
  const slug = campaign.slug;

  useEffect(() => track(slug, "view"), [slug]);

  function replay() {
    const el = player.current;
    if (!el) return;
    track(slug, "replay");
    setEnded(false);
    el.currentTime = campaign.video.startTime ?? 0;
    void el.play();
  }

  // La fuente se asigna en el navegador DESPUÉS de la configuración HLS: el motor se crea al recibir
  // la fuente y debe nacer ya con el arranque rápido (calidad baja-media que sube sola según la red).
  const { playbackId, src } = campaign.video;
  useEffect(() => {
    const el = player.current;
    if (!el) return;
    el._hlsConfig = HLS_CONFIG;
    if (playbackId) el.playbackId = playbackId;
    else el.src = src;
  }, [playbackId, src]);

  return (
    <main className="live">
      <div className="stage">
        <MuxPlayer
          ref={player}
          poster={campaign.video.poster}
          startTime={campaign.video.startTime}
          streamType="on-demand"
          autoPlay="muted"
          playsInline
          preload="auto"
          disableTracking
          disableCookies
          // El reloj de los comentarios es el del reproductor: respeta pausa, salto y reinicio.
          onTimeUpdate={(e) => setTime((e.target as MuxPlayerElement).currentTime)}
          onSeeking={(e) => setTime((e.target as MuxPlayerElement).currentTime)}
          onPlay={() => {
            setEnded(false);
            if (!played.current) {
              played.current = true;
              track(slug, "play", player.current?.currentTime);
            }
          }}
          onEnded={() => {
            setEnded(true);
            track(slug, "ended", player.current?.currentTime);
          }}
          className={ended ? "player ended" : "player"}
        />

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
