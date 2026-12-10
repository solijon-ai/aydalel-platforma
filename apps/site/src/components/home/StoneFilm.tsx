/**
 * Bosh sahifaning "kino" qismi: hero va "Kondan obyektgacha" — bitta uzluksiz AI film, sahifa
 * fonida (manzara emas, bitta obyekt): kon bloki → plitalarga kesiladi → sayqallangan plita
 * ustidan suv oqadi → plitkalar havoda naqsh bo'lib teriladi → suzuvchi hovli va uy.
 * Video foni sahifa rangi bilan aynan bir xil — obyekt sahifada "suzadi", video chegarasi yo'q.
 * Scroll filmni oldinga-orqaga suradi; matn (server render) obyekt yonidan oqib o'tadi.
 */

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import type { Step } from "@/lib/content";
import { FLOAT_FILM } from "@/lib/film";

import { ScrollFilm } from "./ScrollFilm";

/**
 * Hikoya qismining balandligi (hero'dan keyin) — film shu masofada o'ynaydi. Matnlar joyi
 * (`.film-chapter`) ScrollFilm o'lchagan haqiqiy scroll oralig'idan hisoblanadi.
 */
const STORY_SVH = 600;

export interface StoneFilmProps {
  hero: ReactNode;
  eyebrow: string;
  title: string;
  subtitle: string;
  /** Film bo'laklariga mos bosqichlar (tartib bilan): kon, kesish, ishlov, yotqizish, obyekt. */
  stages: Step[];
  stageLabel: string;
  /** Oxirgi bosqich ("Obyekt") ostidagi tugmalar: "Mening uyim" / "Mening mebelim" */
  finale?: ReactNode;
}

export function StoneFilm({
  hero,
  eyebrow,
  title,
  subtitle,
  stages,
  stageLabel,
  finale,
}: StoneFilmProps) {
  const count = String(stages.length).padStart(2, "0");
  return (
    <ScrollFilm
      clips={FLOAT_FILM.clips}
      widths={FLOAT_FILM.widths}
      poster={FLOAT_FILM.poster}
      priority
      timeline={FLOAT_FILM.timeline}
      // Tosh o'ng ustunda — chapdagi hero matni bilan ustma-ust tushmaydi
      stage={{ background: FLOAT_FILM.background, shiftX: 0.24, scale: 0.8 }}
      // Keyingi bo'lim (mahsulotlar) krem fonda — film oxiri unga eriydi
      fadeTo="var(--color-cream)"
    >
      {hero}
      <section
        id="story"
        aria-labelledby="story-title"
        className="relative z-30 text-white"
        style={{ height: `${STORY_SVH}svh` }}
        data-film-track
        data-configurator-hide
      >
        <header
          style={{ "--p": FLOAT_FILM.intro } as CSSProperties}
          className="film-chapter inset-x-0 mx-auto max-w-6xl px-4 sm:px-6"
        >
          <p className="eyebrow text-accent-light">{eyebrow}</p>
          <h2 id="story-title" data-lines className="section-title max-w-md lg:max-w-lg">
            {title}
          </h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/75">{subtitle}</p>
        </header>
        <ol>
          {stages.map((stage, i) => (
            <li
              key={stage.title}
              // Matn film ulushi `--p` da ekranda turadi (`.film-chapter`)
              style={
                { "--p": FLOAT_FILM.chapters[i] ?? (i + 1) / (stages.length + 1) } as CSSProperties
              }
              className="film-chapter inset-x-0 mx-auto max-w-6xl px-4 sm:px-6"
            >
              <div className="max-w-md">
                <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.24em] text-accent-light">
                  <span className="font-display text-2xl tracking-normal text-white/90">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="h-px w-10 bg-accent-light/60" />
                  {stageLabel} {String(i + 1).padStart(2, "0")} / {count}
                </p>
                <h3 data-lines className="display mt-4 text-5xl text-white sm:text-7xl">
                  {stage.title}
                </h3>
                <p className="mt-5 text-base leading-relaxed text-white/75 sm:text-lg">
                  {stage.text}
                </p>
              </div>
              {finale && i === stages.length - 1 ? (
                <div className="mt-8 grid max-w-xl gap-3 sm:grid-cols-2">{finale}</div>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </ScrollFilm>
  );
}

/**
 * Film oxiridagi tugma-karta: sarlavha (tugma) va ostida nima qilishi haqida bir qator.
 * Ichki sahifa — `Link`, shu sahifadagi bo'lim (`#...`) — oddiy havola.
 */
export function FilmAction({
  href,
  title,
  text,
  primary = false,
}: {
  href: string;
  title: string;
  text: string;
  primary?: boolean;
}) {
  const className = `group grid gap-1.5 rounded-2xl p-4 ring-1 backdrop-blur-sm transition sm:p-5 ${
    primary
      ? "bg-accent-dark/90 ring-accent-light/40 hover:bg-accent-dark"
      : "bg-white/10 ring-white/20 hover:bg-white/15"
  }`;
  const body = (
    <>
      <span className="flex items-center justify-between gap-3 font-display text-xl font-semibold tracking-tight text-white">
        {title}
        <span aria-hidden className="transition group-hover:translate-x-1">
          →
        </span>
      </span>
      <span className="text-sm leading-snug text-white/80">{text}</span>
    </>
  );
  return href.startsWith("#") ? (
    <a href={href} className={className}>
      {body}
    </a>
  ) : (
    <Link href={href} className={className}>
      {body}
    </Link>
  );
}
