"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";

import type { Step } from "@/lib/content";
import { graniteDataUrl, isLowPower, prefersReducedMotion, whenIdle } from "@/lib/graniteTexture";
import {
  clamp,
  paletteFrom,
  pavingLayout,
  segment,
  smoothstep,
  storyFrame,
  type PavingTile,
} from "@/lib/stone";

/**
 * "Bitta tosh hikoyasi": yopishqoq (sticky) sahna + aylantirish bilan o'zgaradigan bitta tosh
 * (CSS 3D, WebGL'siz). Kon bloki → plitalarga kesish → yuza ishlovi (silliqlangan → termo →
 * matlangan) → plitkalar yotqiziladi → tayyor maydon. Matn serverda chiqadi (SEO, JS'siz ham o'qiladi);
 * sahna faqat brauzerda harakatlanadi. `prefers-reduced-motion` — har bosqichda statik kadr.
 */

const SLABS = 5;
const W = 230;
const H = 150;
const T = 24;
const FLOOR_Y = H / 2;
const TILE_W = 60;
const TILE_H = 30;
const SCENE_W = 520;
const SCENE_H = 460;

const noopSubscribe = () => () => undefined;

interface FaceSpec {
  key: string;
  w: number;
  h: number;
  transform: string;
  shade: string;
}

function faces(w: number, h: number, d: number): FaceSpec[] {
  return [
    { key: "front", w, h, transform: `translateZ(${d / 2}px)`, shade: "transparent" },
    {
      key: "back",
      w,
      h,
      transform: `rotateY(180deg) translateZ(${d / 2}px)`,
      shade: "rgb(0 0 0 / 0.32)",
    },
    {
      key: "right",
      w: d,
      h,
      transform: `rotateY(90deg) translateZ(${w / 2}px)`,
      shade: "rgb(0 0 0 / 0.3)",
    },
    {
      key: "left",
      w: d,
      h,
      transform: `rotateY(-90deg) translateZ(${w / 2}px)`,
      shade: "rgb(0 0 0 / 0.38)",
    },
    {
      key: "top",
      w,
      h: d,
      transform: `rotateX(90deg) translateZ(${h / 2}px)`,
      shade: "rgb(255 255 255 / 0.14)",
    },
    {
      key: "bottom",
      w,
      h: d,
      transform: `rotateX(-90deg) translateZ(${h / 2}px)`,
      shade: "rgb(0 0 0 / 0.5)",
    },
  ];
}

const SLAB_FACES = faces(W, H, T);

export interface StoneStoryProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  stages: Step[];
  stageLabel: string;
  finishLabel: string;
  /** Silliqlangan, termo, matlangan — lug'atdagi ishlov nomlari. */
  finishNames: [string, string, string];
  color: string;
  speckle: string;
}

export function StoneStory(props: StoneStoryProps) {
  const { stages } = props;
  const lowPower = useSyncExternalStore(noopSubscribe, isLowPower, () => false);
  const [index, setIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const stepsRef = useRef<HTMLOListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const slabRefs = useRef<(HTMLDivElement | null)[]>([]);
  const finishFaceRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLDivElement | null)[]>([]);
  const railRefs = useRef<(HTMLDivElement | null)[]>([]);
  const groundRef = useRef<HTMLDivElement>(null);
  const dayRef = useRef<HTMLDivElement>(null);
  const finishLabelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const finishChipRef = useRef<HTMLParagraphElement>(null);

  const tiles: PavingTile[] = useMemo(
    () =>
      lowPower
        ? pavingLayout(4, 8, TILE_W, TILE_H, 2, 4)
        : pavingLayout(6, 10, TILE_W, TILE_H, 4, 6),
    [lowPower],
  );
  const floorW = (lowPower ? 4 : 6) * TILE_W;
  const floorH = (lowPower ? 8 : 10) * TILE_H;
  const rails = useMemo(
    () => [
      { w: floorW + 28, h: 14, x: 0, y: -floorH / 2 - 7 },
      { w: floorW + 28, h: 14, x: 0, y: floorH / 2 + 7 },
      { w: 14, h: floorH, x: -floorW / 2 - 7, y: 0 },
      { w: 14, h: floorH, x: floorW / 2 + 7, y: 0 },
    ],
    [floorW, floorH],
  );

  useEffect(() => {
    const root = rootRef.current;
    const steps = stepsRef.current;
    const panel = panelRef.current;
    if (!root || !steps || !panel) return;
    const reduced = prefersReducedMotion();
    const desktop = window.matchMedia("(min-width: 1024px)");
    let fit = 1;
    let lastX = -1;
    let lastIndex = -1;
    let frame = 0;

    const apply = (x: number, s: number) => {
      const e1 = segment(s, 0, 1);
      const e2 = segment(s, 1, 2);
      const e3 = segment(s, 2, 3);
      const e4 = segment(s, 3, 4);

      const rx = -20 + 4 * e2 - 40 * e3 + 8 * e4;
      const ry = -34 - 6 * e1 + 30 * e2 - 14 * e3 - 12 * e4;
      const scale = (1 - 0.05 * e1 + 0.12 * e2 - 0.1 * e3 - 0.3 * e4) * fit;
      const ty = (-30 * e3 + 40 * e4) * fit;
      if (sceneRef.current) {
        sceneRef.current.style.transform = `translate3d(0, ${ty}px, 0) scale(${scale}) rotateX(${rx}deg) rotateY(${ry}deg)`;
        sceneRef.current.style.setProperty("--rough", String(clamp(1 - 0.7 * e1 - 0.3 * e2)));
      }

      slabRefs.current.forEach((el, k) => {
        if (!el) return;
        const d = k - (SLABS - 1) / 2;
        if (d === 0) {
          const lift = 50 * e2 * (1 - e3);
          const y = (FLOOR_Y - T / 2) * e3;
          const sc = 1 + 0.18 * e2 - 0.18 * e3;
          el.style.transform = `translate3d(0, ${y}px, ${lift}px) rotateX(${90 * e3}deg) scale(${sc})`;
          el.style.opacity = String(1 - smoothstep(2.55, 2.95, s));
        } else {
          const z = d * (T + 36 * e1 + 90 * e2);
          const xOff = d * 28 * e2;
          const ay = d * 5 * e1 * (1 - e2);
          el.style.transform = `translate3d(${xOff}px, 0, ${z}px) rotateY(${ay}deg)`;
          el.style.opacity = String(1 - e2);
        }
      });

      // Ishlov: faqat 3-bosqich atrofida; silliqlangan → termo → matlangan
      const gate = smoothstep(1.3, 1.7, x) * (1 - smoothstep(2.5, 2.8, x));
      const f = clamp((x - 1.55) / 0.9);
      const wp = (1 - smoothstep(0.28, 0.4, f)) * gate;
      const wf = (smoothstep(0.28, 0.4, f) - smoothstep(0.62, 0.74, f)) * gate;
      const wh = smoothstep(0.62, 0.74, f) * gate;
      const face = finishFaceRef.current;
      if (face) {
        face.style.setProperty("--polished", wp.toFixed(3));
        face.style.setProperty("--flamed", wf.toFixed(3));
        face.style.setProperty("--honed", wh.toFixed(3));
        face.style.setProperty("--sheen-x", `${(110 - f * 320).toFixed(1)}%`);
      }
      if (finishChipRef.current) finishChipRef.current.style.opacity = gate.toFixed(3);
      [wp, wf, wh].forEach((weight, i) => {
        const label = finishLabelRefs.current[i];
        if (label) label.style.opacity = weight.toFixed(3);
      });

      tiles.forEach((tile, i) => {
        const el = tileRefs.current[i];
        if (!el) return;
        const start = tile.inner ? 2.3 : 3.3;
        const tp = clamp((s - start - tile.order * 0.4) / 0.3);
        el.style.opacity = tp.toFixed(3);
        el.style.transform = `translate3d(${tile.x - tile.w / 2}px, ${tile.y - tile.h / 2}px, ${((1 - tp) * 140).toFixed(1)}px)`;
      });
      railRefs.current.forEach((el, i) => {
        const rail = rails[i];
        if (!el || !rail) return;
        const rp = clamp((s - 3.45 - i * 0.08) / 0.3);
        el.style.opacity = rp.toFixed(3);
        el.style.transform = `translate3d(${rail.x - rail.w / 2}px, ${rail.y - rail.h / 2}px, ${(4 + (1 - rp) * 90).toFixed(1)}px)`;
      });
      if (groundRef.current) groundRef.current.style.opacity = String(0.55 + 0.35 * e3);
      if (dayRef.current) dayRef.current.style.opacity = e4.toFixed(3);
    };

    const update = () => {
      frame = 0;
      const rect = steps.getBoundingClientRect();
      const line = window.innerHeight * (desktop.matches ? 0.5 : 0.74);
      const progress = rect.height ? (line - rect.top) / rect.height : 0;
      const next = storyFrame(progress, stages.length, reduced);
      if (Math.abs(next.x - lastX) > 0.0005) {
        lastX = next.x;
        apply(next.x, next.s);
      }
      if (next.index !== lastIndex) {
        lastIndex = next.index;
        setIndex(next.index);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    const measure = () => {
      const { width, height } = panel.getBoundingClientRect();
      fit = Math.min(width / SCENE_W, height / SCENE_H, 1.25);
      viewportRef.current?.style.setProperty("--persp", `${Math.round(1100 * fit)}px`);
      lastX = -1;
      schedule();
    };
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(panel);

    let listening = false;
    const intersection = new IntersectionObserver(
      (entries) => {
        const near = entries.some((e) => e.isIntersecting);
        if (near && !listening) {
          window.addEventListener("scroll", schedule, { passive: true });
          listening = true;
          schedule();
        } else if (!near && listening) {
          window.removeEventListener("scroll", schedule);
          listening = false;
        }
      },
      { rootMargin: "200px 0px" },
    );
    intersection.observe(root);
    schedule();

    // Bitta tosh teksturasi (barqaror seed) — barcha yuzalar va plitkalar uchun
    const cancelIdle = whenIdle(() => {
      const url = graniteDataUrl({
        seed: 4242,
        size: 512,
        grain: 3,
        palette: paletteFrom(props.color, props.speckle),
      });
      if (url) root.style.setProperty("--tex", `url(${url})`);
    });

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener("scroll", schedule);
      cancelIdle();
    };
  }, [stages.length, tiles, rails, props.color, props.speckle]);

  const stoneStyle = { "--stone": props.color } as CSSProperties;

  return (
    <div ref={rootRef} style={stoneStyle}>
      <div className="mx-auto max-w-6xl px-4 pt-20 sm:px-6 sm:pt-28">
        <p className="eyebrow text-accent-light">{props.eyebrow}</p>
        <h2 id="story-title" className="section-title max-w-3xl">
          {props.title}
        </h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/75">{props.subtitle}</p>
      </div>

      <div className="relative mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 lg:pb-0">
        {/* Mobil: sahna yuqorida yopishadi; desktop: o'ng ustunda */}
        <div className="contents lg:col-start-2 lg:row-start-1 lg:block">
          <div className="sticky top-16 z-0 h-[50svh] pt-4 lg:h-[calc(100svh-4rem)] lg:py-8">
            <div
              ref={panelRef}
              className="relative size-full overflow-hidden rounded-3xl bg-[radial-gradient(120%_90%_at_50%_10%,#2a3038_0%,#16191d_55%,#0e1012_100%)] ring-1 ring-white/10"
            >
              <div
                ref={dayRef}
                aria-hidden
                className="absolute inset-0 bg-[radial-gradient(90%_80%_at_60%_20%,#efe3cf_0%,#c9b9a1_45%,#6d6253_100%)] opacity-0"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -bottom-6 right-4 hidden select-none font-serif text-[9rem] md:block leading-none text-transparent [-webkit-text-stroke:1px_rgb(217_160_106/0.35)] sm:text-[13rem]"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
              <div ref={viewportRef} aria-hidden className="story-viewport absolute inset-0">
                <div className="absolute left-1/2 top-[46%] size-0">
                  <div ref={sceneRef} className="story-3d absolute size-0">
                    <div
                      ref={groundRef}
                      className="absolute"
                      style={{
                        width: 620,
                        height: 520,
                        left: -310,
                        top: -260,
                        transform: `translateY(${FLOOR_Y + 1}px) rotateX(90deg)`,
                        background:
                          "radial-gradient(closest-side, rgb(0 0 0 / 0.55), rgb(0 0 0 / 0.2) 60%, transparent)",
                        opacity: 0.55,
                      }}
                    />
                    {Array.from({ length: SLABS }, (_, k) => {
                      const center = k === (SLABS - 1) / 2;
                      return (
                        <div
                          key={k}
                          ref={(el) => {
                            slabRefs.current[k] = el;
                          }}
                          className="absolute size-0"
                          style={{ transform: `translateZ(${(k - (SLABS - 1) / 2) * T}px)` }}
                        >
                          {SLAB_FACES.map((face) => (
                            <div
                              key={face.key}
                              ref={center && face.key === "front" ? finishFaceRef : undefined}
                              className="story-face"
                              style={{
                                width: face.w,
                                height: face.h,
                                marginLeft: -face.w / 2,
                                marginTop: -face.h / 2,
                                transform: face.transform,
                                backgroundPosition: `${-k * 37}px ${-k * 53}px`,
                              }}
                            >
                              <i style={{ background: face.shade }} />
                              <i className="story-rough" />
                              {center && face.key === "front" ? (
                                <>
                                  <i className="story-polished" />
                                  <i className="story-flamed" />
                                  <i className="story-honed" />
                                </>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                    <div
                      className="absolute size-0"
                      style={{ transform: `translateY(${FLOOR_Y}px) rotateX(90deg)` }}
                    >
                      {tiles.map((tile, i) => (
                        <div
                          key={`${tile.x}:${tile.y}`}
                          ref={(el) => {
                            tileRefs.current[i] = el;
                          }}
                          className="story-tile"
                          style={{
                            width: tile.w - 2,
                            height: tile.h - 2,
                            backgroundPosition: `${-(tile.x + floorW / 2)}px ${-(tile.y + floorH / 2)}px`,
                            opacity: 0,
                          }}
                        />
                      ))}
                      {rails.map((rail, i) => (
                        <div
                          key={i}
                          ref={(el) => {
                            railRefs.current[i] = el;
                          }}
                          className="story-tile"
                          style={{
                            width: rail.w,
                            height: rail.h,
                            backgroundColor: "#3a424b",
                            backgroundBlendMode: "multiply",
                            opacity: 0,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <p
                ref={finishChipRef}
                style={{ opacity: 0 }}
                className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-ink/70 px-3 py-1.5 text-xs font-medium text-white/90 ring-1 ring-white/10 backdrop-blur sm:left-6 sm:top-6"
              >
                <span className="text-white/70">{props.finishLabel}:</span>
                <span className="relative inline-grid">
                  {props.finishNames.map((name, i) => (
                    <span
                      key={name}
                      ref={(el) => {
                        finishLabelRefs.current[i] = el;
                      }}
                      className="col-start-1 row-start-1 whitespace-nowrap"
                      style={{ opacity: 0 }}
                    >
                      {name}
                    </span>
                  ))}
                </span>
              </p>
            </div>
          </div>
        </div>

        <ol ref={stepsRef} className="relative z-10 lg:col-start-1 lg:row-start-1">
          {stages.map((stage, i) => (
            <li
              key={stage.title}
              aria-current={i === index ? "step" : undefined}
              className="flex min-h-[78svh] items-end pb-[14svh] lg:min-h-[92svh] lg:items-center lg:pb-0"
            >
              <div
                className={`w-full rounded-3xl bg-ink/85 p-5 ring-1 backdrop-blur transition-[opacity,box-shadow] duration-500 sm:p-6 lg:bg-transparent lg:p-0 lg:ring-0 lg:backdrop-blur-none ${i === index ? "opacity-100 ring-accent/40" : "opacity-35 ring-white/10 lg:opacity-40"}`}
              >
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent-light">
                  {props.stageLabel} {String(i + 1).padStart(2, "0")} /{" "}
                  {String(stages.length).padStart(2, "0")}
                </p>
                <h3 className="display mt-3 text-4xl sm:text-5xl lg:text-6xl">{stage.title}</h3>
                <p className="mt-3 max-w-md text-base leading-relaxed text-white/80 sm:text-lg">
                  {stage.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
