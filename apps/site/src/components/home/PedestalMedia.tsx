"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Arkadagi postament: surat, klip bo'lsa — ustida jonli halqa (plita sekin aylanib suzadi).
 * Klip suratning o'zidan boshlanib, yana unga qaytadi (birinchi = oxirgi kadr), shuning uchun
 * surat → video o'tishi va takrorlanish sezilmaydi. Video faqat ekranda o'ynaydi va faqat
 * yaqinlashganda yuklanadi; "kamroq harakat" sozlamasida — faqat surat.
 */
export function PedestalMedia({
  src,
  clip,
  alt,
  width,
  height,
}: {
  src: string;
  clip?: string;
  alt: string;
  width: number;
  height: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!clip || !video) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          // Manzil birinchi marta shu yerda qo'yiladi (autoPlay boshlaydi); keyingilarida — davom
          setNear(true);
          if (video.currentSrc) void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      },
      { rootMargin: "200px 0px" },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [clip]);

  const media =
    "absolute inset-0 size-full object-cover object-[50%_62%] transition duration-[1400ms] ease-out group-hover:scale-[1.04]";
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className={media}
      />
      {clip ? (
        <video
          ref={videoRef}
          src={near ? clip : undefined}
          aria-hidden
          muted
          loop
          playsInline
          autoPlay
          preload="none"
          onPlaying={() => setPlaying(true)}
          className={`${media} ${playing ? "opacity-100" : "opacity-0"}`}
        />
      ) : null}
    </>
  );
}
