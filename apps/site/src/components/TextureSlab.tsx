import {
  GRANITE_TEXTURES,
  PAVING_TEXTURES,
  type StoneSurface,
  type SurfaceKind,
} from "@/lib/stone";

/** Namuna yuzasi uchun kichik (lazy) tekstura; neytral — ko'k granit, rangi `filter` bilan so'ndiriladi. */
const THUMB: Record<SurfaceKind, string> = {
  ks: GRANITE_TEXTURES.ks.thumb,
  bd: GRANITE_TEXTURES.bd.thumb,
  paving: PAVING_TEXTURES.thumb,
  plain: GRANITE_TEXTURES.ks.thumb,
};

/** Plita qirrasining (qalinlik) rangi. */
export const SLAB_EDGE: Record<SurfaceKind, string> = {
  ks: "#3b4550",
  bd: "#0f1113",
  paving: "#46433d",
  plain: "#62656a",
};

/**
 * Haqiqiy tekstura bilan tosh yuzasi (WebGL'siz): rasm + yorug'lik qatlamlari. Sayqallangan —
 * yaltiroq chiziq (ota elementda `group` bo'lsa, hover'da sirpanadi), xira — yumshoq diffuz nur.
 */
export function TextureSlab({
  surface,
  alt = "",
  className = "",
}: {
  surface: StoneSurface;
  alt?: string;
  className?: string;
}) {
  return (
    <div className={`overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={THUMB[surface.kind]}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={`absolute inset-0 size-full object-cover ${surface.kind === "paving" ? "scale-[1.7]" : ""}`}
        style={surface.filter ? { filter: surface.filter } : undefined}
      />
      <span aria-hidden className={surface.gloss ? "slab-gloss" : "slab-matte"} />
    </div>
  );
}
