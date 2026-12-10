import type { UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * Til bayroqlari — SVG (emoji bayroqlar Windows'da harf bo'lib chiqadi). Doira ichida, markazdan
 * kesiladi. Faqat bezak: yonida doim til nomi yoziladi.
 */
export function Flag({ lang, className }: { lang: UiLang; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block shrink-0 overflow-hidden rounded-full shadow-sm ring-1 ring-black/10",
        className,
      )}
    >
      {lang === "uz" ? (
        <Uzbekistan />
      ) : lang === "ru" ? (
        <Russia />
      ) : lang === "zh" ? (
        <China />
      ) : (
        <UnitedKingdom />
      )}
    </span>
  );
}

function Uzbekistan() {
  // Ko'k / qizil hoshiya / oq / qizil hoshiya / yashil; ko'k qismda oy va yulduzlar
  return (
    <svg viewBox="0 0 30 30" className="size-full">
      <rect width="30" height="10" fill="#0099B5" />
      <rect y="10" width="30" height="10" fill="#FFFFFF" />
      <rect y="20" width="30" height="10" fill="#1EB53A" />
      <rect y="9.4" width="30" height="0.9" fill="#CE1126" />
      <rect y="19.7" width="30" height="0.9" fill="#CE1126" />
      <circle cx="8" cy="5" r="3.2" fill="#FFFFFF" />
      <circle cx="9.2" cy="5" r="2.7" fill="#0099B5" />
      {[
        [13.2, 3.2],
        [15.4, 3.2],
        [17.6, 3.2],
        [14.3, 5.2],
        [16.5, 5.2],
        [18.7, 5.2],
        [15.4, 7.2],
        [17.6, 7.2],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="0.55" fill="#FFFFFF" />
      ))}
    </svg>
  );
}

function Russia() {
  return (
    <svg viewBox="0 0 30 30" className="size-full">
      <rect width="30" height="10" fill="#FFFFFF" />
      <rect y="10" width="30" height="10" fill="#0039A6" />
      <rect y="20" width="30" height="10" fill="#D52B1E" />
    </svg>
  );
}

function UnitedKingdom() {
  return (
    <svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice" className="size-full">
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="2" />
      <path d="M30,0 V30 M0,15 H60" stroke="#FFFFFF" strokeWidth="10" />
      <path d="M30,0 V30 M0,15 H60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}

function China() {
  // Qizil fon, chap yuqorida katta va to'rtta kichik sariq yulduz
  const star =
    "M0,-1 L0.2245,-0.309 L0.9511,-0.309 L0.3633,0.118 L0.5878,0.809 L0,0.382 L-0.5878,0.809 L-0.3633,0.118 L-0.9511,-0.309 L-0.2245,-0.309 Z";
  return (
    <svg viewBox="0 0 30 30" className="size-full">
      <rect width="30" height="30" fill="#EE1C25" />
      <path d={star} fill="#FFFF00" transform="translate(8 9) scale(4.2)" />
      {[
        [14, 4, 20],
        [16.5, 7, 45],
        [16.5, 11, 0],
        [14, 14, 20],
      ].map(([x, y, r]) => (
        <path
          key={`${x}-${y}`}
          d={star}
          fill="#FFFF00"
          transform={`translate(${x} ${y}) rotate(${r}) scale(1.4)`}
        />
      ))}
    </svg>
  );
}
