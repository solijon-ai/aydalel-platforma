"use client";

/**
 * "Blokdan uygacha" WebGL o'rami: sahna mantig'i — `HouseRig` (toza three.js), bu yerda faqat
 * granit teksturalari, muhit yorug'i, soyalar, sichqoncha va har kadr yangilanish.
 */

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useState, type RefObject } from "react";
import type { PerspectiveCamera } from "three";

import { GRANITE_NORMAL, GRANITE_ROUGHNESS, GRANITE_TEXTURES } from "@/lib/stone";

import { HouseRig, type HouseTextures } from "../three/houseRig";
import { usePbrTextures, useRoomEnvironment, type TextureSpec } from "../three/pbr";

/** Sokol va yo'lak — qora granit ("Black Diamond"). */
const SPECS: Record<keyof HouseTextures, TextureSpec> = {
  map: { url: GRANITE_TEXTURES.bd.map, color: true },
  normal: { url: GRANITE_NORMAL },
  rough: { url: GRANITE_ROUGHNESS },
};

export interface HouseSceneProps {
  /** Scroll'dan kelgan vaqt (0…7). */
  time: RefObject<number>;
  lowPower: boolean;
  reduced: boolean;
  active: boolean;
  onReady: () => void;
  onError: () => void;
}

function Rig({ time, lowPower, reduced, onReady, onError }: HouseSceneProps) {
  const scene = useThree((state) => state.scene);
  const [rig] = useState(() => new HouseRig(lowPower));
  const textures = usePbrTextures(SPECS, onError);
  useRoomEnvironment([scene]);

  useEffect(() => () => rig.dispose(), [rig]);

  useEffect(() => {
    if (!textures) return;
    rig.setTextures(textures);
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
    rig.update(
      time.current ?? 0,
      Math.min(dt, 0.1),
      state.clock.elapsedTime,
      state.camera as PerspectiveCamera,
      state.scene,
      reduced,
    );
  });

  return <primitive object={rig.root} />;
}

export default function HouseScene(props: HouseSceneProps) {
  return (
    <Canvas
      shadows
      frameloop={props.active ? "always" : "never"}
      dpr={props.lowPower ? 1 : [1, 1.5]}
      gl={{ antialias: !props.lowPower, alpha: true, powerPreference: "high-performance" }}
      camera={{ fov: 32, near: 0.1, far: 120, position: [10, 8, 14] }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      className="absolute inset-0"
      aria-hidden
    >
      <Rig {...props} />
    </Canvas>
  );
}
