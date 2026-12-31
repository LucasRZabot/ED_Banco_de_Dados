import { hash } from "../core/math";
import { biomeAt, getWaypoints, getWorldSeed, heightAt, slopeAt, WATER_LEVEL } from "./terrain";

export const CHUNK = 32;

export type PropKind = "oak" | "pine" | "rock" | "bush" | "grass" | "flower" | "column" | "wall" | "barrel" | "crate";

export interface Prop {
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  s: number;
  rot: number;
  tint: number;
}

export interface Collider {
  x: number;
  z: number;
  r: number;
}

export interface ChunkProps {
  props: Prop[];
  colliders: Collider[];
}

export interface Structure {
  kind: "house" | "well" | "tent" | "campfire" | "waypoint" | "lamp" | "stall";
  x: number;
  z: number;
  rot: number;
  variant: number;
  id?: string;
}

const cache = new Map<string, ChunkProps>();
let structCache: { seed: number; list: Structure[]; colliders: Collider[] } | null = null;

export function structures() {
  const seed = getWorldSeed();
  if (structCache && structCache.seed === seed) return structCache;
  const list: Structure[] = [];
  const colliders: Collider[] = [];
  list.push({ kind: "well", x: 0, z: 0, rot: 0, variant: 0 });
  colliders.push({ x: 0, z: 0, r: 2.2 });
  const houses = 9;
  for (let i = 0; i < houses; i++) {
    const a = (i / houses) * Math.PI * 2 + 0.35;
    const r = 30 + (i % 3) * 6;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    list.push({ kind: "house", x, z, rot: Math.atan2(-x, -z), variant: i });
    colliders.push({ x, z, r: 3.6 });
  }
  const lampR = 17;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    list.push({ kind: "lamp", x: Math.cos(a) * lampR, z: Math.sin(a) * lampR, rot: 0, variant: i });
  }
  list.push({ kind: "stall", x: 0, z: -10, rot: 0, variant: 0 });
  colliders.push({ x: 0, z: -9.6, r: 1.9 });
  for (const w of getWaypoints()) {
    if (w.id === "vila") continue;
    if (w.id === "acampamento") {
      list.push({ kind: "campfire", x: w.x, z: w.z, rot: 0, variant: 0 });
      list.push({ kind: "tent", x: w.x - 6, z: w.z + 2, rot: 0.6, variant: 0 });
      list.push({ kind: "tent", x: w.x + 6, z: w.z + 3, rot: -0.5, variant: 1 });
      colliders.push({ x: w.x - 6, z: w.z + 2, r: 2.4 }, { x: w.x + 6, z: w.z + 3, r: 2.4 });
    }
    list.push({ kind: "waypoint", x: w.x, z: w.z + (w.id === "acampamento" ? -9 : 0), rot: 0, variant: 0, id: w.id });
  }
  structCache = { seed, list, colliders };
  return structCache;
}

function blocked(x: number, z: number, pad: number): boolean {
  const d2 = x * x + z * z;
  if (d2 < 24 * 24) return true;
  const sc = structures();
  for (const c of sc.colliders) {
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < (c.r + pad) * (c.r + pad)) return true;
  }
  for (const w of getWaypoints()) {
    const dx = x - w.x;
    const dz = z - w.z;
    if (dx * dx + dz * dz < (6 + pad) * (6 + pad)) return true;
  }
  return false;
}

const key = (cx: number, cz: number) => `${cx},${cz}`;

export function getChunkProps(cx: number, cz: number): ChunkProps {
  const k = key(cx, cz);
  const hit = cache.get(k);
  if (hit) return hit;
  const out = generate(cx, cz);
  cache.set(k, out);
  return out;
}

export function pruneChunkProps(keep: (cx: number, cz: number) => boolean) {
  for (const k of cache.keys()) {
    const [cx, cz] = k.split(",").map(Number);
    if (!keep(cx, cz)) cache.delete(k);
  }
}

export function resetChunkProps() {
  cache.clear();
  structCache = null;
}

function generate(cx: number, cz: number): ChunkProps {
  const seed = getWorldSeed();
  const props: Prop[] = [];
  const colliders: Collider[] = [];
  const base = Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ seed;
  let n = 0;
  const rnd = () => hash(base, n++);
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;

  const attempt = (count: number, fn: (x: number, z: number, h: number, slope: number) => void) => {
    for (let i = 0; i < count; i++) {
      const x = x0 + rnd() * CHUNK;
      const z = z0 + rnd() * CHUNK;
      const h = heightAt(x, z);
      fn(x, z, h, slopeAt(x, z, h));
    }
  };

  const near = Math.hypot(x0 + CHUNK / 2, z0 + CHUNK / 2) < 1500;
  if (!near) return { props, colliders };

  const add = (kind: PropKind, x: number, y: number, z: number, s: number, collide = 0) => {
    props.push({ kind, x, y, z, s, rot: rnd() * Math.PI * 2, tint: rnd() });
    if (collide > 0) colliders.push({ x, z, r: collide * s });
  };

  // Trees
  attempt(34, (x, z, h, slope) => {
    const b = biomeAt(x, z);
    if (h < 1.2 || slope > 0.6 || blocked(x, z, 2)) return;
    const r = rnd();
    const rr = rnd();
    if (b === "vila") {
      if (Math.hypot(x, z) > 50 && r < 0.2) add("oak", x, h, z, 0.9 + rr * 0.5, 0.45);
    } else if (b === "planicies") {
      if (r < 0.2) add("oak", x, h, z, 0.9 + rr * 0.6, 0.45);
    } else if (b === "floresta") {
      if (r < 0.75) add(rr < 0.62 ? "oak" : "pine", x, h, z, 0.95 + rr * 0.7, 0.45);
    } else if (b === "ruinas") {
      if (r < 0.14) add(rr < 0.5 ? "oak" : "pine", x, h, z, 0.8 + rr * 0.4, 0.45);
    } else if (h < 38 && r < 0.38) {
      add("pine", x, h, z, 1 + rr * 0.9, 0.5);
    }
  });

  // Rocks and ruins
  attempt(10, (x, z, h, slope) => {
    const b = biomeAt(x, z);
    if (h < 0.9 || blocked(x, z, 2)) return;
    const r = rnd();
    const rr = rnd();
    if (b === "ruinas") {
      if (r < 0.34) add("column", x, h, z, 0.9 + rr * 0.6, 0.7);
      else if (r < 0.62) add("wall", x, h, z, 0.9 + rr * 0.7, 1.6);
      else if (r < 0.8) add("rock", x, h, z, 0.8 + rr * 0.9, 0.9);
      else if (r < 0.92 && slope < 0.45) add(rr < 0.5 ? "barrel" : "crate", x, h, z, 1 + rr * 0.25, 0.5);
    } else if (b === "montanhas") {
      if (r < 0.55 || slope > 0.7) add("rock", x, h - 0.2, z, 1 + rr * 2, 0.9);
    } else if (b !== "vila" && r < 0.22) add("rock", x, h, z, 0.6 + rr * 0.9, 0.9);
  });

  // Bushes, grass and flowers (no colliders)
  attempt(12, (x, z, h, slope) => {
    const b = biomeAt(x, z);
    if (h < 1.1 || slope > 0.7 || blocked(x, z, 0.5) || b === "montanhas") return;
    const r = rnd();
    if (r < (b === "floresta" ? 0.8 : b === "ruinas" ? 0.3 : 0.45)) add("bush", x, h, z, 0.7 + rnd() * 0.7);
  });
  attempt(90, (x, z, h, slope) => {
    const b = biomeAt(x, z);
    if (h < 1.0 || slope > 0.75 || b === "montanhas" || blocked(x, z, 0)) return;
    const r = rnd();
    const dense = b === "planicies" || b === "vila" ? 0.8 : b === "floresta" ? 0.55 : 0.3;
    if (r < dense) add("grass", x, h, z, 0.7 + rnd() * 0.8);
    else if (r < dense + 0.1) add("flower", x, h, z, 0.8 + rnd() * 0.5);
  });

  // Abandoned supplies in the forest: a crate with a barrel beside it
  attempt(2, (x, z, h, slope) => {
    if (biomeAt(x, z) !== "floresta" || h < 1.2 || slope > 0.35 || blocked(x, z, 2) || rnd() > 0.35) return;
    add("crate", x, h, z, 1, 0.5);
    const a = rnd() * Math.PI * 2;
    const bx = x + Math.cos(a) * 1.1;
    const bz = z + Math.sin(a) * 1.1;
    add("barrel", bx, heightAt(bx, bz), bz, 1, 0.4);
  });

  dressStructures(x0, z0, add);

  return { props, colliders };
}

/** Barrels and crates by the village houses, the market stall and the camp tents, in the structure's local frame. */
const DRESSING: Partial<Record<Structure["kind"], [PropKind, number, number][]>> = {
  house: [
    ["barrel", 3.7, 1.6],
    ["barrel", 3.75, 0.7],
    ["crate", -3.8, 1.2],
  ],
  stall: [
    ["crate", -2.4, 0.6],
    ["crate", 2.4, 0.2],
    ["barrel", 2.5, 1.3],
  ],
  tent: [["crate", 2.3, 1.2]],
  campfire: [["barrel", 2.2, -1.6]],
};

function dressStructures(x0: number, z0: number, add: (kind: PropKind, x: number, y: number, z: number, s: number, collide?: number) => void) {
  for (const st of structures().list) {
    const spots = DRESSING[st.kind];
    if (!spots || st.x < x0 || st.x >= x0 + CHUNK || st.z < z0 || st.z >= z0 + CHUNK) continue;
    const c = Math.cos(st.rot);
    const sn = Math.sin(st.rot);
    spots.forEach(([kind, lx, lz], i) => {
      if (st.kind === "house" && (st.variant + i) % 3 === 2) return;
      const x = st.x + lx * c + lz * sn;
      const z = st.z - lx * sn + lz * c;
      add(kind, x, heightAt(x, z), z, 1, kind === "barrel" ? 0.38 : 0.5);
    });
  }
}

/** Pushes a circle out of nearby solid props. Returns the corrected position. */
export function collide(x: number, z: number, r: number, out: { x: number; z: number }) {
  out.x = x;
  out.z = z;
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  const test = (c: Collider) => {
    const dx = out.x - c.x;
    const dz = out.z - c.z;
    const rr = r + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-8) {
      const d = Math.sqrt(d2);
      out.x = c.x + (dx / d) * rr;
      out.z = c.z + (dz / d) * rr;
    }
  };
  for (const c of structures().colliders) test(c);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of getChunkProps(cx + i, cz + j).colliders) test(c);
}

export const isWater = (x: number, z: number) => heightAt(x, z) < WATER_LEVEL - 0.3;
