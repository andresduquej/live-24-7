"use client";
// Video de YouTube con la interfaz propia (D-32). El iframe se agranda y se recorta para que
// el título y el logo de YouTube queden fuera de la vista; el comprador nunca lo toca
// (pointer-events: none). El final se corta 1 s antes para que no aparezcan videos sugeridos.
import { useEffect, useRef, useState, type Ref } from "react";

export type PlayerHandle = {
  play(): Promise<void> | void;
  pause(): void;
  currentTime: number;
  muted: boolean;
  readonly paused: boolean;
  readonly duration: number;
};
type Ev = { currentTarget: PlayerHandle };
type Handler = (e: Ev) => void;

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allow: boolean): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  unloadModule?(m: string): void;
  destroy(): void;
};
type YTNamespace = { Player: new (el: HTMLElement, opts: unknown) => YTPlayer };
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  });
  return apiPromise;
}

const END_MARGIN = 1; // segundos antes del final en que se corta

export default function YouTubeVideo(props: {
  youtubeId: string;
  startTime?: number;
  className?: string;
  ref?: Ref<PlayerHandle | undefined>;
  onClick?: () => void;
  onTimeUpdate?: Handler;
  onSeeking?: Handler;
  onLoadedMetadata?: Handler;
  onVolumeChange?: Handler;
  onPause?: Handler;
  onPlay?: Handler;
  onEnded?: Handler;
}) {
  const host = useRef<HTMLDivElement>(null);
  // Portada propia encima hasta 1,2 s después de arrancar: tapa el ícono ⏸ y la carga de YouTube.
  const [veil, setVeil] = useState(true);
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    let player: YTPlayer | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let ended = false;
    let cancelled = false;
    const handle: PlayerHandle = {
      play: () => {
        ended = false;
        player?.playVideo();
      },
      pause: () => player?.pauseVideo(),
      get currentTime() {
        return player?.getCurrentTime() ?? 0;
      },
      set currentTime(s: number) {
        ended = false;
        player?.seekTo(s, true);
        cb.current.onSeeking?.({ currentTarget: handle });
      },
      get muted() {
        return player?.isMuted() ?? true;
      },
      set muted(m: boolean) {
        if (m) player?.mute();
        else player?.unMute();
        setTimeout(() => cb.current.onVolumeChange?.({ currentTarget: handle }), 50);
      },
      get paused() {
        return !player || player.getPlayerState() !== 1;
      },
      get duration() {
        const d = player?.getDuration() ?? 0;
        return d > END_MARGIN ? d - END_MARGIN : d;
      },
    };
    const r = props.ref;
    if (typeof r === "function") r(handle);
    else if (r) (r as { current: PlayerHandle | undefined }).current = handle;

    const target = document.createElement("div");
    host.current?.appendChild(target);
    loadApi().then((YT) => {
      if (cancelled) return;
      player = new YT.Player(target, {
        videoId: props.youtubeId,
        host: "https://www.youtube-nocookie.com",
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, rel: 0,
          playsinline: 1, cc_load_policy: 0, modestbranding: 1, start: Math.floor(props.startTime ?? 0),
        },
        events: {
          onReady: () => {
            player!.mute();
            player!.playVideo();
            cb.current.onLoadedMetadata?.({ currentTarget: handle });
          },
          // Subtítulos apagados aunque el comprador los tenga activos en su cuenta.
          onApiChange: () => {
            try {
              player!.unloadModule?.("captions");
            } catch {}
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === 1) {
              setTimeout(() => setVeil(false), 1200);
              try {
                player!.unloadModule?.("captions");
              } catch {}
              cb.current.onPlay?.({ currentTarget: handle });
              if (handle.duration) cb.current.onLoadedMetadata?.({ currentTarget: handle });
            } else if (e.data === 2) cb.current.onPause?.({ currentTarget: handle });
            else if (e.data === 0 && !ended) {
              ended = true;
              cb.current.onEnded?.({ currentTarget: handle });
            }
          },
        },
      });
      timer = setInterval(() => {
        if (!player || player.getPlayerState() !== 1) return;
        cb.current.onTimeUpdate?.({ currentTarget: handle });
        const d = player.getDuration();
        if (d > 2 && player.getCurrentTime() >= d - END_MARGIN && !ended) {
          ended = true;
          player.pauseVideo();
          cb.current.onEnded?.({ currentTarget: handle });
        }
      }, 250);
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
      player?.destroy();
      target.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.youtubeId]);

  return (
    <div className={`ytwrap ${props.className ?? ""}`} onClick={props.onClick}>
      {/* inert: el iframe no recibe foco con Tab ni clics (A-007 A7-07) */}
      <div className="ytframe" ref={host} inert />
      {veil && (
        <div
          className="ytveil"
          style={{ backgroundImage: `url(https://i.ytimg.com/vi/${props.youtubeId}/hqdefault.jpg)` }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
