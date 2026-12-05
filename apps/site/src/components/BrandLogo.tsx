import { FALLBACK_LOGO } from "@/lib/siteDefaults";

/**
 * Brend belgisi (sarlavha va footer): kompaniya logotipi API'dan (`site.logo_url`), bo'lmasa —
 * sayt bilan keladigan qizil kub (`public/brand`). Joyi oldindan band (CLS yo'q): balandlik
 * 32 px, eni logotip nisbatiga qarab (API logotipi — 32×64 px quti ichida `object-contain`).
 */
export function BrandLogo({ logoUrl, className = "" }: { logoUrl?: string; className?: string }) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt=""
        width={64}
        height={32}
        decoding="async"
        className={`h-7 w-14 shrink-0 object-contain object-left sm:h-8 sm:w-16 ${className}`}
      />
    );
  }
  const width = Math.round((FALLBACK_LOGO.width / FALLBACK_LOGO.height) * 32);
  return (
    <picture className={`shrink-0 ${className}`}>
      <source srcSet={FALLBACK_LOGO.src} type="image/webp" />
      <img
        src={FALLBACK_LOGO.png}
        alt=""
        width={width}
        height={32}
        decoding="async"
        className="block h-7 w-auto sm:h-8"
      />
    </picture>
  );
}
