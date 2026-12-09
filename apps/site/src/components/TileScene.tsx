"use client";

import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BoxGeometry, type MeshPhysicalMaterial } from "three";

import {
  finishPreset,
  graniteLook,
  GRANITE_NORMAL,
  GRANITE_ROUGHNESS,
  GRANITE_TEXTURES,
} from "@/lib/stone";

import { applyFinish, scaleBoxUvs, usePbrTextures, useRoomEnvironment } from "./three/pbr";

/** Ikkala granit teksturasi birga yuklanadi — variant almashganda kutish yo'q. */
const SPECS = {
  ks: { url: GRANITE_TEXTURES.ks.map, color: true },
  bd: { url: GRANITE_TEXTURES.bd.map, color: true },
  normal: { url: GRANITE_NORMAL },
  rough: { url: GRANITE_ROUGHNESS },
};

/** Plitka 40 × 60 sm (1 birlik = 10 sm); tekstura yuqori yuzani to'liq qoplaydi. */
const TILE_W = 4;
const TILE_D = 6;

function Tile({
  color,
  finish,
  thicknessCm,
  onReady,
}: {
  color: string;
  finish: string;
  thicknessCm: number;
  onReady?: () => void;
}) {
  const textures = usePbrTextures(SPECS);
  // Teksturalar tayyor — statik rasm o'rnini 3D egallaydi (bo'sh oq maydon ko'rinmaydi)
  useEffect(() => {
    if (textures) onReady?.();
  }, [textures, onReady]);
  const scene = useThree((state) => state.scene);
  useRoomEnvironment([scene]);
  const material = useRef<MeshPhysicalMaterial>(null);
  const height = Math.max(thicknessCm, 1) / 10;
  const look = useMemo(() => graniteLook(color), [color]);
  const geometry = useMemo(
    () =>
      scaleBoxUvs(
        new BoxGeometry(TILE_W, height, TILE_D),
        [TILE_W, height, TILE_D],
        [TILE_W, TILE_D],
      ),
    [height],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    if (material.current) applyFinish(material.current, finishPreset(finish), look.tint);
  }, [finish, look, textures]);

  return (
    <mesh position={[0, height / 2, 0]} geometry={geometry} visible={Boolean(textures)}>
      <meshPhysicalMaterial
        ref={material}
        map={textures ? textures[look.texture] : null}
        normalMap={textures?.normal ?? null}
        roughnessMap={textures?.rough ?? null}
        clearcoat={1}
        sheenRoughness={0.8}
        sheenColor="#d7dde3"
        metalness={0}
      />
    </mesh>
  );
}

/** Interaktiv "o'zingiz sinab ko'ring" plitkasi: haqiqiy granit (PBR), studiya yorug'ligi. */
export default function TileScene({
  color,
  finish,
  thicknessCm,
  active,
  lowPower,
  onReady,
}: {
  color: string;
  finish: string;
  thicknessCm: number;
  /** Ekranda ko'rinmasa — chizish to'xtaydi. */
  active: boolean;
  lowPower: boolean;
  /** Plitka chizishga tayyor (teksturalar yuklandi). */
  onReady?: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={lowPower ? 1 : [1, 1.5]}
      camera={{ position: [6.2, 5.2, 7.4], fov: 33 }}
      gl={{ antialias: !lowPower, alpha: true, powerPreference: "low-power" }}
      // `tile-scene`: barmoq bilan tik surish sahifani aylantiradi (globals.css — touch-action)
      className="tile-scene absolute inset-0"
    >
      <directionalLight position={[-5, 8, 4]} intensity={1.6} color="#fff1df" />
      <Tile color={color} finish={finish} thicknessCm={thicknessCm} onReady={onReady} />
      <ContactShadows position={[0, 0, 0]} opacity={0.5} scale={16} blur={2.6} far={4} />
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        autoRotate
        autoRotateSpeed={0.7}
        minPolarAngle={0.3}
        maxPolarAngle={1.3}
      />
    </Canvas>
  );
}
