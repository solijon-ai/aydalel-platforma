import Image from "next/image";

import { mediaUrl } from "@/lib/config";

/** next/image (AVIF/WebP) faqat ruxsat etilgan hostlar uchun; boshqasi — oddiy lazy <img>. */
function optimizable(src: string): boolean {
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

export function SmartImage({
  src,
  alt,
  sizes,
  priority = false,
  className = "",
}: {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  if (optimizable(src)) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        priority={priority}
        className={`object-cover ${className}`}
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
      className={`absolute inset-0 size-full object-cover ${className}`}
    />
  );
}
