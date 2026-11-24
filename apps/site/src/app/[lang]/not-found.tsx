import Link from "next/link";

import { getDictionary } from "@/lib/i18n";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";

export default function NotFound() {
  const dict = getDictionary(DEFAULT_LOCALE);
  return (
    <div className="section text-center">
      <h1 className="section-title">404 — {dict.product.notFound}</h1>
      <Link href={`/${DEFAULT_LOCALE}`} className="btn-primary mt-6">
        {dict.common.home}
      </Link>
    </div>
  );
}
