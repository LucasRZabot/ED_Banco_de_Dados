import { ELITE_LEVEL_BONUS, ELITE_POTION_CHANCE, POTION_DROP_BASE } from "../balance";
import type { WeaponType } from "../classes/types";
import { chance, clamp, pickWeighted, rand, randInt, uid } from "../core/math";
import { ATTRIBUTES, type AttrKey } from "../stats/attributes";
import { RARITIES, RARITY_INFO, WEAPON_GENDER, WEAPON_NAMES, withRarity, type Gender, type Item, type Rarity } from "./items";

const PLAYER_WEAPONS: WeaponType[] = ["sword", "daggers", "staff", "bow"];

/** Rarity roll: higher monster level and SORTE shift weight to rarer tiers. */
export function rollRarity(level: number, luck: number, min: Rarity = "comum"): Rarity {
  const boost = 1 + level * 0.04 + luck * 0.05;
  const weights = [60, 25 * boost, 10 * boost, 3.5 * boost * boost, 0.8 * boost * boost];
  const minTier = RARITY_INFO[min].tier;
  const pool = RARITIES.map((r, i) => ({ value: r, weight: i < minTier ? 0 : weights[i] }));
  return pickWeighted(pool);
}

const ARMOR_NAMES: [string, Gender][] = [
  ["Gibão", "m"],
  ["Couraça", "f"],
  ["Cota de Malha", "f"],
  ["Manto", "m"],
  ["Peitoral", "m"],
];
const TRINKET_NAMES = ["Amuleto", "Anel", "Talismã", "Pingente"];

function itemValue(rarity: Rarity, level: number, base: number) {
  const tier = RARITY_INFO[rarity].tier;
  return Math.round((base + level * 6) * Math.pow(2.1, tier));
}

export function makeWeapon(type: WeaponType, rarity: Rarity, level: number, nameOverride?: string): Item {
  const tier = RARITY_INFO[rarity].tier;
  const damageMult = +(1 + tier * 0.18 + level * 0.025 + rand(-0.04, 0.06)).toFixed(2);
  const bonus: Item["bonus"] = {};
  for (let i = 0; i < tier; i++) {
    const k = ATTRIBUTES[randInt(0, ATTRIBUTES.length - 1)] as AttrKey;
    bonus[k] = (bonus[k] ?? 0) + randInt(1, 1 + tier);
  }
  return {
    uid: uid("it"),
    name: nameOverride ?? withRarity(WEAPON_NAMES[type], rarity, WEAPON_GENDER[type]),
    type: "weapon",
    weaponType: type,
    rarity,
    level,
    damageMult,
    bonus,
    value: itemValue(rarity, level, 30),
  };
}

export function makeArmor(rarity: Rarity, level: number): Item {
  const tier = RARITY_INFO[rarity].tier;
  const [base, gender] = ARMOR_NAMES[randInt(0, ARMOR_NAMES.length - 1)];
  return {
    uid: uid("it"),
    name: withRarity(base, rarity, gender),
    type: "armor",
    rarity,
    level,
    hpBonus: Math.round(10 + level * 3 + tier * 18),
    bonus: tier > 0 ? { vigor: tier } : {},
    value: itemValue(rarity, level, 25),
  };
}

export function makeTrinket(rarity: Rarity, level: number): Item {
  const tier = RARITY_INFO[rarity].tier;
  const base = TRINKET_NAMES[randInt(0, TRINKET_NAMES.length - 1)];
  return {
    uid: uid("it"),
    name: withRarity(`${base} da Sorte`, rarity, "m"),
    type: "trinket",
    rarity,
    level,
    bonus: { sorte: 1 + tier * 2, percepcao: tier },
    value: itemValue(rarity, level, 35),
  };
}

/** Random equipment, biased towards the player's own weapon type. */
export function makeRandomEquipment(rarity: Rarity, level: number, preferred?: WeaponType): Item {
  const roll = Math.random();
  if (roll < 0.62) {
    const type = preferred && preferred !== "fists" && chance(0.65) ? preferred : PLAYER_WEAPONS[randInt(0, 3)];
    return makeWeapon(type, rarity, level);
  }
  if (roll < 0.88) return makeArmor(rarity, level);
  return makeTrinket(rarity, level);
}

export interface DropRoll {
  coins: number;
  potion: boolean;
  item?: Item;
}

/** Drop table: chance scales with monster level and SORTE. Bosses always drop rare/epic+. */
export function rollDrops(
  level: number,
  luck: number,
  opts: { boss?: boolean; elite?: boolean; coinMult?: number; preferred?: WeaponType },
): DropRoll {
  const coins = Math.round((3 + level * 2.2) * (opts.coinMult ?? 1) * rand(0.7, 1.3) * (1 + luck * 0.02));
  const potion = chance(opts.boss ? 1 : opts.elite ? ELITE_POTION_CHANCE : POTION_DROP_BASE + luck * 0.002);
  let item: Item | undefined;
  if (opts.boss) {
    const min: Rarity = level >= 15 ? "epico" : "raro";
    item = makeRandomEquipment(rollRarity(level + 10, luck, min), level, opts.preferred);
  } else if (opts.elite) {
    item = makeRandomEquipment(rollRarity(level + ELITE_LEVEL_BONUS, luck, "raro"), level, opts.preferred);
  } else if (chance(clamp(0.1 + level * 0.006 + luck * 0.004, 0, 0.45))) {
    item = makeRandomEquipment(rollRarity(level, luck), level, opts.preferred);
  }
  return { coins, potion, item };
}
