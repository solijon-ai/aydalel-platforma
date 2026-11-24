// Tashrif rasmlari hozircha qurilmada saqlanadi (yuklash endpointi hali yo'q).
// API'ga `photo_keys` sifatida mahalliy kalitlar ("local/<uuid>.jpg") yuboriladi.

import { uuid } from "../lib/uuid";
import { idbAvailable, PHOTOS_STORE, tx } from "./idb";

const MAX_SIDE = 1280;

/** Arzon telefonlarda xotirani tejash: uzun tomoni 1280 px, JPEG 0.7. */
async function downscale(file: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.7),
    );
    return blob ?? file;
  } catch {
    return file;
  }
}

export async function savePhoto(file: Blob): Promise<string> {
  const key = `local/${uuid()}.jpg`;
  if (!idbAvailable()) return key;
  const blob = await downscale(file);
  await tx(PHOTOS_STORE, "readwrite", (s) => s.put(blob, key));
  return key;
}

export async function loadPhoto(key: string): Promise<Blob | undefined> {
  if (!idbAvailable()) return undefined;
  return tx<Blob | undefined>(PHOTOS_STORE, "readonly", (s) => s.get(key));
}

export async function deletePhoto(key: string): Promise<void> {
  if (!idbAvailable()) return;
  await tx(PHOTOS_STORE, "readwrite", (s) => s.delete(key));
}
