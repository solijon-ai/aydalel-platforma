import type { NextConfig } from "next";

/** Rasm manbalari: NEXT_PUBLIC_MEDIA_URL (S3/MinIO) va SITE_IMAGE_HOSTS (vergul bilan). */
function remotePatterns(): NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> {
  const sources = [
    process.env.NEXT_PUBLIC_MEDIA_URL,
    ...(process.env.SITE_IMAGE_HOSTS ?? "").split(","),
  ];
  const patterns: NonNullable<NonNullable<NextConfig["images"]>["remotePatterns"]> = [];
  for (const source of sources) {
    const value = source?.trim();
    if (!value) continue;
    try {
      const url = new URL(value.includes("://") ? value : `https://${value}`);
      patterns.push({
        protocol: url.protocol === "http:" ? "http" : "https",
        hostname: url.hostname,
        ...(url.port ? { port: url.port } : {}),
        pathname: "/**",
      });
    } catch {
      // noto'g'ri qiymat e'tiborsiz qoldiriladi
    }
  }
  return patterns;
}

const isProduction = process.env.NODE_ENV === "production";
const siteIsHttps = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith("https://");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  ...(siteIsHttps
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  // Docker obrazi uchun: .next/standalone (infra/docker/next.Dockerfile)
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: remotePatterns(),
    // Lokal MinIO (127.0.0.1) faqat ishlab chiqishda
    dangerouslyAllowLocalIP: !isProduction,
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Film kadrlari, teksturalar, videolar (`public/media`): nomi xeshsiz, lekin deyarli
      // o'zgarmaydi. Avval `max-age=0` edi — har tashrifda (deploy'dan keyin esa to'liq) 300+
      // kadr serverdan qayta so'ralardi va film scroll'da qotardi. 30 kun kesh + fonda yangilash.
      {
        source: "/media/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=2592000, stale-while-revalidate=604800",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
