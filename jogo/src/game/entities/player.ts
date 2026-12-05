import { getClass } from "../classes/registry";
import type { ClassDef } from "../classes/types";
import type { Inventory } from "../inventory/inventory";
import {
  addAttributes,
  deriveStats,
  emptyAttributes,
  POINTS_PER_LEVEL,
  xpToNext,
  type AttrKey,
  type Attributes,
  type DerivedStats,
} from "../stats/attributes";
import type { Body } from "./types";

export type Expression = "neutral" | "angry" | "surprised" | "happy" | "hurt";

export class Player implements Body {
  x = 300;
  y = 0;
  vx = 0;
  vy = 0;
  w = 40;
  h = 120;
  facing: 1 | -1 = 1;
  onGround = true;

  classId = "aldeao";
  cls: ClassDef = getClass("aldeao");
  level = 1;
  xp = 0;
  attrPoints = 0;
  allocated: Attributes = emptyAttributes();
  attrs: Attributes = emptyAttributes();
  stats: DerivedStats = deriveStats(emptyAttributes(), 1);
  hp = 100;
  stamina = 60;
  mana = 40;

  attackT = -1;
  attackHit = false;
  attackCd = 0;
  combo = 0;
  rollT = 0;
  rollCd = 0;
  invulnT = 0;
  hurtT = 0;
  slowT = 0;
  potionCd = 0;
  staminaDelay = 0;
  walkPhase = 0;
  dead = false;
  deadT = 0;
  happyT = 0;
  /** Time spent in the current animation (for idle breathing etc.). */
  anim = 0;

  static readonly ROLL_TIME = 0.42;
  static readonly ROLL_COOLDOWN = 0.9;
  static readonly ROLL_COST = 22;
  static readonly POTION_COOLDOWN = 1.2;

  setClass(id: string, inv: Inventory) {
    this.classId = id;
    this.cls = getClass(id);
    this.recompute(inv, true);
  }

  get rolling() {
    return this.rollT > 0;
  }

  get attacking() {
    return this.attackT >= 0;
  }

  get rollCost() {
    return Player.ROLL_COST * (this.cls.perks.rollCost ?? 1);
  }

  get xpNext() {
    return xpToNext(this.level);
  }

  recompute(inv: Inventory, refill = false) {
    const hpRatio = this.stats.maxHp > 0 ? this.hp / this.stats.maxHp : 1;
    const eq = inv.equipmentBonus();
    this.attrs = addAttributes(addAttributes(this.cls.baseAttributes, this.allocated), eq.attrs);
    this.stats = deriveStats(this.attrs, this.level, eq.hp);
    this.stats.speed *= this.cls.perks.speedMult ?? 1;
    this.stats.critChance = Math.min(0.85, this.stats.critChance + (this.cls.perks.critBonus ?? 0));
    if (refill) {
      this.hp = this.stats.maxHp;
      this.stamina = this.stats.maxStamina;
      this.mana = this.stats.maxMana;
    } else {
      this.hp = Math.min(this.stats.maxHp, Math.max(1, Math.round(hpRatio * this.stats.maxHp)));
      this.stamina = Math.min(this.stamina, this.stats.maxStamina);
      this.mana = Math.min(this.mana, this.stats.maxMana);
    }
  }

  /** Adds XP and returns how many levels were gained. */
  gainXp(amount: number, inv: Inventory): number {
    this.xp += amount;
    let gained = 0;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.attrPoints += POINTS_PER_LEVEL;
      gained++;
    }
    if (gained) this.recompute(inv, true);
    return gained;
  }

  allocate(key: AttrKey, inv: Inventory): boolean {
    if (this.attrPoints <= 0) return false;
    this.attrPoints--;
    this.allocated[key]++;
    this.recompute(inv);
    return true;
  }

  /** Damage for one hit before crit, includes class scaling, level and weapon. */
  baseDamage(weaponMult: number) {
    const a = this.cls.attack;
    return a.baseDamage * (1 + this.attrs[a.scaling] * 0.07) * (1 + (this.level - 1) * 0.03) * weaponMult;
  }

  expression(): Expression {
    if (this.dead) return "hurt";
    if (this.hurtT > 0) return "surprised";
    if (this.attacking || this.rolling) return "angry";
    if (this.happyT > 0) return "happy";
    return "neutral";
  }
}
