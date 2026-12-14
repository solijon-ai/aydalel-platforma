// Profil rasmi telefonda tayyorlanadi: markazdan kvadrat kesiladi va 512 px JPEG qilinadi.
// Kichik fayl tez yuklanadi, kanvasdan o'tgan rasmda EXIF (GPS, qurilma) qolmaydi.

export const AVATAR_SIDE = 512;

/** Kvadrat kesim: rasmning qisqa tomoni bo'yicha, markazdan. */
export function squareCrop(
  width: number,
  height: number,
): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height);
  return { sx: Math.round((width - side) / 2), sy: Math.round((height - side) / 2), side };
}

export async function prepareAvatar(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const { sx, sy, side } = squareCrop(bitmap.width, bitmap.height);
    const out = Math.min(AVATAR_SIDE, side);
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out, out);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob) throw new Error("encode");
    return blob;
  } finally {
    bitmap.close();
  }
}
