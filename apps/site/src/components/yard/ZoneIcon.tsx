import type { ZoneKind } from "@/lib/yard";

/**
 * Zona belgisi (faqat bezak, `aria-hidden`). Tanish kodlar uchun o'z rasmi; shablonda yangi zona
 * qo'shilsa — turi (maydon / uzunlik / pog'ona) bo'yicha umumiy belgi.
 */
const PATHS: Record<string, string> = {
  // yo'lak: ikki chiziq va plitkalar
  path: "M8 3 4 21M16 3l4 18M7.2 8h9.6M6.3 13h11.4M5.4 18h13.2",
  // mashina joyi: avtomobil siluyeti
  parking: "M5 17h14M6 17v2M18 17v2M4 13l2-6h12l2 6v4H4zM8 14h.01M16 14h.01",
  // terrasa: kvadrat plitkalar to'ri
  terrace: "M3 4h18v16H3zM3 9.3h18M3 14.6h18M9 4v16M15 4v16",
  // zinapoya
  stairs: "M3 20h5v-4h4v-4h4V8h5",
  // fasad: uy devori
  facade: "M4 21V10l8-6 8 6v11zM9 21v-6h6v6M4 14h16",
  // bordyur: chekka chiziq
  border: "M3 15h18v4H3zM3 15l3-3h12l3 3",
  // pol: diagonal plitkalar
  floor: "M3 12l9-8 9 8-9 8zM7.5 8l9 8M16.5 8l-9 8",
};

const BY_KIND: Record<ZoneKind, string> = {
  area: PATHS.terrace ?? "",
  length: PATHS.border ?? "",
  steps: PATHS.stairs ?? "",
};

export function ZoneIcon({ code, kind }: { code: string; kind: ZoneKind }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-11 shrink-0 place-items-center rounded-xl bg-stone-paper text-accent-dark"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={PATHS[code] ?? BY_KIND[kind]} />
      </svg>
    </span>
  );
}
