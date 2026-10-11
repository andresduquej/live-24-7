"use client";
// Corazones del live (D-51): botón ❤ abajo a la derecha (cada toque suelta un corazón rojo que sube),
// corazones simulados flotando y doble toque sobre el video (corazón grande donde se tocó), como TikTok Live.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";

type Floater = { id: number; x: number; color: string; size: number; drift: number; dur: number; mine: boolean };
type Burst = { id: number; x: number; y: number; rot: number };
const COLORS = ["#ff2d55", "#ff2d55", "#ff4d6d", "#ff8fab", "#ffb3c6", "#ff6b9e", "#ffd166", "#c77dff", "#4cc9f0"];
const MAX = 28;

export type HeartsHandle = { burst(x: number, y: number): void; like(): void };

export const HeartsLayer = forwardRef<HeartsHandle, { simulate: boolean; running: boolean }>(function HeartsLayer({ simulate, running }, ref) {
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const seq = useRef(0);

  const add = useCallback((mine: boolean) => {
    const f: Floater = {
      id: ++seq.current, mine,
      x: Math.random() * 16 - 8,
      color: mine ? "#ff2d55" : COLORS[Math.floor(Math.random() * COLORS.length)],
      size: mine ? 30 : 18 + Math.random() * 12,
      drift: (Math.random() - 0.5) * 70,
      dur: 2200 + Math.random() * 1400,
    };
    setFloaters((l) => [...l.slice(-(MAX - 1)), f]);
    setTimeout(() => setFloaters((l) => l.filter((x) => x.id !== f.id)), f.dur + 100);
  }, []);

  // Simulación: ráfagas irregulares, como un público real (pausa si el video no corre).
  useEffect(() => {
    if (!simulate || !running) return;
    let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const n = Math.random() < 0.15 ? 3 + Math.floor(Math.random() * 4) : 1;
      for (let i = 0; i < n; i++) setTimeout(() => add(false), i * 140);
      t = setTimeout(tick, 450 + Math.random() * 1600);
    };
    t = setTimeout(tick, 1200);
    return () => clearTimeout(t);
  }, [simulate, running, add]);

  useImperativeHandle(ref, () => ({
    burst(x: number, y: number) {
      const b = { id: ++seq.current, x, y, rot: Math.random() * 40 - 20 };
      setBursts((l) => [...l.slice(-5), b]);
      setTimeout(() => setBursts((l) => l.filter((z) => z.id !== b.id)), 900);
      add(true);
    },
    like() {
      add(true);
    },
  }));

  return (
    <>
      <div className="hearts" aria-hidden="true">
        {floaters.map((f) => (
          <span
            key={f.id}
            className={`hf${f.mine ? " mine" : ""}`}
            style={{ ["--x" as string]: `${f.x}px`, ["--d" as string]: `${f.drift}px`, ["--t" as string]: `${f.dur}ms`, color: f.color, fontSize: f.size }}
          >
            <Heart />
          </span>
        ))}
      </div>
      {bursts.map((b) => (
        <span key={b.id} className="hburst" aria-hidden="true" style={{ left: b.x, top: b.y, ["--r" as string]: `${b.rot}deg` }}>
          <Heart />
        </span>
      ))}
    </>
  );
});

export function Heart() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true">
      <path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.9 4.5 6.6 4.5c2.1 0 3.6 1.1 5.4 3.1 1.8-2 3.3-3.1 5.4-3.1 3.7 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21Z" />
    </svg>
  );
}
