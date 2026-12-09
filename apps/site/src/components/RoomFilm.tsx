"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { ScrollFilm } from "@/components/home/ScrollFilm";
import { scenePoint, type RoomScene } from "@/lib/scenes";

/**
 * Sahna filmi ("Uy quriladi"): bo'sh joy scroll bilan tayyor bo'ladi, oxirida mahsulotlar ustida
 * narx nuqtalari. Nuqta bosilsa — pastdan karta (nom, narx, "Narxini so'rash"). Film tugagach —
 * sahnadagi barcha mahsulotlar ro'yxati. Narxlar serverda jonli API'dan olinadi.
 */

export interface RoomItem {
  sku: string;
  name: string;
  /** Formatlangan narx ("14,50 $ / m²"); narx yo'q bo'lsa — `null`. */
  price: string | null;
  x: number;
  y: number;
}

export interface RoomFilmLabels {
  eyebrow: string;
  title: string;
  subtitle: string;
  stageLabel: string;
  stages: { title: string; text: string }[];
  hint: string;
  itemCta: string;
  onRequest: string;
  totalTitle: string;
  /** Ro'yxat ostidagi izoh (masalan, smeta haqida); bo'lmasa — `null`. */
  totalLine: string | null;
  roomCta: string;
  close: string;
  stillAlt: string;
}

export interface RoomFilmProps {
  scene: RoomScene;
  items: RoomItem[];
  labels: RoomFilmLabels;
  /** "Narxini so'rash" havolasi (forma). */
  requestHref: string;
}

export function RoomFilm({ scene, items, labels, requestHref }: RoomFilmProps) {
  const [revealed, setRevealed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const onProgress = useCallback(
    (progress: number) => {
      const done = progress >= scene.revealAt;
      setRevealed(done);
      // Film orqaga aylantirilsa — ochiq karta yopiladi
      if (!done) setOpen(null);
    },
    [scene.revealAt],
  );

  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const active = items.find((i) => i.sku === open) ?? null;
  const count = String(labels.stages.length).padStart(2, "0");

  return (
    <ScrollFilm
      clips={scene.clips}
      widths={scene.widths}
      poster={scene.poster}
      priority
      focusX={scene.focusX}
      tall={scene.tall}
      timeline={scene.timeline}
      onProgress={onProgress}
    >
      <div
        className="relative text-white [text-shadow:0_2px_18px_rgb(0_0_0/0.45)]"
        style={{ height: `${scene.track}svh` }}
        data-film-track
      >
        <header
          style={{ "--p": scene.intro } as CSSProperties}
          className="film-chapter inset-x-0 mx-auto max-w-6xl px-4 sm:px-6"
        >
          <p className="eyebrow text-accent-light">{labels.eyebrow}</p>
          <h1 className="display max-w-xl text-5xl text-white sm:text-6xl">{labels.title}</h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-white/80">{labels.subtitle}</p>
          <p className="sr-only">{labels.stillAlt}</p>
        </header>
        <ol>
          {labels.stages.map((stage, i) => (
            <li
              key={stage.title}
              style={{ "--p": scene.chapters[i] ?? 0.5 } as CSSProperties}
              className="film-chapter film-top inset-x-0 mx-auto max-w-6xl px-4 sm:px-6"
            >
              {/* Fon xiralashtirilmaydi (backdrop-blur): film har scroll'da qayta chiziladi, xira
                  qatlam esa kuchsiz telefonda har safar qayta hisoblanadi — scroll sekinlashadi */}
              <div className="max-w-sm rounded-2xl bg-ink/60 p-5 sm:p-6">
                <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.24em] text-accent-light">
                  <span className="font-display text-2xl tracking-normal text-white/90">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="h-px w-10 bg-accent-light/60" />
                  {labels.stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                </p>
                <h2 className="display mt-3 text-4xl text-white sm:text-6xl">{stage.title}</h2>
                <p className="mt-3 text-base leading-relaxed text-white/80 sm:text-lg">
                  {stage.text}
                </p>
              </div>
            </li>
          ))}
        </ol>

        {/* Narx nuqtalari — kanvas bilan bir xil yopishqoq qatlamda */}
        <div
          ref={overlayRef}
          className="pointer-events-none sticky top-16 z-20 h-[calc(100svh-4rem)] overflow-hidden"
          aria-hidden={!revealed}
        >
          {box
            ? items.map((item, i) => {
                const p = scenePoint(item.x, item.y, scene.aspect, box, scene.focusX, scene.tall);
                if (!p.visible) return null;
                const right = p.left > box.w * 0.62;
                return (
                  <button
                    key={item.sku}
                    type="button"
                    tabIndex={revealed ? 0 : -1}
                    onClick={() => setOpen(item.sku)}
                    aria-label={`${item.name}${item.price ? ` — ${item.price}` : ""}`}
                    className={`room-dot group absolute flex items-center gap-2 ${
                      revealed ? "pointer-events-auto opacity-100" : "opacity-0"
                    } ${right ? "flex-row-reverse" : ""}`}
                    style={
                      {
                        left: p.left,
                        top: p.top,
                        "--d": `${i * 90}ms`,
                        translate: right ? "calc(-100% + 0.75rem) -50%" : "-0.75rem -50%",
                      } as CSSProperties
                    }
                  >
                    <span className="relative grid size-6 shrink-0 place-items-center">
                      {revealed ? (
                        <span className="absolute inset-0 animate-ping rounded-full bg-white/50" />
                      ) : null}
                      <span className="relative size-3.5 rounded-full border-2 border-white bg-accent shadow-lg" />
                    </span>
                    {/* Katalog nomlari uzun ("…, sayqallangan, 3 sm"): yorliqda qisqaradi, narx
                        doim ko'rinadi; to'liq nom — kartada va ro'yxatda */}
                    {/* Telefonda — faqat narx (nom kartada), joy tor */}
                    {item.price ? (
                      <span className="whitespace-nowrap rounded-full bg-ink/85 px-2 py-1 text-[11px] font-semibold text-accent-light shadow-lg sm:hidden">
                        {item.price}
                      </span>
                    ) : null}
                    <span className="hidden max-w-[17rem] items-center whitespace-nowrap rounded-full bg-ink/85 px-3 py-1.5 text-xs font-semibold text-white shadow-lg group-hover:bg-ink sm:flex">
                      <span className="truncate">{item.name}</span>
                      {item.price ? (
                        <span className="shrink-0 text-accent-light">&nbsp;· {item.price}</span>
                      ) : null}
                    </span>
                  </button>
                );
              })
            : null}
          <p
            className={`absolute inset-x-0 bottom-20 text-center text-xs landscape:bottom-auto landscape:top-4 font-semibold uppercase tracking-[0.2em] text-white/90 transition-opacity duration-500 [text-shadow:0_1px_8px_rgb(0_0_0/0.6)] ${
              revealed ? "opacity-100" : "opacity-0"
            }`}
          >
            {labels.hint}
          </p>
        </div>

        {/* Sahnadagi barcha mahsulotlar ro'yxati — film oxirida. Ro'yxat baland: telefonda ham
            ekran o'rtasida turadi (pastga surilsa tugma ekrandan chiqib ketadi) */}
        <section
          style={{ "--p": scene.summaryAt, "--a": 0.5 } as CSSProperties}
          className="film-chapter pointer-events-none inset-x-0 z-30 mx-auto max-w-6xl px-4 sm:px-6"
          aria-label={labels.totalTitle}
        >
          <div className="pointer-events-auto max-w-sm rounded-2xl bg-[#f7f2ea] p-4 text-[#1e1b17] shadow-2xl sm:p-6">
            <p className="eyebrow text-[#8a5826]">{labels.totalTitle}</p>
            <ul className="mt-2 divide-y divide-black/10 text-[13px] leading-snug sm:mt-3 sm:text-sm">
              {items.map((item) => (
                <li
                  key={item.sku}
                  className="flex items-baseline justify-between gap-4 py-1.5 sm:py-2"
                >
                  <span>{item.name}</span>
                  <span className="shrink-0 font-semibold">{item.price ?? labels.onRequest}</span>
                </li>
              ))}
            </ul>
            {labels.totalLine ? (
              <p className="mt-2 text-xs leading-relaxed text-[#1e1b17]/75 sm:mt-3 sm:text-sm">
                {labels.totalLine}
              </p>
            ) : null}
            <a
              href={requestHref}
              className="mt-3 flex min-h-12 items-center justify-center rounded-full bg-[#8a5826] px-5 font-semibold text-white hover:bg-[#6f451b]"
            >
              {labels.roomCta}
            </a>
          </div>
        </section>
      </div>

      {/* Bitta mahsulot kartasi (pastdan) */}
      {active ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={active.name}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md p-3 sm:bottom-6"
        >
          <div className="rounded-2xl bg-[#f7f2ea] p-5 text-[#1e1b17] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-lg font-semibold">{active.name}</p>
                <p className="mt-1 text-2xl font-semibold text-[#8a5826]">
                  {active.price ?? labels.onRequest}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="grid size-11 shrink-0 place-items-center rounded-full bg-black/5 text-xl hover:bg-black/10"
                aria-label={labels.close}
              >
                ×
              </button>
            </div>
            <a
              href={requestHref}
              className="mt-4 flex min-h-12 items-center justify-center rounded-full bg-[#1e1b17] px-5 font-semibold text-white hover:bg-black"
            >
              {labels.itemCta}
            </a>
          </div>
        </div>
      ) : null}
    </ScrollFilm>
  );
}
