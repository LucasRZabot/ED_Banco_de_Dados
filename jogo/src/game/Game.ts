import "./classes/builtin";
import { getClass, hasClass } from "./classes/registry";
import { Emitter } from "./core/events";
import { Input } from "./core/input";
import { approach, chance, clamp, damp, pickWeighted, rand, randInt, sign, uid, overlaps } from "./core/math";
import { createMonster, GRAVITY, updateMonster } from "./entities/monsterAI";
import { MONSTERS } from "./entities/monsterDefs";
import { Player } from "./entities/player";
import type { FloatText, LootDrop, Monster, Npc, Particle, Projectile } from "./entities/types";
import { Inventory, POTION_PRICE, sellPrice, type InventoryData } from "./inventory/inventory";
import { makeRandomEquipment, makeWeapon, rollDrops, rollRarity } from "./loot/generate";
import { formatMoney, RARITY_INFO, rarityAtLeast, type Item } from "./loot/items";
import { questDef, type QuestDef } from "./quests/defs";
import { QuestManager, type QuestSave, type QuestState } from "./quests/manager";
import type { AttrKey, Attributes } from "./stats/attributes";
import {
  biomeAt,
  biomeLevelAt,
  BOSS_LAIRS,
  isSafe,
  SAFE_ZONE,
  WAYPOINTS,
  WORLD_END,
} from "./world/biomes";
import { NPCS } from "./world/npcs";

export interface Viewport {
  w: number;
  h: number;
  scale: number;
  groundY: number;
}

export interface Toast {
  id: string;
  text: string;
  color: string;
  t: number;
}

export interface Interaction {
  kind: "npc" | "merchant" | "loot";
  label: string;
  targetId: string;
}

export type GameEvents = {
  openNpc: string;
  levelUp: number;
  questComplete: string;
  died: null;
};

interface SaveData {
  v: 1;
  classId: string;
  level: number;
  xp: number;
  attrPoints: number;
  allocated: Attributes;
  x: number;
  inventory: InventoryData;
  quests: QuestSave;
  discovered: string[];
  bossesDefeated: string[];
}

const SAVE_KEY = "ether2050-save-v1";

export class Game {
  readonly input = new Input();
  readonly events = new Emitter<GameEvents>();
  readonly player = new Player();
  readonly inventory = new Inventory();
  readonly quests = new QuestManager();
  monsters: Monster[] = [];
  projectiles: Projectile[] = [];
  loot: LootDrop[] = [];
  particles: Particle[] = [];
  floats: FloatText[] = [];
  toasts: Toast[] = [];
  npcs: Npc[] = NPCS.map((n) => ({ ...n }));
  shop: Item[] = [];

  mode: "select" | "playing" = "select";
  paused = false;
  time = 0;
  camX = 300;
  camY = 0;
  shakeAmt = 0;
  view: Viewport = { w: 800, h: 450, scale: 1, groundY: 340 };
  gooT = 0;
  discovered = new Set<string>(["acampamento"]);
  bossesDefeated = new Set<string>();
  bossCooldown = new Map<string, number>();
  interaction: Interaction | null = null;
  respawnAt = WAYPOINTS[0].x;
  levelUpT = 0;

  private spawnT = 0;
  private saveT = 0;
  private version = 0;
  private notifyT = 0;
  private listeners = new Set<() => void>();
  private snapshot: GameSnapshot | null = null;

  constructor() {
    this.player.setClass("aldeao", this.inventory);
    this.quests.onComplete = (def) => {
      this.events.emit("questComplete", def.id);
      this.toast(`Missão concluída: ${def.title}`, "#ffd76a");
      this.notify();
    };
  }

  // ---------------------------------------------------------------- lifecycle

  static hasSave(): { level: number; classId: string } | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw) as SaveData;
      return hasClass(d.classId) ? { level: d.level, classId: d.classId } : null;
    } catch {
      return null;
    }
  }

  chooseClass(id: string) {
    this.inventory.load({ items: [], equipped: {}, coins: 25, potions: 3 });
    const cls = getClass(id);
    const starter = makeWeapon(cls.appearance.weapon, "comum", 1, starterName(cls.appearance.weapon));
    starter.value = 8;
    this.inventory.equipped.weapon = starter;
    this.player.allocated = { forca: 0, destreza: 0, vigor: 0, estamina: 0, velocidade: 0, percepcao: 0, sorte: 0 };
    this.player.level = 1;
    this.player.xp = 0;
    this.player.attrPoints = 0;
    this.player.setClass(id, this.inventory);
    this.player.x = WAYPOINTS[0].x;
    this.player.happyT = 1.5;
    this.quests.start();
    this.mode = "playing";
    this.burst(this.player.x, 60, cls.accent, 40, 360, "spark");
    this.burst(this.player.x, 10, "#ffffff", 1, 0, "ring");
    this.toast(`Você agora é um ${cls.name}!`, cls.accent);
    this.save();
    this.notify();
  }

  continueSave(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw) as SaveData;
      this.inventory.load(d.inventory);
      this.player.allocated = d.allocated;
      this.player.level = d.level;
      this.player.xp = d.xp;
      this.player.attrPoints = d.attrPoints;
      this.player.setClass(d.classId, this.inventory);
      this.player.x = clamp(d.x, 100, WORLD_END - 100);
      this.camX = this.player.x;
      this.quests.load(d.quests);
      this.discovered = new Set(d.discovered);
      this.bossesDefeated = new Set(d.bossesDefeated);
      this.mode = "playing";
      this.toast("Jornada retomada", "#9fd8ff");
      this.notify();
      return true;
    } catch {
      return false;
    }
  }

  save() {
    if (this.mode !== "playing") return;
    const d: SaveData = {
      v: 1,
      classId: this.player.classId,
      level: this.player.level,
      xp: this.player.xp,
      attrPoints: this.player.attrPoints,
      allocated: this.player.allocated,
      x: this.player.dead ? this.respawnAt : this.player.x,
      inventory: this.inventory.serialize(),
      quests: this.quests.serialize(),
      discovered: [...this.discovered],
      bossesDefeated: [...this.bossesDefeated],
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    } catch {
      /* storage may be unavailable (private mode) */
    }
  }

  resize(w: number, h: number) {
    const portrait = h > w;
    const scale = Math.min(h / 470, w / 720);
    this.view = { w, h, scale, groundY: Math.round(h * (portrait ? 0.62 : 0.76)) };
  }

  // ---------------------------------------------------------------- UI store

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): GameSnapshot => {
    if (!this.snapshot) this.snapshot = buildSnapshot(this, this.version);
    return this.snapshot;
  };

  notify() {
    this.version++;
    this.snapshot = null;
    this.listeners.forEach((l) => l());
  }

  toast(text: string, color = "#ffffff") {
    this.toasts.push({ id: uid("t"), text, color, t: this.time });
    if (this.toasts.length > 5) this.toasts.shift();
  }

  // ---------------------------------------------------------------- update

  update(dt: number) {
    if (!this.paused) {
      this.time += dt;
      if (this.mode === "playing") {
        this.updatePlayer(dt);
        this.updateSpawns(dt);
        this.updateBosses(dt);
        for (const m of this.monsters) updateMonster(m, this, dt);
        this.monsters = this.monsters.filter((m) => !(m.dead && m.deathT <= 0));
        this.updateProjectiles(dt);
        this.updateLoot(dt);
        this.updateWorldState(dt);
      } else {
        this.player.anim += dt;
        this.input.clearQueued();
      }
      this.updateEffects(dt);
    } else this.input.clearQueued();
    this.updateCamera(dt);

    this.toasts = this.toasts.filter((t) => this.time - t.t < 3.2);
    this.notifyT -= dt;
    if (this.notifyT <= 0) {
      this.notifyT = 1 / 12;
      this.notify();
    }
  }

  private updatePlayer(dt: number) {
    const p = this.player;
    const inp = this.input;
    const s = p.stats;
    p.anim += dt;
    p.attackCd = Math.max(0, p.attackCd - dt);
    p.rollCd = Math.max(0, p.rollCd - dt);
    p.invulnT = Math.max(0, p.invulnT - dt);
    p.hurtT = Math.max(0, p.hurtT - dt);
    p.slowT = Math.max(0, p.slowT - dt);
    p.potionCd = Math.max(0, p.potionCd - dt);
    p.happyT = Math.max(0, p.happyT - dt);
    this.gooT = Math.max(0, this.gooT - dt);
    this.levelUpT = Math.max(0, this.levelUpT - dt);

    if (p.dead) {
      p.deadT += dt;
      p.vx = approach(p.vx, 0, 600 * dt);
      this.physics(dt);
      inp.clearQueued();
      return;
    }

    // Regeneration
    p.staminaDelay = Math.max(0, p.staminaDelay - dt);
    if (p.staminaDelay <= 0) p.stamina = Math.min(s.maxStamina, p.stamina + s.staminaRegen * dt);
    p.mana = Math.min(s.maxMana, p.mana + s.manaRegen * dt);
    if (isSafe(p.x)) p.hp = Math.min(s.maxHp, p.hp + s.maxHp * 0.06 * dt);

    const move = inp.moveX();
    const slowMult = p.slowT > 0 ? 0.5 : 1;

    if (p.rolling) {
      p.rollT -= dt;
      p.vx = p.facing * s.speed * 1.9;
      if (Math.random() < 0.5) this.burst(p.x - p.facing * 20, 4, "#d9e8c8", 1, 60, "circle");
    } else {
      const meleeAttacking = p.attacking && p.cls.attack.kind === "melee";
      const target = move * s.speed * slowMult * (meleeAttacking ? 0.35 : 1);
      p.vx = approach(p.vx, target, (p.onGround ? 3000 : 1800) * dt);
      if (move !== 0 && !p.attacking) p.facing = sign(move) as 1 | -1;
      if (Math.abs(p.vx) > 10 && p.onGround) p.walkPhase += (Math.abs(p.vx) / 52) * dt * 2;

      if (inp.consume("jump") && p.onGround) {
        p.vy = 660;
        p.onGround = false;
        this.burst(p.x, 4, "#e8f3d8", 6, 120, "circle");
      }
      if (inp.consume("roll")) this.tryRoll(move);
      if ((inp.consume("attack") || inp.isHeld("attack")) && !p.attacking) this.tryAttack();
    }
    if (inp.consume("potion")) this.usePotion();
    if (inp.consume("interact")) this.interact();

    if (p.attacking) {
      p.attackT += dt;
      const a = p.cls.attack;
      const duration = a.duration / s.attackSpeed;
      if (!p.attackHit && p.attackT >= duration * a.hitAt) {
        p.attackHit = true;
        this.performAttack();
      }
      if (p.attackT >= duration) p.attackT = -1;
    }

    this.physics(dt);
  }

  private physics(dt: number) {
    const p = this.player;
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= 0) {
      if (!p.onGround && p.vy < -500) this.burst(p.x, 2, "#e8f3d8", 5, 100, "circle");
      p.y = 0;
      p.vy = 0;
      p.onGround = true;
    } else p.onGround = false;
    p.x = clamp(p.x + p.vx * dt, 40, WORLD_END - 40);
  }

  private tryRoll(move: number) {
    const p = this.player;
    if (p.rollCd > 0 || p.stamina < p.rollCost) return;
    if (move !== 0) p.facing = sign(move) as 1 | -1;
    p.stamina -= p.rollCost;
    p.staminaDelay = 0.6;
    p.rollT = Player.ROLL_TIME;
    p.rollCd = Player.ROLL_COOLDOWN;
    p.invulnT = Math.max(p.invulnT, Player.ROLL_TIME);
    p.attackT = -1;
  }

  private tryAttack() {
    const p = this.player;
    const a = p.cls.attack;
    if (p.attackCd > 0) return;
    if (p.stamina < a.staminaCost || p.mana < a.manaCost) {
      if (a.manaCost && p.mana < a.manaCost) this.floatText(p.x, p.y + 140, "SEM MANA", "#8fd0ff", 16);
      return;
    }
    p.stamina -= a.staminaCost;
    p.mana -= a.manaCost;
    if (a.staminaCost) p.staminaDelay = 0.5;
    p.attackT = 0;
    p.attackHit = false;
    p.combo++;
    p.attackCd = a.cooldown / p.stats.attackSpeed;
  }

  private rollDamage(mult = 1) {
    const p = this.player;
    const weapon = this.inventory.equipped.weapon;
    const weaponMult = weapon && weapon.weaponType === p.cls.appearance.weapon ? weapon.damageMult ?? 1 : 1;
    const crit = Math.random() < p.stats.critChance;
    const base = p.baseDamage(weaponMult) * rand(0.9, 1.1) * mult;
    return { amount: Math.max(1, Math.round(crit ? base * p.stats.critMult : base)), crit };
  }

  private performAttack() {
    const p = this.player;
    const a = p.cls.attack;
    if (a.kind === "melee") {
      const box = { x: p.x + p.facing * (a.range / 2 - 6), y: p.y - 10, w: a.range + 24, h: 160 };
      let hits = 0;
      for (const m of this.monsters) {
        if (m.dead || !overlaps(box, m)) continue;
        const { amount, crit } = this.rollDamage();
        this.damageMonster(m, amount, crit, p.facing, a.knockback);
        hits++;
      }
      const sx = p.x + p.facing * a.range * 0.6;
      this.burst(sx, p.y + 70, hits ? "#ffffff" : "#e8f0ff", hits ? 8 : 3, hits ? 260 : 120, "spark");
      if (hits) this.shake(p.cls.id === "guerreiro" ? 5 : 3);
    } else if (a.projectile) {
      const spec = a.projectile;
      const { amount, crit } = this.rollDamage();
      this.projectiles.push({
        id: uid("p"),
        owner: "player",
        kind: spec.kind,
        x: p.x + p.facing * 40,
        y: p.y + 62,
        vx: p.facing * spec.speed,
        vy: spec.gravity ? 90 : 0,
        radius: spec.radius,
        color: spec.color,
        damage: amount,
        crit,
        pierce: spec.pierce,
        gravity: spec.gravity,
        life: a.range / spec.speed + 0.25,
        knockback: a.knockback,
        hit: new Set(),
      });
      if (spec.kind === "orb") this.burst(p.x + p.facing * 50, p.y + 64, spec.color, 6, 140, "spark");
    }
  }

  damageMonster(m: Monster, amount: number, crit: boolean, dir: number, knockback: number) {
    if (m.dead) return;
    m.hp -= amount;
    m.hitFlash = 0.14;
    m.aggro = true;
    const resist = m.def.knockbackResist;
    m.vx = dir * knockback * (1 - resist);
    if (!m.def.flying && resist < 0.8) {
      m.vy = Math.max(m.vy, 160 * (1 - resist));
      m.hurtT = 0.18;
      if (m.state === "windup") m.state = "chase";
    }
    m.squash = 0.25;
    this.floatText(
      m.x + rand(-14, 14),
      m.y + m.h + 18,
      crit ? `CRÍTICO ${amount}!` : `DANO ${amount}`,
      crit ? "#ffd23f" : "#ffffff",
      crit ? 26 : 18,
    );
    const color = m.def.kind.includes("lime") || m.def.kind === "slime" ? "#7fd4ff" : "#ffe0a0";
    this.burst(m.x, m.y + m.h * 0.5, color, crit ? 14 : 7, crit ? 320 : 200, "circle");
    if (m.hp <= 0) this.killMonster(m);
  }

  private killMonster(m: Monster) {
    m.dead = true;
    m.hp = 0;
    m.deathT = 0.5;
    const p = this.player;
    const def = m.def;
    const levelDiff = clamp(1 + (m.level - p.level) * 0.08, 0.3, 1.6);
    const xp = Math.round(def.xp * (1 + (m.level - def.levels[0]) * 0.25) * levelDiff * (m.minion ? 0.3 : 1));
    this.floatText(m.x, m.y + m.h + 46, `+${xp} XP`, "#c9a6ff", 17);
    this.burst(m.x, m.y + m.h * 0.4, def.kind === "slime" || def.kind === "reiSlime" ? "#8fdcff" : "#f2f2f2", 18, 300, "circle");
    this.grantXp(xp);
    this.quests.onKill(def.kind);

    const drops = rollDrops(m.level, p.stats.luck, {
      boss: def.boss,
      coinMult: (def.coinMult ?? 1) * (m.minion ? 0.3 : 1),
      preferred: p.cls.appearance.weapon,
    });
    this.dropLoot(m.x, m.y + 20, "coins", drops.coins);
    if (drops.potion) this.dropLoot(m.x, m.y + 20, "potion", 1);
    if (drops.item) this.dropItem(m.x, m.y + 30, drops.item);

    if (def.kind === "goblin" && this.quests.needsQuestDrop("adaga_incomum")) {
      const kills = this.quests.killProgress("goblin");
      if (kills >= 8 || (kills >= 3 && chance(0.3))) {
        const dagger = makeWeapon("daggers", "incomum", 6, "Adaga Incomum");
        dagger.questTag = "adaga_incomum";
        this.quests.questDrops.add("adaga_incomum");
        this.dropItem(m.x, m.y + 30, dagger);
        this.toast("Um goblin deixou cair uma Adaga Incomum!", RARITY_INFO.incomum.color);
      }
    }
    if (def.boss) {
      this.bossesDefeated.add(def.kind);
      this.bossCooldown.set(def.kind, this.time + 90);
      this.shake(18);
      this.toast(`${def.name} derrotado!`, "#ffd76a");
      this.monsters.forEach((o) => o.minion && !o.dead && this.damageMonster(o, 9999, false, 1, 0));
      this.save();
    }
  }

  grantXp(xp: number) {
    const gained = this.player.gainXp(xp, this.inventory);
    if (gained) {
      this.levelUpT = 2.6;
      this.events.emit("levelUp", this.player.level);
      this.burst(this.player.x, 60, "#ffd76a", 36, 360, "spark");
      this.burst(this.player.x, 10, "#ffe9a8", 1, 0, "ring");
      this.toast(`NÍVEL ${this.player.level}! +${gained * 5} pontos de atributo`, "#ffd76a");
      this.save();
    }
  }

  /** Returns true if damage was applied. */
  damagePlayer(amount: number, sourceX: number, opts: { slow?: boolean } = {}): boolean {
    const p = this.player;
    if (p.dead || p.invulnT > 0 || p.rolling || this.mode !== "playing") return false;
    const dmg = Math.max(1, Math.round(amount * (1 - p.stats.defense) * (p.cls.perks.damageTaken ?? 1) * rand(0.9, 1.1)));
    p.hp -= dmg;
    p.hurtT = 0.35;
    p.invulnT = 0.55;
    const dir = sign(p.x - sourceX);
    p.vx = dir * 340;
    p.vy = Math.max(p.vy, 220);
    p.attackT = -1;
    this.floatText(p.x, p.y + p.h + 20, `-${dmg}`, "#ff5a5a", 22);
    this.burst(p.x, p.y + 70, "#ff8a8a", 10, 220, "circle");
    this.shake(6);
    if (opts.slow) {
      p.slowT = 2.4;
      this.gooT = 2.2;
      this.burst(p.x, p.y + 50, "#7fd4ff", 14, 160, "circle");
    }
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      p.deadT = 0;
      this.events.emit("died", null);
      this.notify();
    }
    return true;
  }

  respawn() {
    const p = this.player;
    const lost = Math.floor(this.inventory.coins * 0.1);
    this.inventory.coins -= lost;
    p.dead = false;
    p.x = this.respawnAt;
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.hp = p.stats.maxHp;
    p.stamina = p.stats.maxStamina;
    p.mana = p.stats.maxMana;
    p.slowT = 0;
    p.invulnT = 2;
    this.camX = p.x;
    this.monsters = this.monsters.filter((m) => Math.abs(m.x - p.x) > 1200);
    if (lost) this.toast(`Você perdeu ${formatMoney(lost)}`, "#ff8a8a");
    this.save();
    this.notify();
  }

  usePotion() {
    const p = this.player;
    if (p.dead || p.potionCd > 0 || this.inventory.potions <= 0 || p.hp >= p.stats.maxHp) return;
    this.inventory.potions--;
    p.potionCd = Player.POTION_COOLDOWN;
    const heal = Math.round(p.stats.maxHp * 0.45);
    p.hp = Math.min(p.stats.maxHp, p.hp + heal);
    p.slowT = 0;
    this.gooT = 0;
    this.floatText(p.x, p.y + p.h + 20, `+${heal}`, "#6dff8e", 22);
    this.burst(p.x, p.y + 60, "#6dff8e", 18, 160, "spark");
  }

  // ---------------------------------------------------------------- spawning

  private updateSpawns(dt: number) {
    const p = this.player;
    this.spawnT -= dt;
    this.monsters = this.monsters.filter((m) => m.def.boss || Math.abs(m.x - p.x) < 2400);
    if (this.spawnT > 0) return;
    this.spawnT = rand(0.6, 1.2);
    if (p.dead) return;

    const halfView = this.view.w / this.view.scale / 2;
    const near = this.monsters.filter((m) => !m.def.boss && !m.dead && Math.abs(m.x - p.x) < 1500).length;
    const biome = biomeAt(p.x);
    const maxNear = biome.id === "planicies" ? 7 : biome.id === "montanhas" ? 6 : 8;
    if (near >= maxNear) return;

    const side = Math.random() < 0.7 ? p.facing : -p.facing;
    const x = p.x + side * (halfView + rand(80, 420));
    if (x < 650 || x > WORLD_END - 100 || isSafe(x) || Math.abs(x - SAFE_ZONE.start) < 150 || Math.abs(x - SAFE_ZONE.end) < 150)
      return;
    const b = biomeAt(x);
    const table = b.spawns.map((s) => ({ value: s.kind, weight: s.weight * (this.quests.wantsTarget(s.kind) ? 3 : 1) }));
    const kind = pickWeighted(table);
    const def = MONSTERS[kind];
    const level = clamp(biomeLevelAt(x) + randInt(-1, 1), def.levels[0], def.levels[1]);
    const count = kind === "slime" && chance(0.35) ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const m = createMonster(kind, x + i * 70 * side, level);
      m.facing = -side as 1 | -1;
      this.monsters.push(m);
    }
  }

  private updateBosses(_dt: number) {
    const p = this.player;
    for (const lair of BOSS_LAIRS) {
      const existing = this.monsters.find((m) => m.def.kind === lair.kind);
      if (existing) {
        if (Math.abs(existing.x - p.x) > 1700 || p.dead) {
          this.monsters = this.monsters.filter((m) => m !== existing && !m.minion);
        }
        continue;
      }
      const unlocked = this.quests.wantsTarget(lair.kind) || this.bossesDefeated.has(lair.kind);
      if (!unlocked || p.dead) continue;
      if ((this.bossCooldown.get(lair.kind) ?? 0) > this.time) continue;
      if (Math.abs(p.x - lair.x) > 750) continue;
      const def = MONSTERS[lair.kind];
      const boss = createMonster(lair.kind, lair.x + (p.x < lair.x ? 200 : -200), def.levels[0], def.flying ? 500 : 520);
      boss.aggro = true;
      boss.facing = p.x < boss.x ? -1 : 1;
      boss.stateT = 1;
      this.monsters.push(boss);
      this.shake(12);
      this.toast(`${def.name} apareceu!`, "#ff7a7a");
    }
  }

  spawnEnemyProjectile(o: { x: number; y: number; vx: number; vy: number; gravity: number; damage: number; radius: number; color: string }) {
    this.projectiles.push({
      id: uid("p"),
      owner: "enemy",
      kind: "fire",
      crit: false,
      pierce: 0,
      life: 3,
      knockback: 0,
      hit: new Set(),
      ...o,
    });
  }

  private updateProjectiles(dt: number) {
    const p = this.player;
    for (const pr of this.projectiles) {
      pr.life -= dt;
      pr.vy -= pr.gravity * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.kind === "orb" && Math.random() < 0.7) this.burst(pr.x, pr.y, pr.color, 1, 40, "circle");
      if (pr.kind === "fire" && Math.random() < 0.8) this.burst(pr.x, pr.y, "#ffb347", 1, 50, "circle");
      if (pr.y <= 0) {
        pr.life = 0;
        this.burst(pr.x, 4, pr.kind === "fire" ? "#ff7a2f" : pr.color, 8, 160, "circle");
        if (pr.kind === "fire" && Math.abs(pr.x - p.x) < 60 && p.y < 40) this.damagePlayer(pr.damage, pr.x);
        continue;
      }
      const reach = pr.owner === "player" ? 34 : 0;
      const box = { x: pr.x, y: pr.y - pr.radius - reach, w: pr.radius * 2, h: pr.radius * 2 + reach };
      if (pr.owner === "player") {
        for (const m of this.monsters) {
          if (m.dead || pr.hit.has(m.id) || !overlaps(box, m)) continue;
          pr.hit.add(m.id);
          this.damageMonster(m, pr.damage, pr.crit, sign(pr.vx), pr.knockback);
          if (pr.hit.size > pr.pierce) {
            pr.life = 0;
            break;
          }
        }
      } else if (overlaps(box, p)) {
        if (this.damagePlayer(pr.damage, pr.x)) {
          pr.life = 0;
          this.burst(pr.x, pr.y, "#ff7a2f", 10, 200, "spark");
        }
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);
  }

  // ---------------------------------------------------------------- loot

  private dropLoot(x: number, y: number, kind: "coins" | "potion", amount: number) {
    if (amount <= 0) return;
    this.loot.push({ id: uid("l"), kind, x, y, vx: rand(-140, 140), vy: rand(320, 480), amount, t: 0, needsInteract: false });
  }

  dropItem(x: number, y: number, item: Item, chest = false) {
    this.loot.push({
      id: uid("l"),
      kind: "item",
      x,
      y,
      vx: rand(-90, 90),
      vy: rand(420, 560),
      amount: 1,
      item,
      t: 0,
      chest,
      needsInteract: chest || rarityAtLeast(item.rarity, "raro"),
    });
  }

  private updateLoot(dt: number) {
    const p = this.player;
    for (const l of this.loot) {
      l.t += dt;
      l.vy -= GRAVITY * dt;
      l.y += l.vy * dt;
      l.x += l.vx * dt;
      if (l.y <= 0) {
        l.y = 0;
        l.vy = Math.abs(l.vy) > 160 ? -l.vy * 0.35 : 0;
        l.vx *= 0.6;
      }
      if (p.dead || l.needsInteract || l.t < 0.45) continue;
      const d = Math.abs(l.x - p.x);
      if (d < p.stats.pickupRadius && l.y < 100) {
        l.x += (p.x - l.x) * damp(10, dt);
        if (d < 26) this.pickup(l);
      }
    }
    this.loot = this.loot.filter((l) => l.amount > 0 && (l.item || l.t < 60));
  }

  private pickup(l: LootDrop) {
    if (l.amount <= 0) return;
    const p = this.player;
    if (l.kind === "coins") {
      const amount = Math.round(l.amount * (1 + p.stats.luck * 0.01));
      this.inventory.coins += amount;
      this.floatText(p.x, p.y + p.h + 30, `+${formatMoney(amount)}`, "#ffd23f", 16);
    } else if (l.kind === "potion") {
      this.inventory.potions += l.amount;
      this.toast("+1 Poção de Vida", "#ff7a9a");
    } else if (l.item) {
      if (!this.inventory.add(l.item)) {
        this.toast("Inventário cheio!", "#ff8a8a");
        l.t = 0;
        l.needsInteract = true;
        return;
      }
      const info = RARITY_INFO[l.item.rarity];
      this.toast(`+ ${l.item.name} (${info.label})`, info.color);
      this.burst(l.x, 20, info.color, 16, 220, "spark");
      if (l.item.questTag) this.quests.onCollect(l.item.questTag);
      if (l.chest) p.happyT = 1.2;
    }
    l.amount = 0;
  }

  // ---------------------------------------------------------------- interaction

  private findInteraction(): Interaction | null {
    const p = this.player;
    if (p.dead || this.mode !== "playing") return null;
    let best: Interaction | null = null;
    let bestD = Infinity;
    for (const l of this.loot) {
      if (!l.needsInteract || l.amount <= 0 || !l.item) continue;
      const d = Math.abs(l.x - p.x);
      if (d < 95 && d < bestD) {
        bestD = d;
        best = { kind: "loot", label: l.chest ? "Abrir baú" : "Pegar", targetId: l.id };
      }
    }
    if (best) return best;
    for (const n of this.npcs) {
      const d = Math.abs(n.x - p.x);
      if (d < 120 && d < bestD) {
        bestD = d;
        best = { kind: n.role === "merchant" ? "merchant" : "npc", label: n.role === "merchant" ? "Loja" : "Falar", targetId: n.id };
      }
    }
    return best;
  }

  interact() {
    const it = this.interaction;
    if (!it) return;
    if (it.kind === "loot") {
      const l = this.loot.find((o) => o.id === it.targetId);
      if (!l) return;
      if (l.chest) this.burst(l.x, 20, RARITY_INFO[l.item!.rarity].color, 30, 300, "spark");
      l.needsInteract = false;
      this.pickup(l);
    } else {
      const npc = this.npcs.find((n) => n.id === it.targetId);
      if (npc) {
        npc.facing = this.player.x < npc.x ? -1 : 1;
        if (npc.role === "merchant") this.restockShop();
        this.events.emit("openNpc", npc.id);
      }
    }
    this.notify();
  }

  // ---------------------------------------------------------------- shop & items

  restockShop() {
    const lvl = Math.max(1, this.player.level);
    const weapon = this.player.cls.appearance.weapon;
    this.shop = [
      makeWeapon(weapon, "incomum", lvl),
      makeWeapon(weapon, rollRarity(lvl, this.player.stats.luck, "incomum"), lvl + 1),
      makeRandomEquipment(rollRarity(lvl, 0, "comum"), lvl, weapon),
      makeRandomEquipment(rollRarity(lvl, 0, "incomum"), lvl, weapon),
    ];
    this.shop.forEach((i) => (i.value = Math.round(i.value * 1.4)));
  }

  buyPotion(): boolean {
    if (this.inventory.coins < POTION_PRICE) return false;
    this.inventory.coins -= POTION_PRICE;
    this.inventory.potions++;
    this.notify();
    return true;
  }

  buyItem(uidStr: string): boolean {
    const idx = this.shop.findIndex((i) => i.uid === uidStr);
    const item = this.shop[idx];
    if (!item || this.inventory.coins < item.value || this.inventory.isFull) return false;
    this.inventory.coins -= item.value;
    this.shop.splice(idx, 1);
    this.inventory.add(item);
    this.toast(`Comprou ${item.name}`, RARITY_INFO[item.rarity].color);
    this.notify();
    return true;
  }

  sellItem(uidStr: string): number {
    const item = this.inventory.find(uidStr);
    if (!item) return 0;
    const v = this.inventory.sell(uidStr);
    this.toast(`Vendeu ${item.name} por ${formatMoney(v)}`, "#ffd23f");
    this.save();
    this.notify();
    return v;
  }

  canEquip(item: Item) {
    return item.type !== "weapon" || item.weaponType === this.player.cls.appearance.weapon;
  }

  equip(uidStr: string) {
    const item = this.inventory.find(uidStr);
    if (!item || !this.canEquip(item)) return;
    this.inventory.equip(uidStr);
    this.player.recompute(this.inventory);
    this.notify();
  }

  allocate(key: AttrKey) {
    if (this.player.allocate(key, this.inventory)) this.notify();
  }

  claimQuest(id: string) {
    const def = this.quests.claim(id);
    if (!def) return;
    const r = def.rewards;
    const p = this.player;
    this.inventory.coins += r.coins;
    if (r.potions) this.inventory.potions += r.potions;
    if (r.attrPoints) p.attrPoints += r.attrPoints;
    if (r.item) {
      const item = makeRandomEquipment(rollRarity(r.item.level + 10, p.stats.luck, r.item.minRarity), r.item.level, p.cls.appearance.weapon);
      this.dropItem(p.x + p.facing * 90, 120, item, true);
    }
    this.floatText(p.x, p.y + p.h + 40, `+${formatMoney(r.coins)}`, "#ffd23f", 20);
    this.burst(p.x, 80, "#ffd76a", 30, 300, "spark");
    p.happyT = 2;
    this.grantXp(r.xp);
    this.save();
    this.notify();
  }

  acceptQuest(id: string) {
    this.quests.accept(id);
    this.toast("Nova missão aceita", "#9fd8ff");
    this.notify();
  }

  travel(waypointId: string) {
    const wp = WAYPOINTS.find((w) => w.id === waypointId);
    if (!wp || !this.discovered.has(wp.id) || this.player.dead) return;
    this.player.x = wp.x;
    this.player.vx = 0;
    this.camX = wp.x;
    this.monsters = this.monsters.filter((m) => m.def.boss);
    this.burst(wp.x, 60, "#9fd8ff", 30, 300, "spark");
    this.notify();
  }

  // ---------------------------------------------------------------- world state & effects

  private updateWorldState(dt: number) {
    const p = this.player;
    for (const wp of WAYPOINTS) {
      if (!this.discovered.has(wp.id) && Math.abs(p.x - wp.x) < 200) {
        this.discovered.add(wp.id);
        this.toast(`Local descoberto: ${wp.name}`, "#9fd8ff");
      }
    }
    let best = WAYPOINTS[0];
    for (const wp of WAYPOINTS) if (this.discovered.has(wp.id) && wp.x <= p.x + 50) best = wp;
    this.respawnAt = best.x;
    for (const n of this.npcs) if (Math.abs(n.x - p.x) < 240) n.facing = p.x < n.x ? -1 : 1;
    this.interaction = this.findInteraction();
    this.saveT += dt;
    if (this.saveT > 12) {
      this.saveT = 0;
      this.save();
    }
  }

  floatText(x: number, y: number, text: string, color: string, size: number) {
    this.floats.push({ x, y, text, color, size, life: 1.1, max: 1.1, vy: 70 });
  }

  burst(x: number, y: number, color: string, count: number, speed: number, shape: Particle["shape"]) {
    if (shape === "ring") {
      this.particles.push({ x, y, vx: 0, vy: 0, life: 0.5, max: 0.5, color, size: 20, gravity: 0, shape });
      return;
    }
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(0.3, 1) * speed;
      const life = rand(0.35, 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.abs(Math.sin(a)) * s * (shape === "spark" ? 1 : 0.8),
        life,
        max: life,
        color,
        size: shape === "spark" ? rand(2, 4) : rand(3, 7),
        gravity: shape === "spark" ? 200 : 700,
        shape,
      });
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  shake(amount: number) {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  private updateEffects(dt: number) {
    for (const pt of this.particles) {
      pt.life -= dt;
      pt.vy -= pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.y < 0 && pt.shape !== "ring") {
        pt.y = 0;
        pt.vy *= -0.3;
        pt.vx *= 0.7;
      }
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    for (const f of this.floats) {
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
    }
    this.floats = this.floats.filter((f) => f.life > 0);
  }

  private updateCamera(dt: number) {
    const p = this.player;
    const halfView = this.view.w / this.view.scale / 2;
    const lead = this.mode === "playing" ? p.facing * Math.min(140, halfView * 0.3) : 0;
    const target = clamp(p.x + lead, halfView, WORLD_END - halfView);
    this.camX += (target - this.camX) * damp(4.5, dt);
    this.camY += (Math.max(0, p.y - 120) * 0.5 - this.camY) * damp(4, dt);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 40);
  }

  get boss(): Monster | undefined {
    return this.monsters.find((m) => m.def.boss && !m.dead && Math.abs(m.x - this.player.x) < 1400);
  }
}

function starterName(w: string) {
  return w === "sword" ? "Espada Inicial" : w === "daggers" ? "Adagas Iniciais" : w === "staff" ? "Cajado Inicial" : w === "bow" ? "Arco Inicial" : "Luvas Iniciais";
}

// ---------------------------------------------------------------- snapshot for React

export interface TrackedQuest {
  def: QuestDef;
  progress: number[];
  complete: boolean;
}

export interface GameSnapshot {
  version: number;
  mode: Game["mode"];
  classId: string;
  className: string;
  accent: string;
  usesMana: boolean;
  level: number;
  xp: number;
  xpNext: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
  attrPoints: number;
  attrs: Attributes;
  allocated: Attributes;
  stats: Player["stats"];
  coins: number;
  potions: number;
  potionCd: number;
  rollCd: number;
  attackCd: number;
  items: Item[];
  equipped: Inventory["equipped"];
  tracked: TrackedQuest | null;
  active: TrackedQuest[];
  claims: QuestDef[];
  interaction: Interaction | null;
  boss: { name: string; hp: number; maxHp: number; level: number } | null;
  biome: string;
  playerX: number;
  discovered: string[];
  bossesDefeated: string[];
  toasts: Toast[];
  goo: boolean;
  dead: boolean;
  levelUp: boolean;
  slowed: boolean;
  sellPrices: Record<string, number>;
}

function buildSnapshot(g: Game, version: number): GameSnapshot {
  const p = g.player;
  const boss = g.boss;
  const toTracked = (q: QuestState): TrackedQuest => ({
    def: questDef(q.id),
    progress: [...q.progress],
    complete: q.status === "complete",
  });
  const tracked = g.quests.tracked();
  const sellPrices: Record<string, number> = {};
  for (const it of g.inventory.items) sellPrices[it.uid] = sellPrice(it);
  return {
    version,
    mode: g.mode,
    classId: p.classId,
    className: p.cls.name,
    accent: p.cls.accent,
    usesMana: p.cls.usesMana,
    level: p.level,
    xp: p.xp,
    xpNext: p.xpNext,
    hp: Math.ceil(p.hp),
    maxHp: p.stats.maxHp,
    stamina: p.stamina,
    maxStamina: p.stats.maxStamina,
    mana: p.mana,
    maxMana: p.stats.maxMana,
    attrPoints: p.attrPoints,
    attrs: { ...p.attrs },
    allocated: { ...p.allocated },
    stats: { ...p.stats },
    coins: g.inventory.coins,
    potions: g.inventory.potions,
    potionCd: p.potionCd / Player.POTION_COOLDOWN,
    rollCd: p.rollCd / Player.ROLL_COOLDOWN,
    attackCd: p.attackCd,
    items: [...g.inventory.items],
    equipped: { ...g.inventory.equipped },
    tracked: tracked ? toTracked(tracked.state) : null,
    active: g.quests.active.map(toTracked),
    claims: g.quests.pendingClaims(),
    interaction: g.interaction,
    boss: boss ? { name: boss.def.name, hp: Math.max(0, Math.ceil(boss.hp)), maxHp: boss.maxHp, level: boss.level } : null,
    biome: biomeAt(p.x).name,
    playerX: p.x,
    discovered: [...g.discovered],
    bossesDefeated: [...g.bossesDefeated],
    toasts: [...g.toasts],
    goo: g.gooT > 0,
    dead: p.dead,
    levelUp: g.levelUpT > 0,
    slowed: p.slowT > 0,
    sellPrices,
  };
}
