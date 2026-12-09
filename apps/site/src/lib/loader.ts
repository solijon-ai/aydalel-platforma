/**
 * Birinchi tashrifdagi yuklanish pardasi (`PageLoader`). `<head>` dagi skript sahifa chizilishidan
 * oldin `html[data-loading]` qo'yadi; sahifa yuklangach (yoki ko'pi bilan `LOADER_MAX_MS`dan
 * keyin) uni olib tashlab `site:loaded` hodisasini chiqaradi — hero animatsiyasi shundan keyin
 * boshlanadi. Sessiyada bir marta: ichki sahifalarga o'tishda parda qayta chiqmaydi.
 * JS o'chiq bo'lsa atribut qo'yilmaydi — parda umuman ko'rinmaydi.
 */

export const LOADER_KEY = "site.loaded";
export const LOADER_EVENT = "site:loaded";
/** Parda kamida shuncha turadi (miltillab o'tib ketmasin) */
const LOADER_MIN_MS = 650;
/** Sekin internetda ham sahifa shundan ortiq yopiq turmaydi */
export const LOADER_MAX_MS = 2600;

export const LOADER_INIT_SCRIPT = `(function(){var d=document.documentElement;try{if(sessionStorage.getItem("${LOADER_KEY}"))return}catch(_){}d.setAttribute("data-loading","");var t=Date.now();function done(){if(!d.hasAttribute("data-loading"))return;d.removeAttribute("data-loading");try{sessionStorage.setItem("${LOADER_KEY}","1")}catch(_){}window.dispatchEvent(new Event("${LOADER_EVENT}"))}function later(){setTimeout(done,Math.max(0,${LOADER_MIN_MS}-(Date.now()-t)))}if(document.readyState==="complete")later();else window.addEventListener("load",later);setTimeout(done,${LOADER_MAX_MS})})();`;

/** Parda hali ochiqmi (hero animatsiyasi kutadi). */
export function loaderActive(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute("data-loading");
}
