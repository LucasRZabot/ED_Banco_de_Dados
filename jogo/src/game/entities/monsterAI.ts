import {
  BREATH_DAMAGE,
  BREATH_HALF_ANGLE,
  BREATH_RANGE,
  BREATH_TICK,
  difficultyAt,
  NIGHT_AGGRO_MULT,
  NIGHT_COOLDOWN_MULT,
  NIGHT_DMG_MULT,
  NIGHT_HP_MULT,
  NIGHT_SPEED_MULT,
  PACK_ALERT_RADIUS,
} from "../balance";
import { approach, clamp, rand, uid } from "../core/math";
import type { Game } from "../Game";
import { isNight } from "../world/dayCycle";
import { collide } from "../world/props";
import { heightAt, isSafe, SAFE_R } from "../world/terrain";
import { MONSTERS, monsterDamage, monsterHp } from "./monsterDefs";
import type { Monster } from "./types";

export const GRAVITY = 24;
/** Conversion factors from the data tables (authored in 2D pixels) to metres. */
export const SZ = 1 / 58;
export const SPD = 1 / 34;
export const RNG = 1 / 30;
export const AGGRO = 1 / 24;

const tmp = { x: 0, z: 0 };

export function createMonster(kind: string, x: number, z: number, level: number, lift = 0, powerScale = 1): Monster {
  const def = MONSTERS[kind];
  const diff = difficultyAt(Math.hypot(x, z), def.boss);
  const scale = Math.max(1, powerScale);
  const hp = Math.round(monsterHp(def, level) * diff.hp * scale);
  const radius = Math.max(0.38, (def.w * SZ) / 2);
  const y = heightAt(x, z) + lift;
  const m: Monster = {
    id: uid("m"),
    def,
    level,
    hp,
    maxHp: hp,
    damage: Math.round(monsterDamage(def, level) * diff.damage * scale),
    aggroMult: diff.aggro,
    cooldownMult: diff.cooldown,
    speedMult: 1,
    nightBuffed: false,
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: rand(0, Math.PI * 2),
    radius,
    height: def.h * SZ,
    onGround: lift <= 0,
    state: "idle",
    stateT: rand(0.2, 1.2),
    attackCd: rand(0.5, 1.2),
    touchCd: 0,
    hitFlash: 0,
    hurtT: 0,
    dead: false,
    deathT: 0,
    anim: rand(0, 10),
    squash: 0,
    aggro: false,
    homeX: x,
    homeZ: z,
    counter: 0,
    wasAirborne: false,
    dirX: 0,
    dirZ: 1,
  };
  if (isNight()) applyNightBuff(m);
  return m;
}

/** Applies the night combat bump once. Safe to call on already-buffed monsters. */
export function applyNightBuff(m: Monster) {
  if (m.nightBuffed || m.dead) return;
  m.maxHp = Math.max(1, Math.round(m.maxHp * NIGHT_HP_MULT));
  m.hp = Math.max(1, Math.round(m.hp * NIGHT_HP_MULT));
  m.damage = Math.max(1, Math.round(m.damage * NIGHT_DMG_MULT));
  m.aggroMult *= NIGHT_AGGRO_MULT;
  m.cooldownMult *= NIGHT_COOLDOWN_MULT;
  m.speedMult *= NIGHT_SPEED_MULT;
  m.nightBuffed = true;
}

/** Restores day stats at dawn, keeping the same HP fraction. */
export function clearNightBuff(m: Monster) {
  if (!m.nightBuffed) return;
  const ratio = m.maxHp > 0 ? m.hp / m.maxHp : 1;
  m.maxHp = Math.max(1, Math.round(m.maxHp / NIGHT_HP_MULT));
  m.hp = Math.max(m.dead ? 0 : 1, Math.round(m.maxHp * ratio));
  m.damage = Math.max(1, Math.round(m.damage / NIGHT_DMG_MULT));
  m.aggroMult /= NIGHT_AGGRO_MULT;
  m.cooldownMult /= NIGHT_COOLDOWN_MULT;
  m.speedMult /= NIGHT_SPEED_MULT;
  m.nightBuffed = false;
}

const monsterSpeed = (m: Monster) => m.def.speed * SPD * m.speedMult;

const angleDiff = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

function turn(m: Monster, target: number, dt: number, rate = 10) {
  m.yaw += angleDiff(m.yaw, target) * Math.min(1, rate * dt);
}

function steer(m: Monster, dx: number, dz: number, speed: number, accel: number, dt: number) {
  m.vx = approach(m.vx, dx * speed, accel * dt);
  m.vz = approach(m.vz, dz * speed, accel * dt);
}

function brake(m: Monster, rate: number, dt: number) {
  m.vx = approach(m.vx, 0, rate * dt);
  m.vz = approach(m.vz, 0, rate * dt);
}

export function updateMonster(m: Monster, g: Game, dt: number) {
  const p = g.player;
  m.anim += dt;
  m.hitFlash = Math.max(0, m.hitFlash - dt);
  m.touchCd = Math.max(0, m.touchCd - dt);
  m.attackCd = Math.max(0, m.attackCd - dt);
  m.squash = approach(m.squash, 0, dt * 2.2);

  if (m.dead) {
    m.deathT -= dt;
    brake(m, 20, dt);
    integrate(m, dt);
    return;
  }

  const dx = p.x - m.x;
  const dz = p.z - m.z;
  const dist = Math.hypot(dx, dz) || 0.0001;
  const nx = dx / dist;
  const nz = dz / dist;
  const range = m.def.aggroRange * AGGRO * m.aggroMult;
  const targetable = !p.dead && !isSafe(p.x, p.z) && p.classId !== "aldeao";
  const wasAggro = m.aggro;
  m.aggro = targetable && (dist < range || (m.aggro && dist < range * 1.6));
  if (m.aggro && !wasAggro && !m.def.boss) alertPack(m, g);

  if (m.hurtT > 0) {
    m.hurtT -= dt;
    brake(m, 25, dt);
    integrate(m, dt);
    return;
  }

  const v = { nx, nz, dist };
  switch (m.def.ai) {
    case "hopper":
      hopper(m, g, dt, v);
      break;
    case "slimeKing":
      slimeKing(m, g, dt, v);
      break;
    case "melee":
    case "heavy":
      melee(m, g, dt, v);
      break;
    case "knight":
      knight(m, g, dt, v);
      break;
    case "lunger":
      lunger(m, g, dt, v);
      break;
    case "dragon":
      dragon(m, g, dt, v);
      break;
  }
  integrate(m, dt);
}

interface Vec {
  nx: number;
  nz: number;
  dist: number;
}

function integrate(m: Monster, dt: number) {
  const ox = m.x;
  const oz = m.z;
  let nx = m.x + m.vx * dt;
  let nz = m.z + m.vz * dt;
  const flying = m.def.flying && !m.dead;

  collide(nx, nz, m.radius * 0.8, tmp);
  nx = tmp.x;
  nz = tmp.z;

  const d2 = nx * nx + nz * nz;
  const lim = SAFE_R + m.radius;
  if (!m.minion && d2 < lim * lim) {
    const d = Math.sqrt(d2) || 1;
    nx = (nx / d) * lim;
    nz = (nz / d) * lim;
  }

  let ground = heightAt(nx, nz);
  if (!flying && ground < -0.7 && heightAt(ox, oz) >= -0.7) {
    nx = ox;
    nz = oz;
    m.vx = 0;
    m.vz = 0;
    ground = heightAt(nx, nz);
  } else if (!flying && m.onGround && ground - m.y > 0.75) {
    nx = ox;
    nz = oz;
    m.vx *= 0.3;
    m.vz *= 0.3;
    ground = heightAt(nx, nz);
  }
  m.x = nx;
  m.z = nz;

  if (flying) {
    m.y += m.vy * dt;
    if (m.y < ground + 1.2) m.y = ground + 1.2;
    m.onGround = false;
  } else {
    m.vy -= GRAVITY * dt;
    m.y += m.vy * dt;
    if (m.y <= ground) {
      if (!m.onGround && m.vy < -6) m.squash = Math.min(0.45, -m.vy / 45);
      m.y = ground;
      m.vy = 0;
      m.onGround = true;
    } else if (m.y - ground > 0.15) m.onGround = false;
  }
}

const cd = (m: Monster) => m.def.attackCooldown * m.cooldownMult;

/** Idle neighbours join a fight one of them just noticed, so packs attack together. */
function alertPack(m: Monster, g: Game) {
  for (const o of g.monsters) {
    if (o === m || o.dead || o.aggro || o.def.boss) continue;
    if (Math.hypot(o.x - m.x, o.z - m.z) < PACK_ALERT_RADIUS) o.aggro = true;
  }
}

function touching(m: Monster, g: Game, pad = 0.4) {
  const p = g.player;
  const d = Math.hypot(p.x - m.x, p.z - m.z);
  if (d > m.radius + p.radius + pad) return false;
  return p.y < m.y + m.height && p.y + p.height > m.y;
}

function contactDamage(m: Monster, g: Game, mult = 1) {
  if (m.touchCd > 0) return;
  if (touching(m, g)) {
    if (g.damagePlayer(m.damage * mult, m.x, m.z, { slow: m.def.slows })) m.touchCd = cd(m);
  }
}

function wanderHeading(m: Monster) {
  const ox = m.homeX - m.x;
  const oz = m.homeZ - m.z;
  if (Math.hypot(ox, oz) > 18) return Math.atan2(ox, oz) + rand(-0.5, 0.5);
  return rand(0, Math.PI * 2);
}

function hopper(m: Monster, g: Game, dt: number, v: Vec) {
  if (m.onGround) {
    brake(m, 22, dt);
    m.stateT -= dt;
    if (m.stateT <= 0) {
      m.yaw = m.aggro ? Math.atan2(v.nx, v.nz) : wanderHeading(m);
      m.vy = rand(5.2, 7);
      const s = monsterSpeed(m) * (m.aggro ? 1.8 : 0.75);
      m.vx = Math.sin(m.yaw) * s;
      m.vz = Math.cos(m.yaw) * s;
      m.squash = -0.3;
      m.stateT = m.aggro ? rand(0.5, 0.95) : rand(1.0, 2.2);
    }
  }
  if (m.aggro) contactDamage(m, g);
}

function slimeKing(m: Monster, g: Game, dt: number, v: Vec) {
  const enraged = m.hp < m.maxHp * 0.5;
  if (m.onGround) {
    if (m.wasAirborne) {
      m.wasAirborne = false;
      g.shake(10);
      g.burst(m.x, m.y + 0.2, m.z, "#7fd4ff", 22, 9, "ring");
      g.burst(m.x, m.y + 0.3, m.z, "#8fdcff", 18, 9, "circle");
      if (g.player.onGround && v.dist < 7.5) g.damagePlayer(m.damage * 1.2, m.x, m.z, { slow: true });
      m.counter++;
      if (m.counter % 3 === 0) {
        const minions = g.monsters.filter((o) => o.minion && !o.dead).length;
        for (let i = 0; i < 2 && minions + i < 4; i++) {
          const s = createMonster("slime", m.x + (i ? 2 : -2), m.z, 3, 0.8);
          s.minion = true;
          s.vy = 7;
          s.vx = (i ? 1 : -1) * 5;
          s.homeX = m.x;
          s.homeZ = m.z;
          g.monsters.push(s);
        }
      }
    }
    brake(m, 28, dt);
    m.stateT -= dt;
    if (m.stateT <= 0 && m.aggro) {
      m.yaw = Math.atan2(v.nx, v.nz);
      m.vy = enraged ? 13 : 11.5;
      const s = Math.min(v.dist * 1.1, monsterSpeed(m) * (enraged ? 2.6 : 2));
      m.vx = v.nx * s;
      m.vz = v.nz * s;
      m.squash = -0.35;
      m.stateT = enraged ? 0.75 : 1.2;
    }
  } else m.wasAirborne = true;
  if (m.aggro) contactDamage(m, g, 0.8);
}

function melee(m: Monster, g: Game, dt: number, v: Vec) {
  const heavy = m.def.ai === "heavy";
  const p = g.player;
  if (m.state === "windup") {
    brake(m, 40, dt);
    m.stateT -= dt;
    turn(m, Math.atan2(v.nx, v.nz), dt, 6);
    if (m.stateT <= 0) {
      m.state = "strike";
      m.stateT = 0.18;
      const reach = m.def.attackRange * RNG + (heavy ? 1.6 : 0.8) + p.radius;
      const fx = Math.sin(m.yaw);
      const fz = Math.cos(m.yaw);
      const inFront = fx * v.nx + fz * v.nz > 0.2 || v.dist < 1;
      const dy = p.y - m.y;
      if (heavy) {
        g.shake(8);
        g.burst(m.x + fx * 2.2, m.y + 0.2, m.z + fz * 2.2, "#a89a88", 16, 6, "circle");
        g.burst(m.x + fx * 2.2, m.y + 0.1, m.z + fz * 2.2, "#ffffff", 1, 0, "ring");
        if (v.dist < reach && dy < 1.2) g.damagePlayer(m.damage, m.x, m.z);
      } else if (inFront && v.dist < reach && dy < 2.4) {
        g.damagePlayer(m.damage, m.x, m.z);
      }
    }
    return;
  }
  if (m.state === "strike") {
    m.stateT -= dt;
    if (m.stateT <= 0) {
      m.state = "recover";
      m.stateT = heavy ? 0.6 : 0.35;
      m.attackCd = cd(m);
    }
    return;
  }
  if (m.state === "recover") {
    brake(m, 30, dt);
    m.stateT -= dt;
    if (m.stateT <= 0) m.state = "chase";
    return;
  }
  if (m.aggro) {
    turn(m, Math.atan2(v.nx, v.nz), dt, 9);
    const reach = m.def.attackRange * RNG;
    if (v.dist > reach * 0.8 + p.radius) steer(m, v.nx, v.nz, monsterSpeed(m), 28, dt);
    else {
      brake(m, 36, dt);
      if (m.attackCd <= 0) {
        m.state = "windup";
        m.stateT = heavy ? 0.8 : 0.42;
      }
    }
  } else wander(m, dt);
}

function knight(m: Monster, g: Game, dt: number, v: Vec) {
  m.counter += dt;
  if (m.state === "charge") {
    m.stateT -= dt;
    if (m.stateT > 0.7) {
      brake(m, 60, dt);
      turn(m, Math.atan2(v.nx, v.nz), dt, 8);
      m.dirX = Math.sin(m.yaw);
      m.dirZ = Math.cos(m.yaw);
    } else {
      m.vx = m.dirX * 21;
      m.vz = m.dirZ * 21;
      contactDamage(m, g, 1.3);
      if (Math.random() < 0.6) g.burst(m.x - m.dirX * 0.9, m.y + 1.2, m.z - m.dirZ * 0.9, "#9b5cff", 1, 2, "spark");
    }
    if (m.stateT <= 0) {
      m.state = "recover";
      m.stateT = 0.7;
      m.counter = 0;
    }
    return;
  }
  if (m.aggro && m.counter > (m.hp < m.maxHp * 0.5 ? 3.2 : 5) && m.state === "chase" && v.dist > 5) {
    m.state = "charge";
    m.stateT = 1.4;
    return;
  }
  melee(m, g, dt, v);
  if (m.state === "idle" && m.aggro) m.state = "chase";
}

function lunger(m: Monster, g: Game, dt: number, v: Vec) {
  if (m.state === "crouch") {
    brake(m, 45, dt);
    m.stateT -= dt;
    turn(m, Math.atan2(v.nx, v.nz), dt, 12);
    if (m.stateT <= 0) {
      m.state = "lunge";
      m.vx = Math.sin(m.yaw) * 14;
      m.vz = Math.cos(m.yaw) * 14;
      m.vy = 6.5;
      m.onGround = false;
      m.stateT = 0.2;
    }
    return;
  }
  if (m.state === "lunge") {
    m.stateT -= dt;
    contactDamage(m, g);
    if (m.onGround && m.stateT <= 0) {
      m.state = "chase";
      m.attackCd = cd(m);
    }
    return;
  }
  if (m.aggro) {
    turn(m, Math.atan2(v.nx, v.nz), dt, 10);
    const range = m.def.attackRange * RNG;
    if (m.attackCd <= 0 && v.dist < range && v.dist > 2) {
      m.state = "crouch";
      m.stateT = 0.45;
    } else if (m.attackCd > 0 && v.dist < 5) {
      steer(m, -v.nx, -v.nz, monsterSpeed(m) * 0.6, 28, dt);
    } else steer(m, v.nx, v.nz, monsterSpeed(m), 32, dt);
    contactDamage(m, g, 0.5);
  } else wander(m, dt);
}

const FIRE = ["#ff4d1a", "#ff7a2f", "#ffb347", "#ffe14d"];
/** Seconds of the breath state spent rearing up before fire comes out. */
const BREATH_WINDUP = 0.55;
const BREATH_TIME = 1.9;
/** After a dive the dragon lands briefly: the window where melee classes can hit it. */
const LAND_TIME = 1.8;

function dragon(m: Monster, g: Game, dt: number, v: Vec) {
  const p = g.player;
  const ground = heightAt(m.x, m.z);
  const sp = monsterSpeed(m);
  if (m.state === "dive") {
    m.stateT -= dt;
    m.vy = (Math.max(ground, p.y) + 1.2 - m.y) * 4;
    m.vx = m.dirX * 15;
    m.vz = m.dirZ * 15;
    contactDamage(m, g, 1.2);
    if (m.stateT <= 0) {
      m.state = "land";
      m.stateT = LAND_TIME;
      g.shake(7);
      g.burst(m.x, ground + 0.1, m.z, "#e8f0f8", 16, 6, "circle");
      g.burst(m.x, ground + 0.1, m.z, "#ffffff", 1, 0, "ring");
    }
    return;
  }
  if (m.state === "land") {
    m.stateT -= dt;
    brake(m, 22, dt);
    m.vy = (ground + 1.2 - m.y) * 5;
    turn(m, Math.atan2(v.nx, v.nz), dt, 3);
    if (m.stateT <= 0) {
      m.state = "chase";
      m.attackCd = cd(m) * 0.6;
    }
    return;
  }
  if (m.state === "breath") {
    breath(m, g, dt, v, ground);
    return;
  }

  if (!m.aggro) {
    // Soar in wide circles around the spawn point until the player comes close.
    const a = m.anim * 0.25 + m.homeX;
    const tx = m.homeX + Math.sin(a) * 22;
    const tz = m.homeZ + Math.cos(a) * 22;
    const dx = tx - m.x;
    const dz = tz - m.z;
    m.vx = approach(m.vx, clamp(dx * 0.8, -sp * 0.6, sp * 0.6), 8 * dt);
    m.vz = approach(m.vz, clamp(dz * 0.8, -sp * 0.6, sp * 0.6), 8 * dt);
    m.vy = (ground + 13 + Math.sin(m.anim) * 1.5 - m.y) * 1.5;
    if (Math.hypot(m.vx, m.vz) > 0.5) turn(m, Math.atan2(m.vx, m.vz), dt, 2);
    return;
  }

  const hoverY = Math.max(ground, p.y) + 7 + Math.sin(m.anim * 1.6) * 1;
  const side = m.counter % 2 === 0 ? -1 : 1;
  const ang = Math.atan2(m.x - p.x, m.z - p.z) + side * 0.15;
  const tx = p.x + Math.sin(ang) * 10;
  const tz = p.z + Math.cos(ang) * 10;
  m.vx = approach(m.vx, clamp((tx - m.x) * 1.6, -sp, sp), 18 * dt);
  m.vz = approach(m.vz, clamp((tz - m.z) * 1.6, -sp, sp), 18 * dt);
  m.vy = (hoverY - m.y) * 3;
  turn(m, Math.atan2(v.nx, v.nz), dt, 4);
  if (m.attackCd > 0) return;
  m.counter++;
  if (m.counter % 3 === 0) {
    m.state = "dive";
    m.stateT = 0.95;
    m.dirX = v.nx;
    m.dirZ = v.nz;
    return;
  }
  if (m.counter % 3 === 1) {
    m.state = "breath";
    m.stateT = BREATH_TIME;
    m.touchCd = 0;
    return;
  }
  const fx = Math.sin(m.yaw);
  const fz = Math.cos(m.yaw);
  const mx = m.x + fx * 3.6;
  const mz = m.z + fz * 3.6;
  const my = m.y + 1.4;
  for (let i = 0; i < 3; i++) {
    const tpx = p.x + (i - 1) * 3.2 * fz;
    const tpz = p.z - (i - 1) * 3.2 * fx;
    const T = 0.85 + i * 0.1;
    const gr = 14;
    g.spawnEnemyProjectile({
      x: mx,
      y: my,
      z: mz,
      vx: (tpx - mx) / T,
      vy: (p.y + 0.6 - my) / T + 0.5 * gr * T,
      vz: (tpz - mz) / T,
      gravity: gr,
      damage: m.damage * 0.7,
      radius: 0.55,
      color: "#ff7a2f",
    });
  }
  g.burst(mx, my, mz, "#ffb347", 10, 6, "spark");
  m.attackCd = cd(m) * (m.hp < m.maxHp * 0.5 ? 0.7 : 1);
}

/** Fire breath: hovers low, rears up, then sweeps a cone of fire that slowly tracks the player (dodge sideways or roll). */
function breath(m: Monster, g: Game, dt: number, v: Vec, ground: number) {
  const p = g.player;
  m.stateT -= dt;
  brake(m, 10, dt);
  // Low enough that melee can reach the body from the side, at the risk of standing next to the flames.
  m.vy = (Math.max(ground, p.y) + 2 - m.y) * 3;
  const firing = m.stateT < BREATH_TIME - BREATH_WINDUP;
  turn(m, Math.atan2(v.nx, v.nz), dt, firing ? 1.4 : 6);
  const fx = Math.sin(m.yaw);
  const fz = Math.cos(m.yaw);
  const mx = m.x + fx * 2.6;
  const mz = m.z + fz * 2.6;
  const my = m.y + 1.9;
  if (!firing) {
    if (Math.random() < 0.5) g.burst(mx, my, mz, "#ffb347", 1, 1.5, "spark");
  } else {
    // Aim the cone at the ground slightly past the player so it sweeps the area they stand on.
    const reach = Math.min(BREATH_RANGE, Math.max(4, v.dist + 1));
    const ty = Math.max(heightAt(m.x + fx * reach, m.z + fz * reach), p.y) + 0.3;
    const len = Math.hypot(reach - 2.6, ty - my) || 1;
    const dh = (reach - 2.6) / len;
    const dy = (ty - my) / len;
    for (let i = 0; i < 5; i++) {
      const s = rand(9, 14);
      const jx = rand(-1, 1) * 2;
      const jz = rand(-1, 1) * 2;
      const life = rand(0.55, 0.85);
      g.particles.push({
        x: mx,
        y: my,
        z: mz,
        vx: fx * dh * s + jx,
        vy: dy * s + rand(-0.6, 0.8),
        vz: fz * dh * s + jz,
        life,
        max: life,
        color: FIRE[(Math.random() * FIRE.length) | 0],
        size: rand(0.22, 0.42),
        gravity: -2,
        shape: "circle",
      });
    }
    if (Math.random() < 0.15) g.burst(m.x + fx * reach, ty, m.z + fz * reach, "#ff7a2f", 4, 3, "spark");
    if (m.touchCd <= 0) {
      const px = p.x - m.x;
      const pz = p.z - m.z;
      const d = Math.hypot(px, pz);
      const cos = d > 0.01 ? (px * fx + pz * fz) / d : 1;
      if (d < BREATH_RANGE + 2.6 && cos > Math.cos(BREATH_HALF_ANGLE) && p.y < my + 1 && p.y > my - 6) {
        if (g.damagePlayer(m.damage * BREATH_DAMAGE, m.x, m.z)) m.touchCd = BREATH_TICK;
      }
    }
  }
  if (m.stateT <= 0) {
    m.state = "chase";
    m.attackCd = cd(m);
  }
}

function wander(m: Monster, dt: number) {
  m.stateT -= dt;
  if (m.stateT <= 0) {
    m.stateT = rand(1.4, 3.4);
    m.yaw = wanderHeading(m);
    m.state = Math.random() < 0.35 ? "idle" : "chase";
  }
  if (m.state === "idle") brake(m, 18, dt);
  else {
    const s = monsterSpeed(m) * 0.4;
    steer(m, Math.sin(m.yaw), Math.cos(m.yaw), s, 18, dt);
  }
}
