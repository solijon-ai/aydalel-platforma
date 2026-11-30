import type { NextConfig } from "next";

/**
 * Panel to'liq mijoz tomonida ishlaydi (kirishdan keyin). API manzili `NEXT_PUBLIC_API_URL`.
 * `NEXT_PUBLIC_API_URL` bo'sh qoldirilsa, so'rovlar shu domen orqali `API_PROXY_TARGET` ga
 * proksilanadi (refresh cookie `SameSite=Strict` bo'lgani uchun bir xil sayt kerak).
 */
const proxyTarget = process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8010";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Docker obrazi uchun: .next/standalone (infra/docker/next.Dockerfile)
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // `next dev` AGENTS.md faylini yaratmasin (loyiha qoidalari CLAUDE.md da).
  agentRules: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${proxyTarget}/api/v1/:path*` }];
  },
};

export default nextConfig;
