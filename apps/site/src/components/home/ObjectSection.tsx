"use client";

import Link from "next/link";
import { useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";

import type { Dictionary } from "@/lib/i18n";
import { MY_HOME_ANCHOR as MY_HOME_HASH } from "@/lib/siteDefaults";

import { YardCalculator } from "./YardCalculator";

/**
 * "Obyekt" bo'limi: ikki katta tugma — "Mening uyim" (shu yerda hovli kalkulyatorini ochadi)
 * va "Mening mebelim" (mebel konfiguratori sahifasi). `#my-home` havolasi bosilganda yoki
 * sahifa shu manzil bilan ochilganda kalkulyator o'zi ochiladi.
 */
export function ObjectSection({
  heading,
  labels,
  furnitureHref,
  calculator,
}: {
  heading: ReactNode;
  labels: Dictionary["obyekt"];
  furnitureHref: string;
  /** Bruschatka bo'lmasa `null` — "Mening uyim" tugmasi chiqmaydi. */
  calculator: ComponentProps<typeof YardCalculator> | null;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!calculator) return;
    const openFromLink = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.(`a[href$="#${MY_HOME_HASH}"]`);
      if (link) setOpen(true);
    };
    if (window.location.hash === `#${MY_HOME_HASH}`) {
      // Tashqi havola bilan ochilgan sahifa: kalkulyator ochiq holda ko'rsatiladi
      const frame = requestAnimationFrame(() => setOpen(true));
      document.addEventListener("click", openFromLink);
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener("click", openFromLink);
      };
    }
    document.addEventListener("click", openFromLink);
    return () => document.removeEventListener("click", openFromLink);
  }, [calculator]);

  const card =
    "group relative flex min-h-44 flex-col justify-between gap-6 overflow-hidden rounded-3xl p-6 text-left ring-1 transition duration-500 sm:p-8";
  return (
    <section id="calculator" className="bg-travertine/60" data-configurator-hide>
      <span id={MY_HOME_HASH} aria-hidden className="block" />
      <div className="section">
        {heading}
        <div className="grid gap-5 sm:grid-cols-2">
          {calculator ? (
            <button
              type="button"
              data-reveal
              aria-expanded={open}
              aria-controls={`${id}-home`}
              onClick={() => setOpen((v) => !v)}
              className={`${card} ${
                open
                  ? "bg-ink text-white ring-2 ring-accent"
                  : "bg-surface text-stone-ink ring-black/5 hover:-translate-y-1 hover:shadow-xl"
              }`}
            >
              <HouseGlyph active={open} />
              <span>
                <span className="display block text-4xl sm:text-5xl">{labels.myHome}</span>
                <span className={`mt-2 block text-sm ${open ? "text-white/75" : "text-stone-mid"}`}>
                  {labels.myHomeText}
                </span>
              </span>
              <span
                aria-hidden
                className={`absolute right-6 top-6 grid size-10 place-items-center rounded-full border text-lg transition duration-500 ${
                  open
                    ? "rotate-45 border-white/40"
                    : "border-stone-mid/30 group-hover:border-accent"
                }`}
              >
                +
              </span>
            </button>
          ) : null}
          <Link
            href={furnitureHref}
            data-reveal
            style={{ ["--d" as string]: 1 }}
            className={`${card} bg-surface text-stone-ink ring-black/5 hover:-translate-y-1 hover:shadow-xl`}
          >
            <SofaGlyph />
            <span>
              <span className="display block text-4xl sm:text-5xl">{labels.myFurniture}</span>
              <span className="mt-2 block text-sm text-stone-mid">{labels.myFurnitureText}</span>
            </span>
            <span
              aria-hidden
              className="absolute right-6 top-6 grid size-10 place-items-center rounded-full border border-stone-mid/30 text-lg transition duration-500 group-hover:translate-x-1 group-hover:border-accent"
            >
              →
            </span>
          </Link>
        </div>
        {calculator ? (
          <div id={`${id}-home`} hidden={!open} className="mt-10">
            {open ? <YardCalculator {...calculator} /> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function HouseGlyph({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 64 48" aria-hidden className="h-12 w-16">
      <path
        d="M8 22 32 6l24 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path d="M14 20v16h36V20" fill="none" stroke="currentColor" strokeWidth="2.5" />
      {/* Bruschatka yo'lak */}
      {[0, 1, 2].map((row) => (
        <g key={row} fill={active ? "#d9a06a" : "#b0763a"} opacity={0.85 - row * 0.2}>
          {[0, 1, 2, 3, 4].map((col) => (
            <rect
              key={col}
              x={4 + col * 12 + (row % 2) * 6}
              y={39 + row * 3}
              width={10}
              height={2.2}
              rx={0.6}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

function SofaGlyph() {
  return (
    <svg viewBox="0 0 64 48" aria-hidden className="h-12 w-16">
      <rect
        x="10"
        y="12"
        width="44"
        height="16"
        rx="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <rect
        x="4"
        y="22"
        width="56"
        height="14"
        rx="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <path d="M10 36v6M54 36v6" stroke="#b0763a" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
