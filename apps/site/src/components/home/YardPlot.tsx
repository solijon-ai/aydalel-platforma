/**
 * Hovli chizmasi (SVG): maydon tanlangan rangdagi plitkalar bilan qatorma-qator to'ladi, so'ng
 * chetidan bordyur chiziladi (CSS animatsiya — `.yard-row`, `.yard-curb`; "harakatni
 * kamaytirish"da darhol tayyor holat). Chizma — ko'rinish uchun: qatorlar soni ekranga moslangan,
 * haqiqiy dona soni natijada yoziladi. `key` o'zgarsa animatsiya qaytadan o'ynaydi.
 */

function shade(hex: string, amount: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (s: number) => {
    const c = (n >> s) & 255;
    const v = amount < 0 ? c * (1 + amount) : c + (255 - c) * amount;
    return Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

export function YardPlot({
  width,
  height,
  color,
  ratio,
  curb,
  label,
}: {
  /** Hovli tomonlari (m) — faqat nisbat uchun. */
  width: number;
  height: number;
  color: string;
  /** Plitka uzunligi / eni. */
  ratio: number;
  curb: boolean;
  label: string;
}) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#b9b2a7";
  const aspect = Math.min(Math.max(width / Math.max(height, 0.01), 0.4), 2.5);
  const W = 600;
  const H = Math.round(W / aspect);
  const pad = curb ? 14 : 4;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;
  // Ekranda 8…16 qator; plitka nisbati saqlanadi
  const rows = Math.min(16, Math.max(8, Math.round(innerH / 34)));
  const rowH = innerH / rows;
  const brickW = rowH * Math.min(Math.max(ratio, 1), 4);
  const cols = Math.ceil(innerW / brickW) + 2;
  const gap = Math.max(1.5, rowH * 0.08);
  const tones = [safe, shade(safe, 0.1), shade(safe, -0.1), safe, shade(safe, 0.05)];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="block h-auto w-full overflow-visible"
      style={{ ["--rows" as string]: rows }}
    >
      <defs>
        <clipPath id="yard-clip">
          <rect x={pad} y={pad} width={innerW} height={innerH} rx={4} />
        </clipPath>
      </defs>
      {/* Tuproq / qum to'shama */}
      <rect x={pad} y={pad} width={innerW} height={innerH} rx={4} fill="#cbbfa9" opacity={0.45} />
      <g clipPath="url(#yard-clip)">
        {Array.from({ length: rows }, (_, row) => (
          <g key={row} className="yard-row" style={{ ["--row" as string]: row }}>
            {Array.from({ length: cols }, (_, col) => {
              const x = pad + col * brickW - (row % 2 ? brickW / 2 : 0);
              return (
                <rect
                  key={col}
                  x={x + gap / 2}
                  y={pad + row * rowH + gap / 2}
                  width={brickW - gap}
                  height={rowH - gap}
                  rx={Math.min(3, rowH * 0.12)}
                  fill={tones[(row * 7 + col * 3) % tones.length]}
                />
              );
            })}
          </g>
        ))}
      </g>
      {curb ? (
        <rect
          className="yard-curb"
          x={pad / 2}
          y={pad / 2}
          width={W - pad}
          height={H - pad}
          rx={6}
          pathLength={1}
          fill="none"
          stroke="#8f8a82"
          strokeWidth={pad}
          strokeLinejoin="round"
        />
      ) : null}
    </svg>
  );
}
