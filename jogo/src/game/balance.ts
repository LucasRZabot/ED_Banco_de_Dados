/**
 * Central balance knobs for enemies, spawning, rewards and economy. Distances are metres from the village centre.
 * Tuned for 1 attribute point per level: enemy growth is mostly driven by distance, not by the player's level.
 */

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (d: number, d0: number, d1: number) => Math.min(1, Math.max(0, (d - d0) / (d1 - d0)));

// ------------------------------------------------------------------ enemy strength

/** Up to this distance enemies only get the small base bump (the starter plains stay calm). */
export const CALM_RADIUS = 300;
export const BASE_HP_MULT = 1.1;
export const BASE_DMG_MULT = 1.05;

/** Multipliers reached at the edge of the ruins; between CALM_RADIUS and here they ramp linearly from the base. */
export const MID_DIST = 950;
export const MID_HP_MULT = 1.25;
export const MID_DMG_MULT = 1.15;

/** Past MID_DIST strength keeps growing per 100 m, up to a cap, so the deep wilds stay dangerous but not absurd. */
export const FAR_HP_PER_100M = 0.025;
export const FAR_DMG_PER_100M = 0.02;
export const FAR_EXTRA_CAP = 0.3;

/** Bosses get a flat bump instead of the distance curve (their lairs are fixed). */
export const BOSS_HP_MULT = 1.15;
export const BOSS_DMG_MULT = 1.1;

/** Monsters can exceed their table max level by this much in far zones. */
export const OVERLEVEL_MAX = 12;

/** Aggro range and attack cooldown multipliers once out of the calm zone. */
export const AGGRO_MULT_FAR = 1.25;
export const COOLDOWN_MULT_FAR = 0.88;
/** When a monster notices the player, idle monsters within this radius (m) join the fight. */
export const PACK_ALERT_RADIUS = 14;

export interface Difficulty {
  hp: number;
  damage: number;
  aggro: number;
  cooldown: number;
}

export function difficultyAt(dist: number, boss = false): Difficulty {
  if (boss) return { hp: BOSS_HP_MULT, damage: BOSS_DMG_MULT, aggro: 1, cooldown: 1 };
  const t = ramp(dist, CALM_RADIUS, MID_DIST);
  const far = Math.max(0, dist - MID_DIST) / 100;
  return {
    hp: lerp(BASE_HP_MULT, MID_HP_MULT, t) * (1 + Math.min(FAR_EXTRA_CAP, far * FAR_HP_PER_100M)),
    damage: lerp(BASE_DMG_MULT, MID_DMG_MULT, t) * (1 + Math.min(FAR_EXTRA_CAP, far * FAR_DMG_PER_100M)),
    aggro: lerp(1, AGGRO_MULT_FAR, t),
    cooldown: lerp(1, COOLDOWN_MULT_FAR, t),
  };
}

// ------------------------------------------------------------------ density and packs

/** Max nearby monsters = biome maxNear × this (1 near the village, up to DENSITY_MAX far away). */
export const DENSITY_FAR_DIST = 1400;
export const DENSITY_MAX = 1.8;
export const densityAt = (dist: number) => lerp(1, DENSITY_MAX, ramp(dist, CALM_RADIUS, DENSITY_FAR_DIST));

/** Spawn attempt interval (seconds), shortened by density. */
export const SPAWN_INTERVAL: [number, number] = [0.5, 1.1];

/** Pack size: chance of a group and its max size grow with distance. Heavy monsters stay in pairs at most. */
export const PACK_CHANCE_FAR = 0.6;
export const PACK_MAX = 4;
export const PACK_MAX_HEAVY = 2;
export function packSize(dist: number, heavy: boolean, roll: () => number): number {
  const t = ramp(dist, CALM_RADIUS, DENSITY_FAR_DIST);
  if (roll() > PACK_CHANCE_FAR * t) return 1;
  const max = heavy ? PACK_MAX_HEAVY : Math.round(lerp(2, PACK_MAX, t));
  return 2 + Math.floor(roll() * (max - 1));
}

// ------------------------------------------------------------------ world dragons

/** Wild dragons appear only for players at or above this level, and only this far from the village. */
export const DRAGON_MIN_PLAYER_LEVEL = 15;
export const DRAGON_MIN_DIST = 900;
/** Spawn chance per check (every DRAGON_CHECK_EVERY s) in the snowy mountains vs. other far biomes. */
export const DRAGON_CHECK_EVERY = 4;
export const DRAGON_CHANCE_MOUNTAINS = 0.35;
export const DRAGON_CHANCE_ELSEWHERE = 0.08;
/** Max wild dragons alive near the player (one more past DRAGON_SECOND_DIST). */
export const DRAGON_MAX = 1;
export const DRAGON_SECOND_DIST = 1500;
/** Seconds before another wild dragon can appear after one spawns. */
export const DRAGON_COOLDOWN = 45;

/** Fire breath: cone length (m), half-angle (rad), damage per tick as a fraction of the dragon's damage. */
export const BREATH_RANGE = 10;
export const BREATH_HALF_ANGLE = 0.42;
export const BREATH_TICK = 0.3;
export const BREATH_DAMAGE = 0.4;

// ------------------------------------------------------------------ rewards and economy

/** All monster XP is multiplied by this (slightly slower levelling). */
export const XP_GAIN_MULT = 0.88;
/** Potion drop chance for regular monsters (was 7%). */
export const POTION_DROP_BASE = 0.05;
/** Elite drops (wild dragons): guaranteed item at least this rarity, extra coin/potion odds. */
export const ELITE_POTION_CHANCE = 0.6;
export const ELITE_LEVEL_BONUS = 6;
/** Merchant potion price in coins (was 40). */
export const POTION_PRICE = 55;
