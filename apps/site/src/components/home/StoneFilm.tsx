/**
 * Bosh sahifaning "kino" qismi: hero va "Kondan obyektgacha" — bitta uzluksiz AI film
 * (sayqallangan plita ustida suv → zavodda olmos arra → granit hovli → oqshomdagi uy),
 * scroll bilan oldinga-orqaga boshqariladi. Matn (server render) film ustidan oqib o'tadi.
 */

import type { ReactNode } from "react";

import type { Step } from "@/lib/content";
import { STONE_FILM } from "@/lib/film";

import { ScrollFilm } from "./ScrollFilm";

/**
 * Bosqich bloklari balandligi: matn filmning o'z bo'lagi ustida chiqishi uchun (kesish — arra,
 * yotqizish — bruschatkali hovli, obyekt — oqshomdagi uy).
 */
const CHAPTER_HEIGHTS = ["min-h-[180svh]", "min-h-[120svh]", "min-h-[130svh]"];

export interface StoneFilmProps {
  hero: ReactNode;
  eyebrow: string;
  title: string;
  subtitle: string;
  /** Film bo'laklariga mos bosqichlar (tartib bilan). */
  stages: Step[];
  stageLabel: string;
}

export function StoneFilm({ hero, eyebrow, title, subtitle, stages, stageLabel }: StoneFilmProps) {
  const count = String(stages.length).padStart(2, "0");
  return (
    <ScrollFilm
      clips={STONE_FILM.clips}
      widths={STONE_FILM.widths}
      poster={STONE_FILM.poster}
      focusX={0.55}
      className="bg-ink"
    >
      {hero}
      <section
        id="story"
        aria-labelledby="story-title"
        className="relative z-30 text-white"
        data-configurator-hide
      >
        <header className="mx-auto max-w-6xl px-4 pb-[30svh] pt-[24svh] sm:px-6">
          <p className="eyebrow text-accent-light">{eyebrow}</p>
          <h2
            id="story-title"
            className="section-title max-w-3xl [text-shadow:0_2px_30px_rgb(0_0_0/0.55)]"
          >
            {title}
          </h2>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-white/85 [text-shadow:0_2px_18px_rgb(0_0_0/0.6)]">
            {subtitle}
          </p>
        </header>
        <ol>
          {stages.map((stage, i) => (
            <li
              key={stage.title}
              className={`mx-auto flex max-w-6xl px-4 sm:px-6 ${CHAPTER_HEIGHTS[i] ?? "min-h-[130svh]"}`}
            >
              <div className="mt-[46svh] h-fit max-w-md rounded-3xl bg-ink/45 p-6 ring-1 ring-white/10 backdrop-blur-md sm:mt-[28svh] sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-light">
                  {stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                </p>
                <h3 className="display mt-3 text-5xl text-white sm:text-6xl">{stage.title}</h3>
                <p className="mt-4 text-base leading-relaxed text-white/85 sm:text-lg">
                  {stage.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div aria-hidden className="h-[50svh]" />
      </section>
    </ScrollFilm>
  );
}
