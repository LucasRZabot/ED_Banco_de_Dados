import type { Appearance } from "../classes/types";
import type { Item } from "../loot/items";
import type { MonsterDef } from "./monsterDefs";

/** World axes: x east, z south, y up. Yaw 0 faces +z; forward = (sin yaw, cos yaw). */
export interface Body3 {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  radius: number;
  height: number;
  onGround: boolean;
}

export type MonsterState = "idle" | "chase" | "windup" | "strike" | "recover" | "crouch" | "lunge" | "charge" | "dive" | "breath" | "land" | "hurt";

export interface Monster extends Body3 {
  id: string;
  def: MonsterDef;
  level: number;
  hp: number;
  maxHp: number;
  damage: number;
  /** Distance-based multipliers from balance.difficultyAt, fixed at spawn. */
  aggroMult: number;
  cooldownMult: number;
  /** Night speed bump; 1 during the day. */
  speedMult: number;
  /** True while night HP/damage/speed multipliers are applied. */
  nightBuffed: boolean;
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
  homeZ: number;
  counter: number;
  minion?: boolean;
  wasAirborne: boolean;
  /** Dragon dive heading. */
  dirX: number;
  dirZ: number;
}

export interface Projectile {
  id: string;
  owner: "player" | "enemy";
  kind: "arrow" | "orb" | "fire" | "fireball";
  /** Splash radius in metres (fireball, staff orb, explosive arrow). */
  splash?: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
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
  z: number;
  vx: number;
  vy: number;
  vz: number;
  amount: number;
  item?: Item;
  t: number;
  needsInteract: boolean;
  chest?: boolean;
}

export interface Npc {
  id: string;
  name: string;
  role: "merchant" | "quest";
  x: number;
  z: number;
  yaw: number;
  appearance: Appearance;
  greeting: string;
}

export interface FloatText {
  id: string;
  x: number;
  y: number;
  z: number;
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
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  color: string;
  size: number;
  gravity: number;
  shape: "circle" | "spark" | "ring";
}
