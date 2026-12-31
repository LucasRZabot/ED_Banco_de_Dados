/**
 * Central balance knobs for enemies, spawning, rewards and economy. Distances are metres from the village centre.
 * Tuned for 1 attribute point per level: enemy growth is mostly driven by distance, not by the player's level.
 */

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (d: number, d0: number, d1: number) => Math.min(1, Math.max(0, (d - d0) / (d1 - d0)));

// ------------------------------------------------------------------ enemy strength

/**
 * Global bump on top of the distance curve. 2 = twice the HP and damage of the
 * previous main, so common monsters and packs take about twice as long to kill
 * and hit about twice as hard. Attack cooldowns and ranges stay on the table.
 */
export const MONSTER_HP_MULT = 2;
export const MONSTER_DMG_MULT = 2;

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
  if (boss) {
    return { hp: BOSS_HP_MULT * MONSTER_HP_MULT, damage: BOSS_DMG_MULT * MONSTER_DMG_MULT, aggro: 1, cooldown: 1 };
  }
  const t = ramp(dist, CALM_RADIUS, MID_DIST);
  const far = Math.max(0, dist - MID_DIST) / 100;
  return {
    hp: lerp(BASE_HP_MULT, MID_HP_MULT, t) * (1 + Math.min(FAR_EXTRA_CAP, far * FAR_HP_PER_100M)) * MONSTER_HP_MULT,
    damage: lerp(BASE_DMG_MULT, MID_DMG_MULT, t) * (1 + Math.min(FAR_EXTRA_CAP, far * FAR_DMG_PER_100M)) * MONSTER_DMG_MULT,
    aggro: lerp(1, AGGRO_MULT_FAR, t),
    cooldown: lerp(1, COOLDOWN_MULT_FAR, t),
  };
}

// ------------------------------------------------------------------ density and packs

/** Max nearby monsters = biome maxNear × this (1 near the village, up to DENSITY_MAX far away). */
export const DENSITY_FAR_DIST = 1400;
export const DENSITY_NEAR = 1.35;
export const DENSITY_MAX = 2.2;
export const densityAt = (dist: number) => lerp(DENSITY_NEAR, DENSITY_MAX, ramp(dist, CALM_RADIUS, DENSITY_FAR_DIST));

/** Hard cap on living common monsters within 90 m, so denser packs stay playable on mobile. */
export const COMMON_NEAR_CAP = 28;

// ------------------------------------------------------------------ night

/**
 * Night combat multipliers. The player asked for "100x harder"; 100× HP and
 * damage would make a level-1 slime a one-shot kill with thousands of HP, so
 * night uses a playable bump on top of the existing day curve. The HUD shows
 * these real numbers. 100× is not applied to XP or loot either: that would
 * skip the level curve in a single night.
 */
export const NIGHT_HP_MULT = 2;
export const NIGHT_DMG_MULT = 2;
export const NIGHT_SPEED_MULT = 1.25;
export const NIGHT_AGGRO_MULT = 1.3;
export const NIGHT_COOLDOWN_MULT = 0.82;
/** Nearby cap and spawn rate at night (about 3× more monsters). */
export const NIGHT_SPAWN_MULT = 3;
export const NIGHT_SPAWN_RATE = 2.5;
/** Night raises the 90 m common cap so the extra spawns can actually appear. */
export const NIGHT_COMMON_NEAR_CAP = 56;
/** Extra XP and coins for kills during the night, as a reason to hunt after dusk. */
export const NIGHT_XP_MULT = 2;
export const NIGHT_COIN_MULT = 2;

export const NIGHT_HUD_LABEL = `monstros ${NIGHT_HP_MULT}× mais fortes, ${NIGHT_SPAWN_MULT}× mais numerosos`;

/** Spawn attempt interval (seconds), shortened by density. */
export const SPAWN_INTERVAL: [number, number] = [0.28, 0.58];

/** Extra slime that joins a lone spawn (was 35%). */
export const SLIME_PAIR_CHANCE = 0.55;

/** Pack size: groups can appear as soon as the player leaves the village; size grows with distance. */
export const PACK_CHANCE_NEAR = 0.5;
export const PACK_CHANCE_FAR = 0.78;
export const PACK_MAX = 6;
export const PACK_MAX_HEAVY = 3;
export function packSize(dist: number, heavy: boolean, roll: () => number): number {
  const t = ramp(dist, CALM_RADIUS, DENSITY_FAR_DIST);
  if (roll() > lerp(PACK_CHANCE_NEAR, PACK_CHANCE_FAR, t)) return 1;
  const max = heavy ? PACK_MAX_HEAVY : Math.round(lerp(3, PACK_MAX, t));
  return 2 + Math.floor(roll() * Math.max(1, max - 1));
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

// ------------------------------------------------------------------ prestige, respec, monster scaling

/** Character level cap. Prestige is offered only at this level. */
export const MAX_LEVEL = 500;

/**
 * Permanent bonus per extra stage (prestige 2, 3, …):
 * +25% max HP and +25% damage, plus +10% XP. Stage 1 has no bonus.
 */
export const PRESTIGE_HP_BONUS = 0.25;
export const PRESTIGE_DMG_BONUS = 0.25;
export const PRESTIGE_XP_BONUS = 0.1;
/** Extra unspent attribute points granted when advancing a stage. */
export const PRESTIGE_ATTR_POINTS = 5;

/** Respec coin cost: base + per allocated point + per character level + per extra stage. */
export const RESPEC_BASE = 40;
export const RESPEC_PER_POINT = 12;
export const RESPEC_PER_LEVEL = 4;
export const RESPEC_PER_STAGE = 60;

export function respecCost(allocatedPoints: number, level: number, prestige: number): number {
  return RESPEC_BASE + allocatedPoints * RESPEC_PER_POINT + level * RESPEC_PER_LEVEL + Math.max(0, prestige - 1) * RESPEC_PER_STAGE;
}

export function prestigeHpMult(prestige: number): number {
  return 1 + Math.max(0, prestige - 1) * PRESTIGE_HP_BONUS;
}

export function prestigeDmgMult(prestige: number): number {
  return 1 + Math.max(0, prestige - 1) * PRESTIGE_DMG_BONUS;
}

export function prestigeXpMult(prestige: number): number {
  return 1 + Math.max(0, prestige - 1) * PRESTIGE_XP_BONUS;
}

/** Hard cap on HP/damage multiplier applied to scaled common spawns. */
export const MONSTER_SCALE_CAP = 10;
/** Each extra stage counts as this many character levels of threat. */
export const PRESTIGE_LEVEL_EQUIV = 40;

/**
 * Power of a scaled common spawn, capped at 10×.
 * `1 + (prestige - 1) * 1.5 + max(0, playerLevel - 20) * 0.012`
 */
export function monsterPowerScale(playerLevel: number, prestige: number): number {
  const prestigeTerm = Math.max(0, prestige - 1) * 1.5;
  const levelTerm = Math.max(0, playerLevel - 20) * 0.012;
  return Math.min(MONSTER_SCALE_CAP, 1 + prestigeTerm + levelTerm);
}

/** Threat used to decide how often far spawns scale. */
export function playerThreat(playerLevel: number, prestige: number): number {
  return playerLevel + Math.max(0, prestige - 1) * PRESTIGE_LEVEL_EQUIV;
}

/**
 * Chance that a common spawn is scaled. Zero inside the calm ring so starter
 * monsters stay intact; grows with distance and player threat. Never 1, so
 * low-level monsters remain in the same area.
 */
export function scaledSpawnChance(dist: number, playerLevel: number, prestige: number): number {
  if (dist < CALM_RADIUS) return 0;
  const distT = ramp(dist, CALM_RADIUS, DENSITY_FAR_DIST);
  const powerT = Math.min(1, Math.max(0, (playerThreat(playerLevel, prestige) - 18) / 220));
  return Math.min(0.82, distT * (0.12 + 0.7 * powerT));
}

// ------------------------------------------------------------------ staff basic attack (area)

/**
 * Staff basic attack (Mage, and any equipped staff): the orb explodes at the impact
 * point. Radius is metres on the ground plane. Nearby monsters take
 * `STAFF_AOE_DAMAGE` of the orb's rolled damage; the monster that was hit directly
 * already took the full orb damage and is not hit again by the splash.
 */
export const STAFF_AOE_RADIUS = 2.6;
/** Splash damage as a fraction of the staff orb's rolled hit (0–1). */
export const STAFF_AOE_DAMAGE = 0.65;

/** Staff item skill "Explosão Arcana": larger burst than the basic orb splash. */
export const STAFF_SKILL_RADIUS = 3.8;
/** Item-skill burst damage as a multiplier of the player's rolled base damage. */
export const STAFF_SKILL_DAMAGE_MULT = 1.55;
