/**
 * Terish sxemasi (SVG, surat emas): tanlangan rang va plitka nisbatida "yugurma bog'lam" qatorlari.
 * Mahsulot surati bo'lmaganda rang/o'lcham tanlovini ko'rsatadi; rangi — namuna rangi
 * (`lib/siteDefaults.ts`, faqat ko'rinish uchun). Server komponent (holatsiz).
 */

function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const c = (n >> shift) & 255;
    const v = amount < 0 ? c * (1 + amount) : c + (255 - c) * amount;
    return Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(16)}${channel(8)}${channel(0)}`;
}

export function PaverPattern({
  color,
  ratio = 2,
  label,
  className = "",
}: {
  color: string;
  /** Plitka uzunligi / eni (200×100 → 2; 300×300 → 1). */
  ratio?: number;
  label?: string;
  className?: string;
}) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#b9b2a7";
  const r = Math.min(Math.max(ratio, 1), 4);
  const h = 20;
  const w = h * r;
  const gap = 2.4;
  const cols = Math.ceil(120 / w) + 2;
  const rows = 6;
  const light = shade(safe, 0.12);
  const dark = shade(safe, -0.14);
  return (
    <svg
      viewBox={`0 0 120 ${rows * h}`}
      preserveAspectRatio="xMidYMid slice"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    >
      <rect width="120" height={rows * h} fill={shade(safe, -0.45)} />
      {Array.from({ length: rows }, (_, row) =>
        Array.from({ length: cols }, (_, col) => {
          const x = col * w - (row % 2 ? w / 2 : 0) - w / 2;
          // Bir xil rangli plitkalarda ham tirik ko'rinish: navbat bilan och/to'q tus
          const fill = (row * 3 + col) % 5 === 0 ? dark : (row + col) % 3 === 0 ? light : safe;
          return (
            <rect
              key={`${row}-${col}`}
              x={x + gap / 2}
              y={row * h + gap / 2}
              width={w - gap}
              height={h - gap}
              rx={1.2}
              fill={fill}
            />
          );
        }),
      )}
    </svg>
  );
}
