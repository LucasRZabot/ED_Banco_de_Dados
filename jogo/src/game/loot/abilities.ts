import type { WeaponType } from "../classes/types";
import type { Item } from "./items";

export type ItemSkillSlot = "weapon" | "armor" | "trinket";

/** Active ability granted by an equipped weapon or piece of gear. */
export interface ItemAbility {
  id: string;
  name: string;
  description: string;
  cooldown: number;
  manaCost: number;
  staminaCost: number;
}

const WEAPON_ABILITIES: Record<WeaponType, ItemAbility> = {
  staff: {
    id: "staff_burst",
    name: "Explosão Arcana",
    description: "Explode em área no ponto à frente, atingindo vários inimigos.",
    cooldown: 8,
    manaCost: 12,
    staminaCost: 0,
  },
  sword: {
    id: "sword_cleave",
    name: "Corte Devastador",
    description: "Golpe pesado em cone à frente.",
    cooldown: 7,
    manaCost: 0,
    staminaCost: 14,
  },
  daggers: {
    id: "dagger_flurry",
    name: "Rajada de Lâminas",
    description: "Série de cortes rápidos à frente.",
    cooldown: 6,
    manaCost: 0,
    staminaCost: 12,
  },
  bow: {
    id: "bow_blast",
    name: "Flecha Explosiva",
    description: "Flecha que explode no impacto.",
    cooldown: 7,
    manaCost: 0,
    staminaCost: 12,
  },
  club: {
    id: "club_smash",
    name: "Esmagamento",
    description: "Golpe no chão com dano em área.",
    cooldown: 8,
    manaCost: 0,
    staminaCost: 16,
  },
  axe: {
    id: "axe_sweep",
    name: "Talho Amplo",
    description: "Arco amplo que atinge vários inimigos.",
    cooldown: 7,
    manaCost: 0,
    staminaCost: 14,
  },
  fists: {
    id: "fist_combo",
    name: "Combo Relâmpago",
    description: "Sequência rápida de socos à frente.",
    cooldown: 6,
    manaCost: 0,
    staminaCost: 10,
  },
};

const ARMOR_ABILITY: ItemAbility = {
  id: "armor_pulse",
  name: "Pulso de Guarda",
  description: "Cria um escudo temporário que absorve dano.",
  cooldown: 14,
  manaCost: 0,
  staminaCost: 8,
};

const TRINKET_ABILITY: ItemAbility = {
  id: "trinket_bless",
  name: "Bênção",
  description: "Recupera um pouco de vida e, se a classe usar, de mana.",
  cooldown: 16,
  manaCost: 0,
  staminaCost: 0,
};

/** Ability for this item, derived from type so old saves keep working. */
export function abilityFor(item: Item): ItemAbility | null {
  if (item.type === "weapon") return WEAPON_ABILITIES[item.weaponType ?? "fists"];
  if (item.type === "armor") return ARMOR_ABILITY;
  if (item.type === "trinket") return TRINKET_ABILITY;
  return null;
}
