import { clamp, hexToRgb, hash, smoothstep } from "../core/math";
import { Simplex2 } from "../core/noise";
import { BIOMES, BOSS_LAIR_DEFS, RING, WAYPOINT_DEFS, type BiomeId } from "./biomes";

export const WATER_LEVEL = 0;
export const SAFE_R = 66;
export const VILLAGE_FLAT_R = 62;
const BASE_H = 3;

let seed = 1;
let nHill: Simplex2;
let nDetail: Simplex2;
let nWarp: Simplex2;
let nRidge: Simplex2;
let nLake: Simplex2;
let nPatch: Simplex2;
let nMoist: Simplex2;
let spots: ResolvedSpot[] = [];
let lairs: ResolvedLair[] = [];

export interface ResolvedSpot {
  id: string;
  name: string;
  x: number;
  z: number;
}
export interface ResolvedLair {
  kind: string;
  name: string;
  x: number;
  z: number;
}

export function setWorldSeed(s: number) {
  seed = s | 0;
  nHill = new Simplex2(seed);
  nDetail = new Simplex2(seed ^ 0x51ed27);
  nWarp = new Simplex2(seed ^ 0x9e3779);
  nRidge = new Simplex2(seed ^ 0x7f4a7c);
  nLake = new Simplex2(seed ^ 0x2545f4);
  nPatch = new Simplex2(seed ^ 0x1b873593);
  nMoist = new Simplex2(seed ^ 0x85ebca);
  spots = WAYPOINT_DEFS.map((w) => {
    const [x, z] = landNear(Math.cos(w.a) * w.r, Math.sin(w.a) * w.r);
    return { id: w.id, name: w.name, x, z };
  });
  lairs = BOSS_LAIR_DEFS.map((l) => {
    const [x, z] = landNear(Math.cos(l.a) * l.r, Math.sin(l.a) * l.r);
    return { kind: l.kind, name: l.name, x, z };
  });
}

export const getWorldSeed = () => seed;
export const getWaypoints = () => spots;
export const getLairs = () => lairs;

export const distVillage = (x: number, z: number) => Math.hypot(x, z);
export const isSafe = (x: number, z: number) => x * x + z * z < SAFE_R * SAFE_R;

/** Distance from the village, bent by low-frequency noise so rings are uneven. */
export function warpedDist(x: number, z: number): number {
  const d = Math.hypot(x, z);
  return d * (1 + 0.2 * nWarp.noise(x * 0.0021 + 17, z * 0.0021 - 9));
}

export function biomeAt(x: number, z: number): BiomeId {
  if (x * x + z * z < RING.village * RING.village) return "vila";
  const w = warpedDist(x, z);
  if (w < RING.planicies) return "planicies";
  if (w < RING.floresta) return "floresta";
  if (w < RING.ruinas) return "ruinas";
  return "montanhas";
}

export const moistureAt = (x: number, z: number) => nMoist.noise(x * 0.008, z * 0.008);

export function heightAt(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const w = d * (1 + 0.2 * nWarp.noise(x * 0.0021 + 17, z * 0.0021 - 9));
  const flat = smoothstep(clamp((d - 52) / 70, 0, 1));
  const amp = 2.4 + 4.5 * smoothstep(clamp((w - 240) / 260, 0, 1));
  const hills = nHill.fbm(x * 0.0042, z * 0.0042, 4) * amp + nDetail.fbm(x * 0.021, z * 0.021, 2) * 0.7;
  let h = BASE_H + hills * flat;

  const mf = smoothstep(clamp((w - 880) / 300, 0, 1));
  if (mf > 0) {
    const r = 1 - Math.abs(nRidge.fbm(x * 0.0042 + 700, z * 0.0042, 4));
    h += mf * (r * r * 92 + nHill.fbm(x * 0.0035, z * 0.0035, 3) * 18 + 8);
  }

  const lk = nLake.fbm(x * 0.0034 - 300, z * 0.0034 + 300, 3);
  const mask = smoothstep(clamp((lk - 0.2) / 0.28, 0, 1)) * smoothstep(clamp((d - 120) / 70, 0, 1)) * (1 - mf);
  return h - mask * 11;
}

export function slopeAt(x: number, z: number, h = heightAt(x, z)): number {
  const e = 1.2;
  const dx = heightAt(x + e, z) - h;
  const dz = heightAt(x, z + e) - h;
  return Math.hypot(dx, dz) / e;
}

export function landNear(x: number, z: number): [number, number] {
  for (let r = 0; r < 160; r += 8) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      const h = heightAt(px, pz);
      if (h > 1.8 && slopeAt(px, pz, h) < 0.45) return [px, pz];
    }
  }
  return [x, z];
}

// ---------------------------------------------------------------- colours

type RGB = [number, number, number];
const rgb = (hex: string): RGB => {
  const [r, g, b] = hexToRgb(hex);
  return [r / 255, g / 255, b / 255];
};
const C = {
  vila: [rgb(BIOMES.vila.ground), rgb(BIOMES.vila.groundAlt)],
  planicies: [rgb(BIOMES.planicies.ground), rgb(BIOMES.planicies.groundAlt)],
  floresta: [rgb(BIOMES.floresta.ground), rgb(BIOMES.floresta.groundAlt)],
  ruinas: [rgb(BIOMES.ruinas.ground), rgb(BIOMES.ruinas.groundAlt)],
  rock: rgb("#8d939e"),
  rockDark: rgb("#6f7683"),
  snow: rgb("#f6f9fd"),
  snowShade: rgb("#d6e2f0"),
  sand: rgb("#e9dca8"),
  deep: rgb("#5c9fb4"),
  dirt: rgb("#cdb88c"),
};

const mix3 = (a: RGB, b: RGB, t: number, out: RGB = [0, 0, 0]): RGB => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};

const tmpA: RGB = [0, 0, 0];
const tmpB: RGB = [0, 0, 0];

/** Terrain colour for a point; ny is the surface normal's y component (1 = flat). */
export function terrainColor(x: number, z: number, h: number, ny: number, out: RGB): RGB {
  const d = Math.hypot(x, z);
  const w = d * (1 + 0.2 * nWarp.noise(x * 0.0021 + 17, z * 0.0021 - 9));
  const patch = nPatch.noise(x * 0.045, z * 0.045) * 0.5 + 0.5;
  const s1 = smoothstep(clamp((w - 255) / 90, 0, 1));
  const s2 = smoothstep(clamp((w - 575) / 90, 0, 1));
  const s3 = smoothstep(clamp((w - 905) / 90, 0, 1));
  const wp = 1 - s1;
  const wf = s1 * (1 - s2);
  const wr = s2 * (1 - s3);
  const wm = s3;

  const pick = (pair: RGB[]) => mix3(pair[0], pair[1], patch * 0.75, tmpA);
  const base: RGB = [0, 0, 0];
  const add = (c: RGB, k: number) => {
    base[0] += c[0] * k;
    base[1] += c[1] * k;
    base[2] += c[2] * k;
  };
  add(pick(C.planicies), wp);
  add(pick(C.floresta), wf);
  add(pick(C.ruinas), wr);
  const snowT = smoothstep(clamp((h + nPatch.noise(x * 0.03, z * 0.03) * 7 - 16) / 18, 0, 1));
  const mount = mix3(mix3(C.rock, C.snowShade, patch * 0.35, tmpB), C.snow, snowT, tmpA);
  add(mount, wm);

  const vil = 1 - smoothstep(clamp((d - 52) / 26, 0, 1));
  if (vil > 0) {
    const lawn = mix3(C.vila[0], C.vila[1], patch * 0.7, tmpA);
    mix3(base, lawn, vil, base);
    const plaza = 1 - smoothstep(clamp((d - 14) / 5, 0, 1));
    if (plaza > 0) mix3(base, C.dirt, plaza, base);
  }

  const steep = smoothstep(clamp((0.86 - ny) / 0.22, 0, 1));
  if (steep > 0) {
    const keepSnow = wm > 0.5 && snowT > 0.6 ? 0.45 : 1;
    mix3(base, mix3(C.rock, C.rockDark, patch, tmpB), steep * keepSnow * 0.9, base);
  }

  if (h < 1.1) {
    const shore = smoothstep(clamp((1.1 - h) / 0.9, 0, 1));
    mix3(base, C.sand, shore, base);
    if (h < -0.6) mix3(base, C.deep, smoothstep(clamp((-0.6 - h) / 5, 0, 1)), base);
  }
  out[0] = base[0];
  out[1] = base[1];
  out[2] = base[2];
  return out;
}

export type Surf = [number, number, number, number];

/**
 * Weights of the textured ground layers used on Médio/Alto (grass, forest floor, dirt, rock), following the same
 * biome, altitude and slope rules as terrainColor. Whatever is left up to 1 keeps the flat palette colour: snow, sand
 * and the lake bed. ny is the (smoothed) surface normal's y component.
 */
export function terrainSurface(x: number, z: number, h: number, ny: number, out: Surf): Surf {
  const d = Math.hypot(x, z);
  const w = d * (1 + 0.2 * nWarp.noise(x * 0.0021 + 17, z * 0.0021 - 9));
  const patch = nPatch.noise(x * 0.045, z * 0.045) * 0.5 + 0.5;
  const s1 = smoothstep(clamp((w - 255) / 90, 0, 1));
  const s2 = smoothstep(clamp((w - 575) / 90, 0, 1));
  const s3 = smoothstep(clamp((w - 905) / 90, 0, 1));
  const wp = 1 - s1;
  const wf = s1 * (1 - s2);
  const wr = s2 * (1 - s3);
  const wm = s3;
  const snowT = smoothstep(clamp((h + nPatch.noise(x * 0.03, z * 0.03) * 7 - 16) / 18, 0, 1));

  let grass = wp + wf * 0.3 * patch + wr * (1 - patch);
  let forest = wf * (1 - 0.3 * patch);
  let dirt = wr * patch;
  let rock = wm * (1 - snowT);

  const vil = 1 - smoothstep(clamp((d - 52) / 26, 0, 1));
  if (vil > 0) {
    const plaza = 1 - smoothstep(clamp((d - 14) / 5, 0, 1));
    grass = grass * (1 - vil) + vil * (1 - plaza);
    forest *= 1 - vil;
    dirt = dirt * (1 - vil) + vil * plaza;
    rock *= 1 - vil;
  }

  const steep = smoothstep(clamp((0.9 - ny) / 0.2, 0, 1));
  if (steep > 0) {
    const k = steep * (wm > 0.5 && snowT > 0.6 ? 0.45 : 1) * 0.95;
    grass *= 1 - k;
    forest *= 1 - k;
    dirt *= 1 - k;
    rock = rock * (1 - k) + k;
  }

  const keep = h < 1.1 ? 1 - smoothstep(clamp((1.1 - h) / 0.9, 0, 1)) : 1;
  out[0] = grass * keep;
  out[1] = forest * keep;
  out[2] = dirt * keep;
  out[3] = rock * keep;
  return out;
}

// ---------------------------------------------------------------- queries

/** Nearest location (coarse search) whose biome spawns the given monster kind. */
export function findNearestSpawn(kind: string, px: number, pz: number): [number, number] | null {
  const lair = lairs.find((l) => l.kind === kind);
  if (lair) return [lair.x, lair.z];
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let r = 80; r <= 2400; r += 90) {
    const steps = Math.max(16, Math.round((r * Math.PI * 2) / 140));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2 + hash(r, 3);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!BIOMES[biomeAt(x, z)].spawns.some((s) => s.kind === kind)) continue;
      if (heightAt(x, z) < 0.5) continue;
      const dd = Math.hypot(x - px, z - pz);
      if (dd < bestD) {
        bestD = dd;
        best = [x, z];
      }
    }
    if (best && r > bestD + 200) break;
  }
  return best;
}

setWorldSeed(1);
