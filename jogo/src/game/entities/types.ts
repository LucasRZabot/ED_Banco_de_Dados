import type { Appearance } from "../classes/types";
import type { Item } from "../loot/items";
import type { MonsterDef } from "./monsterDefs";

export interface Body {
  x: number;
  /** Feet height above the ground line (world y grows upwards). */
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  onGround: boolean;
}

export type MonsterState = "idle" | "chase" | "windup" | "strike" | "recover" | "crouch" | "lunge" | "charge" | "dive" | "hurt";

export interface Monster extends Body {
  id: string;
  def: MonsterDef;
  level: number;
  hp: number;
  maxHp: number;
  damage: number;
  state: MonsterState;
  stateT: number;
  attackCd: number;
  touchCd: number;
  hitFlash: number;
  hurtT: number;
  dead: boolean;
  deathT: number;
  anim: number;
  squash: number;
  aggro: boolean;
  homeX: number;
  counter: number;
  minion?: boolean;
  wasAirborne: boolean;
}

export interface Projectile {
  id: string;
  owner: "player" | "enemy";
  kind: "arrow" | "orb" | "fire";
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  damage: number;
  crit: boolean;
  pierce: number;
  gravity: number;
  life: number;
  knockback: number;
  hit: Set<string>;
}

export interface LootDrop {
  id: string;
  kind: "coins" | "potion" | "item";
  x: number;
  y: number;
  vx: number;
  vy: number;
  amount: number;
  item?: Item;
  t: number;
  needsInteract: boolean;
  /** Chest drops from quest rewards render as a chest until opened. */
  chest?: boolean;
}

export interface Npc {
  id: string;
  name: string;
  role: "merchant" | "quest";
  x: number;
  facing: 1 | -1;
  appearance: Appearance;
  greeting: string;
}

export interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  size: number;
  life: number;
  max: number;
  vy: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  gravity: number;
  shape: "circle" | "spark" | "ring";
}
