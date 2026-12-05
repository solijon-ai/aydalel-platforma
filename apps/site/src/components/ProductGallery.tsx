"use client";

import { useState } from "react";

import { format } from "@/lib/i18n";

/**
 * Mahsulot suratlari: katta surat + kichik suratlar (tugma bilan almashtiriladi). Bitta surat
 * bo'lsa — faqat katta surat. Joy oldindan band (4:3) — CLS yo'q.
 */
export function ProductGallery({
  photos,
  name,
  labels,
}: {
  photos: string[];
  name: string;
  labels: { photos: string; photoN: string };
}) {
  const [index, setIndex] = useState(0);
  const current = photos[index] ?? photos[0];
  if (!current) return null;
  return (
    <div className="grid gap-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone-soft">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={current}
          src={current}
          alt={index === 0 ? name : format(labels.photoN, { name, n: index + 1 })}
          loading="eager"
          decoding="async"
          fetchPriority={index === 0 ? "high" : "auto"}
          className="absolute inset-0 size-full animate-[fade-in_0.35s_ease-out] object-cover"
        />
      </div>
      {photos.length > 1 ? (
        <ul aria-label={labels.photos} className="grid grid-cols-5 gap-2">
          {photos.slice(0, 10).map((photo, i) => (
            <li key={photo}>
              <button
                type="button"
                aria-pressed={i === index}
                aria-label={format(labels.photoN, { name, n: i + 1 })}
                onClick={() => setIndex(i)}
                className={`relative block aspect-square w-full overflow-hidden rounded-lg transition ${
                  i === index
                    ? "ring-2 ring-accent ring-offset-2 ring-offset-stone-paper"
                    : "opacity-80 ring-1 ring-black/5 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
