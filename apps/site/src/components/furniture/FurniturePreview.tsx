"use client";

import { useEffect, useRef, useState } from "react";

import { isoGeometry, points, type Dimensions } from "@/lib/furniture";
import { prefersReducedMotion } from "@/lib/motion";

export interface FurniturePreviewProps {
  kind: string;
  style: string | null;
  dims: Dimensions;
  doors: number;
  shelves: number;
  label: string;
}

const DURATION_MS = 280;

/**
 * O'lchamlar o'zgarganda shakl silliq o'zgaradi (requestAnimationFrame, ~0,3 s). Harakatni
 * kamaytirish yoqilgan bo'lsa — darhol. Yengil: SVG, kutubxonasiz, LCP'ga ta'sir qilmaydi.
 */
function useTweened(target: Dimensions): Dimensions {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const shownRef = useRef(target);

  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    from.current = shownRef.current;
    const same = (["L", "H", "D"] as const).every((k) => from.current[k] === target[k]);
    if (same) return;
    const reduce = prefersReducedMotion();
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / DURATION_MS);
      const ease = 1 - (1 - t) ** 3;
      const next = {
        L: from.current.L + (target.L - from.current.L) * ease,
        H: from.current.H + (target.H - from.current.H) * ease,
        D: from.current.D + (target.D - from.current.D) * ease,
      };
      shownRef.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return shown;
}

function SoftSeat({ kind, label }: { kind: string; label: string }) {
  // Divan / kreslo: list mebel emas — oddiy siluet (o'lcham bo'yicha chizilmaydi).
  const wide = kind === "sofa";
  const w = wide ? 240 : 150;
  const x = (320 - w) / 2;
  return (
    <svg viewBox="0 0 320 280" role="img" aria-label={label} className="h-auto w-full">
      <rect x={x} y={120} width={w} height={70} rx={18} className="fill-kok/30 stroke-kok-deep" />
      <rect x={x + 14} y={160} width={w - 28} height={50} rx={14} className="fill-kok/50" />
      <rect x={x - 14} y={140} width={28} height={80} rx={12} className="fill-kok/60" />
      <rect x={x + w - 14} y={140} width={28} height={80} rx={12} className="fill-kok/60" />
      <rect x={x + 6} y={220} width={10} height={20} rx={3} className="fill-stone-mid" />
      <rect x={x + w - 16} y={220} width={10} height={20} rx={3} className="fill-stone-mid" />
    </svg>
  );
}

export function FurniturePreview({
  kind,
  style,
  dims,
  doors,
  shelves,
  label,
}: FurniturePreviewProps) {
  const shown = useTweened(dims);
  if (kind === "sofa" || kind === "armchair") return <SoftSeat kind={kind} label={label} />;
  const geo = isoGeometry(kind, shown, { doors, shelves });
  const classic = style === "classic";
  const loft = style === "loft";
  const panel = loft ? "fill-stone-soft" : "fill-travertine";

  return (
    <svg
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      role="img"
      aria-label={label}
      className="h-auto w-full"
    >
      <polygon
        points={points(geo.top)}
        className="fill-stone-soft stroke-stone-mid"
        strokeWidth={1}
      />
      <polygon points={points(geo.side)} className="fill-sand stroke-stone-mid" strokeWidth={1} />
      <polygon
        points={points(geo.front)}
        className={`${panel} stroke-stone-dark`}
        strokeWidth={1.2}
      />
      {geo.legs.map((leg, i) => (
        <polygon
          key={i}
          points={points(leg)}
          className="fill-sand stroke-stone-mid"
          strokeWidth={1}
        />
      ))}
      <g className="stroke-stone-mid/50" strokeDasharray="4 4" strokeWidth={1}>
        {geo.shelfLines.map(([a, b], i) => (
          <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
        ))}
      </g>
      <g className="stroke-stone-dark" strokeWidth={1.2}>
        {geo.doorLines.map(([a, b], i) => (
          <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
        ))}
      </g>
      {classic && kind !== "table" ? (
        <polygon
          points={points(geo.front)}
          className="fill-none stroke-accent-dark/50"
          strokeWidth={6}
          strokeLinejoin="round"
        />
      ) : null}
      {style !== "modern" ? (
        <g
          className={loft ? "stroke-stone-ink" : "stroke-accent-dark"}
          strokeWidth={loft ? 3 : 2.5}
          strokeLinecap="round"
        >
          {geo.handles.map(([a, b], i) => (
            <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
          ))}
        </g>
      ) : null}
    </svg>
  );
}
