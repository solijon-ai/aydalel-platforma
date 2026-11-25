/**
 * "Blokdan uygacha" sahnasi (toza three.js): "Lego" modulli uy vaqt o'qi `T` bo'yicha
 * ko'z oldida quriladi — hech narsa almashmaydi, faqat qo'shiladi va o'zgaradi:
 *
 *   0  maydon     — bo'sh uchastka, armatura to'ri bog'lanadi
 *   1  poydevor   — to'r ustidan beton quyiladi (ho'l → quruq)
 *   2  bloklar    — zavod bloklari qator-qator, qulfdek terib boriladi (eshik, deraza o'rinlari bilan)
 *   3  armatura   — blok bo'shliqlariga po'lat sterjenlar tushiriladi
 *   4  beton      — devor ustidan belbog' quyiladi (shlang bo'ylab oqim), sterjenlar ko'milib ketadi
 *   5  tom        — tom plitasi yuqoridan tushib o'rnashadi
 *   6  tayyor uy  — suvoq pastdan yuqoriga, granit sokol, derazalar, eshik, granit yo'lak;
 *                   oqshom: derazalarda iliq chiroq yonadi
 *   7  oxiri      — sahna krem fonga erib, uy turlari kartalariga ulanadi
 *
 * Har kadr `update()` — faqat transformatsiya va material parametrlari.
 */

import {
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Scene,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { phase, staggered } from "@/lib/journey";
import { clamp, lerp, smoothstep } from "@/lib/stone";

/** Uy vaqt o'qining oxiri (6 bosqich + yakun). */
export const HOUSE_END = 7;

// Blok o'lchami (m): uzunligi, balandligi, qalinligi; devor — 7 qator
const BL = 0.8;
const BH = 0.4;
const BT = 0.3;
const COURSES = 7;
const WALL_H = BH * COURSES;
const SLAB_H = 0.35;
const GROUND = -SLAB_H;
const BEAM_H = 0.3;
const ROOF_Y = WALL_H + BEAM_H;

interface Opening {
  from: number;
  to: number;
  c0: number;
  c1: number;
  door?: boolean;
}

interface Wall {
  /** Devor o'q chizig'ining boshlanishi (y = 0) va yo'nalishi. */
  start: [number, number];
  dir: [number, number];
  blocks: number;
  /** Tashqi tomonga normal (suvoq paneli shu tomonga). */
  out: [number, number];
  openings: Opening[];
}

// Old (eshik + 2 deraza), o'ng, orqa, chap — perimetr bo'ylab tartib
const WALLS: Wall[] = [
  {
    start: [-4, 3.35],
    dir: [1, 0],
    blocks: 10,
    out: [0, 1],
    openings: [
      { from: 4, to: 5, c0: 0, c1: 5, door: true },
      { from: 1, to: 2, c0: 2, c1: 5 },
      { from: 7, to: 8, c0: 2, c1: 5 },
    ],
  },
  {
    start: [3.85, 3.2],
    dir: [0, -1],
    blocks: 8,
    out: [1, 0],
    openings: [{ from: 3, to: 4, c0: 2, c1: 5 }],
  },
  {
    start: [4, -3.35],
    dir: [-1, 0],
    blocks: 10,
    out: [0, -1],
    openings: [
      { from: 2, to: 3, c0: 2, c1: 5 },
      { from: 6, to: 7, c0: 2, c1: 5 },
    ],
  },
  {
    start: [-3.85, -3.2],
    dir: [0, 1],
    blocks: 8,
    out: [-1, 0],
    openings: [{ from: 3, to: 4, c0: 2, c1: 5 }],
  },
];

function isOpen(wall: Wall, i: number, c: number): boolean {
  return wall.openings.some((o) => i >= o.from && i <= o.to && c >= o.c0 && c <= o.c1);
}

/** Devor bo'yidagi nuqta (blok markazi `u` — devor boshidan masofa). */
function along(wall: Wall, u: number, y: number, out = 0): Vector3 {
  return new Vector3(
    wall.start[0] + wall.dir[0] * u + wall.out[0] * out,
    y,
    wall.start[1] + wall.dir[1] * u + wall.out[1] * out,
  );
}

function wallYaw(wall: Wall): number {
  return Math.atan2(-wall.dir[1], wall.dir[0]);
}

interface BlockSlot {
  pos: Vector3;
  yaw: number;
  start: number;
}

interface PanelSlot {
  pos: Vector3;
  yaw: number;
  length: number;
  course: number;
}

/** Beton teksturasi (kanvasda): mayda donalar va yumshoq dog'lar. */
function concreteTexture(): CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#bdb8b0";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 26; i += 1) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 20 + Math.random() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const shade = Math.random() > 0.5 ? "255,255,255" : "70,66,60";
      g.addColorStop(0, `rgba(${shade},0.08)`);
      g.addColorStop(1, `rgba(${shade},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    for (let i = 0; i < 2600; i += 1) {
      const v = 120 + Math.random() * 90;
      ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},${0.25 + Math.random() * 0.4})`;
      const d = Math.random() < 0.9 ? 1 : 2;
      ctx.fillRect(Math.random() * size, Math.random() * size, d, d);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  return texture;
}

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

/** "Lego" blok: quti + ustida ikkita qulf bo'rtig'i (bitta geometriya). */
function legoBlock(): BufferGeometry {
  const body = new BoxGeometry(BL - 0.02, BH - 0.02, BT - 0.01);
  const studs = [-0.2, 0.2].map((x) => {
    const stud = new CylinderGeometry(0.075, 0.075, 0.05, 18);
    stud.translate(x, BH / 2 - 0.01 + 0.025, 0);
    return stud;
  });
  const merged = mergeGeometries([body, ...studs]);
  body.dispose();
  studs.forEach((g) => g.dispose());
  return merged;
}

const CAMERA = {
  pos: [
    [10, 8, 14],
    [8, 5.5, 11],
    [11, 5, 9.5],
    [8.5, 9, 10],
    [-7, 8, 8.5],
    [-11, 6.5, 11],
    [-5, 2.4, 14],
    [4, 2.6, 15],
  ],
  target: [
    [0, 0, 0],
    [0, -0.2, 0],
    [0, 1.0, 0],
    [0, 1.8, 0],
    [0, 2.2, 0],
    [0, 1.8, 0],
    [0, 1.5, 0],
    [0, 1.4, 0],
  ],
} as const;

function curve(points: readonly (readonly number[])[]): CatmullRomCurve3 {
  return new CatmullRomCurve3(
    points.map(([x = 0, y = 0, z = 0]) => new Vector3(x, y, z)),
    false,
    "centripetal",
  );
}

const Y = new Vector3(0, 1, 0);
const tmpV = new Vector3();
const tmpV2 = new Vector3();
const target = new Vector3();
const right = new Vector3();
const up = new Vector3();
const tmpQ = new Quaternion();
const matrix = new Matrix4();
const scale = new Vector3();
const HIDDEN = new Vector3(0, 0, 0);

const WET = new Color("#6f6b64");
const DRY = new Color("#c4bfb6");

export interface HouseTextures {
  map: Texture;
  normal: Texture;
  rough: Texture;
}

export class HouseRig {
  readonly root = new Group();
  ready = false;

  private readonly disposables: { dispose: () => void }[] = [];
  private readonly concrete: CanvasTexture;
  private readonly rebarMat = new MeshStandardMaterial({
    color: new Color("#7a4a2e"),
    metalness: 0.65,
    roughness: 0.45,
  });
  private readonly gridBars: Mesh[] = [];
  private readonly slab: Mesh;
  private readonly slabMat: MeshStandardMaterial;
  private readonly blocks: InstancedMesh;
  private readonly blockMat: MeshStandardMaterial;
  private readonly slots: BlockSlot[] = [];
  private readonly rods: Mesh[] = [];
  private readonly rodSpots: Vector3[] = [];
  private readonly beams: Mesh[] = [];
  private readonly beamMat: MeshStandardMaterial;
  private readonly stream: Mesh;
  private readonly roof: Group;
  private readonly roofCap: Mesh;
  private readonly panels: InstancedMesh;
  private readonly plinth: InstancedMesh;
  private readonly panelSlots: PanelSlot[] = [];
  private readonly plinthSlots: PanelSlot[] = [];
  private readonly plinthMat = new MeshPhysicalMaterial({
    color: new Color("#5d646c"),
    roughness: 0.35,
    clearcoat: 0.6,
  });
  private readonly walkMat = new MeshPhysicalMaterial({
    color: new Color("#8d97a2"),
    roughness: 0.55,
  });
  private readonly glassMat = new MeshPhysicalMaterial({
    color: new Color("#1f2933"),
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1,
    emissive: new Color("#ffbf78"),
    emissiveIntensity: 0,
  });
  private readonly frameMat = new MeshStandardMaterial({
    color: new Color("#2b2e33"),
    roughness: 0.5,
  });
  private readonly doorMat = new MeshStandardMaterial({
    color: new Color("#6b4a33"),
    roughness: 0.55,
  });
  private readonly finishes: Group = new Group();
  private readonly walk: Mesh[] = [];
  private readonly bushes: Mesh[] = [];
  private readonly floorMat: MeshStandardMaterial;
  private readonly sun = new DirectionalLight("#fff2e0", 2.4);
  private readonly hemi = new HemisphereLight("#fff6ea", "#b7a68c", 0.9);
  private readonly lamp = new PointLight("#ffb468", 0, 8, 1.8);
  private readonly pos = curve(CAMERA.pos);
  private readonly tgt = curve(CAMERA.target);

  private t = 0;
  private started = false;
  private pointerX = 0;
  private pointerY = 0;

  constructor(lowPower: boolean) {
    this.concrete = concreteTexture();
    this.disposables.push(this.concrete, this.rebarMat, this.plinthMat, this.walkMat);
    this.disposables.push(this.glassMat, this.frameMat, this.doorMat);

    // Quyosh (soyalar bilan) va osmon yorug'i
    this.sun.position.set(8, 12, 6);
    this.sun.castShadow = true;
    const shadowSize = lowPower ? 1024 : 2048;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const cam = this.sun.shadow.camera;
    cam.left = -10;
    cam.right = 10;
    cam.top = 10;
    cam.bottom = -10;
    cam.near = 1;
    cam.far = 40;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.lamp.position.set(0, 2.6, 3.9);
    this.root.add(this.sun, this.sun.target, this.hemi, this.lamp);

    // Yer: och qum rang, chetga shaffoflashadi
    const floorAlpha = radialAlpha(0.45);
    this.floorMat = new MeshStandardMaterial({
      color: new Color("#d8ccb6"),
      roughness: 1,
      transparent: true,
      alphaMap: floorAlpha,
    });
    const floor = new Mesh(new CircleGeometry(22, 72), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = GROUND - 0.002;
    floor.receiveShadow = true;
    this.root.add(floor);
    this.disposables.push(floorAlpha, this.floorMat, floor.geometry);

    // Poydevor armatura to'ri
    const barX = new BoxGeometry(8.4, 0.028, 0.028);
    const barZ = new BoxGeometry(0.028, 0.028, 7.2);
    for (let i = 0; i < 9; i += 1) {
      const bar = new Mesh(barX, this.rebarMat);
      bar.position.set(0, -0.2, -3.2 + i * 0.8);
      this.gridBars.push(bar);
    }
    for (let i = 0; i < 9; i += 1) {
      const bar = new Mesh(barZ, this.rebarMat);
      bar.position.set(-4 + i, -0.16, 0);
      this.gridBars.push(bar);
    }
    this.gridBars.forEach((b) => {
      b.castShadow = true;
      this.root.add(b);
    });
    this.disposables.push(barX, barZ);

    // Poydevor plitasi (beton "to'ladi")
    const slabTex = this.concrete.clone();
    slabTex.repeat.set(4, 3.5);
    this.slabMat = new MeshStandardMaterial({ map: slabTex, color: WET.clone(), roughness: 0.3 });
    this.slab = new Mesh(new BoxGeometry(8.8, SLAB_H, 7.6), this.slabMat);
    this.slab.receiveShadow = true;
    this.slab.castShadow = true;
    this.root.add(this.slab);
    this.disposables.push(slabTex, this.slabMat, this.slab.geometry);

    // Bloklar (bitta instanced mesh): qator bo'yicha, perimetr tartibida
    for (let c = 0; c < COURSES; c += 1) {
      for (const wall of WALLS) {
        for (let i = 0; i < wall.blocks; i += 1) {
          if (isOpen(wall, i, c)) continue;
          this.slots.push({
            pos: along(wall, BL * (i + 0.5), BH * (c + 0.5)),
            yaw: wallYaw(wall),
            start: 0,
          });
        }
      }
    }
    this.slots.forEach((slot, k) => {
      slot.start = 1.72 + 1.42 * (k / this.slots.length);
    });
    const blockGeo = legoBlock();
    const blockTex = this.concrete.clone();
    blockTex.repeat.set(0.6, 0.35);
    this.blockMat = new MeshStandardMaterial({
      map: blockTex,
      color: DRY.clone(),
      roughness: 0.92,
    });
    this.blocks = new InstancedMesh(blockGeo, this.blockMat, this.slots.length);
    this.blocks.castShadow = true;
    this.blocks.receiveShadow = true;
    this.root.add(this.blocks);
    this.disposables.push(blockGeo, blockTex, this.blockMat);

    // Vertikal armatura: devorlarning ochiq bo'lmagan joylarida
    const rodGeo = new CylinderGeometry(0.024, 0.024, WALL_H + 0.3, 8);
    for (const wall of WALLS) {
      const picks = wall.blocks === 10 ? [0, 3, 6, 9] : [1, 6];
      for (const i of picks) {
        if ([...Array(COURSES).keys()].some((c) => isOpen(wall, i, c))) continue;
        this.rodSpots.push(along(wall, BL * (i + 0.5), 0));
      }
    }
    for (let i = 0; i < this.rodSpots.length; i += 1) {
      const rod = new Mesh(rodGeo, this.rebarMat);
      rod.castShadow = true;
      rod.visible = false;
      this.rods.push(rod);
      this.root.add(rod);
    }
    this.disposables.push(rodGeo);

    // Belbog' (devor ustida quyiladigan beton) — 4 bo'lak, perimetr bo'ylab o'sadi
    const beamTex = this.concrete.clone();
    beamTex.repeat.set(3, 0.4);
    this.beamMat = new MeshStandardMaterial({ map: beamTex, color: WET.clone(), roughness: 0.3 });
    const beamGeo = new BoxGeometry(1, BEAM_H, BT + 0.02);
    for (let i = 0; i < WALLS.length; i += 1) {
      const beam = new Mesh(beamGeo, this.beamMat);
      beam.castShadow = true;
      beam.receiveShadow = true;
      beam.visible = false;
      this.beams.push(beam);
      this.root.add(beam);
    }
    this.disposables.push(beamTex, this.beamMat, beamGeo);

    // Beton oqimi (nasos shlangidan)
    const streamGeo = new CylinderGeometry(0.07, 0.09, 1, 12, 1, true);
    streamGeo.translate(0, 0.5, 0);
    const streamMat = new MeshStandardMaterial({ color: WET.clone(), roughness: 0.18 });
    this.stream = new Mesh(streamGeo, streamMat);
    this.disposables.push(streamMat);
    this.stream.visible = false;
    this.root.add(this.stream);
    this.disposables.push(streamGeo);

    // Tom: beton plita + qora membrana
    this.roof = new Group();
    const roofTex = this.concrete.clone();
    roofTex.repeat.set(4, 3.5);
    const roofMat = new MeshStandardMaterial({ map: roofTex, color: DRY.clone(), roughness: 0.9 });
    const roofSlab = new Mesh(new BoxGeometry(9.3, 0.26, 8.3), roofMat);
    roofSlab.castShadow = true;
    roofSlab.receiveShadow = true;
    const capMat = new MeshStandardMaterial({ color: new Color("#2c2f33"), roughness: 0.7 });
    this.roofCap = new Mesh(new BoxGeometry(9.36, 0.1, 8.36), capMat);
    this.roofCap.position.y = 0.17;
    this.roofCap.castShadow = true;
    this.roof.add(roofSlab, this.roofCap);
    this.roof.visible = false;
    this.root.add(this.roof);
    this.disposables.push(roofTex, roofMat, roofSlab.geometry, capMat, this.roofCap.geometry);

    // Suvoq panellari (qator bo'yicha yaxlit bo'laklar) va granit sokol (1-qator)
    for (const wall of WALLS) {
      for (let c = 0; c < COURSES; c += 1) {
        let run = -1;
        for (let i = 0; i <= wall.blocks; i += 1) {
          const solid = i < wall.blocks && !isOpen(wall, i, c);
          if (solid && run < 0) run = i;
          if (!solid && run >= 0) {
            const length = (i - run) * BL;
            const slot: PanelSlot = {
              pos: along(wall, run * BL + length / 2, BH * (c + 0.5), BT / 2 + 0.022),
              yaw: wallYaw(wall),
              length: length + (c === 0 ? 0.02 : 0),
              course: c,
            };
            (c === 0 ? this.plinthSlots : this.panelSlots).push(slot);
            run = -1;
          }
        }
      }
    }
    const unit = new BoxGeometry(1, 1, 1);
    const panelMat = new MeshStandardMaterial({ color: new Color("#efe9df"), roughness: 0.95 });
    this.panels = new InstancedMesh(unit, panelMat, this.panelSlots.length);
    this.plinth = new InstancedMesh(unit, this.plinthMat, this.plinthSlots.length);
    for (const mesh of [this.panels, this.plinth]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.visible = false;
      this.root.add(mesh);
    }
    this.disposables.push(unit, panelMat);

    // Derazalar, eshik, yo'lak, butalar
    for (const wall of WALLS) {
      for (const o of wall.openings) {
        const width = (o.to - o.from + 1) * BL;
        const height = (o.c1 - o.c0 + 1) * BH;
        const center = along(wall, o.from * BL + width / 2, o.c0 * BH + height / 2);
        const frame = new Mesh(new BoxGeometry(width, height, 0.06), this.frameMat);
        const fill = new Mesh(
          new BoxGeometry(width - 0.12, height - (o.door ? 0.06 : 0.12), 0.08),
          o.door ? this.doorMat : this.glassMat,
        );
        const parts = [frame, fill];
        if (!o.door) {
          // Deraza to'siqlari (impost): shisha "qog'oz" emas, haqiqiy romga o'xshasin
          parts.push(
            new Mesh(new BoxGeometry(0.05, height - 0.12, 0.11), this.frameMat),
            new Mesh(new BoxGeometry(width - 0.12, 0.05, 0.11), this.frameMat),
          );
        }
        for (const part of parts) {
          part.position.copy(center);
          part.rotation.y = wallYaw(wall);
          part.castShadow = true;
          this.finishes.add(part);
          this.disposables.push(part.geometry);
        }
      }
    }
    this.finishes.visible = false;
    this.root.add(this.finishes);

    const walkGeo = new BoxGeometry(1.7, 0.1, 1.1);
    for (let j = 0; j < 4; j += 1) {
      const stone = new Mesh(walkGeo, this.walkMat);
      stone.receiveShadow = true;
      stone.castShadow = true;
      stone.visible = false;
      this.walk.push(stone);
      this.root.add(stone);
    }
    const bushGeo = new SphereGeometry(0.45, 20, 14);
    const bushMat = new MeshStandardMaterial({ color: new Color("#5d7447"), roughness: 0.9 });
    for (const [x, z, r] of [
      [-2.6, 4.1, 1],
      [-3.3, 3.95, 0.75],
      [2.6, 4.1, 1],
      [3.3, 3.95, 0.8],
    ] as const) {
      const bush = new Mesh(bushGeo, bushMat);
      bush.position.set(x, GROUND + 0.3 * r, z);
      bush.userData.r = r;
      bush.castShadow = true;
      bush.visible = false;
      this.bushes.push(bush);
      this.root.add(bush);
    }
    this.disposables.push(walkGeo, bushGeo, bushMat);
    this.root.visible = false;
  }

  /** Granit (sokol va yo'lak) teksturalari yuklangach — sahna ko'rinadi. */
  setTextures(t: HouseTextures): void {
    for (const mat of [this.plinthMat, this.walkMat]) {
      mat.map = t.map;
      mat.normalMap = t.normal;
      mat.roughnessMap = t.rough;
      mat.needsUpdate = true;
    }
    this.root.visible = true;
    this.ready = true;
  }

  setPointer(x: number, y: number): void {
    this.pointerX = clamp(x, -1, 1);
    this.pointerY = clamp(y, -1, 1);
  }

  update(
    targetT: number,
    dt: number,
    elapsed: number,
    camera: PerspectiveCamera,
    scene: Scene,
    reduced: boolean,
  ): void {
    if (!this.started || reduced || Math.abs(targetT - this.t) > 1.5) this.t = targetT;
    else this.t += (targetT - this.t) * (1 - Math.exp(-dt * 5.5));
    this.started = true;
    const T = clamp(this.t, 0, HOUSE_END);
    const time = reduced ? 0 : elapsed;

    this.updateCamera(T, time, camera);
    this.updateFoundation(T, time);
    this.updateBlocks(T);
    this.updateRods(T);
    this.updateBeam(T, time);
    this.updateRoof(T);
    this.updateFinish(T, time);

    // Kun → oqshom: quyosh pasayib, iliqlashadi; osmon yorug'i susayadi
    const dusk = phase(T, 5.6, 6.6);
    this.sun.position.set(lerp(8, 13, dusk), lerp(12, 3.6, dusk), lerp(6, 3, dusk));
    this.sun.color.setRGB(1, lerp(0.95, 0.72, dusk), lerp(0.88, 0.45, dusk), SRGBColorSpace);
    this.sun.intensity = lerp(2.4, 1.9, dusk);
    this.hemi.intensity = lerp(0.95, 0.42, dusk);
    scene.environmentIntensity = lerp(0.5, 0.3, dusk);
  }

  private updateCamera(T: number, time: number, camera: PerspectiveCamera): void {
    const u = T / HOUSE_END;
    const aspect = camera.aspect || 1;
    const k = smoothstep(0.75, 1.35, aspect);
    this.tgt.getPoint(u, target);
    this.pos.getPoint(u, tmpV);
    // Telefonda uzoqroqdan (uy to'liq sig'sin)
    tmpV.sub(target).multiplyScalar(lerp(2.05, 1, k));
    // Jonli kamera: sekin aylanib "suzadi" va sichqonchaga ozgina og'adi
    tmpV.applyAxisAngle(Y, 0.05 * Math.sin(time * 0.15) + this.pointerX * 0.06);
    tmpV.y += this.pointerY * 0.4;
    camera.position.copy(target).add(tmpV);
    camera.lookAt(target);
    const fov = lerp(48, 32, k);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // Matn uchun joy: kengda uy o'ngga, telefonda yuqoriga suriladi
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    const dist = tmpV.length();
    const halfH = dist * Math.tan((camera.fov * Math.PI) / 360);
    const halfW = halfH * aspect;
    tmpV2
      .copy(right)
      .multiplyScalar(-0.3 * halfW * k)
      .addScaledVector(up, -0.3 * halfH * (1 - k));
    camera.position.add(tmpV2);
    camera.updateMatrixWorld();
  }

  private updateFoundation(T: number, time: number): void {
    // Armatura to'ri: bog'lab chiqiladi (har sterjen navbat bilan "cho'ziladi")
    this.gridBars.forEach((bar, i) => {
      const s = staggered(T, 0.1, 0.32, i, 0.035);
      bar.visible = s > 0.001;
      if (i < 9) bar.scale.set(Math.max(s, 0.001), 1, 1);
      else bar.scale.set(1, 1, Math.max(s, 0.001));
    });
    // Beton quyiladi: plita yuqoriga "to'ladi"; ho'l (to'q, yaltiroq) → quruq (och, xira)
    const fill = phase(T, 0.85, 1.45);
    this.slab.visible = fill > 0.001;
    this.slab.scale.y = Math.max(fill, 0.001);
    this.slab.position.y = GROUND + (SLAB_H * fill) / 2;
    const dry = phase(T, 1.45, 2.1);
    this.slabMat.color.copy(WET).lerp(DRY, dry);
    this.slabMat.roughness = lerp(0.25, 0.9, dry);

    // Plita quyilayotganda oqim ilon izi bo'ylab yuradi
    const pouring = T > 0.85 && T < 1.45;
    if (pouring) {
      const p = (T - 0.85) / 0.6;
      const row = Math.min(5, Math.floor(p * 6));
      const across = (p * 6 - row) * 2 - 1;
      const x = (row % 2 ? -across : across) * 3.6;
      const z = -3 + row * 1.2;
      this.placeStream(x, GROUND + SLAB_H * fill, z, time);
    } else if (!(T > 4.05 && T < 4.75)) {
      this.stream.visible = false;
    }
  }

  private placeStream(x: number, y: number, z: number, time: number): void {
    const top = 7.5;
    this.stream.visible = true;
    this.stream.position.set(x + 0.02 * Math.sin(time * 9), y, z);
    this.stream.scale.set(1, top - y, 1);
  }

  private updateBlocks(T: number): void {
    const mesh = this.blocks;
    this.slots.forEach((slot, k) => {
      const s = smoothstep(slot.start, slot.start + 0.11, T);
      if (s <= 0.0005) {
        matrix.compose(slot.pos, tmpQ.identity(), HIDDEN);
      } else {
        // Yuqoridan tushib, burilib "qulflanadi"
        const fall = (1 - s) * (1 - s);
        tmpV.copy(slot.pos);
        tmpV.y += fall * 2.4;
        tmpQ.setFromAxisAngle(Y, slot.yaw + fall * 0.7);
        scale.setScalar(0.6 + 0.4 * s);
        matrix.compose(tmpV, tmpQ, scale);
      }
      mesh.setMatrixAt(k, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  private updateRods(T: number): void {
    this.rods.forEach((rod, i) => {
      const s = staggered(T, 3.28, 3.5, i, 0.03);
      rod.visible = s > 0.001 && T < 4.9;
      const spot = this.rodSpots[i];
      if (!spot) return;
      const final = (WALL_H + 0.3) / 2 - 0.3;
      rod.position.set(spot.x, final + (1 - s) * (1 - s) * 7, spot.z);
    });
  }

  private updateBeam(T: number, time: number): void {
    const p = phase(T, 4.05, 4.75) * WALLS.length;
    let head: Vector3 | null = null;
    WALLS.forEach((wall, i) => {
      const beam = this.beams[i] as Mesh;
      const f = clamp(p - i);
      beam.visible = f > 0.001;
      const length = wall.blocks * BL;
      const mid = along(wall, (length * f) / 2, WALL_H + BEAM_H / 2);
      beam.position.copy(mid);
      beam.rotation.y = wallYaw(wall);
      beam.scale.set(Math.max(length * f, 0.001), 1, 1);
      if (f > 0 && f < 1) head = along(wall, length * f, WALL_H + BEAM_H);
    });
    const dry = phase(T, 4.75, 5.3);
    this.beamMat.color.copy(WET).lerp(DRY, dry);
    this.beamMat.roughness = lerp(0.25, 0.9, dry);
    const h = head as Vector3 | null;
    if (h) this.placeStream(h.x, h.y, h.z, time);
    else if (!(T > 0.85 && T < 1.45)) this.stream.visible = false;
  }

  private updateRoof(T: number): void {
    const s = phase(T, 4.95, 5.45);
    this.roof.visible = s > 0.001;
    const fall = (1 - s) * (1 - s);
    this.roof.position.set(0, ROOF_Y + 0.13 + fall * 6, 0);
    this.roof.rotation.set(fall * 0.08, fall * 0.25, 0);
    this.roofCap.visible = T > 5.4;
  }

  private updateFinish(T: number, time: number): void {
    // Suvoq: pastdan yuqoriga qator-qator; sokol — granit
    const plaster = (slots: PanelSlot[], mesh: InstancedMesh) => {
      let any = false;
      slots.forEach((slot, k) => {
        const s = smoothstep(5.58 + slot.course * 0.07, 5.72 + slot.course * 0.07, T);
        any ||= s > 0.001;
        tmpQ.setFromAxisAngle(Y, slot.yaw);
        scale.set(slot.length, Math.max(BH * s, 0.0001), 0.045);
        tmpV.copy(slot.pos);
        tmpV.y = slot.course * BH + (BH * s) / 2;
        matrix.compose(tmpV, tmpQ, scale);
        mesh.setMatrixAt(k, matrix);
      });
      mesh.visible = any;
      mesh.instanceMatrix.needsUpdate = true;
    };
    plaster(this.panelSlots, this.panels);
    plaster(this.plinthSlots, this.plinth);

    // Derazalar va eshik; oqshomda ichkarida iliq chiroq yonadi
    const fit = phase(T, 5.85, 6.05);
    this.finishes.visible = fit > 0.001;
    const glow = phase(T, 6.05, 6.6);
    this.glassMat.emissiveIntensity = glow * (0.85 + 0.04 * Math.sin(time * 2));
    this.lamp.intensity = glow * 6;

    // Granit yo'lak (tosh hikoyasining davomi) va butalar
    this.walk.forEach((stone, j) => {
      const s = staggered(T, 6.0, 6.16, j, 0.06);
      stone.visible = s > 0.001;
      stone.position.set(0, GROUND + 0.03 + (1 - s) * (1 - s) * 3, 3.35 + 0.95 + j * 1.25);
    });
    this.bushes.forEach((bush, j) => {
      const s = staggered(T, 6.15, 6.35, j, 0.04);
      bush.visible = s > 0.001;
      const r = Number(bush.userData.r ?? 1);
      bush.scale.setScalar(Math.max(s, 0.001) * r);
    });
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
  }
}
