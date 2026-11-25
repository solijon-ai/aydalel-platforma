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
import { photoSrc, photoSrcSet, photoWidth, type StoryPhoto } from "@/lib/media";
import { canRender3d, isLowPower, noopSubscribe, prefersReducedMotion } from "@/lib/motion";
import { cinemaFrame, clamp, finishAt, layerState, type CinemaFrame } from "@/lib/stone";

/**
 * "Kondan obyektgacha": bitta baland bo'lim ichida yopishqoq (sticky) 100vh "kino" sahnasi.
 * Har bosqich — to'liq ekranli kadr + pastki chapda matn. Aylantirish bilan keyingi kadr pastdan
 * "parda" bo'lib ochiladi, chiqib ketayotgani biroz kattalashib qorayadi (faqat `transform` va
 * `opacity` — kompozitorda, qayta chizishsiz). 3–4-bosqichlar — haqiqiy vaqtli 3D (bitta WebGL
 * konteksti, faqat yaqinlashganda yuklanadi). WebGL yo'q yoki `prefers-reduced-motion` —
 * suratlar va statik kadrlar. Matn serverda chiqadi (SEO, JS'siz ham o'qiladi).
 */

const StoryScene = dynamic(() => import("./StoryScene"), { ssr: false });

/** Bosqichlarning "turish" uzunligi (3D bosqichlarda ko'proq — ishlov va kamera harakati uchun). */
const WEIGHTS = [1, 1, 1.9, 1.5, 1.1];
const TRANSITION = 0.75;
/** Vaqt chizig'ining bir birligi ≈ shuncha svh aylantirish. */
const UNIT_SVH = 48;
const SLAB_STAGE = 2;
/** Har kadrda maqsadga yaqinlashish ulushi (60 fps'da ~0,3 s). */
const SMOOTHING = 0.14;
const PHOTO_SIZES = "(max-aspect-ratio: 16/9) 178vh, 100vw";

type LayerKind = "photo" | "gl";

interface Layer {
  key: string;
  first: number;
  last: number;
  kind: LayerKind;
  photo?: StoryPhoto;
  /** Telefonda qaysi qismi ko'rinadi (object-position). */
  focus?: string;
  push: boolean;
}

const QUARRY: Layer = {
  key: "quarry",
  first: 0,
  last: 0,
  kind: "photo",
  photo: "quarry",
  focus: "52% 62%",
  push: true,
};
const CUTTING: Layer = {
  key: "cutting",
  first: 1,
  last: 1,
  kind: "photo",
  photo: "cutting",
  focus: "46% 55%",
  push: true,
};
const COURTYARD: Layer = {
  key: "courtyard",
  first: 4,
  last: 4,
  kind: "photo",
  photo: "courtyard",
  focus: "55% 62%",
  push: true,
};

// Yotqizish: usta qo'lida plitka — jonli kadr (3D maydon o'rniga)
const LAYING: Layer = {
  key: "laying",
  first: SLAB_STAGE + 1,
  last: SLAB_STAGE + 1,
  kind: "photo",
  photo: "craftsman",
  focus: "42% 58%",
  push: true,
};

const GL_LAYERS: Layer[] = [
  QUARRY,
  CUTTING,
  { key: "gl", first: SLAB_STAGE, last: SLAB_STAGE, kind: "gl", push: true },
  LAYING,
  COURTYARD,
];
const PHOTO_LAYERS: Layer[] = [
  QUARRY,
  CUTTING,
  {
    key: "finishes",
    first: SLAB_STAGE,
    last: SLAB_STAGE,
    kind: "photo",
    photo: "finishes",
    focus: "50% 55%",
    push: true,
  },
  LAYING,
  COURTYARD,
];

const START = cinemaFrame(0, WEIGHTS, TRANSITION);

function curtain(layer: Layer, frame: CinemaFrame) {
  const st = layerState(frame, layer.first, layer.last, layer.push);
  const offset = (1 - st.reveal) * 100;
  return {
    visible: st.visible,
    outer: offset > 0 ? `translate3d(0, ${offset.toFixed(3)}%, 0)` : "none",
    inner: `translate3d(0, ${(-offset).toFixed(3)}%, 0) scale(${st.scale.toFixed(4)})`,
    dim: st.dim,
    edge: st.reveal > 0 && st.reveal < 1 ? 1 : 0,
  };
}

function textStyle(i: number, frame: CinemaFrame): { opacity: number; transform: string } {
  const d = frame.stage + frame.wipe - i;
  return {
    opacity: clamp(1 - Math.abs(d) * 2.4),
    transform: `translate3d(0, ${(d * -36).toFixed(2)}px, 0)`,
  };
}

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

/** Bitta surat qatlami (16:9, ekranga mos o'lcham, kechiktirib yuklanadi). */
function Photo({
  name,
  alt,
  focus,
  className = "",
}: {
  name: StoryPhoto;
  alt: string;
  focus?: string;
  className?: string;
}) {
  const width = photoWidth(name);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      srcSet={photoSrcSet(name)}
      sizes={PHOTO_SIZES}
      src={photoSrc(name)}
      alt={alt}
      width={width}
      height={Math.round((width * 9) / 16)}
      loading="eager"
      decoding="async"
      className={`absolute inset-0 size-full object-cover ${className}`}
      style={focus ? { objectPosition: focus } : undefined}
    />
  );
}

export interface StoneStoryProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  stages: Step[];
  /** Har bosqich kadrining tavsifi (alt). */
  alts: string[];
  stageLabel: string;
  finishLabel: string;
  /** Silliqlangan, termo, matlangan — lug'atdagi ishlov nomlari. */
  finishNames: [string, string, string];
  /** 3D plita uchun tosh rangi (sozlamadagi birinchi variant). */
  variantColor: string;
}

export function StoneStory(props: StoneStoryProps) {
  const { stages, alts } = props;
  const capable = useSyncExternalStore(noopSubscribe, canRender3d, () => false);
  const lowPower = useSyncExternalStore(noopSubscribe, isLowPower, () => false);
  const [glFailed, setGlFailed] = useState(false);
  const [glOn, setGlOn] = useState(false);
  const [glReady, setGlReady] = useState(false);
  const [view, setView] = useState({ stage: 0, index: 0, reached: 0 });
  const gl = capable && !glFailed;
  const layers = gl ? GL_LAYERS : PHOTO_LAYERS;

  const runwayRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<CinemaFrame>(START);
  const layerRefs = useRef(new Map<string, HTMLElement | null>());
  const textRefs = useRef<(HTMLLIElement | null)[]>([]);
  const chipRef = useRef<HTMLParagraphElement>(null);
  const finishRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const invalidateRef = useRef<(() => void) | null>(null);
  const nearRef = useRef(false);
  const paintRef = useRef<() => void>(() => undefined);

  const onInvalidate = useCallback((fn: (() => void) | null) => {
    invalidateRef.current = fn;
    fn?.();
  }, []);
  const onReady = useCallback(() => setGlReady(true), []);
  const onFail = useCallback(() => {
    setGlFailed(true);
    setGlOn(false);
  }, []);

  useEffect(() => {
    const runway = runwayRef.current;
    const sticky = stickyRef.current;
    if (!runway || !sticky) return;
    const reduced = prefersReducedMotion();
    let frame = 0;
    let lastKey = "";
    let top = 64;
    let smooth = -2;

    const paint = () => {
      const f = frameRef.current;
      for (const layer of layers) {
        const el = layerRefs.current.get(layer.key);
        if (!el) continue;
        const c = curtain(layer, f);
        el.style.visibility = c.visible ? "visible" : "hidden";
        el.style.transform = c.outer;
        const inner = el.firstElementChild as HTMLElement | null;
        if (inner) inner.style.transform = c.inner;
        const dim = el.querySelector<HTMLElement>("[data-dim]");
        if (dim) dim.style.opacity = c.dim.toFixed(3);
        const edge = el.querySelector<HTMLElement>("[data-edge]");
        if (edge) edge.style.opacity = String(c.edge);
      }
      textRefs.current.forEach((li, i) => {
        if (!li) return;
        const s = textStyle(i, f);
        li.style.opacity = s.opacity.toFixed(3);
        li.style.transform = s.transform;
        li.style.visibility = s.opacity > 0.001 ? "visible" : "hidden";
      });
      // Ishlov yorlig'i: faqat 3D plita bosqichida
      const chip = chipRef.current;
      if (chip) {
        const on =
          f.stage === SLAB_STAGE
            ? clamp(1 - f.wipe * 2)
            : f.stage === SLAB_STAGE - 1
              ? clamp(f.wipe * 2 - 1)
              : 0;
        chip.style.opacity = on.toFixed(3);
        const local = f.stage === SLAB_STAGE ? f.dwell : f.stage < SLAB_STAGE ? 0 : 1;
        const weights = finishAt(local).weights;
        finishRefs.current.forEach((label, i) => {
          if (label) label.style.opacity = (weights[i] ?? 0).toFixed(3);
        });
      }
      if (f.stage >= SLAB_STAGE - 1 && f.stage <= SLAB_STAGE + 1) invalidateRef.current?.();
    };
    paintRef.current = paint;

    const update = () => {
      frame = 0;
      const rect = runway.getBoundingClientRect();
      const range = rect.height - sticky.offsetHeight;
      const target = clamp(range > 0 ? (top - rect.top) / range : 0, -0.05, 1.05);
      // Inersiya: kamera aylantirishga yumshoq "yetib oladi" (g'ildirak zinapoyasi sezilmaydi).
      // Katta sakrash (havola, klaviatura) yoki reduced motion — darhol.
      if (smooth < -1 || reduced || Math.abs(target - smooth) > 0.2) smooth = target;
      else smooth += (target - smooth) * SMOOTHING;
      if (Math.abs(target - smooth) > 2e-4) schedule();
      else smooth = target;
      const f = cinemaFrame(smooth, WEIGHTS, TRANSITION, reduced);
      const prev = frameRef.current;
      if (
        Math.abs(f.dwell - prev.dwell) < 1e-4 &&
        Math.abs(f.wipe - prev.wipe) < 1e-4 &&
        f.stage === prev.stage &&
        lastKey
      ) {
        return;
      }
      frameRef.current = f;
      paint();
      const key = `${f.stage}:${f.index}`;
      if (key !== lastKey) {
        lastKey = key;
        setView((v) =>
          v.stage === f.stage && v.index === f.index
            ? v
            : { stage: f.stage, index: f.index, reached: Math.max(v.reached, f.stage) },
        );
        if (f.stage >= 1 && nearRef.current) setGlOn(true);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const measure = () => {
      top = Number.parseFloat(getComputedStyle(sticky).top) || 0;
      lastKey = "";
      schedule();
    };

    let listening = false;
    const observer = new IntersectionObserver(
      (entries) => {
        const near = entries.some((e) => e.isIntersecting);
        nearRef.current = near;
        if (near && !listening) {
          window.addEventListener("scroll", schedule, { passive: true });
          listening = true;
          lastKey = "";
          schedule();
        } else if (!near && listening) {
          window.removeEventListener("scroll", schedule);
          listening = false;
          // Uzoqda — WebGL konteksti va teksturalar bo'shatiladi
          setGlOn(false);
          setGlReady(false);
        }
      },
      { rootMargin: "50% 0px" },
    );
    observer.observe(runway);
    window.addEventListener("resize", measure);
    measure();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", measure);
    };
  }, [layers]);

  // Qatlamlar almashganda (3D ↔ surat) yoki 3D tayyor bo'lganda joriy kadrni qayta qo'llash
  useEffect(() => {
    paintRef.current();
  }, [layers, glReady, glOn]);

  const total = WEIGHTS.reduce((s, w) => s + w, 0) + TRANSITION * (WEIGHTS.length - 1);
  const runwayStyle = { height: `calc(${Math.round(total * UNIT_SVH)}svh + 100svh - 4rem)` };
  const count = String(stages.length).padStart(2, "0");

  const media = (layer: Layer, armed: boolean): ReactNode => {
    if (!armed) return null;
    if (layer.kind === "photo" && layer.photo) {
      return <Photo name={layer.photo} alt={alts[layer.first] ?? ""} focus={layer.focus} />;
    }
    return (
      <div
        role="img"
        aria-label={alts[SLAB_STAGE] ?? ""}
        className="absolute inset-0 bg-[radial-gradient(110%_90%_at_62%_38%,#2d333b_0%,#15181c_55%,#0b0c0e_100%)]"
      >
        <div
          aria-hidden
          className={`absolute inset-0 transition-opacity duration-700 ${glReady ? "opacity-0" : "opacity-100"}`}
        >
          <Photo name="finishes" alt="" focus="50% 55%" />
        </div>
        {glOn ? (
          <SceneBoundary onError={onFail}>
            <StoryScene
              frame={frameRef}
              slabStage={SLAB_STAGE}
              variantColor={props.variantColor}
              lowPower={lowPower}
              onInvalidate={onInvalidate}
              onReady={onReady}
              onError={onFail}
            />
          </SceneBoundary>
        ) : null}
      </div>
    );
  };

  return (
    <div>
      <div className="mx-auto max-w-6xl px-4 pb-14 pt-20 sm:px-6 sm:pb-20 sm:pt-28">
        <p className="eyebrow text-accent-light">{props.eyebrow}</p>
        <h2 id="story-title" className="section-title max-w-3xl">
          {props.title}
        </h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/75">{props.subtitle}</p>
      </div>

      <div ref={runwayRef} className="relative" style={runwayStyle}>
        <div ref={stickyRef} className="sticky top-16 h-[calc(100svh-4rem)] overflow-hidden bg-ink">
          {layers.map((layer) => {
            const c = curtain(layer, START);
            const armed = layer.first <= view.reached + 1;
            return (
              <div
                key={layer.key}
                ref={(el) => {
                  layerRefs.current.set(layer.key, el);
                }}
                className="absolute inset-0 overflow-hidden"
                style={{ visibility: c.visible ? "visible" : "hidden", transform: c.outer }}
              >
                <div className="absolute inset-0 origin-[50%_60%]" style={{ transform: c.inner }}>
                  {media(layer, armed)}
                </div>
                <div data-dim aria-hidden className="absolute inset-0 bg-ink opacity-0" />
                <i
                  data-edge
                  aria-hidden
                  className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent-light/80 to-transparent opacity-0 shadow-[0_0_24px_4px_rgb(217_160_106/0.35)]"
                />
              </div>
            );
          })}

          {/* Matn o'qilishi uchun: pastdan va chapdan qorayish */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,rgb(18_20_23/0.9)_0%,rgb(18_20_23/0.55)_28%,transparent_58%),linear-gradient(90deg,rgb(18_20_23/0.55)_0%,transparent_45%)]"
          />

          <p
            ref={chipRef}
            style={{ opacity: 0 }}
            aria-hidden={!(gl && glReady)}
            className={`absolute left-4 top-5 flex items-center gap-2 rounded-full bg-ink/60 px-3.5 py-1.5 text-xs font-medium text-white/90 ring-1 ring-white/15 backdrop-blur sm:left-8 sm:top-8 ${gl && glReady ? "" : "hidden"}`}
          >
            <span className="text-white/65">{props.finishLabel}:</span>
            <span className="relative inline-grid">
              {props.finishNames.map((name, i) => (
                <span
                  key={name}
                  ref={(el) => {
                    finishRefs.current[i] = el;
                  }}
                  className="col-start-1 row-start-1 whitespace-nowrap"
                  style={{ opacity: i === 0 ? 1 : 0 }}
                >
                  {name}
                </span>
              ))}
            </span>
          </p>

          <ol
            aria-hidden
            className="absolute right-4 top-1/2 hidden -translate-y-1/2 flex-col gap-3 sm:flex"
          >
            {stages.map((stage, i) => (
              <li key={stage.title} className="flex items-center justify-end gap-3">
                <span
                  className={`font-serif text-sm tabular-nums transition-colors duration-500 ${i === view.index ? "text-accent-light" : "text-white/35"}`}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span
                  className={`block h-px transition-all duration-500 ${i === view.index ? "w-10 bg-accent-light" : "w-5 bg-white/30"}`}
                />
              </li>
            ))}
          </ol>

          <ol className="absolute inset-x-0 bottom-0 mx-auto grid max-w-6xl px-4 pb-10 sm:px-6 sm:pb-14">
            {stages.map((stage, i) => {
              const s = textStyle(i, START);
              return (
                <li
                  key={stage.title}
                  ref={(el) => {
                    textRefs.current[i] = el;
                  }}
                  aria-current={i === view.index ? "step" : undefined}
                  className="col-start-1 row-start-1 max-w-xl self-end pr-10 sm:pr-24"
                  style={{
                    opacity: s.opacity,
                    transform: s.transform,
                    visibility: s.opacity > 0.001 ? "visible" : "hidden",
                  }}
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-light">
                    {props.stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                  </p>
                  <h3 className="display mt-3 text-5xl text-white sm:text-6xl lg:text-7xl">
                    {stage.title}
                  </h3>
                  <p className="mt-4 max-w-md text-base leading-relaxed text-white/85 sm:text-lg">
                    {stage.text}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
