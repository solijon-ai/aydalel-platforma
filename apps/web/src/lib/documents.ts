import { requestBlob, requestText } from "@/api/client";

/** Brauzer yangi oynani bloklagan — panel oynasi hujjatga almashtirilmaydi. */
export class PopupBlockedError extends Error {
  constructor() {
    super("popup_blocked");
    this.name = "PopupBlockedError";
  }
}

export interface DocumentWindow {
  /** HTML hujjatni Bearer bilan olib, oldindan ochilgan oynada ko'rsatadi. */
  show(path: string): Promise<void>;
  /** Hujjat kerak bo'lmay qolsa (masalan, yaratish xato bersa) bo'sh oynani yopadi. */
  close(): void;
}

/**
 * Hujjat oynasini **bosish paytida** (await'dan oldin) ochadi — aks holda brauzer uni bloklaydi.
 * Oyna ochilmasa panel sahifasi hech qachon hujjatga almashtirilmaydi: `PopupBlockedError`.
 */
export function openDocumentWindow(): DocumentWindow {
  const win = window.open("", "_blank");
  // Hujjat panel oynasiga (opener) murojaat qila olmasin.
  if (win) win.opener = null;
  return {
    async show(path: string) {
      if (!win) throw new PopupBlockedError();
      try {
        const html = await requestText(path);
        const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
        win.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (err) {
        win.close();
        throw err;
      }
    },
    close() {
      win?.close();
    },
  };
}

export function openHtmlDocument(path: string): Promise<void> {
  return openDocumentWindow().show(path);
}

/** Faylni Bearer bilan olib, brauzerning "saqlash" oqimiga beradi (yangi oyna ochilmaydi). */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const blob = await requestBlob(path);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
