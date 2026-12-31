import { getClass } from "../classes/registry";
import type { ClassDef } from "../classes/types";
import type { Inventory } from "../inventory/inventory";
import { MAX_LEVEL, PRESTIGE_ATTR_POINTS, prestigeDmgMult, prestigeHpMult } from "../balance";
import {
  addAttributes,
  ATTRIBUTES,
  deriveStats,
  emptyAttributes,
  POINTS_PER_LEVEL,
  xpToNext,
  type AttrKey,
  type Attributes,
  type DerivedStats,
} from "../stats/attributes";

const allocatedSum = (a: Attributes) => ATTRIBUTES.reduce((s, k) => s + a[k], 0);

export type Expression = "neutral" | "angry" | "surprised" | "happy" | "hurt";

export class Player {
  x = 0;
  y = 0;
  z = 105;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = Math.PI;
  radius = 0.45;
  height = 1.85;
  onGround = true;

  classId = "aldeao";
  cls: ClassDef = getClass("aldeao");
  level = 1;
  xp = 0;
  /** Stage (Estágio). Starts at 1; old saves default to 1. */
  prestige = 1;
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
  skillCd: [number, number] = [0, 0];
  /** Remaining cooldown (seconds) of equipped item abilities. */
  itemSkillCd = { weapon: 0, armor: 0, trinket: 0 };
  warcryT = 0;
  poisonT = 0;
  shieldHp = 0;
  dashT = 0;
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
    this.stats.maxHp = Math.round(this.stats.maxHp * prestigeHpMult(this.prestige));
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

  /** Adds XP and returns how many levels were gained. Stops at MAX_LEVEL. */
  gainXp(amount: number, inv: Inventory): number {
    if (this.level >= MAX_LEVEL) {
      this.xp = 0;
      return 0;
    }
    this.xp += amount;
    let gained = 0;
    while (this.level < MAX_LEVEL && this.xp >= this.xpNext) {
      this.xp -= this.xpNext;
      this.level++;
      this.attrPoints += POINTS_PER_LEVEL;
      gained++;
    }
    if (this.level >= MAX_LEVEL) this.xp = 0;
    if (gained) this.recompute(inv, true);
    return gained;
  }

  allocatedTotal() {
    return allocatedSum(this.allocated);
  }

  /** Returns allocated points to the pool. Caller must charge coins. */
  respec(inv: Inventory) {
    const spent = this.allocatedTotal();
    if (spent <= 0) return 0;
    this.attrPoints += spent;
    this.allocated = emptyAttributes();
    this.recompute(inv);
    return spent;
  }

  /** Prestige: keep gear, coins, quests; reset level and XP; bump stage. */
  advancePrestige(inv: Inventory) {
    if (this.level < MAX_LEVEL) return false;
    this.prestige += 1;
    this.level = 1;
    this.xp = 0;
    this.attrPoints += PRESTIGE_ATTR_POINTS;
    this.recompute(inv, true);
    return true;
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
    return a.baseDamage * (1 + this.attrs[a.scaling] * 0.07) * (1 + (this.level - 1) * 0.03) * weaponMult * prestigeDmgMult(this.prestige);
  }

  expression(): Expression {
    if (this.dead) return "hurt";
    if (this.hurtT > 0) return "surprised";
    if (this.attacking || this.rolling) return "angry";
    if (this.happyT > 0) return "happy";
    return "neutral";
  }
}
