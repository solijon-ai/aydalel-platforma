// Motion videoni MP4'ga render qilish: HTML + GSAP kompozitsiya Chrome'da ochiladi, har kadr
// aniq vaqtga o'tkaziladi (`window.__seek(t)`), suratga olinadi va ffmpeg'ga uzatiladi.
// Video model va kredit kerak emas — hammasi shu kompyuterda.
//
//   node render.mjs [kompozitsiya-nomi]
//   CHROME_PATH, FFMPEG_PATH, FPS — ixtiyoriy muhit o'zgaruvchilari
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const name = process.argv[2] ?? "kondan-obyektgacha";
const fps = Number(process.env.FPS ?? 30);

const chromeCandidates = [
  process.env.CHROME_PATH,
  path.join(os.homedir(), "AppData/Local/Google/Chrome/Application/chrome.exe"),
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
];
const chrome = chromeCandidates.find((p) => p && existsSync(p));
if (!chrome) throw new Error("Chrome topilmadi: CHROME_PATH ni ko'rsating");
const ffmpeg = process.env.FFMPEG_PATH ?? "ffmpeg";

const composition = path.join(here, "compositions", `${name}.html`);
if (!existsSync(composition)) throw new Error(`Kompozitsiya yo'q: ${composition}`);
const outDir = path.join(here, "out");
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `${name}.mp4`);

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: true,
  args: ["--allow-file-access-from-files", "--hide-scrollbars", "--force-color-profile=srgb"],
  defaultViewport: { width: 1080, height: 1920, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  page.on("pageerror", (err) => console.error("Sahifa xatosi:", err.message));
  await page.goto(pathToFileURL(composition).href, { waitUntil: "networkidle0" });
  await page.waitForFunction("window.__ready === true", { timeout: 180_000 });
  const duration = await page.evaluate("window.__duration");
  const total = Math.round(duration * fps);
  console.log(`${name}: ${duration} s, ${total} kadr, ${fps} kadr/s`);

  const ff = spawn(
    ffmpeg,
    [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-i",
      "-",
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "17",
      "-preset",
      "slow",
      "-movflags",
      "+faststart",
      out,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const done = new Promise((resolve, reject) => {
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${code}`))));
  });

  for (let i = 0; i < total; i += 1) {
    await page.evaluate((t) => window.__seek(t), i / fps);
    const frame = await page.screenshot({ type: "jpeg", quality: 94 });
    if (!ff.stdin.write(frame)) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % fps === 0) process.stdout.write(`\r${Math.round((i / total) * 100)}%`);
  }
  ff.stdin.end();
  await done;
  console.log(`\nTayyor: ${out}`);
} finally {
  await browser.close();
}
