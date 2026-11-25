"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { formatNumber, type Option, type ViewerVariant } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";

// Three.js faqat kerak bo'lganda yuklanadi (alohida chunk, SSR'siz)
const TileScene = dynamic(() => import("./TileScene"), { ssr: false });

/** Kuchsiz qurilma, harakatni kamaytirish yoki WebGL yo'q → statik rasm. */
function canRender3d(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if ((navigator.hardwareConcurrency ?? 0) <= 4) return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

const noopSubscribe = () => () => undefined;

const ROUGHNESS: Record<string, number> = {
  polished: 0.12,
  honed: 0.45,
  sawn: 0.6,
  flamed: 0.85,
  bush_hammered: 0.95,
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
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [variantIndex, setVariantIndex] = useState(0);
  const [finish, setFinish] = useState(finishes[0]?.code ?? "polished");
  const [thickness, setThickness] = useState(thicknesses.includes(3) ? 3 : (thicknesses[0] ?? 3));
  const variant = variants[variantIndex] ?? variants[0];

  useEffect(() => {
    if (!capable || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [capable]);

  if (!variant) return null;
  const roughness = ROUGHNESS[finish] ?? 0.6;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div
        ref={ref}
        className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-b from-stone-soft to-white"
      >
        {capable && visible ? (
          <TileScene
            color={variant.color}
            speckle={variant.speckle}
            roughness={roughness}
            thicknessCm={thickness}
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center p-8">
            <div
              role="img"
              aria-label={variant.name}
              className="aspect-[3/2] w-3/4 rounded-md shadow-2xl"
              style={{
                backgroundColor: variant.color,
                backgroundImage: `radial-gradient(circle at 30% 40%, ${variant.speckle} 0 1px, transparent 2px), radial-gradient(circle at 70% 70%, rgb(255 255 255 / ${0.35 - roughness * 0.25}) 0 1px, transparent 2px), linear-gradient(135deg, rgb(255 255 255 / ${0.3 - roughness * 0.28}), transparent 55%)`,
                backgroundSize: "6px 6px, 9px 9px, 100% 100%",
                transform: "perspective(900px) rotateX(38deg) rotateZ(-8deg)",
                boxShadow: `0 ${thickness * 2}px 0 ${variant.speckle}, 0 30px 40px rgb(0 0 0 / 0.25)`,
              }}
            />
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
                className="rounded-lg border border-stone-mid/30 px-3 py-2 text-sm aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white"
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
                className="min-w-12 rounded-lg border border-stone-mid/30 px-3 py-2 text-sm aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white"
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
