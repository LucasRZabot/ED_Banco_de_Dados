import type { WeaponType } from "../classes/types";
import type { Attributes } from "../stats/attributes";

export const RARITIES = ["comum", "incomum", "raro", "epico", "lendario"] as const;
export type Rarity = (typeof RARITIES)[number];

export const RARITY_INFO: Record<Rarity, { label: string; color: string; tier: number }> = {
  comum: { label: "Comum", color: "#f4f6fb", tier: 0 },
  incomum: { label: "Incomum", color: "#5ee07a", tier: 1 },
  raro: { label: "Raro", color: "#4aa3ff", tier: 2 },
  epico: { label: "Épico", color: "#b46cff", tier: 3 },
  lendario: { label: "Lendário", color: "#ffc93c", tier: 4 },
};

export const rarityAtLeast = (r: Rarity, min: Rarity) => RARITY_INFO[r].tier >= RARITY_INFO[min].tier;

export type ItemType = "weapon" | "armor" | "trinket";

export interface Item {
  uid: string;
  name: string;
  type: ItemType;
  rarity: Rarity;
  level: number;
  weaponType?: WeaponType;
  /** Damage multiplier applied to the class base damage (weapons only). */
  damageMult?: number;
  hpBonus?: number;
  bonus?: Partial<Attributes>;
  value: number;
  questTag?: string;
}

export const WEAPON_NAMES: Record<WeaponType, string> = {
  fists: "Luvas",
  sword: "Espada Longa",
  daggers: "Adagas",
  staff: "Cajado",
  bow: "Arco",
  club: "Clava",
  axe: "Machado",
};

export type Gender = "m" | "f" | "mp" | "fp";

const SUFFIXES: Record<Rarity, Record<Gender, string>> = {
  comum: { m: "", f: "", mp: "", fp: "" },
  incomum: { m: "Incomum", f: "Incomum", mp: "Incomuns", fp: "Incomuns" },
  raro: { m: "Raro", f: "Rara", mp: "Raros", fp: "Raras" },
  epico: { m: "Épico", f: "Épica", mp: "Épicos", fp: "Épicas" },
  lendario: { m: "Lendário", f: "Lendária", mp: "Lendários", fp: "Lendárias" },
};

export const WEAPON_GENDER: Record<WeaponType, Gender> = {
  fists: "fp",
  sword: "f",
  daggers: "fp",
  staff: "m",
  bow: "m",
  club: "f",
  axe: "m",
};

/** Appends the rarity adjective with Portuguese gender/number agreement. */
export const withRarity = (base: string, rarity: Rarity, gender: Gender) => {
  const suffix = SUFFIXES[rarity][gender];
  return suffix ? `${base} ${suffix}` : base;
};

export const formatMoney = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
