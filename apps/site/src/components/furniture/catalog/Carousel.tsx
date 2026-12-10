"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { prefersReducedMotion } from "@/lib/motion";

/**
 * Gorizontal karusel: oddiy `overflow-x` + scroll-snap (sensorli ekranda surish, klaviaturada
 * kartalar havolalari orasida Tab, sichqonchada ‹ › tugmalari). Avtomatik aylanish yo'q;
 * harakatni kamaytirish yoqilgan bo'lsa — silliq aylantirishsiz.
 */
export function Carousel({
  children,
  label,
  prevLabel,
  nextLabel,
}: {
  children: ReactNode;
  label: string;
  prevLabel: string;
  nextLabel: string;
}) {
  const track = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () =>
      setEdges({
        start: el.scrollLeft <= 4,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
      });
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const scroll = (direction: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    el.scrollBy({
      left: direction * el.clientWidth * 0.9,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  const button =
    "grid size-11 place-items-center rounded-full border border-stone-mid/30 bg-surface text-stone-ink shadow-sm transition hover:border-accent disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <div role="region" aria-roledescription="carousel" aria-label={label} className="relative">
      <div className="mb-4 hidden justify-end gap-2 sm:flex">
        <button
          type="button"
          className={button}
          onClick={() => scroll(-1)}
          disabled={edges.start}
          aria-label={prevLabel}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <button
          type="button"
          className={button}
          onClick={() => scroll(1)}
          disabled={edges.end}
          aria-label={nextLabel}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <ul
        ref={track}
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-4 [scrollbar-width:thin] sm:mx-0 sm:scroll-px-0 sm:px-0"
      >
        {children}
      </ul>
    </div>
  );
}
