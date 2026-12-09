import Image from "next/image";

import { mediaUrl } from "@/lib/config";

/** next/image (AVIF/WebP) faqat ruxsat etilgan hostlar uchun; boshqasi — oddiy lazy <img>. */
export function optimizable(src: string): boolean {
  try {
    const host = new URL(src).host;
    const allowed = [mediaUrl, ...(process.env.SITE_IMAGE_HOSTS ?? "").split(",")]
      .map((value) => value.trim())
      .filter(Boolean)
      .map((value) => {
        try {
          return new URL(value.includes("://") ? value : `https://${value}`).host;
        } catch {
          return "";
        }
      });
    return allowed.includes(host);
  } catch {
    return false;
  }
}

/**
 * Next rasm optimizatori orqali kichik nusxa (`/_next/image`, WebP/AVIF): logotip va favicon uchun
 * — panelda katta (MB) fayl yuklansa ham sahifaga bir necha KB ketadi. `width` Next'ning
 * standart o'lchamlaridan bo'lishi kerak (16, 32, 48, 64, 96, 128, 256, 384...).
 */
export function optimizedSrc(src: string, width: number): string {
  if (!optimizable(src)) return src;
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

export function SmartImage({
  src,
  alt,
  sizes,
  priority = false,
  className = "",
  fit = "cover",
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
  /** `contain` — logotip kabi kesilmasligi kerak bo'lgan rasm */
  fit?: "cover" | "contain";
}) {
  const fitClass = fit === "contain" ? "object-contain" : "object-cover";
  if (optimizable(src)) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className={`${fitClass} ${className}`}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      className={`absolute inset-0 size-full ${fitClass} ${className}`}
    />
  );
}
