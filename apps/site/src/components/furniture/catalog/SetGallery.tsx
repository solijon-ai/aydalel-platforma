"use client";

import { useState } from "react";

import { SmartImage } from "@/components/SmartImage";
import { fill } from "@/lib/furniture";

import { FurniturePlaceholder } from "./FurniturePlaceholder";

/** To'plam rasmlari: katta rasm + kichik rasmlar (tugmalar). Rasm yo'q — siluyet. */
export function SetGallery({
  photos,
  name,
  hint,
  photoLabel,
}: {
  /** To'liq manzillar (`photoUrl` dan o'tgan). */
  photos: string[];
  name: string;
  hint: string;
  /** "{name}: {n}-rasm" */
  photoLabel: string;
}) {
  const [active, setActive] = useState(0);
  const current = photos[active] ?? photos[0];
  return (
    <div className="grid gap-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone-soft ring-1 ring-black/5">
        {current ? (
          <SmartImage
            src={current}
            alt={fill(photoLabel, { name, n: active + 1 })}
            sizes="(min-width: 1024px) 58vw, 100vw"
            priority
          />
        ) : (
          <FurniturePlaceholder hint={hint} label={name} />
        )}
      </div>
      {photos.length > 1 ? (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, i) => (
            <li key={photo} className="shrink-0">
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-pressed={i === active}
                aria-label={fill(photoLabel, { name, n: i + 1 })}
                className={`relative block h-16 w-20 overflow-hidden rounded-lg ring-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${i === active ? "ring-accent" : "ring-transparent opacity-80 hover:opacity-100"}`}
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
