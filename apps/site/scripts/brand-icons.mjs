/**
 * Brend belgilarini `public/brand/logo-cube.png` (asl fayl, shaffof PNG) dan yaratadi:
 *   src/app/favicon.ico      — 16, 32, 48 px (ICO ichida PNG)
 *   src/app/icon.png         — 192 px, shaffof (brauzer yorlig'i, Android)
 *   src/app/apple-icon.png   — 180 px, qorong'i fonda (iOS shaffoflikni qora qiladi)
 *   public/brand/logo-512.png — kvadrat, shaffof (Organization JSON-LD `logo`)
 *   public/brand/logo-header.png / .webp — 64 px balandlik (sarlavha va footer, 2x)
 *
 * Ishga tushirish (apps/site ichida): `node scripts/brand-icons.mjs`. `sharp` — Next.js bilan
 * keladigan bog'liqlik (alohida o'rnatilmaydi). Logotip almashsa, qayta ishga tushiring.
 */

import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const sharp = require(require.resolve("sharp", { paths: [require.resolve("next")] }));

const SOURCE = path.join(root, "public/brand/logo-cube.png");
const INK = { r: 18, g: 20, b: 23, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** Kvadrat belgi: logotip markazda, chetidan `pad` ulush bo'sh joy. */
async function square(size, { pad = 0.06, background = CLEAR } = {}) {
  const inner = Math.round(size * (1 - pad * 2));
  const logo = await sharp(SOURCE)
    .resize(inner, inner, { fit: "contain", background: CLEAR })
    .png()
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: logo, gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** PNG rasmlardan ICO (Vista+ formati: har bir o'lcham PNG sifatida saqlanadi). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + images.length * 16;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

async function main() {
  await readFile(SOURCE);
  const favicons = await Promise.all(
    [16, 32, 48].map(async (size) => ({ size, data: await square(size, { pad: 0 }) })),
  );
  await writeFile(path.join(root, "src/app/favicon.ico"), ico(favicons));
  await writeFile(path.join(root, "src/app/icon.png"), await square(192, { pad: 0.04 }));
  await writeFile(
    path.join(root, "src/app/apple-icon.png"),
    await square(180, { pad: 0.12, background: INK }),
  );
  await writeFile(path.join(root, "public/brand/logo-512.png"), await square(512, { pad: 0.04 }));
  const header = sharp(SOURCE).resize({ height: 64 });
  await writeFile(
    path.join(root, "public/brand/logo-header.png"),
    await header.clone().png({ compressionLevel: 9 }).toBuffer(),
  );
  await writeFile(
    path.join(root, "public/brand/logo-header.webp"),
    await header.clone().webp({ quality: 90, alphaQuality: 100 }).toBuffer(),
  );
  const meta = await sharp(path.join(root, "public/brand/logo-header.png")).metadata();
  console.log(`logo-header: ${meta.width}x${meta.height}`);
}

await main();
