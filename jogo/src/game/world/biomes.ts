import { clamp, invLerp, mixColor, smoothstep } from "../core/math";

export type BiomeId = "planicies" | "floresta" | "vila" | "montanhas";

export interface Palette {
  skyTop: string;
  skyBottom: string;
  far: string;
  farSnow: string;
  mid: string;
  midShade: string;
  ground: string;
  groundDark: string;
  grass: string;
  foliage: string;
  foliageDark: string;
}

export interface Biome {
  id: BiomeId;
  name: string;
  start: number;
  end: number;
  levels: [number, number];
  palette: Palette;
  spawns: { kind: string; weight: number }[];
  /** 0..1 how tall the far mountains are. */
  mountainScale: number;
}

export const WORLD_END = 14000;

export const BIOMES: Biome[] = [
  {
    id: "planicies",
    name: "Planícies Verdes",
    start: 0,
    end: 3400,
    levels: [1, 5],
    mountainScale: 0.75,
    palette: {
      skyTop: "#6fbcef",
      skyBottom: "#e3f3fb",
      far: "#93a7c9",
      farSnow: "#f5f8fc",
      mid: "#79b957",
      midShade: "#5f9f45",
      ground: "#62c23d",
      groundDark: "#3f9a2a",
      grass: "#7fd94f",
      foliage: "#5fb544",
      foliageDark: "#3e8f32",
    },
    spawns: [{ kind: "slime", weight: 1 }],
  },
  {
    id: "floresta",
    name: "Floresta Sussurrante",
    start: 3400,
    end: 6800,
    levels: [5, 12],
    mountainScale: 0.6,
    palette: {
      skyTop: "#5aa8dc",
      skyBottom: "#d2ecef",
      far: "#7f97b6",
      farSnow: "#eef3f8",
      mid: "#3f8a45",
      midShade: "#2f6f37",
      ground: "#4caa3a",
      groundDark: "#2f7f2a",
      grass: "#6cc84a",
      foliage: "#3d9b45",
      foliageDark: "#26703a",
    },
    spawns: [
      { kind: "goblin", weight: 5 },
      { kind: "bandido", weight: 2 },
      { kind: "slime", weight: 1 },
    ],
  },
  {
    id: "vila",
    name: "Vila de Ether e Ruínas",
    start: 6800,
    end: 10400,
    levels: [12, 18],
    mountainScale: 0.85,
    palette: {
      skyTop: "#7cc0ec",
      skyBottom: "#f4ead8",
      far: "#9aa8c4",
      farSnow: "#f7f9fc",
      mid: "#8bb064",
      midShade: "#6f9550",
      ground: "#80b64b",
      groundDark: "#5f8f38",
      grass: "#93cf5c",
      foliage: "#6cb34e",
      foliageDark: "#4b8c3b",
    },
    spawns: [
      { kind: "esqueleto", weight: 4 },
      { kind: "bandido", weight: 3 },
      { kind: "lobo", weight: 1 },
    ],
  },
  {
    id: "montanhas",
    name: "Montanhas Nevadas",
    start: 10400,
    end: WORLD_END,
    levels: [18, 25],
    mountainScale: 1.25,
    palette: {
      skyTop: "#8cc4ee",
      skyBottom: "#f1f7fc",
      far: "#a9b9d4",
      farSnow: "#ffffff",
      mid: "#d5e1ee",
      midShade: "#b7c7da",
      ground: "#eaf1f8",
      groundDark: "#c3d2e4",
      grass: "#ffffff",
      foliage: "#2f6b4f",
      foliageDark: "#22513c",
    },
    spawns: [
      { kind: "lobo", weight: 4 },
      { kind: "golem", weight: 2 },
      { kind: "esqueleto", weight: 2 },
    ],
  },
];

/** The village interior is a safe zone: no spawns, monsters won't follow inside. */
export const SAFE_ZONE = { start: 7000, end: 8600 };
export const isSafe = (x: number) => x > SAFE_ZONE.start && x < SAFE_ZONE.end;

export const biomeAt = (x: number): Biome =>
  BIOMES.find((b) => x >= b.start && x < b.end) ?? (x < 0 ? BIOMES[0] : BIOMES[BIOMES.length - 1]);

export function biomeLevelAt(x: number): number {
  const b = biomeAt(x);
  const t = invLerp(b.start, b.end, x);
  return Math.round(b.levels[0] + (b.levels[1] - b.levels[0]) * t);
}

const BLEND = 700;
const paletteCache = new Map<number, Palette>();

/** Palette smoothly blended across biome borders. */
export function paletteAt(x: number): Palette {
  const key = Math.round(x / 20);
  const cached = paletteCache.get(key);
  if (cached) return cached;
  const idx = BIOMES.indexOf(biomeAt(x));
  const b = BIOMES[idx];
  let result = b.palette;
  const next = BIOMES[idx + 1];
  const prev = BIOMES[idx - 1];
  if (next && x > b.end - BLEND / 2) {
    const t = smoothstep(clamp((x - (b.end - BLEND / 2)) / BLEND, 0, 1));
    result = mixPalette(b.palette, next.palette, t);
  } else if (prev && x < b.start + BLEND / 2) {
    const t = smoothstep(clamp((x - (b.start - BLEND / 2)) / BLEND, 0, 1));
    result = mixPalette(prev.palette, b.palette, t);
  }
  if (paletteCache.size > 2000) paletteCache.clear();
  paletteCache.set(key, result);
  return result;
}

export function mountainScaleAt(x: number): number {
  const b = biomeAt(x);
  const idx = BIOMES.indexOf(b);
  const next = BIOMES[idx + 1];
  if (next && x > b.end - BLEND) {
    const t = smoothstep(clamp((x - (b.end - BLEND)) / BLEND, 0, 1));
    return b.mountainScale + (next.mountainScale - b.mountainScale) * t;
  }
  return b.mountainScale;
}

function mixPalette(a: Palette, b: Palette, t: number): Palette {
  const out = {} as Palette;
  for (const k of Object.keys(a) as (keyof Palette)[]) out[k] = mixColor(a[k], b[k], t);
  return out;
}

export interface Waypoint {
  id: string;
  name: string;
  x: number;
}

export const WAYPOINTS: Waypoint[] = [
  { id: "acampamento", name: "Acampamento", x: 300 },
  { id: "clareira", name: "Clareira", x: 3700 },
  { id: "vila", name: "Vila de Ether", x: 7800 },
  { id: "ruinas", name: "Portal das Ruínas", x: 9300 },
  { id: "pico", name: "Sopé Nevado", x: 10900 },
];

export interface BossLair {
  kind: string;
  x: number;
  name: string;
}

export const BOSS_LAIRS: BossLair[] = [
  { kind: "reiSlime", x: 2950, name: "Rei Slime" },
  { kind: "cavaleiro", x: 10000, name: "Cavaleiro Corrompido" },
  { kind: "dragao", x: 13300, name: "Dragão das Montanhas" },
];
