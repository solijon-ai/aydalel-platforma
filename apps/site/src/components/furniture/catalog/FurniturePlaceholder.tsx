import { silhouetteFor, type Silhouette } from "@/lib/furnitureCatalog";

/**
 * Rasm hali yuklanmagan karta uchun "tugallangan" ko'rinish: tosh rangidagi fon, yengil to'r va
 * chiziqli mebel siluyeti (SVG, server komponent, holatsiz). Siluyet kod/nomdan taxmin qilinadi —
 * faqat bezak, ma'lumot emas.
 */
export function FurniturePlaceholder({
  hint,
  label,
  className = "",
}: {
  hint: string;
  label: string;
  className?: string;
}) {
  const kind = silhouetteFor(hint);
  return (
    <svg
      viewBox="0 0 320 240"
      role="img"
      aria-label={label}
      preserveAspectRatio="xMidYMid slice"
      className={`absolute inset-0 size-full bg-stone-soft ${className}`}
    >
      <defs>
        <pattern id="fp-grid" width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0H0V16" className="fill-none stroke-stone-mid/15" strokeWidth="1" />
        </pattern>
        <linearGradient id="fp-floor" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <rect width="320" height="240" fill="url(#fp-grid)" />
      <rect y="170" width="320" height="70" fill="url(#fp-floor)" className="text-kok-deep" />
      <line x1="0" x2="320" y1="190" y2="190" className="stroke-stone-mid/30" />
      <g
        className="fill-surface/70 stroke-kok-deep"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <Shape kind={kind} />
      </g>
    </svg>
  );
}

function Shape({ kind }: { kind: Silhouette }) {
  switch (kind) {
    case "bed":
      return (
        <>
          <rect x="70" y="92" width="22" height="98" rx="4" />
          <rect x="88" y="138" width="170" height="34" rx="6" />
          <rect x="96" y="124" width="54" height="16" rx="7" className="fill-kok/30" />
          <rect x="150" y="128" width="104" height="12" rx="5" className="fill-kok/20" />
          <line x1="96" x2="96" y1="172" y2="190" />
          <line x1="250" x2="250" y1="172" y2="190" />
        </>
      );
    case "wardrobe":
      return (
        <>
          <rect x="108" y="40" width="104" height="146" rx="4" />
          <line x1="142" x2="142" y1="40" y2="186" />
          <line x1="178" x2="178" y1="40" y2="186" />
          <rect x="146" y="46" width="28" height="134" className="fill-kok/20" />
          <line x1="136" x2="136" y1="104" y2="122" />
          <line x1="184" x2="184" y1="104" y2="122" />
        </>
      );
    case "dresser":
      return (
        <>
          <rect x="124" y="34" width="72" height="62" rx="30" className="fill-kok/15" />
          <rect x="100" y="104" width="120" height="78" rx="4" />
          <line x1="100" x2="220" y1="130" y2="130" />
          <line x1="100" x2="220" y1="156" y2="156" />
          <line x1="152" x2="168" y1="117" y2="117" />
          <line x1="152" x2="168" y1="143" y2="143" />
          <line x1="152" x2="168" y1="169" y2="169" />
          <line x1="108" x2="108" y1="182" y2="190" />
          <line x1="212" x2="212" y1="182" y2="190" />
        </>
      );
    case "desk":
      return (
        <>
          <rect x="128" y="58" width="80" height="26" rx="2" className="fill-kok/15" />
          <rect x="76" y="118" width="168" height="10" rx="2" />
          <rect x="196" y="128" width="44" height="62" rx="2" />
          <line x1="196" x2="240" y1="150" y2="150" />
          <line x1="84" x2="84" y1="128" y2="190" />
          <line x1="212" x2="224" y1="139" y2="139" />
          <line x1="212" x2="224" y1="166" y2="166" />
        </>
      );
    case "sofa":
      return (
        <>
          <rect x="82" y="104" width="156" height="52" rx="14" className="fill-kok/20" />
          <rect x="70" y="128" width="28" height="50" rx="10" />
          <rect x="222" y="128" width="28" height="50" rx="10" />
          <rect x="96" y="140" width="128" height="30" rx="8" />
          <line x1="160" x2="160" y1="140" y2="170" />
          <line x1="86" x2="86" y1="178" y2="190" />
          <line x1="234" x2="234" y1="178" y2="190" />
        </>
      );
    case "kitchen":
      return (
        <>
          <rect x="70" y="44" width="180" height="46" rx="3" />
          <line x1="130" x2="130" y1="44" y2="90" />
          <line x1="190" x2="190" y1="44" y2="90" />
          <rect x="66" y="124" width="188" height="8" rx="2" className="fill-kok/30" />
          <rect x="70" y="132" width="180" height="56" rx="3" />
          <line x1="130" x2="130" y1="132" y2="188" />
          <line x1="190" x2="190" y1="132" y2="188" />
        </>
      );
    default:
      return (
        <>
          <rect x="60" y="70" width="70" height="116" rx="4" />
          <line x1="95" x2="95" y1="70" y2="186" />
          <rect x="144" y="134" width="120" height="30" rx="6" className="fill-kok/20" />
          <rect x="140" y="112" width="18" height="60" rx="4" />
          <line x1="150" x2="150" y1="164" y2="190" />
          <line x1="258" x2="258" y1="164" y2="190" />
        </>
      );
  }
}
