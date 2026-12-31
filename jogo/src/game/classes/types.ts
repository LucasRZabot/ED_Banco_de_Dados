import type { AttrKey, Attributes } from "../stats/attributes";

export type WeaponType = "fists" | "sword" | "daggers" | "staff" | "bow" | "club" | "axe";

/** CC0 skinned GLB used in the 3D view. Missing files keep the procedural humanoid. */
export type CharacterSkin = "rogue" | "warrior" | "wizard" | "ranger" | "monk" | "cleric" | "merchant" | "hunter";

/** Visual description consumed by the procedural humanoid renderer. */
export interface Appearance {
  skin: string;
  /** Optional 3D skin. The 2D portrait still uses the colours below. */
  model?: CharacterSkin;
  hair?: string;
  hood?: string;
  hat?: { color: string; band: string };
  helmet?: string;
  tunic: string;
  tunicShade: string;
  sleeves?: string;
  pants: string;
  boots: string;
  belt?: string;
  armor?: string;
  cape?: string;
  robe?: boolean;
  shield?: { color: string; rim: string };
  mask?: string;
  ears?: "goblin";
  skeleton?: boolean;
  glowEyes?: string;
  weapon: WeaponType;
  weaponColor?: string;
  /** Which CC0 sword model the 3D view uses (Espada Longa defaults to the estoc). */
  weaponModel?: "saber" | "katana" | "estoc";
  scale?: number;
}

export interface ProjectileSpec {
  kind: "arrow" | "orb";
  speed: number;
  radius: number;
  color: string;
  pierce: number;
  gravity: number;
}

export interface AttackSpec {
  kind: "melee" | "projectile";
  range: number;
  cooldown: number;
  /** Time from press until the hit lands, as fraction of `duration`. */
  hitAt: number;
  duration: number;
  baseDamage: number;
  scaling: AttrKey;
  staminaCost: number;
  manaCost: number;
  knockback: number;
  projectile?: ProjectileSpec;
}

/** Active class skill bound to keys 1 / 2 and the two HUD buttons. */
export interface SkillDef {
  id: string;
  name: string;
  cooldown: number;
  manaCost: number;
  staminaCost: number;
  description: string;
}

export interface ClassDef {
  id: string;
  name: string;
  title: string;
  description: string;
  accent: string;
  selectable: boolean;
  baseAttributes: Attributes;
  attack: AttackSpec;
  /** Two active skills. Villager uses inert placeholders so every class shares the same shape. */
  skills: [SkillDef, SkillDef];
  appearance: Appearance;
  usesMana: boolean;
  perks: {
    critBonus?: number;
    damageTaken?: number;
    rollCost?: number;
    speedMult?: number;
  };
  /** Short highlights shown on the class card. */
  traits: string[];
}
