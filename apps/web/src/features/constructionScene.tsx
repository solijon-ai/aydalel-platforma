"use client";

import * as React from "react";

/**
 * Kirish sahifasi foni: qurilish manzarasi.
 * 1) `public/media/login-bg.mp4` bo'lsa — video (ovozsiz, takrorlanadi, telefonda o'chiq);
 * 2) bo'lmasa `public/media/login-bg.jpg`;
 * 3) ikkalasi ham bo'lmasa — shu yerdagi SVG manzara (kranlar, karkas, harakatlanuvchi ilgak).
 * O'z videongizni (masalan, kon/zavod) shu nomlar bilan `apps/web/public/media/` ga qo'ying.
 */
const VIDEO = "/media/login-bg.mp4";
const IMAGE = "/media/login-bg.jpg";

/** Fayl haqiqatan bormi va kerakli turdami (404 sahifasi HTML bo'lib qaytadi). */
async function exists(url: string, kind: "video" | "image"): Promise<boolean> {
  try {
    const r = await fetch(url, { method: "HEAD", cache: "no-store" });
    return r.ok && (r.headers.get("content-type") ?? "").startsWith(`${kind}/`);
  } catch {
    return false;
  }
}

export function ConstructionBackdrop() {
  // Avval SVG (darhol ko'rinadi), keyin fayl topilsa — video yoki rasm
  const [mode, setMode] = React.useState<"video" | "image" | "svg">("svg");
  React.useEffect(() => {
    let alive = true;
    void (async () => {
      if (await exists(VIDEO, "video")) {
        if (alive) setMode("video");
      } else if (await exists(IMAGE, "image")) {
        if (alive) setMode("image");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div aria-hidden className="absolute inset-0">
      {mode === "video" ? (
        <video
          className="size-full object-cover motion-reduce:hidden"
          src={VIDEO}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setMode("svg")}
        />
      ) : null}
      {mode === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- ixtiyoriy fon, optimizatsiya shart emas
        <img src={IMAGE} alt="" className="size-full object-cover" onError={() => setMode("svg")} />
      ) : null}
      {mode === "svg" ? <ConstructionSvg /> : null}
      {/* O'qilishi uchun: pastdan va chapdan qorong'ilashuv */}
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--color-ink-deep)] via-[var(--color-ink)]/55 to-[var(--color-ink)]/20" />
    </div>
  );
}

/** Kechqurun qurilish maydoni: osmon, shahar silueti, ikkita minorali kran, karkas, chiroqlar. */
function ConstructionSvg() {
  return (
    <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice" className="size-full">
      <defs>
        <linearGradient id="cs-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="oklch(0.2 0.03 270)" />
          <stop offset="60%" stopColor="oklch(0.3 0.04 272)" />
          <stop offset="100%" stopColor="oklch(0.42 0.04 60)" />
        </linearGradient>
        <linearGradient id="cs-haze" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="oklch(0.75 0.06 70)" stopOpacity="0" />
          <stop offset="100%" stopColor="oklch(0.75 0.06 70)" stopOpacity="0.35" />
        </linearGradient>
        <pattern id="cs-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M24 0H0V24" fill="none" stroke="oklch(0.85 0.02 270)" strokeOpacity="0.07" />
        </pattern>
      </defs>

      <rect width="800" height="900" fill="url(#cs-sky)" />
      <rect width="800" height="900" fill="url(#cs-grid)" />
      {/* Uzoqdagi shahar */}
      <path
        d="M0 640 V560 h40 v-30 h30 v50 h25 v-80 h45 v80 h20 v-40 h35 v60 h30 v-110 h50 v110 h25 v-55 h40 v75 h30 v-30 h35 v-60 h40 v90 h25 v-45 h45 v65 h30 v-90 h40 v90 h25 v-35 h40 v55 h50 V640 Z"
        fill="oklch(0.26 0.03 270)"
        opacity="0.9"
      />
      <rect y="560" width="800" height="120" fill="url(#cs-haze)" />

      {/* Qurilayotgan bino karkasi */}
      <g stroke="oklch(0.62 0.03 260)" strokeWidth="3" fill="none" opacity="0.9">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <line key={`h${i}`} x1="300" x2="560" y1={760 - i * 55} y2={760 - i * 55} />
        ))}
        {[0, 1, 2, 3, 4].map((i) => (
          <line key={`v${i}`} x1={300 + i * 65} x2={300 + i * 65} y1="760" y2="430" />
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <line
            key={`d${i}`}
            x1="300"
            y1={760 - i * 55}
            x2="365"
            y2={705 - i * 55}
            strokeOpacity="0.5"
          />
        ))}
      </g>
      {/* Derazalarda chiroq */}
      {[
        [318, 690],
        [448, 635],
        [383, 580],
        [513, 690],
        [318, 525],
        [448, 525],
      ].map(([x, y]) => (
        <rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="30"
          height="30"
          fill="oklch(0.85 0.1 80)"
          opacity="0.55"
        >
          <animate
            attributeName="opacity"
            values="0.55;0.25;0.55"
            dur={`${4 + ((x! + y!) % 5)}s`}
            repeatCount="indefinite"
          />
        </rect>
      ))}

      {/* Katta minorali kran */}
      <g stroke="oklch(0.78 0.12 75)" strokeWidth="4" fill="none">
        <path d="M640 900 V250 M672 900 V250 M640 300 L672 340 M672 300 L640 340 M640 400 L672 440 M672 400 L640 440 M640 500 L672 540 M672 500 L640 540 M640 600 L672 640 M672 600 L640 640 M640 700 L672 740 M672 700 L640 740" />
        <path d="M600 250 H800 M330 250 H640 M656 250 L656 205 L330 250 M656 205 L800 250" />
        <rect
          x="690"
          y="252"
          width="60"
          height="26"
          fill="oklch(0.78 0.12 75)"
          stroke="none"
          opacity="0.9"
        />
      </g>
      {/* Arqon va ilgak — sekin chayqaladi */}
      <g>
        <animateTransform
          attributeName="transform"
          type="translate"
          values="0 0; -60 0; 0 0"
          dur="14s"
          repeatCount="indefinite"
        />
        <line x1="430" y1="250" x2="430" y2="420" stroke="oklch(0.85 0.02 270)" strokeWidth="1.5">
          <animate attributeName="y2" values="420;470;420" dur="9s" repeatCount="indefinite" />
        </line>
        <g>
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0; 0 50; 0 0"
            dur="9s"
            repeatCount="indefinite"
          />
          <rect x="405" y="420" width="50" height="22" rx="2" fill="oklch(0.6 0.04 260)" />
          <path d="M430 410 v10" stroke="oklch(0.85 0.02 270)" strokeWidth="2" />
        </g>
      </g>
      {/* Kichik kran */}
      <g stroke="oklch(0.7 0.08 75)" strokeWidth="3" fill="none" opacity="0.75">
        <path d="M120 900 V420 M142 900 V420 M120 470 L142 500 M142 470 L120 500 M120 560 L142 590 M142 560 L120 590 M120 650 L142 680 M142 650 L120 680" />
        <path d="M60 420 H300 M131 420 L131 385 L300 420 M131 385 L60 420" />
      </g>
      {/* Ogohlantiruvchi chiroqlar */}
      {[
        [800, 250],
        [656, 205],
        [131, 385],
      ].map(([x, y]) => (
        <circle key={`l${x}`} cx={x} cy={y} r="4" fill="oklch(0.7 0.2 25)">
          <animate attributeName="opacity" values="1;0.2;1" dur="1.8s" repeatCount="indefinite" />
        </circle>
      ))}
      {/* Yer */}
      <rect y="760" width="800" height="140" fill="oklch(0.2 0.02 268)" />
    </svg>
  );
}
