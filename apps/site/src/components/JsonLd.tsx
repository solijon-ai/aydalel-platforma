import { jsonLd } from "@/lib/seo";

export function JsonLd({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      // JSON ichidagi `<` qochirilgan (lib/seo.ts: jsonLd)
      dangerouslySetInnerHTML={{ __html: jsonLd(data) }}
    />
  );
}
