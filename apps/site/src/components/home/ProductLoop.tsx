"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { clonesAfter, revealOffset, stepOffset, wrapOffset } from "@/lib/loop";

/** Avtomatik aylanish tezligi (px/s). */
const SPEED = 32;
/** Qo'lda surish yoki tugmadan keyin avtomatik aylanish shuncha vaqt to'xtab turadi. */
const RESUME_MS = 3000;
/** Bosish va surishni ajratish chegarasi (px). */
const DRAG_THRESHOLD = 6;
const TWEEN_MS = 520;
/** Kamida shuncha karta bo'lsa aylanadi (kam bo'lsa — oddiy suriladigan qator). */
const MIN_LOOP_ITEMS = 3;
/** Fokuslangan karta chetdan shuncha ichkarida ko'rinadi. */
const FOCUS_PAD = 24;

interface Drag {
  id: number;
  x: number;
  start: number;
  moved: boolean;
  lastX: number;
  lastT: number;
  velocity: number;
}

interface LoopState {
  offset: number;
  copyWidth: number;
  step: number;
  hover: boolean;
  focus: boolean;
  visible: boolean;
  until: number;
  velocity: number;
  drag: Drag | null;
  tween: { from: number; to: number; start: number } | null;
  suppressClick: boolean;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * Mahsulotlar slayderi boshqaruvi (kartalar — server komponentdan `children`).
 *
 *  - Server va JS'siz: oddiy gorizontal suriladigan qator (scroll-snap) — hamma narsa ishlaydi.
 *  - JS bilan: uzluksiz aylanish. Asl ro'yxat oldidan va keyin nusxalar (`inert`, ekran o'quvchi
 *    va Tab ularni ko'rmaydi), siljish bir nusxa kengligida aylanadi — chok sezilmaydi.
 *  - Sichqon ustida yoki klaviatura fokusida to'xtaydi; fokuslangan karta ko'rinadigan joyga
 *    suriladi. Sichqon bilan tortish, barmoq bilan surish (inersiya bilan), trackpad'da yonga
 *    surish va oldingi/keyingi tugmalari.
 *  - "Harakatni kamaytirish" yoqilgan bo'lsa — aylanmaydi, oddiy suriladigan qator qoladi.
 */
export function ProductLoop({
  children,
  count,
  label,
  roleLabel,
  prevLabel,
  nextLabel,
  heading,
}: {
  children: ReactNode;
  count: number;
  label: string;
  roleLabel: string;
  prevLabel: string;
  nextLabel: string;
  heading?: ReactNode;
}) {
  const id = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const realRef = useRef<HTMLUListElement>(null);
  // Nusxalar soni va bitta nusxa kengligi (o'lcham o'zgarsa siljish qayta hisoblanadi)
  const [layout, setLayout] = useState({ clones: 0, width: 0 });
  const clones = layout.clones;
  const loop = clones > 0;
  const state = useRef<LoopState>({
    offset: 0,
    copyWidth: 0,
    step: 0,
    hover: false,
    focus: false,
    visible: true,
    until: 0,
    velocity: 0,
    drag: null,
    tween: null,
    suppressClick: false,
  });

  // Aylanish yoqiladimi va nechta nusxa kerak (ekran o'lchami o'zgarsa qayta hisoblanadi)
  useEffect(() => {
    const viewport = viewportRef.current;
    const real = realRef.current;
    if (!viewport || !real) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const measure = () => {
      const gap = Number.parseFloat(getComputedStyle(real).columnGap) || 0;
      const width = Math.round(real.offsetWidth + gap);
      const next =
        media.matches || count < MIN_LOOP_ITEMS
          ? { clones: 0, width: 0 }
          : { clones: clonesAfter(viewport.clientWidth, width), width };
      setLayout((prev) => (prev.clones === next.clones && prev.width === next.width ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(real);
    media.addEventListener("change", measure);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", measure);
    };
  }, [count]);

  // Nusxalar qo'shilgan zahoti (chizishdan oldin) siljish o'rnatiladi — kartalar joyidan sakramaydi
  useLayoutEffect(() => {
    const s = state.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const real = realRef.current;
    if (!viewport || !track || !real) return;
    if (!loop) {
      track.style.transform = "";
      s.copyWidth = 0;
      return;
    }
    const gap = Number.parseFloat(getComputedStyle(real).columnGap) || 0;
    const first = real.firstElementChild as HTMLElement | null;
    const before = track.firstElementChild as HTMLElement | null;
    const previous = s.copyWidth;
    s.copyWidth = real.offsetLeft - (before?.offsetLeft ?? 0);
    s.step = (first?.offsetWidth ?? 0) + gap;
    s.offset = previous
      ? wrapOffset(s.copyWidth + (s.offset - previous), s.copyWidth)
      : s.copyWidth + viewport.scrollLeft;
    viewport.scrollLeft = 0;
    track.style.transform = `translate3d(${-s.offset}px,0,0)`;
  }, [loop, layout]);

  // Animatsiya va qo'l bilan boshqaruv
  useEffect(() => {
    if (!loop) return;
    const s = state.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    const real = realRef.current;
    if (!viewport || !track || !real) return;

    const apply = () => {
      track.style.transform = `translate3d(${-s.offset}px,0,0)`;
    };
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      const dt = last ? Math.min(now - last, 64) / 1000 : 0;
      last = now;
      if (s.drag) {
        // siljishni pointer hodisalari boshqaradi
      } else if (s.tween) {
        const p = Math.min((now - s.tween.start) / TWEEN_MS, 1);
        s.offset = s.tween.from + (s.tween.to - s.tween.from) * easeOut(p);
        if (p >= 1) s.tween = null;
      } else if (Math.abs(s.velocity) > 8) {
        s.offset += s.velocity * dt;
        s.velocity *= Math.exp(-dt * 4.5);
      } else {
        s.velocity = 0;
        if (!s.hover && !s.focus && now >= s.until) s.offset += SPEED * dt;
      }
      // Fokusda aylantirilmaydi: fokuslangan (asl) karta ekrandan chiqib ketmasin
      if (!s.tween && !s.drag && !s.focus) s.offset = wrapOffset(s.offset, s.copyWidth);
      apply();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (raf || !s.visible || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const pauseForAWhile = () => {
      s.until = performance.now() + RESUME_MS;
    };
    const tweenTo = (to: number) => {
      s.velocity = 0;
      s.tween = { from: s.offset, to, start: performance.now() };
      start();
    };

    // Ekrandan tashqarida yoki yashirin tabda — kadrlar to'xtaydi
    const io = new IntersectionObserver(([entry]) => {
      s.visible = Boolean(entry?.isIntersecting);
      if (s.visible) start();
      else stop();
    });
    io.observe(viewport);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);

    const onEnter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") s.hover = true;
    };
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType === "mouse") s.hover = false;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      s.suppressClick = false;
      s.tween = null;
      s.velocity = 0;
      s.drag = {
        id: e.pointerId,
        x: e.clientX,
        start: s.offset,
        moved: false,
        lastX: e.clientX,
        lastT: e.timeStamp,
        velocity: 0,
      };
    };
    const onMove = (e: PointerEvent) => {
      const d = s.drag;
      if (!d || e.pointerId !== d.id) return;
      const dx = e.clientX - d.x;
      if (!d.moved) {
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        d.moved = true;
        try {
          viewport.setPointerCapture(e.pointerId);
        } catch {
          // ko'rsatkich allaqachon qo'yib yuborilgan — tortish baribir davom etadi
        }
        viewport.dataset.dragging = "";
      }
      const dt = e.timeStamp - d.lastT;
      if (dt > 0) {
        const v = ((d.lastX - e.clientX) / dt) * 1000;
        d.velocity = 0.7 * v + 0.3 * d.velocity;
      }
      d.lastX = e.clientX;
      d.lastT = e.timeStamp;
      const next = d.start - dx;
      const wrapped = wrapOffset(next, s.copyWidth);
      d.start += wrapped - next;
      s.offset = wrapped;
      apply();
    };
    const onUp = (e: PointerEvent) => {
      const d = s.drag;
      if (!d || e.pointerId !== d.id) return;
      s.drag = null;
      if (!d.moved) return;
      delete viewport.dataset.dragging;
      // Oxirgi harakat yangi bo'lsa — inersiya bilan davom etadi
      const fresh = e.timeStamp - d.lastT < 80;
      s.velocity = fresh ? Math.max(-2500, Math.min(2500, d.velocity)) : 0;
      s.suppressClick = true;
      pauseForAWhile();
    };
    // Tortishdan keyingi "click" havolani ochmasin
    const onClick = (e: MouseEvent) => {
      if (!s.suppressClick) return;
      s.suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // Trackpad / Shift+g'ildirak bilan yonga surish
    const onWheel = (e: WheelEvent) => {
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (!dx || Math.abs(dx) < Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      e.preventDefault();
      s.tween = null;
      s.velocity = 0;
      s.offset = wrapOffset(s.offset + dx, s.copyWidth);
      apply();
      pauseForAWhile();
    };
    const onFocusIn = (e: FocusEvent) => {
      s.focus = true;
      viewport.scrollLeft = 0;
      const card = (e.target as HTMLElement | null)?.closest("li");
      if (!card || !real.contains(card)) return;
      const to = revealOffset(
        s.offset,
        viewport.clientWidth,
        card.offsetLeft,
        card.offsetWidth,
        FOCUS_PAD,
      );
      if (to !== null) tweenTo(to);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!real.contains(e.relatedTarget as Node | null)) s.focus = false;
    };
    // overflow: clip qo'llanmaydigan brauzerda fokus konteynerni o'zi surib yubormasin
    const onScroll = () => {
      if (viewport.scrollLeft) viewport.scrollLeft = 0;
    };
    const onDragStart = (e: DragEvent) => e.preventDefault();

    viewport.addEventListener("pointerenter", onEnter);
    viewport.addEventListener("pointerleave", onLeave);
    viewport.addEventListener("pointerdown", onDown);
    viewport.addEventListener("pointermove", onMove);
    viewport.addEventListener("pointerup", onUp);
    viewport.addEventListener("pointercancel", onUp);
    viewport.addEventListener("click", onClick, true);
    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("scroll", onScroll);
    viewport.addEventListener("dragstart", onDragStart);
    real.addEventListener("focusin", onFocusIn);
    real.addEventListener("focusout", onFocusOut);
    // Tugmalar (oldingi / keyingi) shu orqali siljitadi
    const onStep = (e: Event) => {
      const direction = (e as CustomEvent<1 | -1>).detail;
      const base = s.tween ? s.tween.to : s.offset;
      tweenTo(stepOffset(base, s.copyWidth, s.step, direction));
      pauseForAWhile();
    };
    viewport.addEventListener("loop-step", onStep);
    start();

    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      viewport.removeEventListener("pointerenter", onEnter);
      viewport.removeEventListener("pointerleave", onLeave);
      viewport.removeEventListener("pointerdown", onDown);
      viewport.removeEventListener("pointermove", onMove);
      viewport.removeEventListener("pointerup", onUp);
      viewport.removeEventListener("pointercancel", onUp);
      viewport.removeEventListener("click", onClick, true);
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("scroll", onScroll);
      viewport.removeEventListener("dragstart", onDragStart);
      viewport.removeEventListener("loop-step", onStep);
      real.removeEventListener("focusin", onFocusIn);
      real.removeEventListener("focusout", onFocusOut);
      delete viewport.dataset.dragging;
      s.drag = null;
      s.hover = false;
    };
  }, [loop]);

  const go = (direction: 1 | -1) => {
    const viewport = viewportRef.current;
    const real = realRef.current;
    if (!viewport || !real) return;
    if (loop) {
      viewport.dispatchEvent(new CustomEvent("loop-step", { detail: direction }));
      return;
    }
    const first = real.firstElementChild as HTMLElement | null;
    const gap = Number.parseFloat(getComputedStyle(real).columnGap) || 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollBy({
      left: direction * ((first?.offsetWidth ?? 280) + gap),
      behavior: reduce ? "auto" : "smooth",
    });
  };

  const copy = (key: string) => (
    <ul key={key} inert aria-hidden className="product-loop-list">
      {children}
    </ul>
  );
  const arrow = "M5 12h14m-5-5 5 5-5 5";
  const button =
    "grid size-11 place-items-center rounded-full border border-stone-ink/20 text-stone-ink transition hover:border-stone-ink hover:bg-stone-ink hover:text-stone-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <section aria-roledescription={roleLabel} aria-label={label} className="product-loop-root">
      <div className="product-loop-head">
        {heading}
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className={button}
            aria-controls={`${id}-viewport`}
            aria-label={prevLabel}
            onClick={() => go(-1)}
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-5 rotate-180">
              <path d={arrow} fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
          <button
            type="button"
            className={button}
            aria-controls={`${id}-viewport`}
            aria-label={nextLabel}
            onClick={() => go(1)}
          >
            <svg aria-hidden viewBox="0 0 24 24" className="size-5">
              <path d={arrow} fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </div>
      </div>
      <div
        ref={viewportRef}
        id={`${id}-viewport`}
        className="product-loop"
        data-loop={loop ? "" : undefined}
      >
        <div ref={trackRef} className="product-loop-track">
          {loop ? copy("before") : null}
          <ul ref={realRef} className="product-loop-list">
            {children}
          </ul>
          {Array.from({ length: clones }, (_, i) => copy(`after-${i}`))}
        </div>
      </div>
    </section>
  );
}
