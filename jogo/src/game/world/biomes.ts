export type BiomeId = "planicies" | "floresta" | "ruinas" | "montanhas" | "vila";

export interface Biome {
  id: BiomeId;
  name: string;
  /** Spawn table, weights are relative. */
  spawns: { kind: string; weight: number }[];
  /** Max concurrent non-boss monsters near the player. */
  maxNear: number;
  ground: string;
  groundAlt: string;
  foliage: string;
  foliageDark: string;
}

export const BIOMES: Record<BiomeId, Biome> = {
  vila: {
    id: "vila",
    name: "Vila de Ether",
    spawns: [],
    maxNear: 0,
    ground: "#88c457",
    groundAlt: "#74b04a",
    foliage: "#6cb34e",
    foliageDark: "#4b8c3b",
  },
  planicies: {
    id: "planicies",
    name: "Planícies Verdes",
    spawns: [{ kind: "slime", weight: 1 }],
    maxNear: 12,
    ground: "#62c23d",
    groundAlt: "#78d148",
    foliage: "#5fb544",
    foliageDark: "#3e8f32",
  },
  floresta: {
    id: "floresta",
    name: "Floresta Sussurrante",
    spawns: [
      { kind: "goblin", weight: 5 },
      { kind: "bandido", weight: 2 },
      { kind: "slime", weight: 1 },
    ],
    maxNear: 14,
    ground: "#3f9a35",
    groundAlt: "#4aa83c",
    foliage: "#3d9b45",
    foliageDark: "#26703a",
  },
  ruinas: {
    id: "ruinas",
    name: "Ruínas Antigas",
    spawns: [
      { kind: "esqueleto", weight: 4 },
      { kind: "bandido", weight: 3 },
      { kind: "lobo", weight: 1 },
    ],
    maxNear: 14,
    ground: "#8bb064",
    groundAlt: "#a39a76",
    foliage: "#6cb34e",
    foliageDark: "#4b8c3b",
  },
  montanhas: {
    id: "montanhas",
    name: "Montanhas Nevadas",
    spawns: [
      { kind: "lobo", weight: 4 },
      { kind: "golem", weight: 2 },
      { kind: "esqueleto", weight: 2 },
    ],
    maxNear: 11,
    ground: "#9aa5b4",
    groundAlt: "#e9f0f8",
    foliage: "#2f6b4f",
    foliageDark: "#22513c",
  },
};

export const biomeName = (id: BiomeId) => BIOMES[id].name;

/** Biome rings around the village, measured in (noise-warped) metres. */
export const RING = { village: 70, planicies: 300, floresta: 620, ruinas: 950 };

/** Monster level as a function of real distance from the village. */
const LEVEL_CURVE: [number, number][] = [
  [70, 1],
  [300, 5],
  [620, 12],
  [950, 18],
  [1400, 25],
  [2200, 32],
  [3200, 38],
];

export function levelAtDistance(d: number): number {
  if (d <= LEVEL_CURVE[0][0]) return 1;
  for (let i = 1; i < LEVEL_CURVE.length; i++) {
    const [d1, l1] = LEVEL_CURVE[i];
    const [d0, l0] = LEVEL_CURVE[i - 1];
    if (d <= d1) return Math.round(l0 + ((l1 - l0) * (d - d0)) / (d1 - d0));
  }
  return LEVEL_CURVE[LEVEL_CURVE.length - 1][1];
}

export interface Waypoint {
  id: string;
  name: string;
  /** Polar placement relative to the village; resolved to land by the terrain module. */
  r: number;
  a: number;
}

export const WAYPOINT_DEFS: Waypoint[] = [
  { id: "acampamento", name: "Acampamento", r: 105, a: Math.PI / 2 },
  { id: "vila", name: "Vila de Ether", r: 0, a: 0 },
  { id: "clareira", name: "Clareira", r: 450, a: 0.9 },
  { id: "ruinas", name: "Portal das Ruínas", r: 800, a: 1.4 },
  { id: "pico", name: "Sopé Nevado", r: 1060, a: 1.15 },
];

export interface BossLairDef {
  kind: string;
  name: string;
  r: number;
  a: number;
}

export const BOSS_LAIR_DEFS: BossLairDef[] = [
  { kind: "reiSlime", name: "Rei Slime", r: 250, a: 0.35 },
  { kind: "cavaleiro", name: "Cavaleiro Corrompido", r: 830, a: 1.75 },
  { kind: "dragao", name: "Dragão das Montanhas", r: 1250, a: 1.2 },
];
