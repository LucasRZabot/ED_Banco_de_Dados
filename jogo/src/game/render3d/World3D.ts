import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { colored, merge, place } from "./geo";
import { buildChunkGeometry } from "./terrainMesh";
import { groundMaterial, loadGroundTextures, rockMaterial, type GroundTextures } from "./terrainPbr";
import { Structures } from "./structures";
import { grassMaterial, makeAlphaTexture, propMaterial, reflectiveWaterShader, terrainMaterial, treeMaterial, waterMaterial, type Surface } from "./shaders";
import type { Reflector } from "three/examples/jsm/objects/Reflector.js";
import type { FxTier } from "../settings";
import { CHUNK, getChunkProps, pruneChunkProps, resetChunkProps, type Prop, type PropKind } from "../world/props";
import { getWorldSeed } from "../world/terrain";
import { ExternalProps } from "./externalProps";
import { envReady, getEnv, loadEnvNear, type EnvId, type EnvLod } from "./envModels";

type Lod = 0 | 1 | 2;

interface Chunk {
  cx: number;
  cz: number;
  lod: Lod;
  smooth: boolean;
  mesh: THREE.Mesh;
}

type Role = "tree" | "prop" | "rock" | "grass" | "bush";

/** Small foliage lives on this layer so the planar reflection (which renders layer 0 only) skips it. */
export const DETAIL_LAYER = 1;

interface KindSet {
  role: Role;
  mesh: THREE.InstancedMesh;
  count: number;
  cap: number;
}

export interface WorldOptions {
  radius: number;
  grassRadius: number;
  grassDensity: number;
  /** Chunk distance up to which props keep their full-detail model. */
  lodNear: number;
  /** Time budget (ms) for chunk generation per frame. */
  budgetMs: number;
  /** Hard cap on chunks generated per frame, so GPU uploads are spread out too. */
  maxPerFrame: number;
}

export interface ViewInfo {
  x: number;
  z: number;
  /** Unit forward vector on the ground plane. */
  fx: number;
  fz: number;
  /** Horizontal half field of view, radians. */
  halfFov: number;
  /** Duration of the previous frame, so a slow device can generate proportionally more per frame. */
  frameMs: number;
}

const FOLIAGE_A = new THREE.Color("#79cc4f");
const FOLIAGE_B = new THREE.Color("#3f9a3a");
const PINE_A = new THREE.Color("#3a8f55");
const PINE_B = new THREE.Color("#25683f");
const SNOW = new THREE.Color("#e8f0f8");
const ROCK_A = new THREE.Color("#a3a8b0");
const ROCK_B = new THREE.Color("#6f7683");
const STONE_A = new THREE.Color("#e0d6bb");
const STONE_B = new THREE.Color("#b9ae92");
const WOOD_A = new THREE.Color("#ffffff");
const WOOD_B = new THREE.Color("#d9cbb4");
const GRASS_A = new THREE.Color("#7fd04c");
const GRASS_B = new THREE.Color("#4aa83c");
const FLOWERS = ["#ff7aa8", "#ffe14d", "#ffffff", "#9d7bff", "#ff9a4d"].map((c) => new THREE.Color(c));

const key = (cx: number, cz: number) => `${cx},${cz}`;

const TRUNK = "#7a5230";

/** Vertex colour plus a per-vertex flag telling the shader whether the instance tint applies (1) or not (0). */
function part(g: THREE.BufferGeometry, color: string, tinted: boolean): THREE.BufferGeometry {
  colored(g, color);
  g.setAttribute("tintMask", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(tinted ? 1 : 0), 1));
  return g;
}

/**
 * Builds all the reusable prop geometry once; flat shaded, low-poly, nothing cubic about the nature.
 * Trees carry their own trunk (one draw call per tree set) and come in 3 detail levels so distant forests stay cheap.
 */
function propGeometries() {
  const ico = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
  const cyl = (rt: number, rb: number, h: number, seg: number, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  const cone = (r: number, h: number, seg: number, open = false) => new THREE.ConeGeometry(r, h, seg, 1, open);
  const tree = (...parts: THREE.BufferGeometry[]) => merge(parts);
  const trunk = (seg: number, open: boolean) => part(place(cyl(0.15, 0.27, 2.2, seg, open), { y: 1.1 }), TRUNK, false);

  const oak0 = tree(
    trunk(6, false),
    part(place(ico(1.65), { y: 3.1, sy: 0.92 }), "#ffffff", true),
    part(place(ico(1.15, 0), { x: -1.0, y: 2.55, z: 0.5 }), "#ffffff", true),
    part(place(ico(1.05, 0), { x: 0.95, y: 2.65, z: -0.55 }), "#ffffff", true),
  );
  const oak1 = tree(trunk(4, true), part(place(ico(1.75, 0), { y: 3.0, sy: 0.9 }), "#ffffff", true), part(place(ico(1.1, 0), { x: -1.0, y: 2.5, z: 0.5 }), "#ffffff", true));
  const oak2 = tree(part(place(cyl(0.2, 0.3, 2.2, 3, true), { y: 1.1 }), TRUNK, false), part(place(new THREE.OctahedronGeometry(2.0, 0), { y: 3.1, sy: 0.9 }), "#ffffff", true));

  const pine0 = tree(
    trunk(6, false),
    part(place(cone(1.75, 2.3, 7), { y: 2.6 }), "#ffffff", true),
    part(place(cone(1.35, 2.1, 7), { y: 3.85 }), "#ffffff", true),
    part(place(cone(0.9, 1.9, 7), { y: 5.0 }), "#ffffff", true),
  );
  const pine1 = tree(
    trunk(4, true),
    part(place(cone(1.75, 2.3, 5, true), { y: 2.6 }), "#ffffff", true),
    part(place(cone(1.35, 2.1, 5, true), { y: 3.85 }), "#ffffff", true),
    part(place(cone(0.9, 1.9, 5, true), { y: 5.0 }), "#ffffff", true),
  );
  const pine2 = tree(part(place(cone(1.7, 5.4, 5, true), { y: 3.2 }), "#ffffff", true), part(place(cyl(0.2, 0.3, 1.2, 3, true), { y: 0.6 }), TRUNK, false));

  const rock0 = merge([place(new THREE.DodecahedronGeometry(1, 0), { y: 0.45, sy: 0.7, sz: 0.85 }), place(new THREE.DodecahedronGeometry(0.55, 0), { x: 0.9, y: 0.2, z: 0.3 })]);
  const rock1 = merge([place(new THREE.DodecahedronGeometry(1, 0), { y: 0.45, sy: 0.7, sz: 0.85 })]);
  const rock2 = merge([place(new THREE.OctahedronGeometry(1, 0), { y: 0.4, sy: 0.6 })]);
  const bush0 = merge([place(ico(0.75), { y: 0.45, sy: 0.75 }), place(ico(0.5, 0), { x: 0.55, y: 0.3, z: 0.2 })]);
  const bush1 = merge([place(ico(0.8, 0), { y: 0.45, sy: 0.75 })]);
  const grass0 = merge([
    place(cone(0.07, 0.75, 3, true), { y: 0.37, rz: 0.12 }),
    place(cone(0.07, 0.6, 3, true), { x: 0.1, y: 0.3, z: 0.05, rz: -0.2 }),
    place(cone(0.07, 0.68, 3, true), { x: -0.08, y: 0.34, z: -0.07, rx: 0.2 }),
  ]);
  const grass1 = merge([place(cone(0.14, 0.7, 3, true), { y: 0.35 })]);
  const flower = merge([place(new THREE.OctahedronGeometry(0.14, 0), { y: 0.5 }), place(cone(0.05, 0.4, 3, true), { y: 0.2 })]);
  const column = merge([
    place(new THREE.CylinderGeometry(0.5, 0.58, 3.6, 8), { y: 1.8 }),
    place(new THREE.BoxGeometry(1.5, 0.35, 1.5), { y: 0.17 }),
    place(new THREE.BoxGeometry(1.35, 0.3, 1.35), { y: 3.7 }),
  ]);
  const wall = merge([
    place(new THREE.BoxGeometry(3.4, 1.7, 0.8), { y: 0.85 }),
    place(new THREE.BoxGeometry(1.1, 0.8, 0.8), { x: -1.0, y: 2.05, rz: 0.1 }),
    place(new THREE.BoxGeometry(0.8, 0.5, 0.8), { x: 0.9, y: 1.95, rz: -0.15 }),
  ]);
  return { oak0, oak1, oak2, pine0, pine1, pine2, rock0, rock1, rock2, bush0, bush1, grass0, grass1, flower, column, wall };
}

/** Two crossed alpha-tested quads, used for grass on the PBR tiers instead of the solid blade cones. */
function grassCardGeometry(w: number, h: number) {
  const a = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const out = mergeGeometries([a, b], false)!;
  a.dispose();
  b.dispose();
  return out;
}

interface MaterialSet {
  chunk: Surface;
  tree: Surface;
  prop: Surface;
  rock: Surface;
  grass: Surface;
  grassCard: Surface;
  bush: Surface;
}

const WATER_SIZE = 960;
const WATER_SEG = 60;
const VIEW_MARGIN = 0.5;

/** Cheap deterministic [0,1) hash of a position, used to thin out grass without touching the prop data. */
const thin = (x: number, z: number) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Streams terrain chunks around the player and renders props with instancing. */
export class World3D {
  readonly group = new THREE.Group();
  readonly water: THREE.Mesh;
  private chunks = new Map<string, Chunk>();
  private mats: MaterialSet[];
  private chunkMat: Surface;
  private level: FxTier = 0;
  private ground: GroundTextures | null = null;
  private groundSize = 0;
  private grassSolid: THREE.BufferGeometry[] = [];
  private grassCards: THREE.BufferGeometry[];
  private reflector: Reflector | null = null;
  private reflectorLoading = false;
  private reflectionScale = 0;
  private reflectionSize = new THREE.Vector2(1, 1);
  private sets = new Map<string, KindSet>();
  private structures: Structures | null = null;
  private ext: ExternalProps;
  /** Procedural geometry kept so Auto/Baixo can restore the flat trees and rocks after a heavy tier. */
  private flatGeo = new Map<string, THREE.BufferGeometry>();
  private envOn = false;
  private envLoading = false;
  private seed = -1;
  private centre = { cx: 1e9, cz: 1e9 };
  private order: { cx: number; cz: number; d: number }[] = [];
  private dirty = true;
  private lastRebuild = 0;
  private lastView = { x: 1e9, z: 1e9, fx: 0, fz: 1 };
  private view: ViewInfo | null = null;
  private waterGeo: THREE.PlaneGeometry;
  private waterScale = 1;
  private shadowTier: FxTier = 0;
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  private textures: THREE.Texture[] = [];
  private disposed = false;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private tmpC = new THREE.Color();
  private yAxis = new THREE.Vector3(0, 1, 0);
  stats = { chunks: 0, instances: 0, genMs: 0, maxGenMs: 0, byKind: {} as Record<string, number> };

  constructor(private opts: WorldOptions) {
    const g = propGeometries();
    const blades = makeAlphaTexture("grass");
    this.mats = ([0, 1] as FxTier[]).map((l) => ({
      chunk: terrainMaterial(l),
      tree: treeMaterial(l),
      prop: propMaterial(l),
      rock: propMaterial(l),
      grass: grassMaterial(l),
      grassCard: grassMaterial(l, 0.3, 2.3, blades),
      bush: grassMaterial(l, 0.05, 1.6),
    }));
    this.chunkMat = this.mats[0].chunk;
    this.grassCards = [grassCardGeometry(1.1, 0.9), grassCardGeometry(1.3, 0.8)];
    this.grassSolid = [g.grass0, g.grass1];
    this.disposables.push(...this.mats.flatMap((m) => Object.values(m)), ...this.grassCards, ...Object.values(g));
    this.textures.push(blades);
    const mk = (name: string, geo: THREE.BufferGeometry, role: Role, cap: number) => {
      const m = new THREE.InstancedMesh(geo, this.mats[0][role], cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      if (role === "grass") m.layers.set(DETAIL_LAYER);
      this.group.add(m);
      this.sets.set(name, { role, mesh: m, count: 0, cap });
      if (role === "tree" || role === "rock") this.flatGeo.set(name, geo);
    };
    mk("oak0", g.oak0, "tree", 900);
    mk("oak1", g.oak1, "tree", 1600);
    mk("oak2", g.oak2, "tree", 2400);
    mk("pine0", g.pine0, "tree", 900);
    mk("pine1", g.pine1, "tree", 1600);
    mk("pine2", g.pine2, "tree", 2400);
    mk("rock0", g.rock0, "rock", 500);
    mk("rock1", g.rock1, "rock", 800);
    mk("rock2", g.rock2, "rock", 1200);
    mk("bush0", g.bush0, "bush", 600);
    mk("bush1", g.bush1, "bush", 1400);
    mk("grass0", g.grass0, "grass", 5000);
    mk("grass1", g.grass1, "grass", 6000);
    mk("flower", g.flower, "grass", 1600);
    mk("column", g.column, "prop", 400);
    mk("wall", g.wall, "prop", 400);
    this.ext = new ExternalProps(() => (this.dirty = true));
    this.group.add(this.ext.group);

    this.waterGeo = new THREE.PlaneGeometry(WATER_SIZE, WATER_SIZE, WATER_SEG, WATER_SEG);
    this.waterGeo.rotateX(-Math.PI / 2);
    const waterMat = waterMaterial();
    this.disposables.push(this.waterGeo, waterMat);
    this.water = new THREE.Mesh(this.waterGeo, waterMat);
    this.water.renderOrder = 2;
    this.water.frustumCulled = false;
    this.group.add(this.water);
    this.fitWater();
  }

  /**
   * Picks which instanced sets render into the sun's shadow map. Only the near detail levels cast (the shadow camera
   * covers a few chunks around the player), which keeps the extra depth pass cheap.
   */
  setShadowTier(tier: FxTier) {
    if (tier === this.shadowTier) return;
    this.shadowTier = tier;
    for (const [name, s] of this.sets) {
      const near = name.endsWith("0") || name === "column" || name === "wall";
      s.mesh.castShadow = tier > 0 && !name.startsWith("grass") && name !== "flower" && (near || (tier === 2 && name.endsWith("1") && !name.startsWith("bush")));
    }
    this.structures?.setShadows(tier > 0);
  }

  /**
   * Material level: 0 = Lambert with solid grass blades, 1+ = PBR with alpha-tested grass cards. The PBR tiers also
   * fetch the textured ground and rock layers (512 px on Médio, 1024 px on Alto) and switch to them once decoded.
   */
  setLevel(tier: FxTier) {
    if (tier > 0) this.requestGround(tier === 2 ? 1024 : 512);
    const lvl = tier > 0 ? 1 : 0;
    if (lvl === this.level) return;
    this.level = lvl as FxTier;
    this.applyMaterials();
    if (this.level > 0) {
      this.requestEnv();
      this.applyEnv();
    } else this.restoreFlatProps();
  }

  /** Fetches the realistic trees and rocks once, then swaps them into the existing instanced sets. */
  private requestEnv() {
    if (this.envLoading) return;
    this.envLoading = true;
    loadEnvNear(() => {
      if (this.disposed || this.level === 0) return;
      this.applyEnv();
    });
  }

  private applyEnv() {
    let swapped = false;
    for (const lod of [0, 1, 2] as EnvLod[]) {
      swapped = this.swapSet(`oak${lod}`, "oak", lod) || swapped;
      swapped = this.swapSet(`pine${lod}`, "pine", lod) || swapped;
      swapped = this.swapSet(`rock${lod}`, "rock", lod) || swapped;
    }
    if (swapped) {
      this.envOn = true;
      this.dirty = true;
    }
  }

  private swapSet(name: string, id: EnvId, lod: EnvLod) {
    const set = this.sets.get(name);
    const mesh = getEnv(id, lod);
    if (!set || !mesh || !envReady(id, lod)) return false;
    if (set.mesh.geometry === mesh.geometry) return false;
    set.mesh.geometry = mesh.geometry;
    set.mesh.material = mesh.material;
    return true;
  }

  private restoreFlatProps() {
    if (!this.envOn) return;
    const mats = this.mats[0];
    for (const [name, geo] of this.flatGeo) {
      const set = this.sets.get(name);
      if (!set) continue;
      set.mesh.geometry = geo;
      set.mesh.material = mats[set.role];
    }
    this.envOn = false;
    this.dirty = true;
  }

  private requestGround(size: number) {
    if (this.groundSize >= size) return;
    this.groundSize = size;
    loadGroundTextures(size).then(
      (tex) => {
        if (this.disposed || this.groundSize !== size) return;
        const old = this.ground ? [this.mats[1].chunk, this.mats[1].rock] : [];
        this.ground = tex;
        this.mats[1].chunk = groundMaterial(tex);
        this.mats[1].rock = rockMaterial(tex);
        this.disposables.push(this.mats[1].chunk, this.mats[1].rock);
        if (this.level > 0) this.applyMaterials();
        for (const m of old) m.dispose();
      },
      (err) => {
        console.warn("terrain textures unavailable, keeping the flat ground", err);
        if (this.groundSize === size) this.groundSize = 0;
      },
    );
  }

  private applyMaterials() {
    const lvl = this.level;
    const mats = this.mats[lvl];
    this.chunkMat = mats.chunk;
    for (const c of this.chunks.values()) c.mesh.material = mats.chunk;
    for (const [name, s] of this.sets) {
      const card = lvl > 0 && (name === "grass0" || name === "grass1");
      s.mesh.material = card ? mats.grassCard : mats[s.role];
      if (name === "grass0" || name === "grass1") s.mesh.geometry = (card ? this.grassCards : this.grassSolid)[name === "grass0" ? 0 : 1];
    }
    if (this.level > 0) this.applyEnv();
    this.structures?.setLevel(this.level);
    const water = this.water.material as THREE.MeshPhongMaterial;
    water.defines = lvl > 0 ? { FX_RIPPLES: "" } : {};
    water.needsUpdate = true;
  }

  /**
   * Planar reflection on the water: `scale` is the render-target size relative to the canvas (0 turns it off and
   * brings back the cheap fresnel water). The Reflector module is loaded on first use.
   */
  setReflection(scale: number, width: number, height: number, fog: THREE.Fog, sunDir: THREE.Vector3) {
    this.reflectionScale = scale;
    this.reflectionSize.set(Math.max(64, Math.round(width * scale)), Math.max(64, Math.round(height * scale)));
    if (scale > 0 && !this.reflector && !this.reflectorLoading) {
      this.reflectorLoading = true;
      import("three/examples/jsm/objects/Reflector.js").then(({ Reflector }) => {
        if (this.disposed) return;
        const r = new Reflector(this.waterGeo, {
          textureWidth: this.reflectionSize.x,
          textureHeight: this.reflectionSize.y,
          clipBias: 0.02,
          multisample: 0,
          color: "#2f8fd0",
          shader: reflectiveWaterShader(fog, sunDir),
        });
        const mat = r.material as THREE.ShaderMaterial;
        mat.transparent = true;
        mat.depthWrite = false;
        r.renderOrder = 2;
        r.frustumCulled = false;
        this.reflector = r;
        this.group.add(r);
        this.applyReflection();
      });
    }
    this.applyReflection();
  }

  private applyReflection() {
    const on = this.reflectionScale > 0 && !!this.reflector;
    this.water.visible = !on;
    if (!this.reflector) return;
    this.reflector.visible = on;
    const rt = this.reflector.getRenderTarget();
    if (on && (rt.width !== this.reflectionSize.x || rt.height !== this.reflectionSize.y)) rt.setSize(this.reflectionSize.x, this.reflectionSize.y);
  }

  get options(): Readonly<WorldOptions> {
    return this.opts;
  }

  /** Applies a new quality level; streaming and instancing adapt on the next frames. */
  configure(next: Partial<WorldOptions>) {
    const o = this.opts;
    const changed = (Object.keys(next) as (keyof WorldOptions)[]).some((k) => next[k] !== undefined && next[k] !== o[k]);
    if (!changed) return;
    Object.assign(o, next);
    this.order = [];
    this.dirty = true;
    this.fitWater();
  }

  private fitWater() {
    this.waterScale = Math.min(1, ((this.opts.radius + 1) * CHUNK * 2) / WATER_SIZE);
    this.water.scale.set(this.waterScale, 1, this.waterScale);
  }

  private reset() {
    for (const c of this.chunks.values()) this.removeChunk(c);
    this.chunks.clear();
    resetChunkProps();
    this.structures?.dispose();
    this.structures = new Structures();
    this.structures.setShadows(this.shadowTier > 0);
    this.structures.setLevel(this.level);
    this.group.add(this.structures.group);
    this.seed = getWorldSeed();
    this.centre = { cx: 1e9, cz: 1e9 };
    this.order = [];
    this.dirty = true;
  }

  private removeChunk(c: Chunk) {
    this.group.remove(c.mesh);
    c.mesh.geometry.dispose();
  }

  /** Terrain detail by chunk distance: 16x16 cells, then 8x8, then 4x4. */
  private lodFor(cx: number, cz: number): Lod {
    const d = Math.max(Math.abs(cx - this.centre.cx), Math.abs(cz - this.centre.cz));
    const near = Math.max(1, this.opts.lodNear + 1);
    if (d <= near) return 0;
    return d <= near + 2 ? 1 : 2;
  }

  private build(cx: number, cz: number, lod: Lod) {
    const k = key(cx, cz);
    const old = this.chunks.get(k);
    if (old) this.removeChunk(old);
    const smooth = this.level > 0;
    const mesh = new THREE.Mesh(buildChunkGeometry(cx, cz, lod, smooth), this.chunkMat);
    mesh.frustumCulled = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    getChunkProps(cx, cz);
    this.chunks.set(k, { cx, cz, lod, smooth, mesh });
    this.dirty = true;
  }

  /** Synchronously fills everything within `r` chunks (used after teleports and at start). */
  warm(px: number, pz: number, r: number) {
    if (this.seed !== getWorldSeed()) this.reset();
    this.ensureOrder(px, pz);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cx = this.centre.cx + dx;
        const cz = this.centre.cz + dz;
        if (!this.chunks.has(key(cx, cz))) this.build(cx, cz, this.lodFor(cx, cz));
      }
    }
    this.rebuildInstances();
  }

  private ensureOrder(px: number, pz: number) {
    const cx = Math.floor(px / CHUNK);
    const cz = Math.floor(pz / CHUNK);
    const R = this.opts.radius;
    if (cx === this.centre.cx && cz === this.centre.cz && this.order.length > 0) return;
    this.centre = { cx, cz };
    this.order = [];
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dz * dz > (R + 0.5) * (R + 0.5)) continue;
        this.order.push({ cx: cx + dx, cz: cz + dz, d: dx * dx + dz * dz });
      }
    }
    this.order.sort((a, b) => a.d - b.d);
    const wanted = new Set(this.order.map((o) => key(o.cx, o.cz)));
    for (const [k, c] of this.chunks) {
      if (!wanted.has(k)) {
        this.removeChunk(c);
        this.chunks.delete(k);
      }
    }
    pruneChunkProps((x, z) => Math.abs(x - cx) <= R + 2 && Math.abs(z - cz) <= R + 2);
    this.dirty = true;
  }

  /**
   * Chunk generation is spread over frames: closest chunks first, a time budget per frame (always at least one so the
   * queue drains), and instance buffers are refreshed at a throttled rate instead of after every chunk.
   */
  update(px: number, pz: number, t: number, view: ViewInfo) {
    if (this.seed !== getWorldSeed()) {
      this.reset();
      this.warm(px, pz, 2);
    }
    this.ensureOrder(px, pz);
    this.view = view;

    const start = performance.now();
    let built = 0;
    const cap = this.opts.maxPerFrame * Math.min(6, Math.max(1, Math.round(view.frameMs / 33)));
    for (const o of this.order) {
      const c = this.chunks.get(key(o.cx, o.cz));
      const lod = this.lodFor(o.cx, o.cz);
      if (c && c.lod === lod && c.smooth === (this.level > 0)) continue;
      if (built >= cap || (built > 0 && performance.now() - start > this.opts.budgetMs)) break;
      this.build(o.cx, o.cz, lod);
      built++;
    }
    const gen = performance.now() - start;
    this.stats.genMs = gen;
    if (built > 0) this.stats.maxGenMs = Math.max(this.stats.maxGenMs, gen);

    const cell = (WATER_SIZE / WATER_SEG) * this.waterScale;
    this.water.position.set(Math.round(view.x / cell) * cell, 0, Math.round(view.z / cell) * cell);
    if (this.reflector) {
      this.reflector.position.copy(this.water.position);
      this.reflector.scale.copy(this.water.scale);
      const u = (this.reflector.material as THREE.ShaderMaterial).uniforms;
      const fog = u.fogColor && (this.group.parent as THREE.Scene | null)?.fog;
      if (fog instanceof THREE.Fog) {
        u.fogNear.value = fog.near;
        u.fogFar.value = fog.far;
      }
    }
    this.structures?.update(t);
    if (this.ext.stale(this.level, this.shadowTier > 0)) this.dirty = true;

    const now = performance.now();
    const lv = this.lastView;
    const turned = view.fx * lv.fx + view.fz * lv.fz < Math.cos(0.2);
    const moved = Math.hypot(view.x - lv.x, view.z - lv.z) > 12;
    if ((this.dirty && (built === 0 || now - this.lastRebuild > 350)) || ((turned || moved) && now - this.lastRebuild > 120)) {
      this.rebuildInstances();
      this.dirty = false;
      this.lastRebuild = now;
      Object.assign(lv, { x: view.x, z: view.z, fx: view.fx, fz: view.fz });
    }
    this.stats.chunks = this.chunks.size;
  }

  /** True when the chunk can be on screen (with slack for camera turns until the next rebuild). */
  private visible(cx: number, cz: number, v: ViewInfo): boolean {
    const dx = cx * CHUNK + CHUNK / 2 - v.x;
    const dz = cz * CHUNK + CHUNK / 2 - v.z;
    const dist = Math.hypot(dx, dz);
    if (dist < CHUNK * 1.6) return true;
    const slack = Math.asin(Math.min(1, (CHUNK * 0.75) / dist));
    const limit = Math.min(Math.PI, v.halfFov + VIEW_MARGIN + slack);
    return (dx * v.fx + dz * v.fz) / dist > Math.cos(limit);
  }

  private rebuildInstances() {
    for (const s of this.sets.values()) s.count = 0;
    this.ext.begin(this.level, this.shadowTier > 0);
    const o = this.opts;
    const { cx, cz } = this.centre;
    const view = this.view;
    for (const n of this.order) {
      if (!this.chunks.has(key(n.cx, n.cz))) continue;
      if (view && !this.visible(n.cx, n.cz, view)) continue;
      const d = Math.max(Math.abs(n.cx - cx), Math.abs(n.cz - cz));
      const lod = d <= o.lodNear ? 0 : d <= o.lodNear + 2 ? 1 : 2;
      const props = getChunkProps(n.cx, n.cz).props;
      for (const p of props) this.addProp(p, d, lod);
    }
    let total = 0;
    for (const [name, s] of this.sets) {
      this.stats.byKind[name] = s.count;
      s.mesh.count = s.count;
      s.mesh.instanceMatrix.needsUpdate = true;
      if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
      total += s.count;
    }
    total += this.stats.byKind.external = this.ext.end();
    this.stats.instances = total;
  }

  private push(kind: string, p: Prop, sx: number, sy: number, sz: number, color: THREE.Color) {
    const set = this.sets.get(kind)!;
    if (set.count >= set.cap) return;
    this.tmpQ.setFromAxisAngle(this.yAxis, p.rot);
    this.tmpP.set(p.x, p.y, p.z);
    this.tmpS.set(sx, sy, sz);
    this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
    set.mesh.setMatrixAt(set.count, this.tmpM);
    set.mesh.setColorAt(set.count, color);
    set.count++;
  }

  private addProp(p: Prop, d: number, lod: 0 | 1 | 2) {
    const s = p.s;
    const kind: PropKind = p.kind;
    const o = this.opts;
    switch (kind) {
      case "oak": {
        const c = this.level > 0 ? this.tmpC.setRGB(0.92 + p.tint * 0.12, 0.94 + p.tint * 0.06, 0.9) : this.tmpC.copy(FOLIAGE_A).lerp(FOLIAGE_B, p.tint);
        if (p.y > 18) c.lerp(SNOW, this.level > 0 ? 0.25 : 0.5);
        this.push(`oak${lod}`, p, s, s, s, c);
        break;
      }
      case "pine": {
        const c = this.level > 0 ? this.tmpC.setRGB(0.9 + p.tint * 0.1, 0.93, 0.88) : this.tmpC.copy(PINE_A).lerp(PINE_B, p.tint);
        if (p.y > 16) c.lerp(SNOW, Math.min(this.level > 0 ? 0.35 : 0.85, (p.y - 16) / 14));
        this.push(`pine${lod}`, p, s, s * (0.95 + p.tint * 0.2), s, c);
        break;
      }
      case "rock": {
        const c = this.level > 0 ? this.tmpC.setRGB(0.94, 0.93, 0.9) : this.tmpC.copy(ROCK_A).lerp(ROCK_B, p.tint);
        if (p.y > 24) c.lerp(SNOW, 0.25);
        this.push(`rock${lod}`, p, s, s * (0.8 + p.tint * 0.5), s, c);
        break;
      }
      case "bush":
        if (d > Math.min(o.radius - 2, o.lodNear + 3)) break;
        this.push(d <= o.lodNear ? "bush0" : "bush1", p, s, s, s, this.tmpC.copy(FOLIAGE_A).lerp(FOLIAGE_B, p.tint * 0.9 + 0.1));
        break;
      case "grass":
        if (d > o.grassRadius || thin(p.x, p.z) >= o.grassDensity) break;
        this.push(d <= 1 ? "grass0" : "grass1", p, s, s * (0.8 + p.tint * 0.6), s, this.tmpC.copy(GRASS_A).lerp(GRASS_B, p.tint));
        break;
      case "flower":
        if (d > o.grassRadius || thin(p.x, p.z) >= o.grassDensity) break;
        this.push("flower", p, s, s, s, FLOWERS[Math.floor(p.tint * FLOWERS.length) % FLOWERS.length]);
        break;
      case "column":
        this.push("column", p, s, s * (0.45 + p.tint * 0.55), s, this.tmpC.copy(STONE_A).lerp(STONE_B, p.tint));
        break;
      case "wall":
        this.push("wall", p, s, s * (0.6 + p.tint * 0.5), s, this.tmpC.copy(STONE_A).lerp(STONE_B, p.tint));
        break;
      case "barrel":
      case "crate": {
        if (lod === 2) break;
        const alt = p.tint > 0.6;
        const id = kind === "barrel" ? (alt ? "barrel_b" : "barrel") : alt ? "crate_long" : "crate";
        const tint = this.level > 0 ? this.tmpC.setRGB(1, 1, 1) : this.tmpC.copy(WOOD_A).lerp(WOOD_B, p.tint);
        this.ext.push(id, lod === 0, p.x, p.y, p.z, p.rot, s, tint);
        break;
      }
    }
  }

  dispose() {
    for (const c of this.chunks.values()) this.removeChunk(c);
    this.chunks.clear();
    this.structures?.dispose();
    this.ext.dispose();
    this.disposed = true;
    this.sets.forEach((s) => s.mesh.dispose());
    this.disposables.forEach((d) => d.dispose());
    this.textures.forEach((t) => t.dispose());
    this.reflector?.dispose();
    this.group.removeFromParent();
  }
}
