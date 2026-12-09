"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { formatNumber, type Option, type ViewerVariant } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import { autoLoad3d, canRender3d, isLowPower, noopSubscribe } from "@/lib/motion";
import { graniteLook } from "@/lib/stone";

import { SLAB_EDGE, TextureSlab } from "./TextureSlab";

// Three.js faqat kerak bo'lganda yuklanadi (alohida chunk, SSR'siz): kuchli qurilmada bo'lim
// yaqinlashganda, kuchsiz qurilmada (telefon, kam xotira, sekin tarmoq) — faqat tugma bosilganda
const TileScene = dynamic(() => import("./TileScene"), { ssr: false });

const FILTER_BY_FINISH: Record<string, string> = {
  flamed: "brightness(1.12) saturate(0.78)",
  bush_hammered: "brightness(1.16) saturate(0.72)",
  sawn: "brightness(1.05) saturate(0.9)",
  honed: "brightness(1.03) saturate(0.92)",
};

export function TileViewer({
  labels,
  variants,
  finishes,
  thicknesses,
  intlLocale,
}: {
  labels: Dictionary["viewer"];
  variants: ViewerVariant[];
  finishes: Option[];
  thicknesses: number[];
  intlLocale: string;
}) {
  const capable = useSyncExternalStore(noopSubscribe, canRender3d, () => false);
  const lowPower = useSyncExternalStore(noopSubscribe, isLowPower, () => false);
  // Kuchsiz qurilmada 3D o'zi yuklanmaydi: rasm + "3D ko'rinishni ochish" tugmasi (TZ 9.4)
  const auto = useSyncExternalStore(noopSubscribe, autoLoad3d, () => false);
  const [requested, setRequested] = useState(false);
  const [visible, setVisible] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  // 3D teksturalari yuklanguncha statik plitka ko'rinib turadi
  const [ready3d, setReady3d] = useState(false);
  const onReady = useCallback(() => setReady3d(true), []);
  const ref = useRef<HTMLDivElement>(null);
  const [variantIndex, setVariantIndex] = useState(0);
  const [finish, setFinish] = useState(finishes[0]?.code ?? "polished");
  const [thickness, setThickness] = useState(thicknesses.includes(3) ? 3 : (thicknesses[0] ?? 3));
  const variant = variants[variantIndex] ?? variants[0];

  useEffect(() => {
    if (!capable || !ref.current) return;
    // Yaqinlashganda yuklanadi; ekrandan chiqsa — chizish to'xtaydi
    const observer = new IntersectionObserver(
      (entries) => {
        const near = entries.some((e) => e.isIntersecting);
        setOnScreen(near);
        if (near) setVisible(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [capable]);

  if (!variant) return null;
  const show3d = capable && visible && (auto || requested);
  const offerLoad = capable && !auto && !requested;
  const look = graniteLook(variant.color);
  const surface = {
    kind: look.texture,
    gloss: finish === "polished",
    filter: FILTER_BY_FINISH[finish] ?? "",
    matched: true,
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div
        ref={ref}
        className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[radial-gradient(120%_90%_at_50%_20%,var(--color-surface)_0%,var(--color-cream)_55%,var(--color-travertine)_100%)]"
      >
        {show3d ? (
          <TileScene
            color={variant.color}
            finish={finish}
            thicknessCm={thickness}
            active={onScreen}
            lowPower={lowPower}
            onReady={onReady}
          />
        ) : null}
        {show3d && ready3d ? null : (
          <div className="pointer-events-none absolute inset-0 grid place-items-center p-8">
            <div className="aspect-[2/3] w-[38%] [perspective:900px]">
              <div
                className="relative size-full rounded-[3px]"
                style={{
                  transform: "rotateX(52deg) rotateZ(-24deg)",
                  boxShadow: `0 ${Math.round(thickness * 2.2)}px 0 ${SLAB_EDGE[look.texture]}, 0 36px 40px -10px rgb(40 30 18 / 0.35)`,
                }}
              >
                <TextureSlab
                  surface={surface}
                  alt={variant.name}
                  className="absolute inset-0 rounded-[3px]"
                />
              </div>
            </div>
            {offerLoad ? (
              <button
                type="button"
                onClick={() => {
                  setVisible(true);
                  setRequested(true);
                }}
                className="btn-primary pointer-events-auto absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap px-5 py-2.5 text-sm shadow-lg"
              >
                {labels.load}
              </button>
            ) : null}
            {show3d ? (
              // 3D yuklanmoqda — statik plitka ustida kichik ko'rsatkich
              <span
                aria-hidden
                className="absolute bottom-5 left-1/2 flex -translate-x-1/2 gap-1.5"
              >
                <span className="chat-dot" />
                <span className="chat-dot" />
                <span className="chat-dot" />
              </span>
            ) : null}
            {!capable ? (
              <p className="absolute inset-x-4 bottom-3 text-center text-xs text-stone-mid">
                {labels.fallback}
              </p>
            ) : null}
          </div>
        )}
      </div>
      <div className="grid content-start gap-5">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{labels.variant}</legend>
          <div className="flex flex-wrap gap-2">
            {variants.map((v, index) => (
              <button
                key={v.name}
                type="button"
                aria-pressed={index === variantIndex}
                onClick={() => setVariantIndex(index)}
                className="flex items-center gap-2 rounded-lg border border-stone-mid/30 px-3 py-2 text-sm aria-pressed:border-accent aria-pressed:ring-2 aria-pressed:ring-accent/30"
              >
                <span
                  aria-hidden
                  className="size-4 rounded-full border border-black/10"
                  style={{ backgroundColor: v.color }}
                />
                {v.name}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{labels.finish}</legend>
          <div className="flex flex-wrap gap-2">
            {finishes.map((f) => (
              <button
                key={f.code}
                type="button"
                aria-pressed={f.code === finish}
                onClick={() => setFinish(f.code)}
                className="rounded-lg border border-stone-mid/30 px-3 py-2 text-sm aria-pressed:border-bronze aria-pressed:bg-bronze aria-pressed:text-white"
              >
                {f.label}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">
            {labels.thickness}: {formatNumber(thickness, intlLocale)}
          </legend>
          <div className="flex flex-wrap gap-2">
            {thicknesses.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={t === thickness}
                onClick={() => setThickness(t)}
                className="min-w-12 rounded-lg border border-stone-mid/30 px-3 py-2 text-sm aria-pressed:border-bronze aria-pressed:bg-bronze aria-pressed:text-white"
              >
                {formatNumber(t, intlLocale)}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
