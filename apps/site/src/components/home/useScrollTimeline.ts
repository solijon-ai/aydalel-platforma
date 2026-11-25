"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { chapterAt, timelineAt } from "@/lib/journey";

/** Sayt sarlavhasi (sticky header) balandligi, px. */
const HEADER = 64;

export interface ScrollTimelineOptions {
  /** Butun sahna (yopishqoq qatlamlar shu ichida). */
  root: RefObject<HTMLElement | null>;
  /** Bosqich bloklari: `T = i + 1` — i-blok ekranning yuqori qismiga kelganda. */
  chapters: RefObject<(HTMLElement | null)[]>;
  /** Bosqichlar soni (oxirgi langar `T = count + 1`). */
  count: number;
  /**
   * Oxirgi langar: sahnaning pastki cheti ekranning shu ulushiga kelganda (1 — pastki chetda,
   * 0.45 — keyingi bo'lim ekranning pastki yarmini egallaganda).
   */
  endAt: number;
  /** Har scroll kadrida — DOM'ni to'g'ridan-to'g'ri yangilash uchun (React qayta chizmaydi). */
  onFrame?: (t: number) => void;
}

/**
 * Scroll → sahna vaqti `T` (0 … count + 1). Vaqt `time` ref'da (3D sahna har kadrda o'qiydi),
 * faol bosqich va "ekranda/yaqinida" holati — React holatida (faqat o'zgarganda).
 */
export function useScrollTimeline({
  root,
  chapters,
  count,
  endAt,
  onFrame,
}: ScrollTimelineOptions) {
  const time = useRef(0);
  const [chapter, setChapter] = useState(0);
  const [active, setActive] = useState(false);
  const frameRef = useRef(onFrame);
  const paintRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    frameRef.current = onFrame;
  });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let anchors: number[] = [];
    let raf = 0;
    let last = -1;

    const paint = () => {
      raf = 0;
      const t = timelineAt(window.scrollY, anchors);
      time.current = t;
      frameRef.current?.(t);
      const c = chapterAt(t, count);
      if (c !== last) {
        last = c;
        setChapter(c);
      }
    };
    paintRef.current = paint;

    const measure = () => {
      const vh = window.innerHeight;
      const y = (node: Element) => node.getBoundingClientRect().top + window.scrollY;
      const top = y(el);
      const list = [top - HEADER];
      chapters.current?.forEach((node) => {
        if (node) list.push(y(node) - HEADER - 0.16 * (vh - HEADER));
      });
      list.push(top + el.offsetHeight - endAt * vh);
      for (let i = 1; i < list.length; i += 1) list[i] = Math.max(list[i] ?? 0, list[i - 1] ?? 0);
      anchors = list;
      paint();
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const observer = new IntersectionObserver(
      (entries) => setActive(entries.some((e) => e.isIntersecting)),
      { rootMargin: "25% 0px" },
    );
    observer.observe(el);
    // Sahna ustidagi kontent (rasmlar, kartalar) yuklanib balandligi o'zgarsa ham langarlar
    // yangilanadi: butun sahifa balandligi kuzatiladi
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    resize.observe(document.body);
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
  }, [root, chapters, count, endAt]);

  /** Holat o'zgarganda (masalan, 3D tayyor bo'ldi) joriy kadrni qayta qo'llash. */
  const repaint = useCallback(() => paintRef.current(), []);

  return { time, chapter, active, repaint };
}
