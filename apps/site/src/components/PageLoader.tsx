import { optimizedSrc } from "./SmartImage";

/** Birinchi tashrifdagi yuklanish pardasi (boshqaruvi — `lib/loader.ts`). */
export function PageLoader({ name, logoUrl }: { name: string; logoUrl: string | undefined }) {
  return (
    <div aria-hidden className="page-loader">
      <div className="flex flex-col items-center gap-5">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- optimizator orqali kichik nusxa
          <img
            src={optimizedSrc(logoUrl, 256)}
            alt=""
            width={96}
            height={96}
            className="page-loader-mark size-24 object-contain"
          />
        ) : (
          <span className="page-loader-mark granite size-16 rounded-xl" />
        )}
        <span className="font-display text-xl font-bold tracking-tight text-white">{name}</span>
        <span className="page-loader-bar" />
      </div>
    </div>
  );
}
