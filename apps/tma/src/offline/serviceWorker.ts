// Ilova qobig'ini keshlaydigan service worker'ni ro'yxatdan o'tkazadi (`public/sw.js`).
// Faqat yig'ilgan versiyada (dev'da Vite HMR bilan to'qnashmasin) va brauzer qo'llasa.
// Telegram iOS (WKWebView) qo'llamaydi — u yerda hech narsa qilinmaydi.

/** Sahifa yuklagan fayllar manzillari (worker ularni keshga qo'shadi). */
export function loadedResourceUrls(
  pageUrl: string,
  entries: readonly { name: string }[],
): string[] {
  const page = pageUrl.split("#")[0] ?? pageUrl;
  const urls = new Set<string>([page]);
  for (const entry of entries) {
    if (/^https?:/.test(entry.name)) urls.add(entry.name.split("#")[0] ?? entry.name);
  }
  return [...urls];
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void (async () => {
      try {
        await navigator.serviceWorker.register("./sw.js");
        const ready = await navigator.serviceWorker.ready;
        ready.active?.postMessage({
          type: "precache",
          urls: loadedResourceUrls(window.location.href, performance.getEntriesByType("resource")),
        });
      } catch {
        // Ro'yxatdan o'tmasa ilova odatdagidek ishlaydi (faqat oflayn sovuq ochilish bo'lmaydi)
      }
    })();
  });
}
