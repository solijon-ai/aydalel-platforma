"use client";

import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { Step } from "@/lib/content";
import { mixHex, phase } from "@/lib/journey";
import { photoSrc, photoSrcSet, photoWidth } from "@/lib/media";
import { canRender3d, isLowPower, noopSubscribe, prefersReducedMotion } from "@/lib/motion";

import { useScrollTimeline } from "./useScrollTimeline";

/**
 * "Blokdan uygacha": "Lego" modulli uy ko'z oldida quriladi — poydevor, bloklar, armatura,
 * beton, tom, tayyor uy. Bitta uzluksiz 3D sahna (yopishqoq qatlam), matn ustidan oqib o'tadi;
 * kunduzgi krem fondan oqshomga o'tib, oxirida yana kremga — uy turlari kartalariga ulanadi.
 * WebGL yo'q yoki `prefers-reduced-motion` — tayyor uy surati va matn.
 */

const HouseScene = dynamic(() => import("./HouseScene"), { ssr: false });

const CREAM = "#efe8dd";
const DUSK = "#e2c7a6";

class SceneBoundary extends Component<
  { onError: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface HouseStoryProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  stages: Step[];
  stageLabel: string;
  /** Zaxira (tayyor uy) suratining tavsifi. */
  photoAlt: string;
}

export function HouseStory(props: HouseStoryProps) {
  const { stages } = props;
  const capable = useSyncExternalStore(noopSubscribe, canRender3d, () => false);
  const lowPower = useSyncExternalStore(noopSubscribe, isLowPower, () => false);
  const reduced = useSyncExternalStore(noopSubscribe, prefersReducedMotion, () => false);
  const [glFailed, setGlFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const gl = capable && !glFailed;

  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const chapterRefs = useRef<(HTMLLIElement | null)[]>([]);

  const onReady = useCallback(() => setReady(true), []);
  const onFail = useCallback(() => setGlFailed(true), []);
  const end = stages.length + 1;

  const onFrame = (T: number) => {
    // Kunduz → oqshom (tayyor uy) → yana krem (keyingi qism)
    const dusk = phase(T, end - 1.4, end - 0.6) * (1 - phase(T, end - 0.7, end - 0.3));
    if (bgRef.current) bgRef.current.style.backgroundColor = mixHex(CREAM, DUSK, dusk);
    if (glRef.current) {
      glRef.current.style.opacity = (1 - phase(T, end - 0.4, end)).toFixed(3);
      // Pastki chet kremga yumshoq erib ketadi (qatlam bo'lim bilan birga chiqayotganda)
      const edge = phase(T, end - 0.8, end - 0.35);
      const mask =
        edge > 0
          ? `linear-gradient(to bottom, #000 ${(100 - 45 * edge).toFixed(1)}%, transparent)`
          : "";
      glRef.current.style.maskImage = mask;
      glRef.current.style.webkitMaskImage = mask;
    }
  };

  const { time, chapter, active, repaint } = useScrollTimeline({
    root: rootRef,
    chapters: chapterRefs,
    count: stages.length,
    endAt: 0.5,
    onFrame,
  });
  useEffect(() => repaint(), [gl, ready, repaint]);
  // 3D sahna faqat bo'limga yaqinlashganda yuklanadi (sahifa ochilishini sekinlashtirmaydi)
  const [armed, setArmed] = useState(false);
  if (active && !armed) setArmed(true);

  const count = String(stages.length).padStart(2, "0");
  const rail = "pointer-events-none absolute inset-0";
  const layer = "sticky top-16 h-[calc(100svh-4rem)]";

  return (
    <div ref={rootRef} className="relative isolate" data-configurator-hide>
      <div aria-hidden className={`${rail} z-0`}>
        <div ref={bgRef} className={`${layer} overflow-hidden bg-cream`}>
          {/* Zaxira (WebGL yo'q): tayyor uy surati. 3D rejimda ko'rsatilmaydi — qurilish noldan boshlanadi */}
          {gl ? null : (
            <div className="absolute inset-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                srcSet={photoSrcSet("house")}
                sizes="(max-aspect-ratio: 16/9) 178vh, 100vw"
                src={photoSrc("house")}
                alt=""
                width={photoWidth("house")}
                height={Math.round((photoWidth("house") * 9) / 16)}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover"
              />
              <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(239_232_221/0.85)_0%,rgb(239_232_221/0.2)_55%,transparent_80%)]" />
            </div>
          )}
          {/* Yumshoq ufq: yer va osmon chegarasi sezilmasin */}
          <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_60%_55%,rgb(255_250_242/0.7)_0%,transparent_70%)]" />
        </div>
      </div>

      <div className={`${rail} z-20`}>
        <div ref={glRef} className={layer}>
          {gl && armed ? (
            <SceneBoundary onError={onFail}>
              <HouseScene
                time={time}
                lowPower={lowPower}
                reduced={reduced}
                active={active}
                onReady={onReady}
                onError={onFail}
              />
            </SceneBoundary>
          ) : null}
          <ol
            aria-hidden
            className={`absolute right-5 top-1/2 hidden -translate-y-1/2 flex-col gap-3 transition-opacity duration-500 sm:flex ${chapter ? "opacity-100" : "opacity-0"}`}
          >
            {stages.map((stage, i) => (
              <li key={stage.title} className="flex items-center justify-end gap-3">
                <span
                  className={`font-serif text-sm tabular-nums transition-colors duration-500 ${i + 1 === chapter ? "text-accent-dark" : "text-stone-ink/35"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span
                  className={`block h-px transition-all duration-500 ${i + 1 === chapter ? "w-10 bg-accent-dark" : "w-5 bg-stone-ink/25"}`}
                />
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="relative z-30">
        <header className="mx-auto max-w-6xl px-4 pb-[16svh] pt-24 sm:px-6 sm:pt-32">
          <p className="eyebrow text-accent-dark">{props.eyebrow}</p>
          <h2 id="houses-title" data-lines className="section-title max-w-3xl">
            {props.title}
          </h2>
          <p className="section-subtitle text-stone-mid">{props.subtitle}</p>
          {!gl ? <p className="sr-only">{props.photoAlt}</p> : null}
        </header>
        <ol>
          {stages.map((stage, i) => (
            <li
              key={stage.title}
              ref={(el) => {
                chapterRefs.current[i] = el;
              }}
              aria-current={i + 1 === chapter ? "step" : undefined}
              className="mx-auto flex min-h-[115svh] max-w-6xl px-4 sm:px-6"
            >
              <div className="mt-[52svh] h-fit max-w-md rounded-3xl bg-stone-paper/80 p-6 shadow-[0_20px_60px_-30px_rgb(60_44_26/0.45)] ring-1 ring-black/5 backdrop-blur-md sm:mt-[30svh] sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-dark">
                  {props.stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                </p>
                <h3 className="display mt-3 text-5xl text-stone-ink sm:text-6xl">{stage.title}</h3>
                <p className="mt-4 text-base leading-relaxed text-stone-ink/80 sm:text-lg">
                  {stage.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div aria-hidden className="h-[55svh]" />
      </div>
    </div>
  );
}
