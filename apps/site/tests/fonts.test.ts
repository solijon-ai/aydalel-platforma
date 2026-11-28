import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const fontsSource = readFileSync(join(root, "src/lib/fonts.ts"), "utf8");

interface Face {
  file: string;
  weight: string;
  range: string;
}

/** `src/lib/fonts.ts` dagi har bir `localFont({...})` chaqiruvi. */
function declaredFaces(): Face[] {
  const faces: Face[] = [];
  for (const block of fontsSource.split("localFont(").slice(1)) {
    const file = /src:\s*"([^"]+)"/.exec(block)?.[1];
    const weight = /weight:\s*"([^"]+)"/.exec(block)?.[1];
    const range = /prop:\s*"unicode-range",\s*value:\s*"([^"]+)"/.exec(block)?.[1];
    if (!file || !weight || !range) throw new Error("localFont chaqiruvi to'liq o'qilmadi");
    faces.push({ file, weight, range });
  }
  return faces;
}

/** Paketning o'z `wght.css` fayli: fayl nomi → vazn va harflar diapazoni. */
function packageFaces(packageDir: string): Map<string, Omit<Face, "file">> {
  const css = readFileSync(join(packageDir, "wght.css"), "utf8");
  const faces = new Map<string, Omit<Face, "file">>();
  for (const match of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = match[1] ?? "";
    const file = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(body)?.[1];
    const weight = /font-weight:\s*([^;]+);/.exec(body)?.[1]?.trim();
    const range = /unicode-range:\s*([^;]+);/.exec(body)?.[1]?.trim();
    if (file && weight && range) faces.set(file, { weight, range });
  }
  return faces;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(name) ? [path] : [];
  });
}

describe("sayt shriftlari loyihaning o'zida", () => {
  const faces = declaredFaces();

  it("ikki shrift, har birida to'rtta til to'plami", () => {
    expect(faces).toHaveLength(8);
  });

  it("har bir fayl paketda bor; vazn va diapazon paketniki bilan bir xil", () => {
    for (const face of faces) {
      const path = join(root, "src/lib", face.file);
      expect(existsSync(path), face.file).toBe(true);
      const [packageDir, fileName] = path.split(/[\\/]files[\\/]/);
      const expected = packageFaces(packageDir ?? "").get(fileName ?? "");
      expect(expected, face.file).toBeDefined();
      expect({ weight: face.weight, range: face.range }, face.file).toEqual(expected);
    }
  });

  it("build tashqi shrift xizmatiga bog'liq emas", () => {
    for (const file of sourceFiles(join(root, "src"))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(
        /next\/font\/google|fonts\.googleapis\.com|fonts\.gstatic\.com/,
      );
    }
  });
});
