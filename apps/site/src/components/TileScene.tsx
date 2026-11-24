"use client";

import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

/** Protsedurali granit teksturasi (rasm yuklanmaydi): asosiy rang + dog'lar. */
function createGraniteTexture(color: string, speckle: string): CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
    // Barqaror (deterministik) tasodif: har safar bir xil naqsh
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 9000; i += 1) {
      const r = random();
      ctx.globalAlpha = 0.25 + random() * 0.6;
      ctx.fillStyle = r < 0.55 ? speckle : r < 0.8 ? "#ffffff" : "#000000";
      const s = 0.6 + random() * 2.4;
      ctx.fillRect(random() * size, random() * size, s, s);
    }
    ctx.globalAlpha = 1;
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function useGraniteTexture(color: string, speckle: string): CanvasTexture {
  const texture = useMemo(() => createGraniteTexture(color, speckle), [color, speckle]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

export default function TileScene({
  color,
  speckle,
  roughness,
  thicknessCm,
}: {
  color: string;
  speckle: string;
  roughness: number;
  thicknessCm: number;
}) {
  const map = useGraniteTexture(color, speckle);
  // Plitka 60 × 40 sm; 1 birlik = 10 sm
  const height = Math.max(thicknessCm, 1) / 10;

  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [5.5, 4.2, 6.5], fov: 35 }}
      gl={{ antialias: true, powerPreference: "low-power" }}
      className="absolute inset-0"
    >
      <ambientLight intensity={0.55} />
      <directionalLight position={[6, 10, 4]} intensity={2.2} />
      <directionalLight position={[-6, 3, -4]} intensity={0.5} />
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[6, height, 4]} />
        <meshStandardMaterial map={map} roughness={roughness} metalness={0.05} />
      </mesh>
      <ContactShadows position={[0, 0, 0]} opacity={0.45} scale={14} blur={2.4} far={4} />
      <OrbitControls
        enablePan={false}
        enableZoom={false}
        autoRotate
        autoRotateSpeed={0.8}
        minPolarAngle={0.3}
        maxPolarAngle={1.35}
      />
    </Canvas>
  );
}
