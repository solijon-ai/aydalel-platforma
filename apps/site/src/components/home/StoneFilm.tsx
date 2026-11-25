/**
 * Bosh sahifaning "kino" qismi: hero va "Kondan obyektgacha" — bitta uzluksiz AI film
 * (sayqallangan plita ustida suv → zavodda olmos arra → zavod hovlisi → granit hovli →
 * oqshomdagi uy), scroll bilan oldinga-orqaga boshqariladi. Matn (server render) film ustidan
 * oqib o'tadi.
 */

import type { CSSProperties, ReactNode } from "react";

import type { Step } from "@/lib/content";
import { STONE_FILM } from "@/lib/film";

import { ScrollFilm } from "./ScrollFilm";

/**
 * Hikoya qismining balandligi (hero'dan keyin). Hero bir ekran (`100svh − 4rem`) bo'lgani uchun
 * scroll oralig'i aynan shu balandlikka teng — film ulushi `p` sahifadagi joyga to'g'ri o'giriladi.
 */
const STORY_SVH = 600;

/**
 * Har bosqich kartasi filmning qaysi nuqtasida ekran markazida turadi (kadrlarni ko'rib
 * belgilangan): kesish — olmos arra, yotqizish — taxlangan plitali zavod hovlisi, obyekt — uy.
 */
const CHAPTER_AT = [0.3, 0.63, 0.86];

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
      loop={STONE_FILM.loop}
      focusX={0.55}
      // Keyingi bo'lim (mahsulotlar) krem fonda — film oxiri unga eriydi
      fadeTo="#efe8dd"
      className="bg-ink"
    >
      {hero}
      <section
        id="story"
        aria-labelledby="story-title"
        className="relative z-30 text-white"
        style={{ height: `${STORY_SVH}svh` }}
        data-configurator-hide
      >
        <header className="mx-auto max-w-6xl px-4 pt-[24svh] sm:px-6">
          <p className="eyebrow text-accent-light">{eyebrow}</p>
          <h2
            id="story-title"
            data-lines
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
              // Karta markazi film ulushi `--p` da ekranda turadi: telefonda pastroqda (tepada —
              // film), kompyuterda — ekran o'rtasida
              style={{ "--p": CHAPTER_AT[i] ?? (i + 1) / (stages.length + 1) } as CSSProperties}
              className="absolute inset-x-0 top-[calc(var(--p)*600svh-20svh)] mx-auto max-w-6xl -translate-y-1/2 px-4 sm:top-[calc(var(--p)*600svh-50svh+2rem)] sm:px-6"
            >
              <div className="max-w-md rounded-3xl bg-ink/45 p-6 ring-1 ring-white/10 backdrop-blur-md sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-accent-light">
                  {stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                </p>
                <h3 data-lines className="display mt-3 text-5xl text-white sm:text-6xl">
                  {stage.title}
                </h3>
                <p className="mt-4 text-base leading-relaxed text-white/85 sm:text-lg">
                  {stage.text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </ScrollFilm>
  );
}
