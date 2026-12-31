export type MonsterAI = "hopper" | "melee" | "lunger" | "heavy" | "slimeKing" | "knight" | "dragon";

export interface MonsterDef {
  kind: string;
  name: string;
  plural: string;
  levels: [number, number];
  baseHp: number;
  hpPerLevel: number;
  baseDamage: number;
  damagePerLevel: number;
  speed: number;
  w: number;
  h: number;
  xp: number;
  ai: MonsterAI;
  attackRange: number;
  attackCooldown: number;
  knockbackResist: number;
  aggroRange: number;
  boss?: boolean;
  /** Roaming mini-boss: shown on the top HP bar while fighting, rich drops. */
  elite?: boolean;
  slows?: boolean;
  flying?: boolean;
  coinMult?: number;
}

export const MONSTERS: Record<string, MonsterDef> = {
  slime: {
    kind: "slime",
    name: "Slime",
    plural: "Slimes",
    levels: [1, 5],
    baseHp: 20,
    hpPerLevel: 9,
    baseDamage: 5,
    damagePerLevel: 1.6,
    speed: 95,
    w: 58,
    h: 46,
    xp: 12,
    ai: "hopper",
    attackRange: 0,
    attackCooldown: 0.9,
    knockbackResist: 0,
    aggroRange: 460,
    slows: true,
  },
  goblin: {
    kind: "goblin",
    name: "Goblin",
    plural: "Goblins",
    levels: [5, 12],
    baseHp: 48,
    hpPerLevel: 10,
    baseDamage: 9,
    damagePerLevel: 2,
    speed: 150,
    w: 44,
    h: 92,
    xp: 26,
    ai: "melee",
    attackRange: 62,
    attackCooldown: 1.1,
    knockbackResist: 0.1,
    aggroRange: 520,
  },
  bandido: {
    kind: "bandido",
    name: "Bandido",
    plural: "Bandidos",
    levels: [5, 14],
    baseHp: 62,
    hpPerLevel: 12,
    baseDamage: 11,
    damagePerLevel: 2.2,
    speed: 140,
    w: 46,
    h: 118,
    xp: 32,
    ai: "melee",
    attackRange: 70,
    attackCooldown: 1.2,
    knockbackResist: 0.15,
    aggroRange: 540,
    coinMult: 2,
  },
  lobo: {
    kind: "lobo",
    name: "Lobo Sombrio",
    plural: "Lobos Sombrios",
    levels: [12, 25],
    baseHp: 90,
    hpPerLevel: 14,
    baseDamage: 14,
    damagePerLevel: 2.4,
    speed: 250,
    w: 96,
    h: 56,
    xp: 48,
    ai: "lunger",
    attackRange: 230,
    attackCooldown: 1.8,
    knockbackResist: 0.2,
    aggroRange: 620,
  },
  esqueleto: {
    kind: "esqueleto",
    name: "Esqueleto",
    plural: "Esqueletos",
    levels: [12, 25],
    baseHp: 100,
    hpPerLevel: 15,
    baseDamage: 15,
    damagePerLevel: 2.5,
    speed: 125,
    w: 44,
    h: 116,
    xp: 52,
    ai: "melee",
    attackRange: 78,
    attackCooldown: 1.3,
    knockbackResist: 0.2,
    aggroRange: 560,
  },
  golem: {
    kind: "golem",
    name: "Golem",
    plural: "Golems",
    levels: [14, 25],
    baseHp: 230,
    hpPerLevel: 24,
    baseDamage: 24,
    damagePerLevel: 3,
    speed: 70,
    w: 104,
    h: 140,
    xp: 95,
    ai: "heavy",
    attackRange: 110,
    attackCooldown: 2.2,
    knockbackResist: 0.85,
    aggroRange: 480,
  },
  reiSlime: {
    kind: "reiSlime",
    name: "Rei Slime",
    plural: "Rei Slime",
    levels: [8, 8],
    baseHp: 900,
    hpPerLevel: 0,
    baseDamage: 16,
    damagePerLevel: 0,
    speed: 160,
    w: 190,
    h: 150,
    xp: 450,
    ai: "slimeKing",
    attackRange: 170,
    attackCooldown: 1.6,
    knockbackResist: 0.95,
    aggroRange: 900,
    boss: true,
    slows: true,
    coinMult: 6,
  },
  cavaleiro: {
    kind: "cavaleiro",
    name: "Cavaleiro Corrompido",
    plural: "Cavaleiro Corrompido",
    levels: [18, 18],
    baseHp: 2600,
    hpPerLevel: 0,
    baseDamage: 30,
    damagePerLevel: 0,
    speed: 150,
    w: 70,
    h: 165,
    xp: 1400,
    ai: "knight",
    attackRange: 110,
    attackCooldown: 1.4,
    knockbackResist: 0.95,
    aggroRange: 900,
    boss: true,
    coinMult: 8,
  },
  dragao: {
    kind: "dragao",
    name: "Dragão das Montanhas",
    plural: "Dragão das Montanhas",
    levels: [28, 28],
    baseHp: 6200,
    hpPerLevel: 0,
    baseDamage: 42,
    damagePerLevel: 0,
    speed: 220,
    w: 260,
    h: 150,
    xp: 4000,
    ai: "dragon",
    attackRange: 600,
    attackCooldown: 2.4,
    knockbackResist: 1,
    aggroRange: 1100,
    boss: true,
    flying: true,
    coinMult: 12,
  },
  dragaoNevado: {
    kind: "dragaoNevado",
    name: "Dragão Nevado",
    plural: "Dragões Nevados",
    levels: [15, 40],
    baseHp: 650,
    hpPerLevel: 40,
    baseDamage: 26,
    damagePerLevel: 1.6,
    speed: 200,
    w: 180,
    h: 120,
    xp: 520,
    ai: "dragon",
    attackRange: 600,
    attackCooldown: 2.6,
    knockbackResist: 1,
    aggroRange: 900,
    elite: true,
    flying: true,
    coinMult: 6,
  },
  dragaoRubro: {
    kind: "dragaoRubro",
    name: "Dragão Rubro",
    plural: "Dragões Rubros",
    levels: [15, 40],
    baseHp: 600,
    hpPerLevel: 36,
    baseDamage: 28,
    damagePerLevel: 1.7,
    speed: 215,
    w: 170,
    h: 115,
    xp: 500,
    ai: "dragon",
    attackRange: 600,
    attackCooldown: 2.5,
    knockbackResist: 1,
    aggroRange: 900,
    elite: true,
    flying: true,
    coinMult: 6,
  },
};

export const WILD_DRAGONS = ["dragaoNevado", "dragaoRubro"] as const;

export const monsterHp = (d: MonsterDef, level: number) => Math.round(d.baseHp + d.hpPerLevel * (level - d.levels[0]));
export const monsterDamage = (d: MonsterDef, level: number) =>
  Math.round(d.baseDamage + d.damagePerLevel * (level - d.levels[0]));

export {
  monsterPowerScale,
  playerThreat,
  scaledSpawnChance,
  MONSTER_SCALE_CAP,
} from "../balance";

/**
 * Scaled-spawn formula (common monsters only):
 *
 *   effectiveScale = min(10, 1 + (prestige - 1) * 1.5 + max(0, playerLevel - 20) * 0.012)
 *
 * A fraction of spawns outside the calm ring (see `scaledSpawnChance`) receive this
 * multiplier on HP and damage, and their level is pulled toward the player's level.
 * Unscaled spawns keep the biome / distance table so low-level monsters stay in the
 * same area. Common monsters are no longer capped at level 25.
 */
export function scaledMonsterLevel(baseLevel: number, playerLevel: number, prestige: number): number {
  const pulled = Math.round(baseLevel + (playerLevel - baseLevel) * 0.65 + (prestige - 1) * 8);
  return Math.max(baseLevel, pulled);
}
