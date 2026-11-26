/* Xodimlar ilovasi (Mini App) qobig'ini keshlaydi: internet yo'q paytda ham ilova ochiladi va
 * dala tashrifi navbatga yoziladi (7.10). API javoblari va shaxsiy ma'lumot KESHLANMAYDI —
 * faqat statik fayllar (HTML, JS, CSS, shrift) va Telegram WebApp SDK skripti.
 *
 * Eslatma: Telegram iOS (WKWebView) service worker'ni qo'llamaydi — u yerda bu fayl ro'yxatdan
 * o'tmaydi va ilova avvalgidek ishlaydi (ochiq turganda uzilishga chidaydi, sovuq ochilish — yo'q).
 */
const SHELL = "tma-shell-v1";
const SDK_HOST = "telegram.org";

function sameOrigin(url) {
  return url.origin === self.location.origin;
}

/** Keshlash mumkinmi: o'z statik fayllarimiz (API emas) yoki Telegram SDK skripti. */
function cacheable(url) {
  if (sameOrigin(url)) return !url.pathname.includes("/api/");
  return url.hostname === SDK_HOST && url.pathname.startsWith("/js/");
}

function storable(response) {
  return response.ok || response.type === "opaque";
}

// Statik fayllar so'rov sarlavhasiga bog'liq emas. Server `Vary: Origin` yuborsa, sahifaning
// skript/uslub so'rovi keshdagi nusxaga mos kelmay qoladi — shuning uchun Vary hisobga olinmaydi.
const MATCH = { ignoreVary: true };

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("tma-shell-") && name !== SHELL)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

// Sahifa birinchi ochilganda yuklangan fayllar ro'yxatini yuboradi (worker hali nazorat
// qilmagan paytda yuklanganlari ham keshga tushsin).
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "precache" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await Promise.all(
        data.urls.map(async (raw) => {
          try {
            const url = new URL(raw, self.location.href);
            url.hash = "";
            if (!cacheable(url) || (await cache.match(url.href, MATCH))) return;
            const response = await fetch(url.href, sameOrigin(url) ? {} : { mode: "no-cors" });
            if (storable(response)) await cache.put(url.href, response);
          } catch {
            // Bitta fayl yuklanmasa qolganlari keshlanaveradi
          }
        }),
      );
    })(),
  );
});

async function cacheFirst(request) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(request, MATCH);
  if (hit) return hit;
  const response = await fetch(request);
  if (storable(response)) await cache.put(request, response.clone());
  return response;
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const response = await fetch(request);
    if (storable(response)) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit =
      (await cache.match(request, MATCH)) ||
      // Sahifaning o'zi: so'rov qatori farq qilsa ham saqlangan nusxa ochiladi
      (request.mode === "navigate"
        ? await cache.match(request, { ignoreSearch: true, ignoreVary: true })
        : null);
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!cacheable(url)) return;
  // Nomi xeshli fayllar o'zgarmaydi — keshdan; qolgani avval tarmoqdan (yangi versiya kechikmasin)
  if (sameOrigin(url) && url.pathname.includes("/assets/")) {
    event.respondWith(cacheFirst(request));
    return;
  }
  event.respondWith(networkFirst(request));
});
