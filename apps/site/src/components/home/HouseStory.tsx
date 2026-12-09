/**
 * "Poydevordan uygacha": monolit modulli uy ko'z oldida quriladi — bitta uzluksiz AI film,
 * sahifa fonida suzuvchi yer bo'lagi ustida, texnika va ustalar bilan: beton mikser poydevor
 * quyadi → kran armatura tushiradi → beton nasosi qolipga quyadi → kran qolipni yechadi → kechki
 * chiroqlar, oila uyga kiradi. Texnika ustida yorliqlar ("Beton nasosi — ..."), oxirgi bobda
 * chat-dialogni ochadigan tugma (`HousePlanner`). Bosh sahifadagi tosh filmi bilan bir xil
 * dvigatel (ScrollFilm "sahna" rejimi); oxirida uy turlari kartalariga (krem) eriydi.
 */

import type { CSSProperties } from "react";

import type { Step } from "@/lib/content";
import { HOUSE_FILM, type FilmMarkerLabel } from "@/lib/film";

import { ScrollFilm } from "./ScrollFilm";

/** Film o'ynaydigan masofa: 6 bosqich + kirish sarlavhasi. */
const STORY_SVH = 640;

export interface HouseStoryProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  stages: Step[];
  stageLabel: string;
  /** Film (tayyor uy) tavsifi — ekran o'quvchilar uchun. */
  photoAlt: string;
  /** Oxirgi bosqichdagi tugma (tayyor uy ko'ringan lahza) — chat-dialogni ochadi. */
  cta?: { href: string; label: string };
  /** Texnika yorliqlari matni (`HOUSE_FILM.markers` kalitlari bo'yicha). */
  markers?: Record<string, { title: string; text: string }>;
}

export function HouseStory({
  eyebrow,
  title,
  subtitle,
  stages,
  stageLabel,
  photoAlt,
  cta,
  markers,
}: HouseStoryProps) {
  const count = String(stages.length).padStart(2, "0");
  const labels: FilmMarkerLabel[] = markers
    ? HOUSE_FILM.markers.flatMap((m) => {
        const text = markers[m.key];
        return text ? [{ ...m, ...text }] : [];
      })
    : [];
  return (
    <ScrollFilm
      clips={HOUSE_FILM.clips}
      widths={HOUSE_FILM.widths}
      poster={HOUSE_FILM.poster}
      timeline={HOUSE_FILM.timeline}
      stage={{ background: HOUSE_FILM.background, shiftX: 0.17, scale: 0.7, focusW: 0.86 }}
      fadeTo="var(--color-cream)"
      markers={labels}
      push={HOUSE_FILM.push}
    >
      <div
        className="relative z-30 text-white"
        style={{ height: `${STORY_SVH}svh` }}
        data-film-track
        data-configurator-hide
      >
        <header
          style={{ "--p": HOUSE_FILM.intro } as CSSProperties}
          className="film-chapter inset-x-0 mx-auto max-w-6xl px-4 sm:px-6"
        >
          <p className="eyebrow text-accent-light">{eyebrow}</p>
          <h2 id="houses-title" data-lines className="section-title max-w-md lg:max-w-lg">
            {title}
          </h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-white/75">{subtitle}</p>
          <p className="sr-only">{photoAlt}</p>
        </header>
        <ol>
          {stages.map((stage, i) => (
            <li
              key={stage.title}
              style={
                { "--p": HOUSE_FILM.chapters[i] ?? (i + 1) / (stages.length + 1) } as CSSProperties
              }
              className="film-chapter inset-x-0 mx-auto max-w-6xl px-4 sm:px-6"
              data-house-end={i === stages.length - 1 ? "" : undefined}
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
                {cta && i === stages.length - 1 ? (
                  <a href={cta.href} className="btn-primary mt-7" data-house-chat="">
                    {cta.label} →
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </ScrollFilm>
  );
}
