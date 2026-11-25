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
import { bell, chapterAt, CHAPTERS, mixHex, phase, timelineAt } from "@/lib/journey";
import { photoSrc, photoSrcSet, photoWidth, type StoryPhoto } from "@/lib/media";
import { canRender3d, isLowPower, noopSubscribe, prefersReducedMotion } from "@/lib/motion";
import { clamp } from "@/lib/stone";

/**
 * "Bitta tosh sayohati": hero va "Kondan obyektgacha" — BITTA uzluksiz sahna. Orqada yopishqoq
 * (sticky) 3D qatlam turadi, matn uning ustidan oqib o'tadi; aylantirish sahnani to'xtovsiz
 * o'zgartiradi (blok → kesish → plitalar → ishlov → yo'lak → hovli → krem fon, ya'ni keyingi
 * bo'lim). Kadr almashmaydi, "slayd" yo'q.
 *
 * Qatlamlar (bitta `isolate` kontekstda): fon (`z-0`) → hero sarlavhasi (`z-10`, tosh ortida) →
 * 3D (`z-20`) → matn va tugmalar (`z-30`).
 * WebGL yo'q yoki `prefers-reduced-motion` — suratlar xuddi shu vaqt o'qida bir-biriga oqib
 * o'tadi (pardasiz, kesishmali).
 */

const JourneyScene = dynamic(() => import("./JourneyScene"), { ssr: false });

const INK = "#121417";
const CREAM = "#efe8dd";
const PHOTO_SIZES = "(max-aspect-ratio: 16/9) 178vh, 100vw";

interface PhotoLayer {
  name: StoryPhoto;
  at: number;
  focus: string;
  /** 3D rejimda: fon atmosferasi (xira, qorong'i) — eng yuqori shaffoflik. 0 — ko'rsatilmaydi. */
  glOpacity: number;
}

const PHOTOS: PhotoLayer[] = [
  { name: "quarry", at: 1, focus: "52% 62%", glOpacity: 0.35 },
  { name: "cutting", at: 2, focus: "46% 55%", glOpacity: 0.3 },
  { name: "finishes", at: 3, focus: "50% 55%", glOpacity: 0 },
  { name: "craftsman", at: 4, focus: "42% 58%", glOpacity: 0 },
  { name: "courtyard", at: 5, focus: "55% 62%", glOpacity: 0 },
];

/** 3D sahna xatosi (WebGL konteksti ochilmadi va h.k.) → suratlarga qaytish. */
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

export interface StoneJourneyProps {
  /** Hero foni (server: surat/poster/video). */
  backdrop: ReactNode;
  /** Hero matni (server). */
  hero: ReactNode;
  eyebrow: string;
  title: string;
  subtitle: string;
  stages: Step[];
  stageLabel: string;
  /** Silliqlangan, termo, matlangan — lug'atdagi ishlov nomlari. */
  finishNames: [string, string, string];
  /** 3D tosh rangi (sozlamadagi birinchi variant). */
  variantColor: string;
}

export function StoneJourney(props: StoneJourneyProps) {
  const { stages } = props;
  const capable = useSyncExternalStore(noopSubscribe, canRender3d, () => false);
  const lowPower = useSyncExternalStore(noopSubscribe, isLowPower, () => false);
  const reduced = useSyncExternalStore(noopSubscribe, prefersReducedMotion, () => false);
  const [glFailed, setGlFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState(true);
  const [chapter, setChapter] = useState(0);
  const gl = capable && !glFailed;

  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const heroBgRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const photoRefs = useRef<(HTMLDivElement | null)[]>([]);
  const chapterRefs = useRef<(HTMLLIElement | null)[]>([]);
  const labelRefs = useRef<(HTMLElement | null)[]>([]);
  const timeRef = useRef(0);

  const onReady = useCallback(() => setReady(true), []);
  const onFail = useCallback(() => setGlFailed(true), []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let anchors: number[] = [];
    let raf = 0;
    let last = -1;

    const measure = () => {
      const vh = window.innerHeight;
      const header = 64;
      const y = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
      const top = y(root);
      const list = [top - header];
      chapterRefs.current.forEach((el) => {
        if (el) list.push(y(el) - header - 0.16 * (vh - header));
      });
      // Oxiri: keyingi bo'lim ekranning pastki yarmini egallaganda — 3D shu paytgacha eriydi
      list.push(top + root.offsetHeight - 0.45 * vh);
      for (let i = 1; i < list.length; i += 1) list[i] = Math.max(list[i] ?? 0, list[i - 1] ?? 0);
      anchors = list;
      paint();
    };

    const paint = () => {
      raf = 0;
      const T = timelineAt(window.scrollY, anchors);
      timeRef.current = T;
      const cream = phase(T, 4.3, 5.6);
      // Oxirida 3D qatlam kremga erib ketadi — keyingi bo'lim xuddi shu fonda boshlanadi
      if (glRef.current) {
        glRef.current.style.opacity = (1 - phase(T, 5.4, 6)).toFixed(3);
        // Pastki chet kremga yumshoq erib ketadi (qatlam bo'lim bilan birga chiqayotganda)
        const edge = phase(T, 5.2, 5.7);
        const mask =
          edge > 0
            ? `linear-gradient(to bottom, #000 ${(100 - 45 * edge).toFixed(1)}%, transparent)`
            : "";
        glRef.current.style.maskImage = mask;
        glRef.current.style.webkitMaskImage = mask;
      }
      if (bgRef.current) bgRef.current.style.backgroundColor = mixHex(INK, CREAM, cream);
      if (shadeRef.current) shadeRef.current.style.opacity = (1 - cream).toFixed(3);
      if (skyRef.current) skyRef.current.style.opacity = bell(T, 5, 0.35, 0.8).toFixed(3);
      const still = prefersReducedMotion();
      const threeD = gl;
      // Hero foni: 3D'da tayyor bo'lgach so'nadi (CSS o'tishi), suratli rejimda — vaqt bo'yicha
      if (heroBgRef.current) {
        heroBgRef.current.style.opacity = threeD ? "" : bell(T, 0, 0.3, 0.7).toFixed(3);
      }
      PHOTOS.forEach((p, i) => {
        const el = photoRefs.current[i];
        if (!el) return;
        const w = threeD ? p.glOpacity * bell(T, p.at, 0.25, 0.65) : bell(T, p.at, 0.3, 0.7);
        el.style.opacity = w.toFixed(3);
        el.style.visibility = w > 0.002 ? "visible" : "hidden";
        // Kamera sekin oldinga "suzadi" — kadr hech qachon qotib turmaydi
        const push = still ? 1 : 1.13 - 0.11 * clamp((T - p.at + 1) / 2);
        const img = el.firstElementChild as HTMLElement | null;
        if (img) img.style.transform = `scale(${push.toFixed(4)})`;
      });
      const c = chapterAt(T);
      if (c !== last) {
        last = c;
        setChapter(c);
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const observer = new IntersectionObserver(
      (entries) => setActive(entries.some((e) => e.isIntersecting)),
      { rootMargin: "25% 0px" },
    );
    observer.observe(root);
    const resize = new ResizeObserver(measure);
    resize.observe(root);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", measure);
    };
  }, [gl]);

  const count = String(CHAPTERS).padStart(2, "0");
  const creamNow = chapter >= CHAPTERS;
  // Yopishqoq qatlamlar: butun sahna balandligidagi absolyut "rels" ichida (bo'lim tugaganda
  // qatlam ham u bilan birga chiqib ketadi, keyingi bo'limni to'smaydi)
  const rail = "pointer-events-none absolute inset-0";
  const layer = "sticky top-16 h-[calc(100svh-4rem)]";

  return (
    <div ref={rootRef} className="relative isolate bg-ink">
      {/* Orqa fon: rang (qorong'i → krem), hero surati, atmosfera suratlari */}
      <div aria-hidden className={`${rail} z-0`}>
        <div ref={bgRef} className={`${layer} overflow-hidden bg-ink`}>
          <div
            ref={heroBgRef}
            className={`absolute inset-0 overflow-hidden transition-opacity duration-1000 ${gl && ready ? "opacity-0" : "opacity-100"}`}
          >
            {props.backdrop}
          </div>
          {PHOTOS.map((p, i) =>
            gl && !p.glOpacity ? null : (
              <div
                key={p.name}
                ref={(el) => {
                  photoRefs.current[i] = el;
                }}
                className="absolute inset-0 overflow-hidden"
                style={{ opacity: 0, visibility: "hidden" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  srcSet={photoSrcSet(p.name)}
                  sizes={PHOTO_SIZES}
                  src={photoSrc(p.name)}
                  alt=""
                  width={photoWidth(p.name)}
                  height={Math.round((photoWidth(p.name) * 9) / 16)}
                  loading="lazy"
                  decoding="async"
                  className={`absolute inset-0 size-full object-cover will-change-transform ${gl ? "blur-[3px] brightness-[0.55] saturate-[0.8]" : ""}`}
                  style={{ objectPosition: p.focus }}
                />
              </div>
            ),
          )}
          {/* Kunduzgi osmon: ufqda iliq yorug'lik (hovli bosqichida chiqadi) */}
          <div
            ref={skyRef}
            className="absolute inset-0 bg-[radial-gradient(90%_55%_at_50%_42%,rgb(255_244_224/0.95)_0%,rgb(246_232_210/0.5)_45%,transparent_75%)]"
            style={{ opacity: 0 }}
          />
          {/* Matn o'qilishi uchun yumshoq qorayish (krem fonda yo'qoladi) */}
          <div
            ref={shadeRef}
            className="absolute inset-0 bg-[radial-gradient(120%_90%_at_70%_40%,transparent_0%,rgb(11_12_14/0.55)_100%),linear-gradient(90deg,rgb(18_20_23/0.6)_0%,transparent_45%)]"
          />
        </div>
      </div>

      {/* 3D qatlam: tosh, ishlov yorliqlari, bosqich ko'rsatkichi */}
      <div className={`${rail} z-20`}>
        <div ref={glRef} className={layer}>
          {gl ? (
            <SceneBoundary onError={onFail}>
              <JourneyScene
                time={timeRef}
                variantColor={props.variantColor}
                lowPower={lowPower}
                reduced={reduced}
                active={active}
                labels={labelRefs}
                onReady={onReady}
                onError={onFail}
              />
            </SceneBoundary>
          ) : null}
          {gl
            ? props.finishNames.map((name, i) => (
                <span
                  key={name}
                  ref={(el) => {
                    labelRefs.current[i] = el;
                  }}
                  aria-hidden
                  className="absolute left-0 top-0 flex items-center gap-2 whitespace-nowrap rounded-full bg-ink/65 px-3.5 py-1.5 text-xs font-medium text-white ring-1 ring-white/20 backdrop-blur"
                  style={{ opacity: 0, visibility: "hidden" }}
                >
                  <span className="size-1.5 rounded-full bg-accent-light" />
                  {name}
                </span>
              ))
            : null}
          <ol
            aria-hidden
            className={`absolute right-5 top-1/2 hidden -translate-y-1/2 flex-col gap-3 transition-opacity duration-500 sm:flex ${chapter ? "opacity-100" : "opacity-0"}`}
          >
            {stages.map((stage, i) => (
              <li key={stage.title} className="flex items-center justify-end gap-3">
                <span
                  className={`font-serif text-sm tabular-nums transition-colors duration-500 ${i + 1 === chapter ? "text-accent-light" : creamNow ? "text-stone-ink/40" : "text-white/35"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span
                  className={`block h-px transition-all duration-500 ${i + 1 === chapter ? "w-10 bg-accent-light" : creamNow ? "w-5 bg-stone-ink/30" : "w-5 bg-white/30"}`}
                />
              </li>
            ))}
          </ol>
        </div>
      </div>

      {props.hero}

      <section
        id="story"
        aria-labelledby="story-title"
        className="relative z-30 text-white"
        data-configurator-hide
      >
        <header className="mx-auto max-w-6xl px-4 pb-[18svh] pt-[22svh] sm:px-6">
          <p className="eyebrow text-accent-light">{props.eyebrow}</p>
          <h2
            id="story-title"
            className="section-title max-w-3xl [text-shadow:0_2px_30px_rgb(0_0_0/0.5)]"
          >
            {props.title}
          </h2>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/80 [text-shadow:0_2px_18px_rgb(0_0_0/0.6)]">
            {props.subtitle}
          </p>
        </header>
        <ol>
          {stages.map((stage, i) => (
            <li
              key={stage.title}
              ref={(el) => {
                chapterRefs.current[i] = el;
              }}
              aria-current={i + 1 === chapter ? "step" : undefined}
              className="mx-auto flex min-h-[125svh] max-w-6xl px-4 sm:px-6"
            >
              <div className="mt-[52svh] h-fit sm:mt-[30svh] max-w-md rounded-3xl bg-ink/45 p-6 ring-1 ring-white/10 backdrop-blur-md sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-light">
                  {props.stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                </p>
                <h3 className="display mt-3 text-5xl text-white sm:text-6xl">{stage.title}</h3>
                <p className="mt-4 text-base leading-relaxed text-white/85 sm:text-lg">
                  {stage.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
        {/* Oxirgi parda: kamera ko'tariladi, sahna kremga o'tadi — keyingi bo'lim shu fonda */}
        <div aria-hidden className="h-[60svh]" />
      </section>
    </div>
  );
}
