"use client";

/**
 * "Bitta tosh sayohati" uchun WebGL o'rami: sahna mantig'i — `JourneyRig` (toza three.js),
 * bu yerda faqat teksturalar, muhit yorug'i, sichqoncha va har kadr yangilanish.
 * Sahna ekrandan uzoqda bo'lsa (`active = false`) umuman chizilmaydi.
 */

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState, type RefObject } from "react";
import type { PerspectiveCamera } from "three";

import {
  graniteLook,
  GRANITE_NORMAL,
  GRANITE_ROUGHNESS,
  GRANITE_TEXTURES,
  PAVING_TEXTURES,
  type GraniteKey,
} from "@/lib/stone";

import { JourneyRig, type RigTextures } from "../three/journeyRig";
import { usePbrTextures, useRoomEnvironment, type TextureSpec } from "../three/pbr";

const PAVING = {
  pavingMap: { url: PAVING_TEXTURES.map, color: true },
  pavingNormal: { url: PAVING_TEXTURES.normal },
  pavingRough: { url: PAVING_TEXTURES.roughness },
} as const;

const SPECS: Record<GraniteKey, Record<keyof RigTextures, TextureSpec>> = {
  ks: {
    map: { url: GRANITE_TEXTURES.ks.map, color: true },
    normal: { url: GRANITE_NORMAL },
    rough: { url: GRANITE_ROUGHNESS },
    ...PAVING,
  },
  bd: {
    map: { url: GRANITE_TEXTURES.bd.map, color: true },
    normal: { url: GRANITE_NORMAL },
    rough: { url: GRANITE_ROUGHNESS },
    ...PAVING,
  },
};

export interface JourneySceneProps {
  /** Scroll'dan kelgan vaqt (0…6), har kadrda o'qiladi — React qayta chizmaydi. */
  time: RefObject<number>;
  variantColor: string;
  lowPower: boolean;
  reduced: boolean;
  /** Ekranda (yoki yaqinida) — chiziladi; aks holda to'xtaydi. */
  active: boolean;
  /** Ishlov yorliqlari (silliqlangan, termo, matlangan) — sahna ularni plitalar ustiga qo'yadi. */
  labels: RefObject<(HTMLElement | null)[]>;
  onReady: () => void;
  onError: () => void;
}

const point = { x: 0, y: 0 };

function Rig({
  time,
  variantColor,
  lowPower,
  reduced,
  labels,
  onReady,
  onError,
}: JourneySceneProps) {
  const scene = useThree((state) => state.scene);
  const look = useMemo(() => graniteLook(variantColor), [variantColor]);
  const [rig] = useState(() => new JourneyRig(look.tint, lowPower));
  const textures = usePbrTextures(SPECS[look.texture], onError);
  useRoomEnvironment([scene]);

  useEffect(() => () => rig.dispose(), [rig]);

  useEffect(() => {
    if (!textures) return;
    rig.setTextures(textures);
    // Birinchi kadr chizilgach — zaxira surat yashiriladi
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => onReady());
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [textures, rig, onReady]);

  useEffect(() => {
    if (reduced || !window.matchMedia("(pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      rig.setPointer(
        (e.clientX / window.innerWidth) * 2 - 1,
        -((e.clientY / window.innerHeight) * 2 - 1),
      );
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [rig, reduced]);

  useFrame((state, dt) => {
    const camera = state.camera as PerspectiveCamera;
    rig.update(
      time.current ?? 0,
      Math.min(dt, 0.1),
      state.clock.elapsedTime,
      camera,
      state.scene,
      state.gl,
      reduced,
    );
    const els = labels.current;
    if (!els) return;
    const { width, height } = state.size;
    els.forEach((el, i) => {
      if (!el) return;
      const opacity = rig.ready ? rig.labelAt(i, camera, point) : 0;
      el.style.opacity = opacity.toFixed(3);
      el.style.visibility = opacity > 0.001 ? "visible" : "hidden";
      el.style.transform = `translate3d(${(point.x * width).toFixed(1)}px, ${(point.y * height).toFixed(1)}px, 0) translate(-50%, -100%)`;
    });
  });

  return <primitive object={rig.root} />;
}

export default function JourneyScene(props: JourneySceneProps) {
  return (
    <Canvas
      frameloop={props.active ? "always" : "never"}
      dpr={props.lowPower ? 1 : [1, 1.5]}
      gl={{ antialias: !props.lowPower, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 30, near: 0.1, far: 140, position: [0, 0, 12] }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      className="absolute inset-0"
      aria-hidden
    >
      <Rig {...props} />
    </Canvas>
  );
}
