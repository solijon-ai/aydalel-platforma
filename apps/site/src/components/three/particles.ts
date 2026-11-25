/**
 * Yengil zarrachalar (suv purkashi, tomchilar, chang, uchqun): bitta `Points` — bitta chizish.
 * Har zarrachaning tasodifiy "urug'i" (4 ta son) bor; joylashuvni chaqiruvchi har kadrda
 * vaqt/scroll'dan hisoblaydi — holat saqlanmaydi, shuning uchun scroll orqaga ham to'g'ri ishlaydi.
 */

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  NormalBlending,
  Points,
  PointsMaterial,
  SRGBColorSpace,
} from "three";

let dot: CanvasTexture | null = null;

/** Yumshoq dumaloq nuqta (kvadrat emas) — barcha zarrachalar uchun umumiy. */
export function softDot(): CanvasTexture {
  if (dot) return dot;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.75)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  dot = new CanvasTexture(canvas);
  dot.colorSpace = SRGBColorSpace;
  return dot;
}

export interface CloudOptions {
  color: string;
  size: number;
  opacity?: number;
  /** Har zarracha o'z yorqinligiga ega (so'nish uchun; qo'shiluvchi aralashtirishda). */
  vertexColors?: boolean;
  additive?: boolean;
}

export class ParticleCloud {
  readonly points: Points;
  readonly material: PointsMaterial;
  readonly seeds: Float32Array;
  readonly count: number;
  private readonly position: BufferAttribute;
  private readonly color: BufferAttribute | null;

  constructor(count: number, options: CloudOptions) {
    this.count = count;
    this.seeds = new Float32Array(count * 4);
    for (let i = 0; i < this.seeds.length; i += 1) this.seeds[i] = Math.random();
    const geometry = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(count * 3), 3);
    geometry.setAttribute("position", this.position);
    this.color = options.vertexColors ? new BufferAttribute(new Float32Array(count * 3), 3) : null;
    if (this.color) geometry.setAttribute("color", this.color);
    this.material = new PointsMaterial({
      color: new Color(options.color),
      size: options.size,
      map: softDot(),
      transparent: true,
      opacity: options.opacity ?? 1,
      depthWrite: false,
      vertexColors: Boolean(options.vertexColors),
      blending: options.additive === false ? NormalBlending : AdditiveBlending,
      toneMapped: false,
    });
    this.points = new Points(geometry, this.material);
    this.points.frustumCulled = false;
  }

  /** i-zarrachaning urug'i (k = 0…3). */
  seed(i: number, k: number): number {
    return this.seeds[i * 4 + k] ?? 0;
  }

  set(i: number, x: number, y: number, z: number, brightness = 1): void {
    this.position.setXYZ(i, x, y, z);
    if (this.color) this.color.setXYZ(i, brightness, brightness, brightness);
  }

  /** Ko'rinmas joyga (va qorong'i) — faol bo'lmagan zarracha. */
  hide(i: number): void {
    this.set(i, 0, -500, 0, 0);
  }

  commit(): void {
    this.position.needsUpdate = true;
    if (this.color) this.color.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
