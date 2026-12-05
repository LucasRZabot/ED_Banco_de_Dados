import * as THREE from "three";
import { lambert, merge, place } from "./geo";
import { buildChunkGeometry } from "./terrainMesh";
import { Structures } from "./structures";
import { CHUNK, getChunkProps, pruneChunkProps, resetChunkProps, type Prop, type PropKind } from "../world/props";
import { getWorldSeed } from "../world/terrain";

interface Chunk {
  cx: number;
  cz: number;
  lod: 0 | 1;
  mesh: THREE.Mesh;
}

interface KindSet {
  mesh: THREE.InstancedMesh;
  count: number;
  cap: number;
}

export interface WorldOptions {
  radius: number;
  grassRadius: number;
  budgetMs: number;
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
const GRASS_A = new THREE.Color("#7fd04c");
const GRASS_B = new THREE.Color("#4aa83c");
const FLOWERS = ["#ff7aa8", "#ffe14d", "#ffffff", "#9d7bff", "#ff9a4d"].map((c) => new THREE.Color(c));

const key = (cx: number, cz: number) => `${cx},${cz}`;

/** Builds all the reusable prop geometry once; flat shaded, low-poly, nothing cubic about the nature. */
function propGeometries() {
  const ico = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
  const trunk = merge([place(new THREE.CylinderGeometry(0.15, 0.27, 2.2, 6), { y: 1.1 })]);
  const oak = merge([
    place(ico(1.65), { y: 3.1, sy: 0.92 }),
    place(ico(1.15, 0), { x: -1.0, y: 2.55, z: 0.5 }),
    place(ico(1.05, 0), { x: 0.95, y: 2.65, z: -0.55 }),
  ]);
  const pine = merge([
    place(new THREE.ConeGeometry(1.75, 2.3, 7), { y: 2.6 }),
    place(new THREE.ConeGeometry(1.35, 2.1, 7), { y: 3.85 }),
    place(new THREE.ConeGeometry(0.9, 1.9, 7), { y: 5.0 }),
  ]);
  const rock = merge([place(new THREE.DodecahedronGeometry(1, 0), { y: 0.45, sy: 0.7, sz: 0.85 }), place(new THREE.DodecahedronGeometry(0.55, 0), { x: 0.9, y: 0.2, z: 0.3 })]);
  const bush = merge([place(ico(0.75), { y: 0.45, sy: 0.75 }), place(ico(0.5, 0), { x: 0.55, y: 0.3, z: 0.2 })]);
  const grass = merge([
    place(new THREE.ConeGeometry(0.07, 0.75, 3), { y: 0.37, rz: 0.12 }),
    place(new THREE.ConeGeometry(0.07, 0.6, 3), { x: 0.1, y: 0.3, z: 0.05, rz: -0.2 }),
    place(new THREE.ConeGeometry(0.07, 0.68, 3), { x: -0.08, y: 0.34, z: -0.07, rx: 0.2 }),
  ]);
  const flower = merge([place(new THREE.OctahedronGeometry(0.14, 0), { y: 0.5 }), place(new THREE.ConeGeometry(0.05, 0.4, 3), { y: 0.2 })]);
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
  return { trunk, oak, pine, rock, bush, grass, flower, column, wall };
}

/** Streams terrain chunks around the player and renders props with instancing. */
export class World3D {
  readonly group = new THREE.Group();
  readonly water: THREE.Mesh;
  private chunks = new Map<string, Chunk>();
  private chunkMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private sets = new Map<string, KindSet>();
  private structures: Structures | null = null;
  private seed = -1;
  private centre = { cx: 1e9, cz: 1e9 };
  private order: { cx: number; cz: number; d: number }[] = [];
  private dirty = true;
  private lastRebuild = 0;
  private waterGeo: THREE.PlaneGeometry;
  private waterBase: Float32Array;
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private tmpC = new THREE.Color();
  private yAxis = new THREE.Vector3(0, 1, 0);
  stats = { chunks: 0, instances: 0, byKind: {} as Record<string, number> };

  constructor(private opts: WorldOptions) {
    const g = propGeometries();
    const treeMat = lambert("#ffffff");
    const trunkMat = lambert("#7a5230");
    const white = lambert("#ffffff");
    this.disposables.push(this.chunkMat, treeMat, trunkMat, white, ...Object.values(g));
    const mk = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
      this.sets.set(name, { mesh: m, count: 0, cap });
    };
    mk("trunk", g.trunk, trunkMat, 4200);
    mk("oak", g.oak, treeMat, 2600);
    mk("pine", g.pine, treeMat, 2600);
    mk("rock", g.rock, white, 1200);
    mk("bush", g.bush, treeMat, 1800);
    mk("grass", g.grass, white, 9000);
    mk("flower", g.flower, white, 1600);
    mk("column", g.column, white, 400);
    mk("wall", g.wall, white, 400);

    const size = 960;
    const seg = 60;
    this.waterGeo = new THREE.PlaneGeometry(size, size, seg, seg);
    this.waterGeo.rotateX(-Math.PI / 2);
    this.waterBase = (this.waterGeo.attributes.position.array as Float32Array).slice();
    const waterMat = new THREE.MeshPhongMaterial({
      color: "#3fa9e6",
      transparent: true,
      opacity: 0.74,
      flatShading: true,
      shininess: 90,
      specular: new THREE.Color("#bfe9ff"),
      depthWrite: false,
    });
    this.disposables.push(this.waterGeo, waterMat);
    this.water = new THREE.Mesh(this.waterGeo, waterMat);
    this.water.renderOrder = 2;
    this.water.frustumCulled = false;
    this.group.add(this.water);
  }

  private reset() {
    for (const c of this.chunks.values()) this.removeChunk(c);
    this.chunks.clear();
    resetChunkProps();
    this.structures?.dispose();
    this.structures = new Structures();
    this.group.add(this.structures.group);
    this.seed = getWorldSeed();
    this.centre = { cx: 1e9, cz: 1e9 };
    this.dirty = true;
  }

  private removeChunk(c: Chunk) {
    this.group.remove(c.mesh);
    c.mesh.geometry.dispose();
  }

  private lodFor(cx: number, cz: number): 0 | 1 {
    const d = Math.max(Math.abs(cx - this.centre.cx), Math.abs(cz - this.centre.cz));
    return d <= 3 ? 0 : 1;
  }

  private build(cx: number, cz: number, lod: 0 | 1) {
    const k = key(cx, cz);
    const old = this.chunks.get(k);
    if (old) this.removeChunk(old);
    const mesh = new THREE.Mesh(buildChunkGeometry(cx, cz, lod), this.chunkMat);
    mesh.frustumCulled = true;
    this.group.add(mesh);
    getChunkProps(cx, cz);
    this.chunks.set(k, { cx, cz, lod, mesh });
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

  update(px: number, pz: number, t: number, camX: number, camZ: number) {
    if (this.seed !== getWorldSeed()) {
      this.reset();
      this.warm(px, pz, 2);
    }
    this.ensureOrder(px, pz);

    const start = performance.now();
    let built = 0;
    for (const o of this.order) {
      const c = this.chunks.get(key(o.cx, o.cz));
      const lod = this.lodFor(o.cx, o.cz);
      if (c && c.lod === lod) continue;
      if (built > 0 && performance.now() - start > this.opts.budgetMs) break;
      this.build(o.cx, o.cz, lod);
      built++;
    }

    const cell = 960 / 60;
    this.water.position.set(Math.round(camX / cell) * cell, 0, Math.round(camZ / cell) * cell);
    this.animateWater(t);
    this.structures?.update(t);

    const now = performance.now();
    if (this.dirty && (built === 0 || now - this.lastRebuild > 350)) {
      this.rebuildInstances();
      this.dirty = false;
      this.lastRebuild = now;
    }
    this.stats.chunks = this.chunks.size;
  }

  private animateWater(t: number) {
    const pos = this.waterGeo.attributes.position as THREE.BufferAttribute;
    const base = this.waterBase;
    const ox = this.water.position.x;
    const oz = this.water.position.z;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3] + ox;
      const z = base[i * 3 + 2] + oz;
      pos.setY(i, Math.sin(x * 0.11 + t * 1.3) * 0.11 + Math.sin(z * 0.15 - t * 1.7) * 0.09 + Math.sin((x + z) * 0.07 + t) * 0.08 - 0.05);
    }
    pos.needsUpdate = true;
  }

  private rebuildInstances() {
    for (const s of this.sets.values()) s.count = 0;
    const R = this.opts.radius;
    const grassR = this.opts.grassRadius;
    const { cx, cz } = this.centre;
    const list: { p: Prop; d: number }[] = [];
    for (const o of this.order) {
      const c = this.chunks.get(key(o.cx, o.cz));
      if (!c) continue;
      const props = getChunkProps(o.cx, o.cz).props;
      const d = Math.max(Math.abs(o.cx - cx), Math.abs(o.cz - cz));
      for (const p of props) {
        if ((p.kind === "grass" || p.kind === "flower") && d > grassR) continue;
        if (p.kind === "bush" && d > R - 2) continue;
        list.push({ p, d });
      }
    }
    for (const { p } of list) this.addProp(p);
    let total = 0;
    for (const [name, s] of this.sets) {
      this.stats.byKind[name] = s.count;
      s.mesh.count = s.count;
      s.mesh.instanceMatrix.needsUpdate = true;
      if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
      total += s.count;
    }
    this.stats.instances = total;
  }

  private push(kind: string, p: Prop, sx: number, sy: number, sz: number, color: THREE.Color, yOff = 0) {
    const set = this.sets.get(kind)!;
    if (set.count >= set.cap) return;
    this.tmpQ.setFromAxisAngle(this.yAxis, p.rot);
    this.tmpP.set(p.x, p.y + yOff, p.z);
    this.tmpS.set(sx, sy, sz);
    this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
    set.mesh.setMatrixAt(set.count, this.tmpM);
    set.mesh.setColorAt(set.count, color);
    set.count++;
  }

  private addProp(p: Prop) {
    const s = p.s;
    const kind: PropKind = p.kind;
    switch (kind) {
      case "oak": {
        this.push("trunk", p, s, s, s, this.tmpC.set("#ffffff"));
        const c = this.tmpC.copy(FOLIAGE_A).lerp(FOLIAGE_B, p.tint);
        if (p.y > 18) c.lerp(SNOW, 0.5);
        this.push("oak", p, s, s, s, c);
        break;
      }
      case "pine": {
        this.push("trunk", p, s * 0.85, s * 1.1, s * 0.85, this.tmpC.set("#ffffff"));
        const c = this.tmpC.copy(PINE_A).lerp(PINE_B, p.tint);
        if (p.y > 16) c.lerp(SNOW, Math.min(0.85, (p.y - 16) / 14));
        this.push("pine", p, s, s * (0.95 + p.tint * 0.2), s, c);
        break;
      }
      case "rock": {
        const c = this.tmpC.copy(ROCK_A).lerp(ROCK_B, p.tint);
        if (p.y > 24) c.lerp(SNOW, 0.25);
        this.push("rock", p, s, s * (0.8 + p.tint * 0.5), s, c);
        break;
      }
      case "bush":
        this.push("bush", p, s, s, s, this.tmpC.copy(FOLIAGE_A).lerp(FOLIAGE_B, p.tint * 0.9 + 0.1));
        break;
      case "grass":
        this.push("grass", p, s, s * (0.8 + p.tint * 0.6), s, this.tmpC.copy(GRASS_A).lerp(GRASS_B, p.tint));
        break;
      case "flower":
        this.push("flower", p, s, s, s, FLOWERS[Math.floor(p.tint * FLOWERS.length) % FLOWERS.length]);
        break;
      case "column":
        this.push("column", p, s, s * (0.45 + p.tint * 0.55), s, this.tmpC.copy(STONE_A).lerp(STONE_B, p.tint));
        break;
      case "wall":
        this.push("wall", p, s, s * (0.6 + p.tint * 0.5), s, this.tmpC.copy(STONE_A).lerp(STONE_B, p.tint));
        break;
    }
  }

  dispose() {
    for (const c of this.chunks.values()) this.removeChunk(c);
    this.chunks.clear();
    this.structures?.dispose();
    this.sets.forEach((s) => s.mesh.dispose());
    this.disposables.forEach((d) => d.dispose());
    this.group.removeFromParent();
  }
}
