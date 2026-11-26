import { notFound } from "next/navigation";

/**
 * Noma'lum manzillar (`/uz/yoq-sahifa`, `/de/x` → proxy → `/uz/de/x`): bu "hammasini tutuvchi"
 * yo'l bo'lmasa Next sayt qobig'isiz, inglizcha standart 404 ni ko'rsatadi. Shu orqali 404
 * `[lang]/layout` ichida (`<html lang>` to'g'ri) va tashrifchi tilida chiqadi (`not-found.tsx`).
 */
export const dynamicParams = true;

export default function UnknownPage(): never {
  notFound();
}
