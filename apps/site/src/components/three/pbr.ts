"use client";

/**
 * Haqiqiy (PBR) tosh materiallari uchun umumiy yordamchilar: teksturalarni yuklash va bo'shatish,
 * HDR yuklamasdan studiya yorug'ligi (`RoomEnvironment` → PMREM), quti yuzalarida tekstura
 * zichligini bir xil qilish va ishlov parametrlarini materialga qo'llash.
 */

import { useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import {
  NoColorSpace,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type BoxGeometry,
  type MeshPhysicalMaterial,
  type Scene,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import type { FinishParams } from "@/lib/stone";

export interface TextureSpec {
  url: string;
  /** Rang (albedo) teksturasi — sRGB; normal/g'adirlik — chiziqli. */
  color?: boolean;
  repeat?: number;
}

/**
 * Teksturalarni yuklaydi (hammasi tayyor bo'lgach qaytaradi), komponent yo'qolganda GPU
 * xotirasini bo'shatadi. `specs` — modul darajasidagi o'zgarmas obyekt bo'lishi kerak.
 */
export function usePbrTextures<K extends string>(
  specs: Record<K, TextureSpec>,
  onError?: () => void,
): Record<K, Texture> | null {
  const gl = useThree((state) => state.gl);
  const [textures, setTextures] = useState<Record<K, Texture> | null>(null);

  useEffect(() => {
    let alive = true;
    const loader = new TextureLoader();
    const loaded: Texture[] = [];
    const anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const entries = Object.entries(specs) as [K, TextureSpec][];
    Promise.all(
      entries.map(async ([key, spec]) => {
        const texture = await loader.loadAsync(spec.url);
        if (!alive) {
          texture.dispose();
          return [key, texture] as const;
        }
        loaded.push(texture);
        texture.colorSpace = spec.color ? SRGBColorSpace : NoColorSpace;
        texture.wrapS = RepeatWrapping;
        texture.wrapT = RepeatWrapping;
        texture.anisotropy = anisotropy;
        if (spec.repeat) texture.repeat.set(spec.repeat, spec.repeat);
        texture.needsUpdate = true;
        return [key, texture] as const;
      }),
    )
      .then((pairs) => {
        if (alive) setTextures(Object.fromEntries(pairs) as Record<K, Texture>);
      })
      .catch(() => {
        if (alive) onError?.();
      });
    return () => {
      alive = false;
      loaded.forEach((texture) => texture.dispose());
    };
    // onError — faqat xabar beruvchi; qayta yuklash uchun sabab emas
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [specs, gl]);

  return textures;
}

/**
 * Studiya yorug'ligi: `RoomEnvironment` sahnasi PMREM orqali muhit xaritasiga aylantiriladi
 * (tarmoqdan HDR yuklanmaydi) va berilgan sahnalarga qo'yiladi.
 */
export function useRoomEnvironment(scenes: Scene[], onReady?: () => void): void {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    scenes.forEach((scene) => {
      scene.environment = target.texture;
    });
    onReady?.();
    return () => {
      scenes.forEach((scene) => {
        if (scene.environment === target.texture) scene.environment = null;
      });
      target.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, ...scenes]);
}

/**
 * Quti UV'larini o'lchamga moslash: tekstura `texel[0] × texel[1]` birlik maydonni qoplaydi,
 * shuning uchun yupqa qirralar ham cho'zilmasdan bir xil donador ko'rinadi.
 * Yuzalar tartibi (BoxGeometry): +x, -x (u = z, v = y), +y, -y (u = x, v = z), +z, -z (u = x, v = y).
 */
export function scaleBoxUvs(
  geometry: BoxGeometry,
  size: [number, number, number],
  texel: [number, number],
): BoxGeometry {
  const [w, h, d] = size;
  const spans: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  const uv = geometry.getAttribute("uv");
  for (let face = 0; face < 6; face += 1) {
    const [su, sv] = spans[face] ?? [1, 1];
    for (let v = 0; v < 4; v += 1) {
      const i = face * 4 + v;
      uv.setXY(i, uv.getX(i) * (su / texel[0]), uv.getY(i) * (sv / texel[1]));
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

/** Sheyderni qayta kompilyatsiya qilmaslik uchun: 0 ga tushsa three `#define` ni o'zgartiradi. */
const EPS = 1e-4;

/** Ishlov parametrlarini materialga qo'llash (`tint` — variant rangi, sRGB koeffitsiyentlar). */
export function applyFinish(
  material: MeshPhysicalMaterial,
  params: FinishParams,
  tint: [number, number, number] = [1, 1, 1],
): void {
  material.roughness = params.roughness;
  material.clearcoat = Math.max(params.clearcoat, EPS);
  material.clearcoatRoughness = params.clearcoatRoughness;
  material.normalScale.set(params.normalScale, params.normalScale);
  material.envMapIntensity = params.envIntensity;
  material.sheen = Math.max(params.sheen, EPS);
  material.color.setRGB(
    tint[0] * params.tint[0],
    tint[1] * params.tint[1],
    tint[2] * params.tint[2],
    SRGBColorSpace,
  );
}
