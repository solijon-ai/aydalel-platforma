"use client";

/**
 * "Kondan obyektgacha" ning 3D bosqichi — "Ishlov": studiyadagi mahsulot surati kabi.
 *  - Haqiqiy granit teksturali plita (PBR, `MeshPhysicalMaterial`) qorong'i yaltiroq pol ustida
 *    tik turadi; polda uning aksi (ko'zgu nusxa + so'nuvchi parda) va kontakt soyasi.
 *  - Studiya muhiti (`RoomEnvironment`) + kalit chiroq + yorug'lik chizig'i (RectAreaLight).
 *    Chiziq har kadrda kameraning plita yuzasidagi AKSI yo'nalishiga qo'yiladi — shuning uchun
 *    sayqallangan yuzada doim ko'rinadi va scroll bilan yuza bo'ylab sirpanadi.
 *  - Scroll bilan: silliqlangan → termo → matlangan, plita sekin buriladi.
 * `frameloop="demand"`: faqat aylantirilganda chiziladi; ekrandan chiqsa umuman chizilmaydi.
 */

import { Canvas, createPortal, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  type DirectionalLight,
  type Mesh,
  type MeshPhysicalMaterial,
  type RectAreaLight,
} from "three";
import { RectAreaLightUniformsLib } from "three/examples/jsm/lights/RectAreaLightUniformsLib.js";

import {
  clamp,
  easeInOut,
  finishAt,
  graniteLook,
  GRANITE_NORMAL,
  GRANITE_ROUGHNESS,
  GRANITE_TEXTURES,
  lerp,
  smoothstep,
  type CinemaFrame,
  type GraniteKey,
} from "@/lib/stone";

import { applyFinish, scaleBoxUvs, usePbrTextures, useRoomEnvironment } from "../three/pbr";

/** Plita: eni, bo'yi, qalinligi (sahna birligida). */
const SLAB: [number, number, number] = [2, 3.04, 0.16];
const FLOOR_Y = -SLAB[1] / 2;

const SLAB_SPECS: Record<
  GraniteKey,
  Record<"map" | "normal" | "rough", { url: string; color?: boolean }>
> = {
  ks: {
    map: { url: GRANITE_TEXTURES.ks.map, color: true },
    normal: { url: GRANITE_NORMAL },
    rough: { url: GRANITE_ROUGHNESS },
  },
  bd: {
    map: { url: GRANITE_TEXTURES.bd.map, color: true },
    normal: { url: GRANITE_NORMAL },
    rough: { url: GRANITE_ROUGHNESS },
  },
};

// Plitadagi yorug'lik chizig'i (RectAreaLight) uchun LTC jadvallari — bir marta
RectAreaLightUniformsLib.init();

export interface StorySceneProps {
  /** Kino kadri (scroll'dan, har kadrda o'qiladi — React qayta chizmaydi). */
  frame: RefObject<CinemaFrame>;
  /** Plita bosqichining tartib raqami. */
  slabStage: number;
  variantColor: string;
  lowPower: boolean;
  /** Tashqaridan qayta chizishni so'rash uchun (`null` — sahna yopildi). */
  onInvalidate: (invalidate: (() => void) | null) => void;
  onReady: () => void;
  onError: () => void;
}

/** Plita bosqichiga nisbatan holat: −1 (kirib kelmoqda) … 0 … 1 (tugadi). */
function slabLocal(f: CinemaFrame, slab: number): number {
  if (f.stage < slab) return f.stage === slab - 1 ? f.wipe - 1 : -1;
  if (f.stage === slab) return f.dwell;
  return 1;
}

/** Markazdan chetga so'nuvchi radial tekstura (pol pardasi va kontakt soya uchun). */
function radialTexture(inner: string, outer: string): CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const N = new Vector3();
const V = new Vector3();
const L = new Vector3();
const RIGHT = new Vector3();
const TARGET = new Vector3();

function Slab({
  frame,
  slabStage,
  look,
  camera,
  lowPower,
  onReady,
  onError,
}: {
  frame: RefObject<CinemaFrame>;
  slabStage: number;
  look: ReturnType<typeof graniteLook>;
  camera: PerspectiveCamera;
  lowPower: boolean;
  onReady: () => void;
  onError: () => void;
}) {
  const textures = usePbrTextures(SLAB_SPECS[look.texture], onError);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (!textures) return;
    invalidate();
    // Birinchi kadr chizilgandan keyin — tashqaridagi zaxira surat yashiriladi
    const id = requestAnimationFrame(() => onReady());
    return () => cancelAnimationFrame(id);
  }, [textures, invalidate, onReady]);

  const mesh = useRef<Mesh>(null);
  const mirror = useRef<Mesh>(null);
  const contact = useRef<Mesh>(null);
  const material = useRef<MeshPhysicalMaterial>(null);
  const streak = useRef<RectAreaLight>(null);
  const key = useRef<DirectionalLight>(null);
  // Yaltirash chizig'i material ichida (shader): yuza bo'ylab diagonal sirpanadi
  const streakUniforms = useRef({ uSweep: { value: -1 }, uAmp: { value: 0 } });
  const size = useThree((state) => state.size);
  const geometry = useMemo(
    () => scaleBoxUvs(new BoxGeometry(...SLAB), SLAB, [SLAB[0], SLAB[1]]),
    [],
  );
  const veil = useMemo(() => radialTexture("rgba(11,12,14,0.8)", "rgba(11,12,14,0)"), []);
  const shadow = useMemo(() => radialTexture("rgba(0,0,0,0.85)", "rgba(0,0,0,0)"), []);
  useEffect(
    () => () => {
      geometry.dispose();
      veil.dispose();
      shadow.dispose();
    },
    [geometry, veil, shadow],
  );

  useFrame(() => {
    const f = frame.current;
    const m = mesh.current;
    const mat = material.current;
    if (!f || !m || !mat) return;
    const local = slabLocal(f, slabStage);
    const t = clamp(local);
    const aspect = size.width / Math.max(size.height, 1);
    const wide = aspect > 1.15;
    applyFinish(mat, finishAt(t).params, look.tint);

    // Kirishda va ishlov davomida plita sekin buriladi (pol ustida tik turadi)
    const enter = easeInOut(clamp(local + 1));
    m.rotation.set(0, lerp(-1.05, -0.5, enter) + 0.85 * t, 0);
    m.position.set(wide ? 1.05 : 0, (1 - enter) * 0.35, 0);
    if (contact.current) contact.current.position.x = m.position.x;
    const r = mirror.current;
    if (r) {
      // Ko'zgu nusxa: pol tekisligiga nisbatan aks
      r.rotation.copy(m.rotation);
      r.position.set(m.position.x, 2 * FLOOR_Y - m.position.y, m.position.z);
    }

    // Kamera: biroz yuqoridan, tor ekranda uzoqroq; chiqishda oldinga "itariladi"
    const exit = f.stage === slabStage ? f.wipe : 0;
    camera.position.set(wide ? -0.35 : 0, 0.95, (wide ? 9.2 : 12) - 1.2 * exit);
    camera.lookAt(wide ? 0.55 : 0, -0.35, 0);
    camera.updateMatrixWorld();

    // Yorug'lik chizig'i: kameraning plita yuzasidagi aksi yo'nalishida, yuza bo'ylab sirpanadi
    const s = streak.current;
    if (s) {
      N.set(0, 0, 1).applyQuaternion(m.quaternion);
      V.copy(camera.position).sub(m.position).normalize();
      if (N.dot(V) < 0) N.negate();
      L.copy(N)
        .multiplyScalar(2 * N.dot(V))
        .sub(V)
        .normalize();
      RIGHT.set(1, 0, 0).applyQuaternion(m.quaternion);
      const sweep = lerp(-2.6, 2.6, smoothstep(-0.65, 0.34, local));
      s.position
        .copy(m.position)
        .addScaledVector(L, 5)
        .addScaledVector(RIGHT, sweep * 2);
      TARGET.copy(m.position).addScaledVector(RIGHT, sweep);
      s.lookAt(TARGET);
      // Sayqal yo'qolgani sari chiziq ham so'nadi (termo/matlangan — xira)
      s.intensity = 22 * (1 - 0.85 * smoothstep(0.26, 0.42, t));
    }
    const u = streakUniforms.current;
    u.uSweep.value = lerp(-0.4, 1.8, smoothstep(-0.6, 0.34, local));
    u.uAmp.value = 0.85 * (1 - smoothstep(0.24, 0.4, t)) * clamp(local + 1);
    if (key.current) key.current.intensity = 0.9 + 1.1 * smoothstep(0.25, 0.4, t);
  });

  return (
    <>
      <directionalLight ref={key} position={[-4, 6.5, 4]} color="#fff1df" intensity={0.9} />
      <directionalLight position={[5, 2.5, -4]} color="#9fb3c8" intensity={0.6} />
      <rectAreaLight ref={streak} width={0.35} height={10} color="#fff6ea" intensity={22} />
      <mesh ref={mesh} geometry={geometry}>
        <meshPhysicalMaterial
          ref={material}
          map={textures?.map ?? null}
          normalMap={textures?.normal ?? null}
          roughnessMap={textures?.rough ?? null}
          visible={Boolean(textures)}
          clearcoat={1}
          sheenRoughness={0.8}
          sheenColor="#d7dde3"
          metalness={0}
          side={DoubleSide}
          onBeforeCompile={(shader) => {
            shader.uniforms.uSweep = streakUniforms.current.uSweep;
            shader.uniforms.uAmp = streakUniforms.current.uAmp;
            shader.fragmentShader =
              "uniform float uSweep;\nuniform float uAmp;\n" +
              shader.fragmentShader.replace(
                "#include <opaque_fragment>",
                `#ifdef USE_MAP
                float d = (vMapUv.x * 0.75 + vMapUv.y * 0.66) - uSweep;
                float band = exp(-d * d * 260.0) + 0.3 * exp(-d * d * 22.0);
                outgoingLight += vec3(1.0, 0.97, 0.92) * band * uAmp;
                #endif
                #include <opaque_fragment>`,
              );
          }}
        />
      </mesh>
      {/* Polda aks: ko'zgu nusxa (bir xil material) — tekis kuchsiz qurilmada yo'q */}
      {!lowPower && textures ? (
        <mesh ref={mirror} geometry={geometry} scale={[1, -1, 1]}>
          <meshPhysicalMaterial
            map={textures.map}
            normalMap={textures.normal}
            roughnessMap={textures.rough}
            roughness={0.2}
            side={DoubleSide}
            color="#9aa3ab"
          />
        </mesh>
      ) : null}
      {/* Yaltiroq qorong'i pol: aks ustidagi so'nuvchi parda */}
      <mesh rotation-x={-Math.PI / 2} position={[0, FLOOR_Y + 0.001, 0]}>
        <circleGeometry args={[9, 64]} />
        <meshBasicMaterial map={veil} transparent depthWrite={false} />
      </mesh>
      {/* Kontakt soya */}
      <mesh
        ref={contact}
        rotation-x={-Math.PI / 2}
        position={[0, FLOOR_Y + 0.004, 0]}
        scale={[2.6, 1, 1]}
      >
        <circleGeometry args={[0.9, 48]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={0.75} />
      </mesh>
    </>
  );
}

function Director({
  frame,
  slabStage,
  variantColor,
  lowPower,
  onInvalidate,
  onReady,
  onError,
}: StorySceneProps) {
  const invalidate = useThree((state) => state.invalidate);
  const look = useMemo(() => graniteLook(variantColor), [variantColor]);

  const slabScene = useMemo(() => {
    const scene = new Scene();
    // Studiya muhiti xira: sayqallangan yuzada oq "xona" emas, faqat chiroqlar aksi ko'rinsin
    scene.environmentIntensity = 0.38;
    return scene;
  }, []);
  const slabCamera = useMemo(() => new PerspectiveCamera(28, 1, 0.1, 60), []);

  useRoomEnvironment([slabScene]);

  useEffect(() => {
    onInvalidate(invalidate);
    return () => onInvalidate(null);
  }, [invalidate, onInvalidate]);

  useFrame(({ gl, size }) => {
    const f = frame.current;
    if (!f) return;
    const aspect = size.width / Math.max(size.height, 1);
    for (const camera of [slabCamera]) {
      if (camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
    }
    gl.autoClear = true;
    // Chiqib ketayotgan plita xiralashadi (keyingi bosqich pardasi ustidan ochiladi)
    gl.toneMappingExposure = f.stage === slabStage ? 1 - 0.6 * f.wipe : 1;
    gl.render(slabScene, slabCamera);
  }, 1);

  return createPortal(
    <Slab
      frame={frame}
      slabStage={slabStage}
      look={look}
      camera={slabCamera}
      lowPower={lowPower}
      onReady={onReady}
      onError={onError}
    />,
    slabScene,
  );
}

export default function StoryScene(props: StorySceneProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={props.lowPower ? 1 : [1, 1.5]}
      gl={{ antialias: !props.lowPower, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      className="absolute inset-0"
      aria-hidden
    >
      <Director {...props} />
    </Canvas>
  );
}
