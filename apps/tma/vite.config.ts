/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Mini App istalgan yo'ldan (masalan /tma/) ochilishi mumkin — nisbiy yo'llar.
  base: "./",
  server: {
    port: 5173,
    strictPort: true,
    // VITE_API_URL=/ bo'lsa so'rovlar shu proksi orqali ketadi (dev'da CORS muammosiz).
    proxy: { "/api": process.env.API_PROXY_TARGET || "http://127.0.0.1:8010" },
  },
  build: {
    target: "es2020",
    sourcemap: false,
    chunkSizeWarningLimit: 400, // minifikatsiyadan keyin; maqsad — gzip JS < 250 KB
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
