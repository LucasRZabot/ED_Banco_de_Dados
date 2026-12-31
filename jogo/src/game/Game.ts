import "./classes/builtin";
import {
  DRAGON_CHANCE_ELSEWHERE,
  DRAGON_CHANCE_MOUNTAINS,
  DRAGON_CHECK_EVERY,
  DRAGON_COOLDOWN,
  DRAGON_MAX,
  DRAGON_MIN_DIST,
  DRAGON_MIN_PLAYER_LEVEL,
  DRAGON_SECOND_DIST,
  COMMON_NEAR_CAP,
  densityAt,
  MAX_LEVEL,
  monsterPowerScale,
  NIGHT_COIN_MULT,
  NIGHT_COMMON_NEAR_CAP,
  NIGHT_HUD_LABEL,
  NIGHT_SPAWN_MULT,
  NIGHT_SPAWN_RATE,
  NIGHT_XP_MULT,
  OVERLEVEL_MAX,
  packSize,
  prestigeXpMult,
  respecCost,
  scaledSpawnChance,
  SLIME_PAIR_CHANCE,
  SPAWN_INTERVAL,
  STAFF_AOE_DAMAGE,
  STAFF_AOE_RADIUS,
  STAFF_SKILL_DAMAGE_MULT,
  STAFF_SKILL_RADIUS,
  XP_GAIN_MULT,
} from "./balance";
import { getClass, hasClass } from "./classes/registry";
import { SoundEngine } from "./core/audio";
import { Emitter } from "./core/events";
import { Input } from "./core/input";
import { approach, chance, clamp, damp, pickWeighted, rand, randInt, uid } from "./core/math";
import { applyNightBuff, clearNightBuff, createMonster, GRAVITY, RNG, updateMonster } from "./entities/monsterAI";
import { MONSTERS, scaledMonsterLevel, WILD_DRAGONS } from "./entities/monsterDefs";
import { Player } from "./entities/player";
import type { FloatText, LootDrop, Monster, Npc, Particle, Projectile } from "./entities/types";
import { Inventory, POTION_PRICE, sellPrice, type InventoryData } from "./inventory/inventory";
import { abilityFor, type ItemAbility, type ItemSkillSlot } from "./loot/abilities";
import { makeRandomEquipment, makeWeapon, rollDrops, rollRarity } from "./loot/generate";
import { formatMoney, RARITY_INFO, type Item } from "./loot/items";
import { questDef, type QuestDef } from "./quests/defs";
import { QuestManager, type QuestSave, type QuestState } from "./quests/manager";
import { addAttributes, emptyAttributes, POINTS_PER_LEVEL, pointsLabel, type AttrKey, type Attributes } from "./stats/attributes";
import { BIOMES, levelAtDistance } from "./world/biomes";
import { applyUrlDayClock, dayClock, dayPhase, DAY_START, isNight, setDayClock, type DayPhase } from "./world/dayCycle";
import { NPCS } from "./world/npcs";
import { applyUrlSettings, loadSettings, sanitizeSettings, storeSettings, type FxToggle, type GameSettings, type QualityPref } from "./settings";
import { collide, resetChunkProps } from "./world/props";
import { biomeAt, getLairs, getWaypoints, getWorldSeed, heightAt, isSafe, SAFE_R, setWorldSeed, slopeAt } from "./world/terrain";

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
  v: 2;
  seed: number;
  classId: string;
  level: number;
  xp: number;
  prestige?: number;
  attrPoints: number;
  allocated: Attributes;
  x: number;
  z: number;
  inventory: InventoryData;
  quests: QuestSave;
  discovered: string[];
  bossesDefeated: string[];
  settings?: GameSettings;
  /** Day/night clock 0..1. Missing on old saves; those resume at morning. */
  dayT?: number;
}

export const SAVE_SLOTS = 3;
const LEGACY_SAVE_KEY = "ether2050-save-v2-3d";
const ACTIVE_SLOT_KEY = "ether2050-active-slot";
const SEED_KEY = "ether2050-world-seed";
const DASH_TIME = 0.22;
const WARCRY_TIME = 5;
const POISON_TIME = 8;

export interface SlotSummary {
  slot: number;
  classId: string;
  level: number;
  prestige: number;
}

const slotKey = (slot: number) => `ether2050-save-slot-${slot}`;

function clampSlot(slot: number) {
  return Math.min(SAVE_SLOTS, Math.max(1, Math.floor(slot)));
}

function migrateLegacySave() {
  try {
    const legacy = localStorage.getItem(LEGACY_SAVE_KEY);
    if (!legacy) return;
    if (!localStorage.getItem(slotKey(1))) localStorage.setItem(slotKey(1), legacy);
    localStorage.removeItem(LEGACY_SAVE_KEY);
  } catch {
    /* storage may be unavailable */
  }
}

function readSlot(slot: number): SaveData | null {
  migrateLegacySave();
  try {
    const raw = localStorage.getItem(slotKey(clampSlot(slot)));
    if (!raw) return null;
    return JSON.parse(raw) as SaveData;
  } catch {
    return null;
  }
}

function prestigeOf(d: SaveData) {
  return Number.isFinite(d.prestige) ? Math.max(1, Math.floor(d.prestige as number)) : 1;
}
const PLAYER_JUMP = 9.5;
const WALK_DIV = 36;

function urlSeed(): number | null {
  try {
    const q = new URLSearchParams(window.location.search).get("seed");
    if (q && /^-?\d+$/.test(q)) return parseInt(q, 10) | 0;
  } catch {
    /* no window (tests) */
  }
  return null;
}

function storedSeed(): number {
  try {
    const raw = localStorage.getItem(SEED_KEY);
    if (raw && /^-?\d+$/.test(raw)) return parseInt(raw, 10) | 0;
    const s = Math.floor(Math.random() * 2147483000) + 1;
    localStorage.setItem(SEED_KEY, String(s));
    return s;
  } catch {
    return 1337;
  }
}

const tmp = { x: 0, z: 0 };

export class Game {
  readonly input = new Input();
  readonly audio = new SoundEngine();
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
  /** Camera heading: forward on the ground plane is (sin yaw, cos yaw). */
  camYaw = Math.PI;
  camPitch = 0.42;
  camDist = 7.5;
  shakeAmt = 0;
  gooT = 0;
  discovered = new Set<string>(["acampamento"]);
  bossesDefeated = new Set<string>();
  bossCooldown = new Map<string, number>();
  interaction: Interaction | null = null;
  respawnAt = "acampamento";
  levelUpT = 0;
  seed = 1;
  activeSlot = 1;
  /** Pointer lock / mouse look sensitivity multiplier. */
  lookSens = 1;
  settings: GameSettings = loadSettings();
  /** Written by the renderer about once a second; read by the options panel. */
  perf = { fps: 0, step: 0, label: "" };

  private spawnT = 0;
  private dayPhase: DayPhase = "day";
  private dragonT = 0;
  private dragonCooldownUntil = 0;
  private saveT = 0;
  private version = 0;
  private notifyT = 0;
  private knockT = 0;
  private dashHits = new Set<string>();
  private listeners = new Set<() => void>();
  private snapshot: GameSnapshot | null = null;

  constructor() {
    this.applySeed(urlSeed() ?? storedSeed());
    applyUrlDayClock();
    this.dayPhase = dayPhase();
    this.audio.setMuted(this.settings.muted);
    this.player.setClass("aldeao", this.inventory);
    this.placeAtWaypoint("acampamento", 0);
    this.quests.onComplete = (def) => {
      this.events.emit("questComplete", def.id);
      this.audio.questComplete();
      this.toast(`Missão concluída: ${def.title}`, "#ffd76a");
      this.notify();
    };
  }

  private applySeed(seed: number) {
    this.seed = seed;
    if (getWorldSeed() !== seed) {
      setWorldSeed(seed);
      resetChunkProps();
    }
  }

  private placeAtWaypoint(id: string, back = 5) {
    const wp = getWaypoints().find((w) => w.id === id) ?? getWaypoints()[0];
    const p = this.player;
    p.x = wp.x;
    p.z = wp.z + back;
    if (id === "vila") p.z = wp.z + 9;
    p.y = heightAt(p.x, p.z);
    p.vx = p.vy = p.vz = 0;
    p.onGround = true;
    this.faceTo(Math.atan2(-p.x, -p.z));
  }

  /** Turns the player and snaps the camera to the same heading. */
  private faceTo(yaw: number) {
    this.player.yaw = yaw;
    this.camYaw = yaw;
  }

  // ---------------------------------------------------------------- lifecycle

  static listSlots(): (SlotSummary | null)[] {
    migrateLegacySave();
    const out: (SlotSummary | null)[] = [];
    for (let slot = 1; slot <= SAVE_SLOTS; slot++) {
      const d = readSlot(slot);
      out.push(d && hasClass(d.classId) ? { slot, classId: d.classId, level: d.level, prestige: prestigeOf(d) } : null);
    }
    return out;
  }

  static hasSave(): { level: number; classId: string } | null {
    const first = Game.listSlots().find((s) => s);
    return first ? { level: first.level, classId: first.classId } : null;
  }

  static deleteSlot(slot: number) {
    try {
      localStorage.removeItem(slotKey(clampSlot(slot)));
    } catch {
      /* ignore */
    }
  }

  chooseClass(id: string, slot = this.activeSlot) {
    this.activeSlot = clampSlot(slot);
    try {
      localStorage.setItem(ACTIVE_SLOT_KEY, String(this.activeSlot));
    } catch {
      /* ignore */
    }
    this.inventory.load({ items: [], equipped: {}, coins: 25, potions: 3 });
    const cls = getClass(id);
    const starter = makeWeapon(cls.appearance.weapon, "comum", 1, starterName(cls.appearance.weapon));
    starter.value = 8;
    this.inventory.equipped.weapon = starter;
    this.player.allocated = { forca: 0, destreza: 0, vigor: 0, estamina: 0, velocidade: 0, percepcao: 0, sorte: 0 };
    this.player.level = 1;
    this.player.xp = 0;
    this.player.prestige = 1;
    this.player.attrPoints = 0;
    this.player.skillCd = [0, 0];
    this.player.itemSkillCd = { weapon: 0, armor: 0, trinket: 0 };
    this.player.warcryT = 0;
    this.player.poisonT = 0;
    this.player.shieldHp = 0;
    this.player.dashT = 0;
    this.player.setClass(id, this.inventory);
    this.discovered = new Set<string>(["acampamento"]);
    this.bossesDefeated = new Set<string>();
    this.bossCooldown = new Map();
    this.placeAtWaypoint("acampamento", 6);
    this.player.happyT = 1.5;
    this.monsters = [];
    this.quests.start();
    applyUrlDayClock();
    if (!new URLSearchParams(window.location.search).has("hora")) setDayClock(DAY_START);
    this.dayPhase = dayPhase();
    this.mode = "playing";
    this.burst(this.player.x, this.player.y + 1, this.player.z, cls.accent, 40, 7, "spark");
    this.burst(this.player.x, this.player.y + 0.1, this.player.z, "#ffffff", 1, 0, "ring");
    this.toast(`Você agora é um ${cls.name}!`, cls.accent);
    this.save();
    this.notify();
  }

  continueSave(slot = this.activeSlot): boolean {
    try {
      const chosen = clampSlot(slot);
      const d = readSlot(chosen);
      if (!d) return false;
      this.activeSlot = chosen;
      try {
        localStorage.setItem(ACTIVE_SLOT_KEY, String(this.activeSlot));
      } catch {
        /* ignore */
      }
      this.applySeed(urlSeed() ?? d.seed);
      this.inventory.load(d.inventory);
      this.player.allocated = addAttributes(emptyAttributes(), d.allocated ?? {});
      this.player.level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(d.level)));
      this.player.xp = d.xp;
      this.player.prestige = prestigeOf(d);
      this.player.attrPoints = Number.isFinite(d.attrPoints) ? Math.max(0, Math.floor(d.attrPoints)) : 0;
      this.player.skillCd = [0, 0];
      this.player.itemSkillCd = { weapon: 0, armor: 0, trinket: 0 };
      this.player.warcryT = 0;
      this.player.poisonT = 0;
      this.player.shieldHp = 0;
      this.player.dashT = 0;
      this.player.setClass(d.classId, this.inventory);
      this.player.x = d.x;
      this.player.z = d.z;
      this.player.y = heightAt(d.x, d.z);
      this.player.onGround = true;
      this.faceTo(Math.atan2(-d.x, -d.z));
      this.quests.load(d.quests);
      this.discovered = new Set(d.discovered);
      this.bossesDefeated = new Set(d.bossesDefeated);
      if (Number.isFinite(d.dayT)) setDayClock(d.dayT as number);
      else setDayClock(DAY_START);
      applyUrlDayClock();
      this.dayPhase = dayPhase();
      if (d.settings) this.settings = applyUrlSettings(sanitizeSettings(d.settings));
      this.audio.setMuted(this.settings.muted);
      this.monsters = [];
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
    const wp = this.respawnPoint();
    const p = this.player;
    const d: SaveData = {
      v: 2,
      seed: this.seed,
      classId: p.classId,
      level: p.level,
      xp: p.xp,
      prestige: p.prestige,
      attrPoints: p.attrPoints,
      allocated: p.allocated,
      x: p.dead ? wp.x : p.x,
      z: p.dead ? wp.z : p.z,
      inventory: this.inventory.serialize(),
      quests: this.quests.serialize(),
      discovered: [...this.discovered],
      bossesDefeated: [...this.bossesDefeated],
      settings: this.settings,
      dayT: dayClock.value,
    };
    try {
      localStorage.setItem(slotKey(this.activeSlot), JSON.stringify(d));
    } catch {
      /* storage may be unavailable (private mode) */
    }
  }

  setQuality(quality: QualityPref) {
    this.updateSettings({ quality });
  }

  setFxToggle(key: FxToggle, on: boolean) {
    this.updateSettings({ [key]: on });
  }

  setMuted(muted: boolean) {
    this.updateSettings({ muted });
  }

  unlockAudio() {
    this.audio.unlock();
  }

  private updateSettings(next: Partial<GameSettings>) {
    this.settings = { ...this.settings, ...next };
    this.audio.setMuted(this.settings.muted);
    storeSettings(this.settings);
    this.save();
    this.notify();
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
      this.updateLook(dt);
      if (this.mode === "playing") {
        this.updateDayNight();
        this.updatePlayer(dt);
        this.updateSpawns(dt);
        this.updateDragons(dt);
        this.updateBosses();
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
    } else {
      this.input.clearQueued();
      this.input.takeLook();
    }
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 40);
    this.toasts = this.toasts.filter((t) => this.time - t.t < 3.2);
    this.notifyT -= dt;
    if (this.notifyT <= 0) {
      this.notifyT = 1 / 12;
      this.notify();
    }
  }

  private updateLook(dt: number) {
    const inp = this.input;
    const look = inp.takeLook();
    if (this.mode !== "playing") {
      this.camYaw += dt * 0.12;
      this.camPitch = 0.3;
      this.camDist = 11;
      return;
    }
    this.camYaw -= look.dx * 0.0052 * this.lookSens;
    this.camPitch = clamp(this.camPitch + look.dy * 0.0038 * this.lookSens, -0.12, 1.25);
    this.camDist = clamp(this.camDist + look.zoom * 0.008, 4, 15);
    if (inp.isKey("ArrowLeft")) this.camYaw += 1.9 * dt;
    if (inp.isKey("ArrowRight")) this.camYaw -= 1.9 * dt;
    if (inp.isKey("ArrowUp")) this.camPitch = clamp(this.camPitch - 1.2 * dt, -0.12, 1.25);
    if (inp.isKey("ArrowDown")) this.camPitch = clamp(this.camPitch + 1.2 * dt, -0.12, 1.25);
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
    p.skillCd[0] = Math.max(0, p.skillCd[0] - dt);
    p.skillCd[1] = Math.max(0, p.skillCd[1] - dt);
    p.itemSkillCd.weapon = Math.max(0, p.itemSkillCd.weapon - dt);
    p.itemSkillCd.armor = Math.max(0, p.itemSkillCd.armor - dt);
    p.itemSkillCd.trinket = Math.max(0, p.itemSkillCd.trinket - dt);
    p.warcryT = Math.max(0, p.warcryT - dt);
    p.poisonT = Math.max(0, p.poisonT - dt);
    p.happyT = Math.max(0, p.happyT - dt);
    this.knockT = Math.max(0, this.knockT - dt);
    this.gooT = Math.max(0, this.gooT - dt);
    this.levelUpT = Math.max(0, this.levelUpT - dt);

    if (p.dead) {
      p.deadT += dt;
      p.vx = approach(p.vx, 0, 30 * dt);
      p.vz = approach(p.vz, 0, 30 * dt);
      this.physics(dt);
      inp.clearQueued();
      return;
    }

    p.staminaDelay = Math.max(0, p.staminaDelay - dt);
    if (p.staminaDelay <= 0) p.stamina = Math.min(s.maxStamina, p.stamina + s.staminaRegen * dt);
    p.mana = Math.min(s.maxMana, p.mana + s.manaRegen * dt);
    if (isSafe(p.x, p.z)) p.hp = Math.min(s.maxHp, p.hp + s.maxHp * 0.06 * dt);

    const mv = inp.moveVec();
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    const wx = -fz * mv.x + fx * mv.y;
    const wz = fx * mv.x + fz * mv.y;
    const mag = Math.hypot(wx, wz);
    const wet = heightAt(p.x, p.z) < -0.2 && p.onGround ? 0.6 : 1;
    const slowMult = (p.slowT > 0 ? 0.5 : 1) * wet;
    const speed = (s.speed / WALK_DIV) * slowMult;

    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = Math.sin(p.yaw) * speed * 3.4;
      p.vz = Math.cos(p.yaw) * speed * 3.4;
      this.dashHit();
      if (Math.random() < 0.6) this.burst(p.x, p.y + 0.4, p.z, "#8b7cf6", 1, 2, "spark");
    } else if (p.rolling) {
      p.rollT -= dt;
      p.vx = Math.sin(p.yaw) * speed * 2.1;
      p.vz = Math.cos(p.yaw) * speed * 2.1;
      if (Math.random() < 0.5) this.burst(p.x, p.y + 0.15, p.z, "#d9e8c8", 1, 2, "circle");
    } else {
      const meleeAttacking = p.attacking && p.cls.attack.kind === "melee";
      const k = meleeAttacking ? 0.35 : 1;
      if (this.knockT <= 0) {
        p.vx = approach(p.vx, wx * speed * k, (p.onGround ? 70 : 28) * dt);
        p.vz = approach(p.vz, wz * speed * k, (p.onGround ? 70 : 28) * dt);
      }
      if (mag > 0.1 && !p.attacking) {
        const target = Math.atan2(wx, wz);
        p.yaw += angleDelta(p.yaw, target) * Math.min(1, 14 * dt);
      }
      if (Math.hypot(p.vx, p.vz) > 0.4 && p.onGround) p.walkPhase += (Math.hypot(p.vx, p.vz) / 1.15) * dt;

      if (inp.consume("jump") && p.onGround) {
        p.vy = PLAYER_JUMP;
        p.onGround = false;
        this.audio.jump();
        this.burst(p.x, p.y + 0.1, p.z, "#e8f3d8", 4, 2.5, "circle");
      }
      if (inp.consume("roll")) this.tryRoll(mag > 0.1 ? Math.atan2(wx, wz) : p.yaw);
      if ((inp.consume("attack") || inp.isHeld("attack")) && !p.attacking) this.tryAttack(mag > 0.1 ? [wx / mag, wz / mag] : [fx, fz]);
    }
    if (inp.consume("skill1")) this.trySkill(0);
    if (inp.consume("skill2")) this.trySkill(1);
    if (inp.consume("itemSkill")) this.tryItemSkill("weapon");
    if (inp.consume("armorSkill")) this.tryItemSkill("armor");
    if (inp.consume("trinketSkill")) this.tryItemSkill("trinket");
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
    // Horizontal move with obstacle sliding.
    const tryMove = (nx: number, nz: number) => {
      collide(nx, nz, p.radius, tmp);
      const g = heightAt(tmp.x, tmp.z);
      if (g - p.y > 0.85 && p.vy <= 0.5) return false;
      if (g < -1.4 && p.onGround) return false;
      p.x = tmp.x;
      p.z = tmp.z;
      return true;
    };
    const nx = p.x + p.vx * dt;
    const nz = p.z + p.vz * dt;
    if (!tryMove(nx, nz)) {
      if (!tryMove(nx, p.z)) tryMove(p.x, nz);
    }
    // Vertical
    p.vy -= GRAVITY * dt;
    p.y += p.vy * dt;
    const ground = heightAt(p.x, p.z);
    if (p.y <= ground + (p.onGround ? 0.5 : 0) && p.vy <= 0) {
      if (!p.onGround && p.vy < -9) this.burst(p.x, ground + 0.1, p.z, "#e8f3d8", 5, 2.5, "circle");
      p.y = ground;
      p.vy = 0;
      p.onGround = true;
    } else p.onGround = false;
  }

  private tryRoll(dir: number) {
    const p = this.player;
    if (p.rollCd > 0 || p.stamina < p.rollCost) return;
    p.yaw = dir;
    p.stamina -= p.rollCost;
    p.staminaDelay = 0.6;
    p.rollT = Player.ROLL_TIME;
    p.rollCd = Player.ROLL_COOLDOWN;
    p.invulnT = Math.max(p.invulnT, Player.ROLL_TIME);
    p.attackT = -1;
    this.audio.roll();
  }

  /** Nearest living monster in front of the given direction, used as aim assist. */
  private aimTarget(dir: [number, number], maxDist: number): Monster | null {
    const p = this.player;
    let best: Monster | null = null;
    let bestScore = Infinity;
    for (const m of this.monsters) {
      if (m.dead) continue;
      const dx = m.x - p.x;
      const dz = m.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d - m.radius > maxDist) continue;
      const dot = d < 0.001 ? 1 : (dx * dir[0] + dz * dir[1]) / d;
      if (dot < 0.3) continue;
      const score = d * (2 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  private tryAttack(dir: [number, number]) {
    const p = this.player;
    const a = p.cls.attack;
    if (p.attackCd > 0) return;
    if (p.stamina < a.staminaCost || p.mana < a.manaCost) {
      if (a.manaCost && p.mana < a.manaCost) this.floatText(p.x, p.y + 2.4, p.z, "SEM MANA", "#8fd0ff", 16);
      return;
    }
    p.stamina -= a.staminaCost;
    p.mana -= a.manaCost;
    if (a.staminaCost) p.staminaDelay = 0.5;
    const reach = a.range * RNG + 2.5;
    const target = this.aimTarget(dir, a.kind === "melee" ? reach : a.range * RNG + 6);
    if (target) p.yaw = Math.atan2(target.x - p.x, target.z - p.z);
    else p.yaw = Math.atan2(dir[0], dir[1]);
    p.attackT = 0;
    p.attackHit = false;
    p.combo++;
    p.attackCd = a.cooldown / p.stats.attackSpeed;
    this.audio.attack(p.cls.appearance.weapon);
  }

  private trySkill(index: 0 | 1) {
    const p = this.player;
    if (p.dead || p.classId === "aldeao") return;
    const skill = p.cls.skills[index];
    if (p.skillCd[index] > 0) return;
    if (p.stamina < skill.staminaCost || p.mana < skill.manaCost) {
      if (skill.manaCost && p.mana < skill.manaCost) this.floatText(p.x, p.y + 2.4, p.z, "SEM MANA", "#8fd0ff", 16);
      return;
    }
    p.stamina -= skill.staminaCost;
    p.mana -= skill.manaCost;
    if (skill.staminaCost) p.staminaDelay = 0.5;
    p.skillCd[index] = skill.cooldown;
    this.castSkill(skill.id);
    this.toast(skill.name, p.cls.accent);
  }

  private castSkill(id: string) {
    const p = this.player;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    if (id === "giro") {
      const { amount, crit } = this.rollDamage(1.15);
      let hits = 0;
      for (const m of this.monsters) {
        if (m.dead) continue;
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (d - m.radius > 4.2) continue;
        const nx = d < 0.001 ? fx : (m.x - p.x) / d;
        const nz = d < 0.001 ? fz : (m.z - p.z) / d;
        this.damageMonster(m, amount, crit, nx, nz, 280);
        hits++;
      }
      this.burst(p.x, p.y + 1, p.z, "#ef5b5b", 18, 7, "spark");
      this.burst(p.x, p.y + 0.1, p.z, "#ffd0d0", 1, 0, "ring");
      if (hits) this.shake(7);
      return;
    }
    if (id === "grito") {
      p.warcryT = WARCRY_TIME;
      this.burst(p.x, p.y + 1.4, p.z, "#ffd76a", 20, 5, "spark");
      return;
    }
    if (id === "investida") {
      p.dashT = DASH_TIME;
      p.invulnT = Math.max(p.invulnT, DASH_TIME);
      p.attackT = -1;
      this.dashHits.clear();
      this.dashHit();
      return;
    }
    if (id === "veneno") {
      p.poisonT = POISON_TIME;
      this.burst(p.x, p.y + 1.1, p.z, "#7dff6a", 16, 4, "spark");
      return;
    }
    if (id === "fogo") {
      const { amount, crit } = this.rollDamage(1.45);
      const speed = 22;
      this.projectiles.push({
        id: uid("p"),
        owner: "player",
        kind: "fireball",
        x: p.x + fx * 0.9,
        y: p.y + 1.35,
        z: p.z + fz * 0.9,
        vx: fx * speed,
        vy: 0.4,
        vz: fz * speed,
        radius: 0.55,
        color: "#ff7a2f",
        damage: amount,
        crit,
        pierce: 0,
        gravity: 2,
        life: 1.6,
        knockback: 240,
        hit: new Set(),
        splash: 3.4,
      });
      this.burst(p.x + fx, p.y + 1.35, p.z + fz, "#ff7a2f", 8, 3, "spark");
      return;
    }
    if (id === "escudo") {
      p.shieldHp = Math.round(p.stats.maxMana * 1.4 + p.mana * 0.4);
      this.burst(p.x, p.y + 1.1, p.z, "#6cc8ff", 18, 4, "spark");
      return;
    }
    if (id === "chuva") {
      const { amount, crit } = this.rollDamage(0.7);
      for (let i = 0; i < 8; i++) {
        const spread = (i - 3.5) * 0.09;
        const yaw = p.yaw + spread;
        const sx = Math.sin(yaw);
        const sz = Math.cos(yaw);
        this.projectiles.push({
          id: uid("p"),
          owner: "player",
          kind: "arrow",
          x: p.x + sx * 0.8,
          y: p.y + 1.5,
          z: p.z + sz * 0.8,
          vx: sx * 28,
          vy: 6.5,
          vz: sz * 28,
          radius: 0.28,
          color: "#8b5a2b",
          damage: amount,
          crit,
          pierce: 0,
          gravity: 14,
          life: 1.4,
          knockback: 120,
          hit: new Set(),
        });
      }
      return;
    }
    if (id === "carregado") {
      const { amount, crit } = this.rollDamage(2.2);
      this.projectiles.push({
        id: uid("p"),
        owner: "player",
        kind: "arrow",
        x: p.x + fx * 0.9,
        y: p.y + 1.35,
        z: p.z + fz * 0.9,
        vx: fx * 36,
        vy: 0.6,
        vz: fz * 36,
        radius: 0.32,
        color: "#c9a227",
        damage: amount,
        crit,
        pierce: 1,
        gravity: 4,
        life: 1.8,
        knockback: 520,
        hit: new Set(),
      });
    }
  }

  private dashHit() {
    const p = this.player;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    const { amount, crit } = this.rollDamage(1.25);
    for (const m of this.monsters) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d - m.radius > 1.6 || this.dashHits.has(m.id)) continue;
      this.dashHits.add(m.id);
      this.damageMonster(m, amount, crit, fx, fz, 220);
    }
  }

  private rollDamage(mult = 1) {
    const p = this.player;
    const weapon = this.inventory.equipped.weapon;
    const weaponMult = weapon && weapon.weaponType === p.cls.appearance.weapon ? weapon.damageMult ?? 1 : 1;
    const crit = Math.random() < p.stats.critChance;
    const poison = p.poisonT > 0 ? 1.4 : 1;
    const base = p.baseDamage(weaponMult) * rand(0.9, 1.1) * mult * poison;
    return { amount: Math.max(1, Math.round(crit ? base * p.stats.critMult : base)), crit };
  }

  private performAttack() {
    const p = this.player;
    const a = p.cls.attack;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    if (a.kind === "melee") {
      const reach = a.range * RNG + 1.1;
      let hits = 0;
      for (const m of this.monsters) {
        if (m.dead) continue;
        const dx = m.x - p.x;
        const dz = m.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d - m.radius > reach) continue;
        const dot = d < 0.001 ? 1 : (dx * fx + dz * fz) / d;
        if (dot < 0.25 && d > m.radius + 0.6) continue;
        if (m.y > p.y + p.height + 0.3 || m.y + m.height < p.y - 0.4) continue;
        const { amount, crit } = this.rollDamage();
        this.damageMonster(m, amount, crit, fx, fz, a.knockback);
        hits++;
      }
      this.burst(p.x + fx * reach * 0.8, p.y + 1.2, p.z + fz * reach * 0.8, hits ? "#ffffff" : "#e8f0ff", hits ? 8 : 3, hits ? 6 : 3, "spark");
      if (hits) this.shake(p.cls.id === "guerreiro" ? 5 : 3);
    } else if (a.projectile) {
      const spec = a.projectile;
      const { amount, crit } = this.rollDamage();
      const speed = spec.speed / 22;
      const grav = spec.gravity / 40;
      const sx = p.x + fx * 0.9;
      const sz = p.z + fz * 0.9;
      const sy = p.y + 1.35;
      const aim = this.aimTarget([fx, fz], a.range * RNG + 6);
      let vx = fx * speed;
      let vz = fz * speed;
      let vy = grav ? 1.2 : 0;
      if (aim) {
        const tx = aim.x - sx;
        const tz = aim.z - sz;
        const ty = aim.y + aim.height * 0.55 - sy;
        const flat = Math.hypot(tx, tz) || 1;
        const T = flat / speed;
        vx = (tx / flat) * speed;
        vz = (tz / flat) * speed;
        vy = ty / T + 0.5 * grav * T;
      }
      this.projectiles.push({
        id: uid("p"),
        owner: "player",
        kind: spec.kind,
        x: sx,
        y: sy,
        z: sz,
        vx,
        vy,
        vz,
        radius: spec.kind === "orb" ? 0.4 : 0.28,
        color: spec.color,
        damage: amount,
        crit,
        pierce: this.staffBasicAttack() ? 0 : spec.pierce,
        gravity: grav,
        life: (a.range * RNG + 6) / speed + 0.25,
        knockback: a.knockback,
        hit: new Set(),
        splash: this.staffBasicAttack() ? STAFF_AOE_RADIUS : undefined,
      });
      if (spec.kind === "orb") this.burst(sx, sy, sz, spec.color, 6, 3, "spark");
    }
  }

  damageMonster(m: Monster, amount: number, crit: boolean, dirX: number, dirZ: number, knockback: number) {
    if (m.dead) return;
    m.hp -= amount;
    m.hitFlash = 0.14;
    m.aggro = true;
    const resist = m.def.knockbackResist;
    const kb = (knockback / 34) * (1 - resist);
    m.vx = dirX * kb;
    m.vz = dirZ * kb;
    if (!m.def.flying && resist < 0.8) {
      m.vy = Math.max(m.vy, 4.2 * (1 - resist));
      m.hurtT = 0.18;
      if (m.state === "windup") m.state = "chase";
    }
    m.squash = 0.25;
    this.audio.hit(crit);
    this.floatText(
      m.x + rand(-0.4, 0.4),
      m.y + m.height + 0.5,
      m.z + rand(-0.4, 0.4),
      crit ? `CRÍTICO ${amount}!` : `DANO ${amount}`,
      crit ? "#ffd23f" : "#ffffff",
      crit ? 26 : 18,
    );
    const color = m.def.kind.includes("lime") || m.def.kind === "slime" ? "#7fd4ff" : "#ffe0a0";
    this.burst(m.x, m.y + m.height * 0.5, m.z, color, crit ? 14 : 7, crit ? 7 : 5, "circle");
    if (m.hp <= 0) this.killMonster(m);
  }

  private killMonster(m: Monster) {
    m.dead = true;
    m.hp = 0;
    m.deathT = 0.6;
    const p = this.player;
    const def = m.def;
    const levelDiff = clamp(1 + (m.level - p.level) * 0.08, 0.3, 1.6);
    const nightLoot = isNight() ? NIGHT_XP_MULT : 1;
    const xp = Math.round(def.xp * (1 + (m.level - def.levels[0]) * 0.25) * levelDiff * (m.minion ? 0.3 : 1) * XP_GAIN_MULT * nightLoot);
    this.floatText(m.x, m.y + m.height + 1.1, m.z, `+${xp} XP`, "#c9a6ff", 17);
    this.burst(m.x, m.y + m.height * 0.4, m.z, def.kind === "slime" || def.kind === "reiSlime" ? "#8fdcff" : "#f2f2f2", 18, 7, "circle");
    this.grantXp(xp);
    this.quests.onKill(def.kind);

    const drops = rollDrops(m.level, p.stats.luck, {
      boss: def.boss,
      elite: def.elite,
      coinMult: (def.coinMult ?? 1) * (m.minion ? 0.3 : 1) * (isNight() ? NIGHT_COIN_MULT : 1),
      preferred: p.cls.appearance.weapon,
    });
    this.dropLoot(m.x, m.y + 0.6, m.z, "coins", drops.coins);
    if (drops.potion) this.dropLoot(m.x, m.y + 0.6, m.z, "potion", 1);
    if (drops.item) this.dropItem(m.x, m.y + 0.8, m.z, drops.item);

    if (def.kind === "goblin" && this.quests.needsQuestDrop("adaga_incomum")) {
      const kills = this.quests.killProgress("goblin");
      if (kills >= 8 || (kills >= 3 && chance(0.3))) {
        const dagger = makeWeapon("daggers", "incomum", 6, "Adaga Incomum");
        dagger.questTag = "adaga_incomum";
        this.quests.questDrops.add("adaga_incomum");
        this.dropItem(m.x, m.y + 0.8, m.z, dagger);
        this.toast("Um goblin deixou cair uma Adaga Incomum!", RARITY_INFO.incomum.color);
      }
    }
    if (def.elite) {
      this.shake(12);
      this.toast(`${def.name} abatido!`, "#ffd76a");
    }
    if (def.boss) {
      this.bossesDefeated.add(def.kind);
      this.bossCooldown.set(def.kind, this.time + 90);
      this.shake(18);
      this.toast(`${def.name} derrotado!`, "#ffd76a");
      this.monsters.forEach((o) => o.minion && !o.dead && this.damageMonster(o, 9999, false, 0, 0, 0));
      this.save();
    }
  }

  grantXp(xp: number) {
    const gained = this.player.gainXp(Math.round(xp * prestigeXpMult(this.player.prestige)), this.inventory);
    if (gained) {
      this.levelUpT = 2.6;
      this.events.emit("levelUp", this.player.level);
      this.audio.levelUp();
      const p = this.player;
      this.burst(p.x, p.y + 1, p.z, "#ffd76a", 36, 7, "spark");
      this.burst(p.x, p.y + 0.1, p.z, "#ffe9a8", 1, 0, "ring");
      this.toast(`NÍVEL ${p.level}! ${pointsLabel(gained * POINTS_PER_LEVEL)}`, "#ffd76a");
      if (p.level >= MAX_LEVEL) this.toast("Nível máximo! Abra o Perfil para PRESTÍGIO.", "#ffd76a");
      this.save();
    }
  }

  /** Returns true if damage was applied. */
  damagePlayer(amount: number, sx: number, sz: number, opts: { slow?: boolean } = {}): boolean {
    const p = this.player;
    if (p.dead || p.invulnT > 0 || p.rolling || this.mode !== "playing") return false;
    const warcry = p.warcryT > 0 ? 0.55 : 1;
    let dmg = Math.max(1, Math.round(amount * (1 - p.stats.defense) * (p.cls.perks.damageTaken ?? 1) * warcry * rand(0.9, 1.1)));
    if (p.shieldHp > 0) {
      const absorbed = Math.min(p.shieldHp, dmg);
      p.shieldHp -= absorbed;
      dmg -= absorbed;
      this.floatText(p.x, p.y + p.height + 0.8, p.z, `ESCUDO ${absorbed}`, "#8fd0ff", 16);
      if (dmg <= 0) {
        p.hurtT = 0.2;
        this.burst(p.x, p.y + 1.2, p.z, "#6cc8ff", 8, 4, "spark");
        return true;
      }
    }
    p.hp -= dmg;
    p.hurtT = 0.35;
    p.invulnT = 0.55;
    const dx = p.x - sx;
    const dz = p.z - sz;
    const d = Math.hypot(dx, dz) || 1;
    p.vx = (dx / d) * 8;
    p.vz = (dz / d) * 8;
    p.vy = Math.max(p.vy, 4.5);
    p.onGround = false;
    this.knockT = 0.18;
    p.attackT = -1;
    this.floatText(p.x, p.y + p.height + 0.5, p.z, `-${dmg}`, "#ff5a5a", 22);
    this.audio.playerHurt();
    this.burst(p.x, p.y + 1.2, p.z, "#ff8a8a", 10, 5, "circle");
    this.shake(6);
    if (opts.slow) {
      p.slowT = 2.4;
      this.gooT = 2.2;
      this.burst(p.x, p.y + 0.9, p.z, "#7fd4ff", 14, 4, "circle");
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

  private respawnPoint() {
    const wps = getWaypoints();
    return wps.find((w) => w.id === this.respawnAt) ?? wps[0];
  }

  respawn() {
    const p = this.player;
    const lost = Math.floor(this.inventory.coins * 0.1);
    this.inventory.coins -= lost;
    p.dead = false;
    const wp = this.respawnPoint();
    p.x = wp.x;
    p.z = wp.z + (wp.id === "vila" ? 9 : 5);
    p.y = heightAt(p.x, p.z);
    p.vx = p.vy = p.vz = 0;
    p.hp = p.stats.maxHp;
    p.stamina = p.stats.maxStamina;
    p.mana = p.stats.maxMana;
    p.slowT = 0;
    p.invulnT = 2;
    this.faceTo(Math.atan2(-p.x, -p.z));
    this.monsters = this.monsters.filter((m) => m.def.boss || Math.hypot(m.x - p.x, m.z - p.z) > 60);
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
    this.floatText(p.x, p.y + p.height + 0.5, p.z, `+${heal}`, "#6dff8e", 22);
    this.audio.potion();
    this.burst(p.x, p.y + 1, p.z, "#6dff8e", 18, 4, "spark");
  }

  // ---------------------------------------------------------------- spawning

  /** Jumps the shared day clock. Used by tests and `?hora=`. */
  setDayTime(t: number) {
    setDayClock(t);
    this.updateDayNight();
    this.notify();
  }

  private updateDayNight() {
    const phase = dayPhase();
    if (phase === this.dayPhase) return;
    const prev = this.dayPhase;
    this.dayPhase = phase;
    if (phase === "dusk") this.toast("Anoitecendo...", "#ffb070");
    if (phase === "night") {
      this.syncNightBuffs(true);
      this.spawnT = 0;
      this.toast(`NOITE: ${NIGHT_HUD_LABEL}`, "#c9b6ff");
    }
    if (prev === "night" && phase !== "night") {
      this.syncNightBuffs(false);
      this.toast("Amanheceu", "#ffe9a8");
    } else if (phase === "dawn" && prev !== "dawn") {
      this.toast("Amanheceu", "#ffe9a8");
    }
  }

  private syncNightBuffs(night: boolean) {
    for (const m of this.monsters) {
      if (night) applyNightBuff(m);
      else clearNightBuff(m);
    }
  }

  private updateSpawns(dt: number) {
    const p = this.player;
    this.spawnT -= dt;
    this.monsters = this.monsters.filter((m) => m.def.boss || Math.hypot(m.x - p.x, m.z - p.z) < 130);
    if (this.spawnT > 0) return;
    const night = isNight();
    const density = densityAt(Math.hypot(p.x, p.z));
    this.spawnT = rand(SPAWN_INTERVAL[0], SPAWN_INTERVAL[1]) / density / (night ? NIGHT_SPAWN_RATE : 1);
    if (p.dead) return;

    const here = biomeAt(p.x, p.z);
    const maxNear = Math.min(
      night ? NIGHT_COMMON_NEAR_CAP : COMMON_NEAR_CAP,
      Math.round(BIOMES[here === "vila" ? "planicies" : here].maxNear * density * (night ? NIGHT_SPAWN_MULT : 1)),
    );
    const near = this.monsters.filter((m) => !m.def.boss && !m.def.elite && !m.dead && Math.hypot(m.x - p.x, m.z - p.z) < 90).length;
    if (near >= maxNear) return;

    const ang = Math.random() < 0.65 ? this.camYaw + rand(-1.3, 1.3) : rand(0, Math.PI * 2);
    const dist = rand(34, 60);
    const x = p.x + Math.sin(ang) * dist;
    const z = p.z + Math.cos(ang) * dist;
    if (Math.hypot(x, z) < SAFE_R + 16) return;
    const h = heightAt(x, z);
    if (h < 0.5 || slopeAt(x, z, h) > 0.8) return;
    const biome = BIOMES[biomeAt(x, z)];
    if (!biome.spawns.length) return;
    const table = biome.spawns.map((s) => ({ value: s.kind, weight: s.weight * (this.quests.wantsTarget(s.kind) ? 3 : 1) }));
    const kind = pickWeighted(table);
    const def = MONSTERS[kind];
    const d = Math.hypot(x, z);
    const distLevel = levelAtDistance(d);
    const cap = Math.max(def.levels[1] + OVERLEVEL_MAX, distLevel + OVERLEVEL_MAX, 80);
    const level = clamp(distLevel + randInt(-1, 1), def.levels[0], cap);
    const pack = packSize(d, def.ai === "heavy", Math.random);
    const count = Math.min(maxNear - near, kind === "slime" && pack === 1 && chance(SLIME_PAIR_CHANCE) ? 2 : pack);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = i === 0 ? 0 : rand(2, 3.5);
      const baseLv = clamp(level + randInt(-1, 0), def.levels[0], level);
      const scaled = chance(scaledSpawnChance(d, p.level, p.prestige));
      const spawnLv = scaled ? scaledMonsterLevel(baseLv, p.level, p.prestige) : baseLv;
      const power = scaled ? monsterPowerScale(p.level, p.prestige) : 1;
      const m = createMonster(kind, x + Math.sin(a) * r, z + Math.cos(a) * r, spawnLv, 0, power);
      m.yaw = Math.atan2(p.x - m.x, p.z - m.z) + rand(-0.8, 0.8);
      this.monsters.push(m);
    }
  }

  /** Wild dragons: only for high-level players far from the village, mostly in the snowy mountains. */
  private updateDragons(dt: number) {
    const p = this.player;
    this.dragonT -= dt;
    if (this.dragonT > 0) return;
    this.dragonT = DRAGON_CHECK_EVERY;
    if (p.dead || p.level < DRAGON_MIN_PLAYER_LEVEL || this.time < this.dragonCooldownUntil) return;
    const d = Math.hypot(p.x, p.z);
    if (d < DRAGON_MIN_DIST) return;
    const alive = this.monsters.filter((m) => m.def.elite && !m.dead).length;
    if (alive >= DRAGON_MAX + (d > DRAGON_SECOND_DIST ? 1 : 0)) return;
    const mountains = biomeAt(p.x, p.z) === "montanhas";
    if (!chance(mountains ? DRAGON_CHANCE_MOUNTAINS : DRAGON_CHANCE_ELSEWHERE)) return;
    this.spawnDragon(mountains ? "dragaoNevado" : "dragaoRubro");
  }

  /** Spawns a wild dragon circling ahead of the player. Public so tests and the console can force one. */
  spawnDragon(kind: (typeof WILD_DRAGONS)[number] = "dragaoNevado") {
    const p = this.player;
    const ang = this.camYaw + rand(-0.8, 0.8);
    const dist = rand(38, 50);
    const x = p.x + Math.sin(ang) * dist;
    const z = p.z + Math.cos(ang) * dist;
    const def = MONSTERS[kind];
    const level = clamp(Math.max(levelAtDistance(Math.hypot(x, z)), p.level) + randInt(0, 2), def.levels[0], def.levels[1]);
    const m = createMonster(kind, x, z, level, 13);
    m.yaw = Math.atan2(p.x - x, p.z - z);
    this.monsters.push(m);
    this.dragonCooldownUntil = this.time + DRAGON_COOLDOWN;
    this.toast(`Um ${def.name} sobrevoa a região!`, "#ff9a5a");
    return m;
  }

  private updateBosses() {
    const p = this.player;
    for (const lair of getLairs()) {
      const existing = this.monsters.find((m) => m.def.kind === lair.kind);
      if (existing) {
        if (Math.hypot(existing.x - p.x, existing.z - p.z) > 240 || p.dead) {
          this.monsters = this.monsters.filter((m) => m !== existing && !m.minion);
        }
        continue;
      }
      const unlocked = this.quests.wantsTarget(lair.kind) || this.bossesDefeated.has(lair.kind);
      if (!unlocked || p.dead) continue;
      if ((this.bossCooldown.get(lair.kind) ?? 0) > this.time) continue;
      if (Math.hypot(p.x - lair.x, p.z - lair.z) > 110) continue;
      const def = MONSTERS[lair.kind];
      const toP = Math.atan2(p.x - lair.x, p.z - lair.z);
      const bx = lair.x + Math.sin(toP) * 14;
      const bz = lair.z + Math.cos(toP) * 14;
      const boss = createMonster(lair.kind, bx, bz, def.levels[0], def.flying ? 8 : 0);
      boss.aggro = true;
      boss.yaw = toP + Math.PI;
      boss.homeX = lair.x;
      boss.homeZ = lair.z;
      boss.stateT = 1;
      this.monsters.push(boss);
      this.shake(12);
      this.toast(`${def.name} apareceu!`, "#ff7a7a");
    }
  }

  spawnEnemyProjectile(o: { x: number; y: number; z: number; vx: number; vy: number; vz: number; gravity: number; damage: number; radius: number; color: string }) {
    this.projectiles.push({
      id: uid("p"),
      owner: "enemy",
      kind: "fire",
      crit: false,
      pierce: 0,
      life: 4,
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
      pr.z += pr.vz * dt;
      if (pr.kind === "orb" && Math.random() < 0.7) this.burst(pr.x, pr.y, pr.z, pr.color, 1, 1.5, "circle");
      if (pr.kind === "fire" && Math.random() < 0.8) this.burst(pr.x, pr.y, pr.z, "#ffb347", 1, 1.5, "circle");
      const ground = heightAt(pr.x, pr.z);
      if (pr.y <= ground) {
        pr.life = 0;
        this.burst(pr.x, ground + 0.1, pr.z, pr.kind === "fire" || pr.kind === "fireball" ? "#ff7a2f" : pr.color, 8, 5, "circle");
        if (pr.kind === "fire") {
          this.burst(pr.x, ground + 0.1, pr.z, "#ffb347", 1, 0, "ring");
          if (Math.hypot(pr.x - p.x, pr.z - p.z) < 2.6 && p.y < ground + 1.4) this.damagePlayer(pr.damage, pr.x, pr.z);
        }
        if (pr.kind === "fireball") this.explodeFireball(pr);
        else if (pr.owner === "player" && pr.splash) this.explodeSplash(pr, pr.kind === "orb" ? STAFF_AOE_DAMAGE : 0.7);
        continue;
      }
      if (pr.owner === "player") {
        for (const m of this.monsters) {
          if (m.dead || pr.hit.has(m.id)) continue;
          const d = Math.hypot(m.x - pr.x, m.z - pr.z);
          if (d > m.radius + pr.radius + 0.25 || pr.y < m.y - 0.3 || pr.y > m.y + m.height + 0.3) continue;
          pr.hit.add(m.id);
          const sp = Math.hypot(pr.vx, pr.vz) || 1;
          this.damageMonster(m, pr.damage, pr.crit, pr.vx / sp, pr.vz / sp, pr.knockback);
          if (pr.kind === "fireball") {
            this.explodeFireball(pr);
            pr.life = 0;
            break;
          }
          if (pr.splash) {
            this.explodeSplash(pr, pr.kind === "orb" ? STAFF_AOE_DAMAGE : 0.7);
            pr.life = 0;
            break;
          }
          if (pr.hit.size > pr.pierce) {
            pr.life = 0;
            break;
          }
        }
      } else if (
        Math.hypot(p.x - pr.x, p.z - pr.z) < p.radius + pr.radius &&
        pr.y > p.y - 0.2 &&
        pr.y < p.y + p.height + 0.2 &&
        this.damagePlayer(pr.damage, pr.x, pr.z)
      ) {
        pr.life = 0;
        this.burst(pr.x, pr.y, pr.z, "#ff7a2f", 10, 5, "spark");
      }
    }
    this.projectiles = this.projectiles.filter((pr) => pr.life > 0);
  }

  private explodeFireball(pr: Projectile) {
    const radius = pr.splash ?? 3.2;
    this.burst(pr.x, pr.y, pr.z, "#ff7a2f", 22, 8, "spark");
    this.burst(pr.x, pr.y, pr.z, "#ffb347", 1, 0, "ring");
    this.shake(8);
    for (const m of this.monsters) {
      if (m.dead || pr.hit.has(m.id)) continue;
      const d = Math.hypot(m.x - pr.x, m.z - pr.z);
      if (d > radius + m.radius) continue;
      const nx = d < 0.001 ? 0 : (m.x - pr.x) / d;
      const nz = d < 0.001 ? 1 : (m.z - pr.z) / d;
      this.damageMonster(m, Math.round(pr.damage * 0.7), pr.crit, nx, nz, pr.knockback);
    }
  }

  /** Splash at the projectile impact. Monsters already in `pr.hit` are skipped. */
  private explodeSplash(pr: Projectile, frac: number) {
    const radius = pr.splash ?? STAFF_AOE_RADIUS;
    const color = pr.kind === "orb" ? pr.color : "#c9a227";
    this.burst(pr.x, pr.y, pr.z, color, 16, 7, "spark");
    this.burst(pr.x, pr.y, pr.z, "#d8f4ff", 1, 0, "ring");
    this.shake(5);
    const splash = Math.max(1, Math.round(pr.damage * frac));
    for (const m of this.monsters) {
      if (m.dead || pr.hit.has(m.id)) continue;
      const d = Math.hypot(m.x - pr.x, m.z - pr.z);
      if (d > radius + m.radius) continue;
      pr.hit.add(m.id);
      const nx = d < 0.001 ? 0 : (m.x - pr.x) / d;
      const nz = d < 0.001 ? 1 : (m.z - pr.z) / d;
      this.damageMonster(m, splash, pr.crit, nx, nz, pr.knockback);
    }
  }

  private staffBasicAttack() {
    const w = this.inventory.equipped.weapon;
    return w?.weaponType === "staff" || this.player.cls.appearance.weapon === "staff";
  }

  equippedAbility(slot: ItemSkillSlot): ItemAbility | null {
    const item = this.inventory.equipped[slot];
    return item ? abilityFor(item) : null;
  }

  /** HUD / inventory entry point. Safe to call while a panel is open. */
  useItemSkill(slot: ItemSkillSlot) {
    this.tryItemSkill(slot);
    this.notify();
  }

  private tryItemSkill(slot: ItemSkillSlot) {
    const p = this.player;
    if (p.dead || this.mode !== "playing") return;
    const ability = this.equippedAbility(slot);
    if (!ability) return;
    if (p.itemSkillCd[slot] > 0) return;
    if (p.stamina < ability.staminaCost || p.mana < ability.manaCost) {
      if (ability.manaCost && p.mana < ability.manaCost) this.floatText(p.x, p.y + 2.4, p.z, "SEM MANA", "#8fd0ff", 16);
      return;
    }
    p.stamina -= ability.staminaCost;
    p.mana -= ability.manaCost;
    if (ability.staminaCost) p.staminaDelay = 0.5;
    p.itemSkillCd[slot] = ability.cooldown;
    this.castItemSkill(ability.id);
    this.toast(ability.name, p.cls.accent);
  }

  private castItemSkill(id: string) {
    const p = this.player;
    const fx = Math.sin(p.yaw);
    const fz = Math.cos(p.yaw);
    if (id === "staff_burst") {
      const { amount, crit } = this.rollDamage(STAFF_SKILL_DAMAGE_MULT);
      const aim = this.aimTarget([fx, fz], 16);
      const x = aim ? aim.x : p.x + fx * 6;
      const z = aim ? aim.z : p.z + fz * 6;
      const y = (aim ? aim.y : p.y) + 0.8;
      this.explodeAt(x, y, z, STAFF_SKILL_RADIUS, amount, crit, 220, "#6cc8ff");
      return;
    }
    if (id === "bow_blast") {
      const { amount, crit } = this.rollDamage(1.35);
      this.projectiles.push({
        id: uid("p"),
        owner: "player",
        kind: "arrow",
        x: p.x + fx * 0.9,
        y: p.y + 1.35,
        z: p.z + fz * 0.9,
        vx: fx * 32,
        vy: 0.8,
        vz: fz * 32,
        radius: 0.32,
        color: "#c9a227",
        damage: amount,
        crit,
        pierce: 0,
        gravity: 4,
        life: 1.8,
        knockback: 200,
        hit: new Set(),
        splash: 2.8,
      });
      return;
    }
    if (id === "sword_cleave" || id === "axe_sweep" || id === "dagger_flurry" || id === "fist_combo") {
      const mult = id === "sword_cleave" ? 1.7 : id === "axe_sweep" ? 1.45 : id === "dagger_flurry" ? 1.15 : 1.25;
      const reach = id === "dagger_flurry" || id === "fist_combo" ? 2.6 : 3.6;
      const minDot = id === "axe_sweep" ? -0.15 : 0.15;
      const { amount, crit } = this.rollDamage(mult);
      let hits = 0;
      for (const m of this.monsters) {
        if (m.dead) continue;
        const dx = m.x - p.x;
        const dz = m.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d - m.radius > reach) continue;
        const dot = d < 0.001 ? 1 : (dx * fx + dz * fz) / d;
        if (dot < minDot) continue;
        this.damageMonster(m, amount, crit, fx, fz, 260);
        hits++;
      }
      this.burst(p.x + fx * 1.4, p.y + 1.1, p.z + fz * 1.4, p.cls.accent, hits ? 14 : 6, 6, "spark");
      if (hits) this.shake(6);
      return;
    }
    if (id === "club_smash") {
      const { amount, crit } = this.rollDamage(1.5);
      this.explodeAt(p.x + fx * 1.6, p.y + 0.4, p.z + fz * 1.6, 3.2, amount, crit, 300, "#c9a227");
      return;
    }
    if (id === "armor_pulse") {
      p.shieldHp = Math.max(p.shieldHp, Math.round(p.stats.maxHp * 0.28));
      this.burst(p.x, p.y + 1.1, p.z, "#d0d8e8", 16, 4, "spark");
      return;
    }
    if (id === "trinket_bless") {
      p.hp = Math.min(p.stats.maxHp, p.hp + p.stats.maxHp * 0.12);
      if (p.cls.usesMana) p.mana = Math.min(p.stats.maxMana, p.mana + p.stats.maxMana * 0.18);
      this.burst(p.x, p.y + 1.2, p.z, "#ffd76a", 18, 4, "spark");
    }
  }

  private explodeAt(x: number, y: number, z: number, radius: number, amount: number, crit: boolean, knockback: number, color: string) {
    this.burst(x, y, z, color, 22, 8, "spark");
    this.burst(x, y, z, "#ffffff", 1, 0, "ring");
    this.shake(8);
    for (const m of this.monsters) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - x, m.z - z);
      if (d > radius + m.radius) continue;
      const nx = d < 0.001 ? 0 : (m.x - x) / d;
      const nz = d < 0.001 ? 1 : (m.z - z) / d;
      this.damageMonster(m, amount, crit, nx, nz, knockback);
    }
  }

  // ---------------------------------------------------------------- loot

  private dropLoot(x: number, y: number, z: number, kind: "coins" | "potion", amount: number) {
    if (amount <= 0) return;
    this.loot.push({
      id: uid("l"),
      kind,
      x,
      y,
      z,
      vx: rand(-3, 3),
      vz: rand(-3, 3),
      vy: rand(6, 9),
      amount,
      t: 0,
      needsInteract: false,
    });
  }

  dropItem(x: number, y: number, z: number, item: Item, chest = false) {
    this.loot.push({
      id: uid("l"),
      kind: "item",
      x,
      y,
      z,
      vx: rand(-2, 2),
      vz: rand(-2, 2),
      vy: rand(7, 10),
      amount: 1,
      item,
      t: 0,
      chest,
      needsInteract: false,
    });
  }

  private updateLoot(dt: number) {
    const p = this.player;
    for (const l of this.loot) {
      l.t += dt;
      l.vy -= GRAVITY * dt;
      l.y += l.vy * dt;
      l.x += l.vx * dt;
      l.z += l.vz * dt;
      const ground = heightAt(l.x, l.z) + 0.25;
      if (l.y <= ground) {
        l.y = ground;
        l.vy = Math.abs(l.vy) > 3 ? -l.vy * 0.35 : 0;
        l.vx *= 0.6;
        l.vz *= 0.6;
      }
      if (p.dead || l.t < 0.45) continue;
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      const radius = p.stats.pickupRadius / 22;
      if (d < radius && Math.abs(l.y - p.y) < 3) {
        const k = damp(10, dt);
        l.x += (p.x - l.x) * k;
        l.z += (p.z - l.z) * k;
        if (d < 0.9) this.pickup(l);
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
      this.audio.coin();
      this.floatText(p.x, p.y + p.height + 0.9, p.z, `+${formatMoney(amount)}`, "#ffd23f", 16);
    } else if (l.kind === "potion") {
      this.inventory.potions += l.amount;
      this.audio.potion();
      this.toast("+1 Poção de Vida", "#ff7a9a");
    } else if (l.item) {
      if (!this.inventory.add(l.item)) {
        if (!l.needsInteract) this.toast("Inventário cheio!", "#ff8a8a");
        l.needsInteract = true;
        return;
      }
      const info = RARITY_INFO[l.item.rarity];
      this.toast(`+ ${l.item.name} (${info.label})`, info.color);
      this.burst(l.x, l.y, l.z, info.color, l.chest ? 30 : 16, l.chest ? 7 : 5, "spark");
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
    for (const n of this.npcs) {
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d < 4.2 && d < bestD) {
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
      if (l.chest) this.burst(l.x, l.y, l.z, RARITY_INFO[l.item!.rarity].color, 30, 7, "spark");
      l.needsInteract = false;
      this.pickup(l);
    } else {
      const npc = this.npcs.find((n) => n.id === it.targetId);
      if (npc) {
        npc.yaw = Math.atan2(this.player.x - npc.x, this.player.z - npc.z);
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

  respecAttributes(): boolean {
    const p = this.player;
    const spent = p.allocatedTotal();
    if (spent <= 0) {
      this.toast("Nenhum atributo para resetar", "#ffd0d0");
      return false;
    }
    const cost = respecCost(spent, p.level, p.prestige);
    if (this.inventory.coins < cost) {
      this.toast(`Moedas insuficientes (${formatMoney(cost)})`, "#ff8a8a");
      return false;
    }
    this.inventory.coins -= cost;
    p.respec(this.inventory);
    this.toast(`Atributos resetados (−${formatMoney(cost)})`, "#9fd8ff");
    this.save();
    this.notify();
    return true;
  }

  advancePrestige(): boolean {
    if (!this.player.advancePrestige(this.inventory)) return false;
    const p = this.player;
    this.burst(p.x, p.y + 1, p.z, "#ffd76a", 48, 8, "spark");
    this.toast(`ESTÁGIO ${p.prestige}! Bônus permanente ativo.`, "#ffd76a");
    this.save();
    this.notify();
    return true;
  }

  respecPrice() {
    const p = this.player;
    return respecCost(p.allocatedTotal(), p.level, p.prestige);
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
      this.dropItem(p.x + Math.sin(p.yaw) * 2.2, p.y + 2, p.z + Math.cos(p.yaw) * 2.2, item, true);
    }
    this.floatText(p.x, p.y + p.height + 1, p.z, `+${formatMoney(r.coins)}`, "#ffd23f", 20);
    this.burst(p.x, p.y + 1.5, p.z, "#ffd76a", 30, 7, "spark");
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
    const wp = getWaypoints().find((w) => w.id === waypointId);
    if (!wp || !this.discovered.has(wp.id) || this.player.dead) return;
    const p = this.player;
    p.x = wp.x;
    p.z = wp.z + (wp.id === "vila" ? 9 : wp.id === "acampamento" ? 5 : 4);
    p.y = heightAt(p.x, p.z);
    p.vx = p.vy = p.vz = 0;
    this.faceTo(Math.atan2(wp.x - p.x, wp.z - p.z) + Math.PI);
    this.monsters = this.monsters.filter((m) => m.def.boss);
    this.burst(p.x, p.y + 1, p.z, "#9fd8ff", 30, 7, "spark");
    this.notify();
  }

  // ---------------------------------------------------------------- world state & effects

  private updateWorldState(dt: number) {
    const p = this.player;
    for (const wp of getWaypoints()) {
      if (!this.discovered.has(wp.id) && Math.hypot(p.x - wp.x, p.z - wp.z) < 22) {
        this.discovered.add(wp.id);
        this.toast(`Local descoberto: ${wp.name}`, "#9fd8ff");
      }
    }
    if (!p.dead) {
      let best = "acampamento";
      let bd = Infinity;
      for (const wp of getWaypoints()) {
        if (!this.discovered.has(wp.id)) continue;
        const d = Math.hypot(p.x - wp.x, p.z - wp.z);
        if (d < bd) {
          bd = d;
          best = wp.id;
        }
      }
      this.respawnAt = best;
    }
    for (const n of this.npcs) {
      const d = Math.hypot(p.x - n.x, p.z - n.z);
      if (d < 9) n.yaw += angleDelta(n.yaw, Math.atan2(p.x - n.x, p.z - n.z)) * Math.min(1, 5 * dt);
    }
    this.interaction = this.findInteraction();
    this.saveT += dt;
    if (this.saveT > 12) {
      this.saveT = 0;
      this.save();
    }
  }

  floatText(x: number, y: number, z: number, text: string, color: string, size: number) {
    this.floats.push({ id: uid("f"), x, y, z, text, color, size, life: 1.1, max: 1.1, vy: 1.6 });
    if (this.floats.length > 40) this.floats.shift();
  }

  burst(x: number, y: number, z: number, color: string, count: number, speed: number, shape: Particle["shape"]) {
    if (shape === "ring") {
      this.particles.push({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.5, max: 0.5, color, size: 1, gravity: 0, shape });
      return;
    }
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const e = rand(0.1, 1);
      const s = rand(0.3, 1) * speed;
      const life = rand(0.35, 0.8);
      this.particles.push({
        x,
        y,
        z,
        vx: Math.cos(a) * s,
        vz: Math.sin(a) * s,
        vy: e * s * (shape === "spark" ? 1 : 0.8),
        life,
        max: life,
        color,
        size: shape === "spark" ? rand(0.05, 0.1) : rand(0.08, 0.17),
        gravity: shape === "spark" ? 5 : 16,
        shape,
      });
    }
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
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
      pt.z += pt.vz * dt;
      if (pt.shape !== "ring") {
        const g = heightAt(pt.x, pt.z);
        if (pt.y < g) {
          pt.y = g;
          pt.vy *= -0.3;
          pt.vx *= 0.7;
          pt.vz *= 0.7;
        }
      }
    }
    this.particles = this.particles.filter((pt) => pt.life > 0);
    if (this.particles.length > 400) this.particles.splice(0, this.particles.length - 400);
    for (const f of this.floats) {
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.94;
    }
    this.floats = this.floats.filter((f) => f.life > 0);
  }

  get boss(): Monster | undefined {
    const p = this.player;
    return (
      this.monsters.find((m) => m.def.boss && !m.dead && Math.hypot(m.x - p.x, m.z - p.z) < 160) ??
      this.monsters.find((m) => m.def.elite && !m.dead && m.aggro && Math.hypot(m.x - p.x, m.z - p.z) < 70)
    );
  }
}

function angleDelta(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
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
  prestige: number;
  xp: number;
  xpNext: number;
  canPrestige: boolean;
  respecCost: number;
  skills: [{ name: string; cd: number; max: number }, { name: string; cd: number; max: number }];
  itemSkills: {
    weapon: { name: string; description: string; cd: number; max: number } | null;
    armor: { name: string; description: string; cd: number; max: number } | null;
    trinket: { name: string; description: string; cd: number; max: number } | null;
  };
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
  playerZ: number;
  heading: number;
  seed: number;
  quality: QualityPref;
  outlines: boolean;
  motionBlur: boolean;
  volumetric: boolean;
  reflections: boolean;
  muted: boolean;
  discovered: string[];
  bossesDefeated: string[];
  toasts: Toast[];
  goo: boolean;
  dead: boolean;
  levelUp: boolean;
  slowed: boolean;
  sellPrices: Record<string, number>;
  night: boolean;
  dayPhase: DayPhase;
  nightLabel: string;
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
  const itemSkillSnap = (slot: ItemSkillSlot) => {
    const ability = g.equippedAbility(slot);
    if (!ability) return null;
    return {
      name: ability.name,
      description: ability.description,
      cd: ability.cooldown > 0 ? p.itemSkillCd[slot] / ability.cooldown : 0,
      max: ability.cooldown,
    };
  };
  return {
    version,
    mode: g.mode,
    classId: p.classId,
    className: p.cls.name,
    accent: p.cls.accent,
    usesMana: p.cls.usesMana,
    level: p.level,
    prestige: p.prestige,
    xp: p.xp,
    xpNext: p.level >= MAX_LEVEL ? 1 : p.xpNext,
    canPrestige: p.level >= MAX_LEVEL,
    respecCost: respecCost(p.allocatedTotal(), p.level, p.prestige),
    skills: [
      { name: p.cls.skills[0].name, cd: p.cls.skills[0].cooldown > 0 ? p.skillCd[0] / p.cls.skills[0].cooldown : 0, max: p.cls.skills[0].cooldown },
      { name: p.cls.skills[1].name, cd: p.cls.skills[1].cooldown > 0 ? p.skillCd[1] / p.cls.skills[1].cooldown : 0, max: p.cls.skills[1].cooldown },
    ],
    itemSkills: {
      weapon: itemSkillSnap("weapon"),
      armor: itemSkillSnap("armor"),
      trinket: itemSkillSnap("trinket"),
    },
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
    biome: BIOMES[biomeAt(p.x, p.z)].name,
    playerX: p.x,
    playerZ: p.z,
    heading: g.camYaw,
    seed: g.seed,
    quality: g.settings.quality,
    outlines: g.settings.outlines,
    motionBlur: g.settings.motionBlur,
    volumetric: g.settings.volumetric,
    reflections: g.settings.reflections,
    muted: g.settings.muted,
    discovered: [...g.discovered],
    bossesDefeated: [...g.bossesDefeated],
    toasts: [...g.toasts],
    goo: g.gooT > 0,
    dead: p.dead,
    levelUp: g.levelUpT > 0,
    slowed: p.slowT > 0,
    sellPrices,
    night: isNight(),
    dayPhase: dayPhase(),
    nightLabel: NIGHT_HUD_LABEL,
  };
}
