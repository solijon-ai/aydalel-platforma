/**
 * "Bitta tosh sayohati" sahnasi (React'siz, toza three.js). Bitta Ko'k saroy bloki vaqt o'qi
 * `T` bo'yicha uzluksiz o'zgaradi — hech bir obyekt "almashmaydi", faqat harakatlanadi:
 *
 *   0  hero      — kon bloki sekin aylanadi, chang zarralari suzadi
 *   1  kon       — kamera blokka yaqinlashadi (yon yuzasi ko'rinadi)
 *   2  kesish    — 4 ta olmos arra yuqoridan pastga kesadi, uchqunlar; blok 5 plitaga ajraladi
 *   3  ishlov    — plitalar yelpig'ichdek ochiladi, har biri o'z ishlovini oladi (sayqal chizig'i)
 *   4  yotqizish — plitalar birin-ketin uchib, yo'lak bo'lib yotadi, osmondan yana plitalar tushadi
 *   5  obyekt    — atrofida bruschatka yoyiladi, kun yorug'i; kamera yo'lak bo'ylab past uchadi
 *   6  oxiri     — kamera ko'tariladi, sahna kremga o'tadi (keyingi bo'lim fonida davom etadi)
 *
 * Har kadr: `update()` — faqat transformatsiya va material parametrlari (yangi obyekt yaratilmaydi).
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";

import { bell, JOURNEY_END, phase, staggered } from "@/lib/journey";
import { clamp, finishPreset, lerp, mixParams, smoothstep, type FinishParams } from "@/lib/stone";

import { ParticleCloud, softDot } from "./particles";
import { applyFinish, scaleBoxUvs } from "./pbr";

/** Plita: eni, bo'yi, qalinligi; blok — 5 ta plita qalinligida. */
const W = 2.2;
const H = 3;
const D = 0.4;
const COUNT = 5;
const EXTRA = 7;
const GROUND = -H / 2;
const STEP = H + 0.08;

const SAWN = finishPreset("sawn");
const FLAMED = finishPreset("flamed");
/** Yo'lakdagi plitalar: termo yuzasi, rangi biroz to'qroq (kunduzgi yorug'da oqarmasin). */
const WALK: FinishParams = { ...FLAMED, tint: [0.92, 0.94, 0.98] };
const QUARRY = mixParams(finishPreset("bush_hammered"), SAWN, 0.8);
/** Yelpig'ichda har plitaning ishlovi (o'rtadagisi — sayqallangan). */
const FAN_FINISHES: FinishParams[] = [
  SAWN,
  FLAMED,
  finishPreset("polished"),
  finishPreset("honed"),
  finishPreset("bush_hammered"),
];
/** Ishlov yorliqlari (silliqlangan, termo, matlangan) qaysi plita ustida turadi. */
export const LABEL_SLABS = [2, 1, 3] as const;

export interface RigTextures {
  map: Texture;
  normal: Texture;
  rough: Texture;
  pavingMap: Texture;
  pavingNormal: Texture;
  pavingRough: Texture;
}

interface Pose {
  pos: Vector3;
  quat: Quaternion;
}

const Y = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
const tmpV = new Vector3();
const tmpV2 = new Vector3();
const tmpQ = new Quaternion();
const tmpQ2 = new Quaternion();
const lookTarget = new Vector3();
/** Har tushgan plita atrofidagi chang zarralari soni. */
const PUFF = 10;
const curbMatrix = new Matrix4();
const CURB_SCALE = new Vector3(1, 1, 1);

function pose(): Pose {
  return { pos: new Vector3(), quat: new Quaternion() };
}

function yaw(q: Quaternion, angle: number): Quaternion {
  return q.setFromAxisAngle(Y, angle);
}

/** Markazdan chetga: oq (ko'rinadi) → qora (shaffof); `hold` — to'liq ko'rinadigan radius ulushi. */
function radialAlpha(hold: number): CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(hold, "#ffffff");
    g.addColorStop(1, "#000000");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return new CanvasTexture(canvas);
}

function radialShadow(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(0,0,0,0.85)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Har plitada tekstura boshqa joydan boshlanadi — bir xil "nusxa" ko'rinmaydi. */
function slabGeometry(size: [number, number, number], seed: number): BoxGeometry {
  const geometry = scaleBoxUvs(new BoxGeometry(...size), size, [W, H]);
  const uv = geometry.getAttribute("uv");
  const du = (seed * 0.373) % 1;
  const dv = (seed * 0.619) % 1;
  for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
  uv.needsUpdate = true;
  return geometry;
}

function stoneMaterial(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    metalness: 0,
    clearcoat: 1,
    sheenRoughness: 0.8,
    sheenColor: new Color("#d7dde3"),
  });
}

/** Kamera kalit kadrlari (T = 0…6): keng ekran va telefon uchun alohida. */
const CAMERA = {
  wide: {
    fov: 30,
    pos: [
      [-1.8, 1.9, 10],
      [-3.2, 2.2, 8.4],
      [-4.4, 1.5, 7.6],
      [0.2, 1.0, 14.5],
      [5, 4.6, 7.5],
      [2.2, 0.6, 5.5],
      [0.5, 17, 1],
    ],
    target: [
      [-2.3, 0.1, 0],
      [-1.2, -0.1, 0],
      [-1.0, 0, 0],
      [0.2, -0.2, -0.6],
      [0.4, -1.6, -7],
      [-0.3, -0.9, -14],
      [0, -1.5, -11],
    ],
    fan: { x: 1.6, sx: 1.85, sz: 0.3, sy: 0.16 },
  },
  narrow: {
    fov: 36,
    // Telefonda tosh ekranning yuqori yarmida, matn — pastki yarmida
    pos: [
      [0, 1.6, 19],
      [-4.6, 2.6, 14],
      [-5.8, 1.8, 12.5],
      [0, 0.4, 21],
      [3.5, 6.5, 10],
      [1.4, 0.9, 6.5],
      [0.4, 24, 2],
    ],
    target: [
      [0, -2.9, 0],
      [0, -2.4, 0],
      [0, -2.2, 0],
      [0, -2.8, -0.5],
      [0, -2.6, -8],
      [-0.2, -1.6, -14],
      [0, -1.5, -11],
    ],
    fan: { x: 0, sx: 1.0, sz: 0.45, sy: 0.42 },
  },
} as const;

function curve(points: readonly (readonly number[])[]): CatmullRomCurve3 {
  return new CatmullRomCurve3(
    points.map(([x = 0, y = 0, z = 0]) => new Vector3(x, y, z)),
    false,
    "centripetal",
  );
}

export class JourneyRig {
  readonly root = new Group();
  ready = false;

  private readonly tint: [number, number, number];
  private readonly block: Mesh;
  private readonly blockMat = stoneMaterial();
  private readonly slabs: Mesh[] = [];
  private readonly slabMats: MeshPhysicalMaterial[] = [];
  private readonly extras: Mesh[] = [];
  private readonly extraMat = stoneMaterial();
  private readonly saws: Mesh[] = [];
  private readonly sawMat = new MeshBasicMaterial({
    color: new Color("#ffc07a"),
    transparent: true,
    toneMapped: false,
  });
  private readonly sawLight = new PointLight("#ff9a45", 0, 6, 1.6);
  private readonly sparks: Points;
  private readonly sparkSeeds: Float32Array;
  private readonly sparkMat = new PointsMaterial({
    color: new Color("#ffb766"),
    size: 0.05,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly dust: Points;
  private readonly dustSeeds: Float32Array;
  private readonly dustMat = new PointsMaterial({
    color: new Color("#e9e4da"),
    size: 0.03,
    transparent: true,
    opacity: 0.5,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  private readonly curbs: InstancedMesh;
  private readonly curbMat = stoneMaterial();
  private readonly shadows: Mesh[] = [];
  private readonly shadowMat: MeshBasicMaterial;
  private readonly floorMat: MeshStandardMaterial;
  private readonly paving: Mesh;
  private readonly pavingMat: MeshStandardMaterial;
  private readonly pavingAlpha: CanvasTexture;
  private readonly hemi = new HemisphereLight("#fff4e6", "#3a3f46", 0.15);
  private readonly key = new DirectionalLight("#fff1df", 1.4);
  private readonly rim = new DirectionalLight("#9fb3c8", 0.9);
  private readonly streak = {
    uSweep: { value: -1 },
    uAmp: { value: 0 },
    uTime: { value: 0 },
    uWater: { value: 0 },
  };
  /** Kesishdagi sovutish suvi, sayqal plitadan tomchilar, plita yerga tushgandagi chang. */
  private readonly spray: ParticleCloud;
  private readonly drips: ParticleCloud;
  private readonly puffs: ParticleCloud;
  private readonly curves: Record<
    "wide" | "narrow",
    { pos: CatmullRomCurve3; target: CatmullRomCurve3 }
  >;
  private readonly disposables: { dispose: () => void }[] = [];

  private readonly stackPoses = Array.from({ length: COUNT }, pose);
  private readonly fanPoses = Array.from({ length: COUNT }, pose);
  private readonly laidPoses = Array.from({ length: COUNT + EXTRA }, pose);
  private readonly slabPoses = Array.from({ length: COUNT }, pose);
  private readonly dark = new Color("#0d0f12");
  private readonly light = new Color("#ddd3c4");

  private t = 0;
  private started = false;
  private pointerX = 0;
  private pointerY = 0;

  constructor(tint: [number, number, number], lowPower: boolean) {
    // Sahnada tosh biroz to'qroq va ko'kish (studiya yorug'ida oqarib ketmasin)
    this.tint = [tint[0] * 0.8, tint[1] * 0.85, tint[2] * 0.94];
    this.curves = {
      wide: { pos: curve(CAMERA.wide.pos), target: curve(CAMERA.wide.target) },
      narrow: { pos: curve(CAMERA.narrow.pos), target: curve(CAMERA.narrow.target) },
    };

    // Chiroqlar
    this.key.position.set(-5, 8, 6);
    this.rim.position.set(6, 3, -6);
    this.root.add(this.hemi, this.key, this.rim, this.sawLight);

    // Pol: markazi qorong'i yaltiroq, chetga shaffoflashadi (orqa fon CSS'da)
    const floorAlpha = radialAlpha(0.35);
    this.floorMat = new MeshStandardMaterial({
      color: this.dark.clone(),
      envMapIntensity: 0.3,
      roughness: 0.85,
      metalness: 0,
      transparent: true,
      alphaMap: floorAlpha,
    });
    const floor = new Mesh(new CircleGeometry(60, 72), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, GROUND, -6);
    this.root.add(floor);

    // Bruschatka hovli: markazdan yoyiladi
    this.pavingAlpha = radialAlpha(0.55);
    this.pavingMat = new MeshStandardMaterial({
      color: new Color("#b9b2a6"),
      roughness: 0.9,
      transparent: true,
      alphaMap: this.pavingAlpha,
    });
    this.paving = new Mesh(new PlaneGeometry(44, 44), this.pavingMat);
    this.paving.rotation.x = -Math.PI / 2;
    this.paving.position.set(0, GROUND + 0.004, -12);
    this.paving.renderOrder = 1;
    this.paving.visible = false;
    this.root.add(this.paving);

    // Bordyurlar: yo'lak chetlari bo'ylab yerdan ko'tariladi
    const curbGeo = slabGeometry([0.16, 0.32, STEP - 0.03], 21);
    this.curbs = new InstancedMesh(curbGeo, this.curbMat, (COUNT + EXTRA) * 2);
    this.curbs.visible = false;
    this.root.add(this.curbs);
    this.disposables.push(curbGeo, this.curbMat);

    // Kontakt soyalar (har plita ostida)
    this.shadowMat = new MeshBasicMaterial({
      map: radialShadow(),
      transparent: true,
      depthWrite: false,
      opacity: 0.4,
    });
    const shadowGeo = new PlaneGeometry(1, 1);
    for (let i = 0; i < COUNT; i += 1) {
      const s = new Mesh(shadowGeo, this.shadowMat);
      s.rotation.order = "XYZ";
      this.shadows.push(s);
      this.root.add(s);
    }

    // Blok (kesishgacha) va plitalar (kesishdan keyin)
    this.block = new Mesh(slabGeometry([W, H, D * COUNT], 0), this.blockMat);
    this.root.add(this.block);
    for (let i = 0; i < COUNT; i += 1) {
      const mat = i === 2 ? this.streakMaterial() : stoneMaterial();
      const slab = new Mesh(slabGeometry([W, H, D], i + 1), mat);
      slab.visible = false;
      this.slabMats.push(mat);
      this.slabs.push(slab);
      this.root.add(slab);
    }
    for (let e = 0; e < EXTRA; e += 1) {
      const slab = new Mesh(slabGeometry([W, H, D], e + 7), this.extraMat);
      slab.visible = false;
      this.extras.push(slab);
      this.root.add(slab);
    }

    // Arralar (kesik chiziqlari)
    const sawGeo = new BoxGeometry(W + 0.03, 1, 0.022);
    for (let b = 0; b < COUNT - 1; b += 1) {
      const saw = new Mesh(sawGeo, this.sawMat);
      saw.visible = false;
      this.saws.push(saw);
      this.root.add(saw);
    }

    // Uchqunlar
    const sparkCount = lowPower ? 60 : 150;
    this.sparkSeeds = new Float32Array(sparkCount * 4);
    for (let i = 0; i < this.sparkSeeds.length; i += 1) this.sparkSeeds[i] = Math.random();
    const sparkGeo = new BufferGeometry();
    sparkGeo.setAttribute("position", new BufferAttribute(new Float32Array(sparkCount * 3), 3));
    this.sparks = new Points(sparkGeo, this.sparkMat);
    this.sparks.frustumCulled = false;
    this.root.add(this.sparks);

    // Havodagi tosh changi
    const dustCount = lowPower ? 90 : 240;
    this.dustSeeds = new Float32Array(dustCount * 4);
    for (let i = 0; i < this.dustSeeds.length; i += 1) this.dustSeeds[i] = Math.random();
    const dustGeo = new BufferGeometry();
    dustGeo.setAttribute("position", new BufferAttribute(new Float32Array(dustCount * 3), 3));
    this.dust = new Points(dustGeo, this.dustMat);
    this.dust.frustumCulled = false;
    this.root.add(this.dust);
    // Zarrachalar dumaloq (kvadrat emas)
    this.sparkMat.map = softDot();
    this.sparkMat.size = 0.075;
    this.dustMat.map = softDot();
    this.dustMat.size = 0.05;

    this.spray = new ParticleCloud(lowPower ? 60 : 160, {
      color: "#d6ebff",
      size: 0.06,
      opacity: 0.55,
    });
    this.drips = new ParticleCloud(lowPower ? 16 : 32, { color: "#e4f2ff", size: 0.05 });
    this.puffs = new ParticleCloud((COUNT + EXTRA) * PUFF, {
      color: "#d9d3c8",
      size: 0.32,
      opacity: 0.55,
      vertexColors: true,
    });
    for (const cloud of [this.spray, this.drips, this.puffs]) {
      this.root.add(cloud.points);
      this.disposables.push(cloud);
    }

    this.disposables.push(
      floorAlpha,
      this.pavingAlpha,
      this.floorMat,
      this.pavingMat,
      this.paving.geometry,
      floor.geometry,
      this.shadowMat,
      this.shadowMat.map as Texture,
      shadowGeo,
      this.block.geometry,
      this.blockMat,
      this.extraMat,
      this.sawMat,
      sawGeo,
      sparkGeo,
      this.sparkMat,
      dustGeo,
      this.dustMat,
      ...this.slabMats,
      ...this.slabs.map((s) => s.geometry),
      ...this.extras.map((s) => s.geometry),
    );
    this.root.visible = false;
  }

  /** Sayqallangan plita: yuzasi bo'ylab yorug'lik chizig'i sirpanadi (sheyder qo'shimchasi). */
  private streakMaterial(): MeshPhysicalMaterial {
    const mat = stoneMaterial();
    const uniforms = this.streak;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSweep = uniforms.uSweep;
      shader.uniforms.uAmp = uniforms.uAmp;
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uWater = uniforms.uWater;
      shader.fragmentShader =
        "uniform float uSweep;\nuniform float uAmp;\nuniform float uTime;\nuniform float uWater;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `#ifdef USE_MAP
          float d = (vMapUv.x * 0.75 + vMapUv.y * 0.66) - uSweep;
          float band = exp(-d * d * 240.0) + 0.28 * exp(-d * d * 20.0);
          outgoingLight += vec3(1.0, 0.97, 0.92) * band * uAmp;
          // Yuza bo'ylab oqayotgan yupqa suv: tasodifiy siljuvchi mayda jilvalar (chiziq emas)
          vec2 wuv = vMapUv;
          float wa = sin(wuv.y * 26.0 + uTime * 2.6 + sin(wuv.x * 7.3 + uTime * 0.6) * 1.6);
          float wb = sin(wuv.y * 47.0 + uTime * 3.9 + sin(wuv.x * 15.0 + uTime * 1.3) * 1.1);
          float glint = pow(max(wa, 0.0), 48.0) + 0.6 * pow(max(wb, 0.0), 70.0);
          float wpatch = sin(wuv.x * 9.1 + wuv.y * 4.3 + uTime * 0.8) * sin(wuv.x * 5.7 - wuv.y * 11.0 - uTime * 1.6 + 1.3);
          float mask = smoothstep(0.3, 0.85, wpatch);
          float sheen = 0.5 + 0.5 * sin(wuv.x * 5.0 + wuv.y * 2.0 - uTime * 0.5);
          outgoingLight += vec3(0.86, 0.94, 1.0) * (glint * mask * 0.55 + sheen * 0.035) * uWater;
          #endif
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => "journey-streak";
    return mat;
  }

  setTextures(t: RigTextures): void {
    const stones = [this.blockMat, this.extraMat, this.curbMat, ...this.slabMats];
    for (const mat of stones) {
      mat.map = t.map;
      mat.normalMap = t.normal;
      mat.roughnessMap = t.rough;
      mat.needsUpdate = true;
    }
    for (const tex of [t.pavingMap, t.pavingNormal, t.pavingRough]) tex.repeat.set(15, 15);
    this.pavingMat.map = t.pavingMap;
    this.pavingMat.normalMap = t.pavingNormal;
    this.pavingMat.roughnessMap = t.pavingRough;
    this.pavingMat.needsUpdate = true;
    this.root.visible = true;
    this.ready = true;
  }

  setPointer(x: number, y: number): void {
    this.pointerX = clamp(x, -1, 1);
    this.pointerY = clamp(y, -1, 1);
  }

  /** Hozirgi (silliqlangan) vaqt — tashqi yorliqlar uchun. */
  get time(): number {
    return this.t;
  }

  /**
   * Bir kadr: `target` — scroll'dan kelgan vaqt, `dt` — soniya, `elapsed` — umumiy vaqt (jonli
   * harakatlar uchun: aylanish, chang, uchqun, sayqal chizig'i).
   */
  update(
    target: number,
    dt: number,
    elapsed: number,
    camera: PerspectiveCamera,
    scene: Scene,
    gl: WebGLRenderer,
    reduced: boolean,
  ): void {
    // Inersiya: aylantirishga yumshoq yetib olinadi; uzoq sakrash (havola) — darhol
    if (!this.started || reduced || Math.abs(target - this.t) > 1.5) this.t = target;
    else this.t += (target - this.t) * (1 - Math.exp(-dt * 5.5));
    this.started = true;
    const T = clamp(this.t, 0, JOURNEY_END);
    const time = reduced ? 0 : elapsed;
    const aspect = camera.aspect || 1;
    const k = smoothstep(0.75, 1.35, aspect);
    const cream = phase(T, 4.3, 5.6);

    this.updateCamera(T, time, k, camera);
    this.computePoses(T, time, k);
    this.updateStone(T, time);
    this.updateSaws(T, time);
    this.updateCurbs(T);
    this.updatePuffs(T);
    this.updateGround(T, cream);

    // Yorug'lik: kon/zavod — qorong'i studiya; obyekt — kun yorug'i
    const day = phase(T, 4.0, 5.2);
    this.hemi.intensity = lerp(0.05, 0.6, day);
    this.key.intensity = lerp(1.9, 2.1, day);
    // Heroda kalit chiroq blok atrofida sekin aylanadi — yuzalarda yaltirash "yuradi"
    const orbit = 1 - phase(T, 0.6, 1.3);
    this.key.position.set(
      -5 + 3 * Math.sin(time * 0.35) * orbit,
      8,
      6 + 2.5 * Math.cos(time * 0.35) * orbit,
    );
    this.key.color.setRGB(1, lerp(0.95, 0.88, day), lerp(0.88, 0.74, day), SRGBColorSpace);
    this.rim.intensity = lerp(1.2, 0.35, day);
    scene.environmentIntensity = lerp(0.22, 0.5, day);
    gl.toneMappingExposure = lerp(1, 1.12, cream);

    // Chang: sekin ko'tariladi, oxirida (krem fon) so'nadi
    this.dustMat.opacity = 0.5 * (1 - cream) * (1 - 0.6 * day);
    const dust = this.dust.geometry.getAttribute("position") as BufferAttribute;
    const ds = this.dustSeeds;
    for (let i = 0; i < dust.count; i += 1) {
      const a = ds[i * 4] ?? 0;
      const b = ds[i * 4 + 1] ?? 0;
      const c = ds[i * 4 + 2] ?? 0;
      const s = ds[i * 4 + 3] ?? 0;
      const rise = (time * (0.05 + 0.08 * s) + b) % 1;
      dust.setXYZ(
        i,
        -9 + 18 * a + 0.3 * Math.sin(time * 0.3 + s * 6.28),
        GROUND + 0.2 + 6.5 * rise,
        -12 + 16 * c + 0.3 * Math.cos(time * 0.25 + a * 6.28),
      );
    }
    dust.needsUpdate = true;
  }

  private updateCamera(T: number, time: number, k: number, camera: PerspectiveCamera): void {
    const u = T / JOURNEY_END;
    this.curves.narrow.pos.getPoint(u, tmpV);
    this.curves.wide.pos.getPoint(u, tmpV2);
    camera.position.lerpVectors(tmpV, tmpV2, k);
    this.curves.narrow.target.getPoint(u, tmpV);
    this.curves.wide.target.getPoint(u, tmpV2);
    lookTarget.lerpVectors(tmpV, tmpV2, k);
    // Jonli kamera: sichqoncha tomonga ozgina og'adi va sekin "nafas oladi"
    const sway = 1 - phase(T, 5, 6);
    camera.position.x += this.pointerX * 0.35 * sway;
    camera.position.y += (this.pointerY * 0.22 + 0.05 * Math.sin(time * 0.5)) * sway;
    camera.lookAt(lookTarget);
    const fov = lerp(CAMERA.narrow.fov, CAMERA.wide.fov, k);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  private computePoses(T: number, time: number, k: number): void {
    // Blok (stek): heroda sekin aylanadi, konga kelib yon yuzasini kameraga buradi
    const idle = 1 - phase(T, 0.15, 0.95);
    const stackYaw = lerp(-0.68, -2.05, phase(T, 0.25, 1.15)) + idle * 0.3 * Math.sin(time * 0.22);
    const explode = phase(T, 1.9, 2.15);
    yaw(tmpQ, stackYaw);
    for (let i = 0; i < COUNT; i += 1) {
      const p = this.stackPoses[i] as Pose;
      const z = (i - 2) * D * (1 + 0.65 * explode);
      p.pos.set(0, 0, z).applyQuaternion(tmpQ);
      p.quat.copy(tmpQ);
    }

    // Yelpig'ich: kartalardek ochiladi, sekin "suzadi"
    const fx = lerp(CAMERA.narrow.fan.x, CAMERA.wide.fan.x, k);
    const sx = lerp(CAMERA.narrow.fan.sx, CAMERA.wide.fan.sx, k);
    const sz = lerp(CAMERA.narrow.fan.sz, CAMERA.wide.fan.sz, k);
    const sy = lerp(CAMERA.narrow.fan.sy, CAMERA.wide.fan.sy, k);
    for (let i = 0; i < COUNT; i += 1) {
      const c = i - 2;
      const p = this.fanPoses[i] as Pose;
      p.pos.set(
        fx + c * sx,
        0.07 * Math.sin(time * 0.7 + i * 1.3),
        -c * c * sz - Math.abs(c) * 0.15,
      );
      yaw(p.quat, -c * sy + 0.04 * Math.sin(time * 0.5 + i));
    }

    // Yo'lak: yumshoq egri chiziq bo'ylab, kameradan uzoqqa
    for (let j = 0; j < COUNT + EXTRA; j += 1) {
      const p = this.laidPoses[j] as Pose;
      const x = 0.55 * Math.sin(0.42 * j - 0.3);
      const dx = 0.55 * 0.42 * Math.cos(0.42 * j - 0.3);
      p.pos.set(x, GROUND + 0.05 - D / 2, 2.4 - j * STEP);
      yaw(tmpQ2, -Math.atan2(dx, STEP));
      p.quat.copy(tmpQ2).multiply(tmpQ.setFromAxisAngle(X, -Math.PI / 2));
    }

    // Har plita: stek → yelpig'ich → yo'lak (navbat bilan, yoy bo'ylab)
    for (let i = 0; i < COUNT; i += 1) {
      const c = Math.abs(i - 2);
      const out = this.slabPoses[i] as Pose;
      const stack = this.stackPoses[i] as Pose;
      const fan = this.fanPoses[i] as Pose;
      const laid = this.laidPoses[i] as Pose;
      const a = smoothstep(2.15 + 0.07 * c, 2.72 + 0.07 * c, T);
      out.pos.lerpVectors(stack.pos, fan.pos, a);
      out.pos.y += Math.sin(Math.PI * a) * 0.45;
      out.quat.slerpQuaternions(stack.quat, fan.quat, a);
      const b = staggered(T, 3.1, 3.55, i, 0.09);
      if (b > 0) {
        out.pos.lerp(laid.pos, b);
        out.pos.y += Math.sin(Math.PI * b) * 1.7;
        out.quat.slerp(laid.quat, b);
      }
    }
  }

  private updateStone(T: number, time: number): void {
    const cut = T >= 1.95;
    this.block.visible = !cut;
    const stack = this.stackPoses[2] as Pose;
    this.block.position.copy(stack.pos);
    this.block.quaternion.copy(stack.quat);
    applyFinish(this.blockMat, QUARRY, this.tint);

    const converge = phase(T, 3.25, 3.75);
    for (let i = 0; i < COUNT; i += 1) {
      const slab = this.slabs[i] as Mesh;
      const p = this.slabPoses[i] as Pose;
      slab.visible = cut;
      slab.position.copy(p.pos);
      slab.quaternion.copy(p.quat);
      const c = Math.abs(i - 2);
      const f = smoothstep(2.6 + 0.12 * c, 2.95 + 0.12 * c, T);
      const params = mixParams(mixParams(SAWN, FAN_FINISHES[i] ?? SAWN, f), WALK, converge);
      applyFinish(this.slabMats[i] as MeshPhysicalMaterial, params, this.tint);

      // Kontakt soya: tik turganda; yotganda yo'qoladi
      const shadow = this.shadows[i] as Mesh;
      const lying = staggered(T, 3.1, 3.4, i, 0.09);
      shadow.visible = lying < 0.99;
      shadow.position.set(p.pos.x, GROUND + 0.006, p.pos.z);
      const e = tmpV.set(0, 0, 1).applyQuaternion(p.quat);
      shadow.rotation.set(-Math.PI / 2, 0, Math.atan2(e.x, e.z));
      shadow.scale.set(W * 1.45, D * 4.2, 1);
    }
    this.shadowMat.opacity = 0.42 * (1 - phase(T, 3.1, 3.5));

    // Sayqal chizig'i: sayqallangan plita yuzasi bo'ylab qayta-qayta sirpanadi
    const polish = smoothstep(2.6, 2.95, T) * (1 - converge);
    this.streak.uSweep.value = ((time * 0.32) % 1.7) - 0.35;
    this.streak.uAmp.value = 0.85 * polish;
    // Sayqallashda yuzadan suv oqadi, pastki chetidan tomchilaydi
    const water = smoothstep(2.62, 2.92, T) * (1 - phase(T, 3.12, 3.3));
    this.streak.uTime.value = time;
    this.streak.uWater.value = water;
    this.updateDrips(time, water);

    // Qo'shimcha plitalar osmondan tushib, yo'lakni davom ettiradi
    applyFinish(this.extraMat, WALK, this.tint);
    for (let e = 0; e < EXTRA; e += 1) {
      const slab = this.extras[e] as Mesh;
      const p = this.laidPoses[COUNT + e] as Pose;
      const s = staggered(T, 3.45, 3.78, e, 0.07);
      slab.visible = s > 0.001;
      if (!slab.visible) continue;
      slab.position.copy(p.pos);
      slab.position.y += (1 - s) * (1 - s) * 11;
      slab.quaternion.copy(p.quat);
      slab.rotateY((1 - s) * 0.6);
    }
  }

  /** Bordyurlar: yo'lakning ikki chetida, navbat bilan yerdan chiqadi. */
  private updateCurbs(T: number): void {
    const rise = phase(T, 4.15, 4.9);
    this.curbs.visible = rise > 0.001;
    if (!this.curbs.visible) return;
    applyFinish(this.curbMat, SAWN, [
      this.tint[0] * 1.05,
      this.tint[1] * 1.04,
      this.tint[2] * 1.02,
    ]);
    for (let j = 0; j < COUNT + EXTRA; j += 1) {
      const p = this.laidPoses[j] as Pose;
      const s = staggered(T, 4.15, 4.5, j, 0.035);
      for (let side = 0; side < 2; side += 1) {
        // Yo'lak yo'nalishida: plita eni chetidan biroz tashqarida
        tmpQ.copy(p.quat).multiply(tmpQ2.setFromAxisAngle(X, Math.PI / 2));
        tmpV.set((side ? 1 : -1) * (W / 2 + 0.12), 0, 0).applyQuaternion(tmpQ);
        tmpV.add(p.pos);
        tmpV.y = GROUND - 0.2 + s * 0.27;
        curbMatrix.compose(tmpV, tmpQ, CURB_SCALE);
        this.curbs.setMatrixAt(j * 2 + side, curbMatrix);
      }
    }
    this.curbs.instanceMatrix.needsUpdate = true;
  }

  private updateSaws(T: number, time: number): void {
    const fade = 1 - phase(T, 1.82, 2.02);
    this.sawMat.opacity = fade;
    const stackQ = (this.stackPoses[0] as Pose).quat;
    let active = 0;
    lookTarget.set(0, 0, 0);
    const fronts: Vector3[] = [];
    for (let b = 0; b < COUNT - 1; b += 1) {
      const saw = this.saws[b] as Mesh;
      const depth = staggered(T, 1.12, 1.72, b, 0.05) * H;
      saw.visible = depth > 0.001 && fade > 0.001;
      const z = (b - 1.5) * D;
      saw.position.set(0, H / 2 - depth / 2, z).applyQuaternion(stackQ);
      saw.quaternion.copy(stackQ);
      saw.scale.y = Math.max(depth, 0.001);
      if (depth > 0.001 && depth < H - 0.001) {
        // Kesish nuqtasi: blokning kameraga qaragan yon yuzasida
        const front = new Vector3(W / 2 + 0.02, H / 2 - depth, z).applyQuaternion(stackQ);
        fronts.push(front);
        lookTarget.add(front);
        active += 1;
      }
    }
    this.sawLight.intensity = active ? 3.2 * (0.85 + 0.15 * Math.sin(time * 40)) : 0;
    if (active)
      this.sawLight.position
        .copy(lookTarget.multiplyScalar(1 / active))
        .add(tmpV.set(0.5, 0.2, 0.4));

    // Uchqunlar: kesish nuqtalaridan otilib, og'irlik bilan tushadi
    const attr = this.sparks.geometry.getAttribute("position") as BufferAttribute;
    const seeds = this.sparkSeeds;
    const life = 0.55;
    for (let i = 0; i < attr.count; i += 1) {
      const front = fronts.length ? fronts[i % fronts.length] : undefined;
      if (!front) {
        attr.setXYZ(i, 0, -100, 0);
        continue;
      }
      const r1 = seeds[i * 4] ?? 0;
      const r2 = seeds[i * 4 + 1] ?? 0;
      const r3 = seeds[i * 4 + 2] ?? 0;
      const age = (time + (seeds[i * 4 + 3] ?? 0) * life) % life;
      tmpV.set(1.1 + 1.6 * r1, 0.5 + 1.5 * r2, (r3 - 0.5) * 1.2).applyQuaternion(stackQ);
      attr.setXYZ(
        i,
        front.x + tmpV.x * age,
        front.y + tmpV.y * age - 3 * age * age,
        front.z + tmpV.z * age,
      );
    }
    attr.needsUpdate = true;
    this.sparkMat.opacity = active ? 1 : 0;

    // Sovutish suvi: arradan keng yelpig'ich bo'lib sachraydi, tumandek tez so'nadi
    const spray = this.spray;
    const wet = 0.9;
    for (let i = 0; i < spray.count; i += 1) {
      const front = fronts.length ? fronts[i % fronts.length] : undefined;
      if (!front) {
        spray.hide(i);
        continue;
      }
      const age = (time * 0.8 + spray.seed(i, 3) * wet) % wet;
      tmpV
        .set(
          0.5 + 1.1 * spray.seed(i, 0),
          -0.3 + 1.2 * spray.seed(i, 1),
          (spray.seed(i, 2) - 0.5) * 2.6,
        )
        .applyQuaternion(stackQ);
      spray.set(
        i,
        front.x + tmpV.x * age,
        front.y + tmpV.y * age - 2.2 * age * age,
        front.z + tmpV.z * age,
      );
    }
    spray.commit();
    spray.material.opacity = active ? 0.55 : 0;
  }

  /** Sayqallangan plitaning pastki chetidan suv tomchilaydi. */
  private updateDrips(time: number, water: number): void {
    const drips = this.drips;
    drips.material.opacity = water;
    const slab = this.slabPoses[2] as Pose;
    const life = 0.75;
    for (let i = 0; i < drips.count; i += 1) {
      if (water < 0.01) {
        drips.hide(i);
        continue;
      }
      const age = (time + drips.seed(i, 3) * life) % life;
      tmpV
        .set((drips.seed(i, 0) - 0.5) * W * 0.9, -H / 2 - 4.5 * age * age, D / 2 + 0.02)
        .applyQuaternion(slab.quat)
        .add(slab.pos);
      drips.set(i, tmpV.x, Math.max(tmpV.y, GROUND + 0.02), tmpV.z);
    }
    drips.commit();
  }

  /** Plita yo'lakka "tushganda" — atrofga chang ko'tariladi (scroll bo'yicha, orqaga ham). */
  private updatePuffs(T: number): void {
    const puffs = this.puffs;
    for (let j = 0; j < COUNT + EXTRA; j += 1) {
      const land = j < COUNT ? 3.55 + 0.09 * j : 3.78 + 0.07 * (j - COUNT);
      const u = (T - land) / 0.28;
      const p = this.laidPoses[j] as Pose;
      for (let k = 0; k < PUFF; k += 1) {
        const i = j * PUFF + k;
        if (u <= 0 || u >= 1) {
          puffs.hide(i);
          continue;
        }
        const angle = (k / PUFF) * Math.PI * 2 + puffs.seed(i, 0) * 0.8;
        const grow = 1 - (1 - u) * (1 - u);
        const r = 0.9 + (0.6 + 0.8 * puffs.seed(i, 1)) * grow;
        puffs.set(
          i,
          p.pos.x + Math.cos(angle) * r * 1.1,
          GROUND + 0.12 + 0.5 * grow * puffs.seed(i, 2),
          p.pos.z + Math.sin(angle) * r * 1.5,
          (1 - u) * 0.75,
        );
      }
    }
    puffs.commit();
  }

  private updateGround(T: number, cream: number): void {
    // Heroda pol yo'q: sarlavha tosh ortida ko'rinib turishi kerak
    this.floorMat.opacity = phase(T, 0.45, 1.1);
    this.floorMat.color.copy(this.dark).lerp(this.light, cream);
    this.floorMat.envMapIntensity = lerp(0.3, 0.8, cream);
    const reveal = phase(T, 3.85, 4.85);
    this.paving.visible = reveal > 0.01;
    const s = Math.max(reveal, 0.02);
    this.pavingAlpha.repeat.set(1 / s, 1 / s);
    this.pavingAlpha.offset.set(0.5 - 0.5 / s, 0.5 - 0.5 / s);
  }

  /** Ishlov yorliqlari uchun ekrandagi joy (0…1) va ko'rinish. */
  labelAt(index: number, camera: PerspectiveCamera, out: { x: number; y: number }): number {
    const slab = this.slabPoses[LABEL_SLABS[index] ?? 2] as Pose;
    tmpV.copy(slab.pos);
    tmpV.y += H / 2 + 0.42;
    tmpV.project(camera);
    out.x = (tmpV.x + 1) / 2;
    out.y = (1 - tmpV.y) / 2;
    return bell(this.t, 3.02, 0.15, 0.3);
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
  }
}
