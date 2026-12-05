import { approach, clamp, rand, sign, uid, overlaps } from "../core/math";
import type { Game } from "../Game";
import { isSafe, SAFE_ZONE, WORLD_END } from "../world/biomes";
import { MONSTERS, monsterDamage, monsterHp } from "./monsterDefs";
import type { Monster } from "./types";

export const GRAVITY = 1800;

export function createMonster(kind: string, x: number, level: number, y = 0): Monster {
  const def = MONSTERS[kind];
  const hp = monsterHp(def, level);
  return {
    id: uid("m"),
    def,
    level,
    hp,
    maxHp: hp,
    damage: monsterDamage(def, level),
    x,
    y,
    vx: 0,
    vy: 0,
    w: def.w,
    h: def.h,
    facing: -1,
    onGround: y <= 0,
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
    counter: 0,
    wasAirborne: false,
  };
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
    m.vx *= 0.9;
    integrate(m, dt);
    return;
  }

  const dx = p.x - m.x;
  const dist = Math.abs(dx);
  const dir = sign(dx) as 1 | -1;
  const playerTargetable = !p.dead && !isSafe(p.x) && p.classId !== "aldeao";
  m.aggro = playerTargetable && (dist < m.def.aggroRange || (m.aggro && dist < m.def.aggroRange * 1.6));

  if (m.hurtT > 0) {
    m.hurtT -= dt;
    m.vx = approach(m.vx, 0, 900 * dt);
    integrate(m, dt);
    return;
  }

  switch (m.def.ai) {
    case "hopper":
      hopper(m, g, dt, dir);
      break;
    case "slimeKing":
      slimeKing(m, g, dt, dir, dist);
      break;
    case "melee":
    case "heavy":
      melee(m, g, dt, dir, dist);
      break;
    case "knight":
      knight(m, g, dt, dir, dist);
      break;
    case "lunger":
      lunger(m, g, dt, dir, dist);
      break;
    case "dragon":
      dragon(m, g, dt, dir);
      break;
  }

  integrate(m, dt);

  // Monsters never enter the village.
  if (isSafe(m.x)) {
    const edge = m.x - SAFE_ZONE.start < SAFE_ZONE.end - m.x ? SAFE_ZONE.start : SAFE_ZONE.end;
    m.x = edge + (edge === SAFE_ZONE.start ? -2 : 2);
    m.vx = 0;
  }
}

function integrate(m: Monster, dt: number) {
  if (!m.def.flying || m.dead) {
    m.vy -= GRAVITY * dt;
    m.y += m.vy * dt;
    if (m.y <= 0) {
      if (!m.onGround && m.vy < -200) m.squash = Math.min(0.45, -m.vy / 1600);
      m.y = 0;
      m.vy = 0;
      m.onGround = true;
    } else m.onGround = false;
  } else {
    m.y += m.vy * dt;
  }
  m.x = clamp(m.x + m.vx * dt, 20, WORLD_END - 20);
}

function contactDamage(m: Monster, g: Game, mult = 1) {
  if (m.touchCd > 0) return;
  if (overlaps(m, g.player)) {
    if (g.damagePlayer(m.damage * mult, m.x, { slow: m.def.slows })) m.touchCd = m.def.attackCooldown;
  }
}

function hopper(m: Monster, g: Game, dt: number, dir: 1 | -1) {
  if (m.onGround) {
    m.vx = approach(m.vx, 0, 700 * dt);
    m.stateT -= dt;
    if (m.stateT <= 0) {
      const d = m.aggro ? dir : (Math.random() < 0.5 ? -1 : 1) as 1 | -1;
      if (!m.aggro && Math.abs(m.x - m.homeX) > 250) m.facing = sign(m.homeX - m.x) as 1 | -1;
      else m.facing = d;
      m.vy = rand(380, 520);
      m.vx = m.facing * m.def.speed * (m.aggro ? 1.8 : 0.8);
      m.squash = -0.3;
      m.stateT = m.aggro ? rand(0.55, 1.0) : rand(1.0, 2.2);
    }
  }
  if (m.aggro) contactDamage(m, g);
}

function slimeKing(m: Monster, g: Game, dt: number, dir: 1 | -1, dist: number) {
  const enraged = m.hp < m.maxHp * 0.5;
  if (m.onGround) {
    if (m.wasAirborne) {
      m.wasAirborne = false;
      g.shake(10);
      g.burst(m.x, 6, "#7fd4ff", 22, 340, "ring");
      if (g.player.onGround && dist < 230) g.damagePlayer(m.damage * 1.2, m.x, { slow: true });
      m.counter++;
      if (m.counter % 3 === 0) {
        const minions = g.monsters.filter((o) => o.minion && !o.dead).length;
        for (let i = 0; i < 2 && minions + i < 4; i++) {
          const s = createMonster("slime", m.x + (i ? 60 : -60), 3, 30);
          s.minion = true;
          s.vy = 420;
          s.vx = (i ? 1 : -1) * 220;
          s.homeX = m.x;
          g.monsters.push(s);
        }
      }
    }
    m.vx = approach(m.vx, 0, 900 * dt);
    m.stateT -= dt;
    if (m.stateT <= 0 && m.aggro) {
      m.facing = dir;
      m.vy = enraged ? 760 : 680;
      m.vx = dir * Math.min(dist * 1.1, m.def.speed * (enraged ? 2.6 : 2));
      m.squash = -0.35;
      m.stateT = enraged ? 0.75 : 1.2;
    }
  } else m.wasAirborne = true;
  if (m.aggro) contactDamage(m, g, 0.8);
}

function melee(m: Monster, g: Game, dt: number, dir: 1 | -1, dist: number) {
  const heavy = m.def.ai === "heavy";
  if (m.state === "windup") {
    m.vx = approach(m.vx, 0, 1200 * dt);
    m.stateT -= dt;
    if (m.stateT <= 0) {
      m.state = "strike";
      m.stateT = 0.18;
      const p = g.player;
      const reach = m.def.attackRange + (heavy ? 50 : 22);
      const inFront = sign(p.x - m.x) === m.facing || Math.abs(p.x - m.x) < 30;
      if (heavy) {
        g.shake(8);
        g.burst(m.x + m.facing * 70, 4, "#a89a88", 16, 260, "circle");
        if (Math.abs(p.x - m.x) < reach && p.y < 60) g.damagePlayer(m.damage, m.x);
      } else if (inFront && Math.abs(p.x - m.x) < reach && p.y < 110) {
        g.damagePlayer(m.damage, m.x);
      }
    }
    return;
  }
  if (m.state === "strike") {
    m.stateT -= dt;
    if (m.stateT <= 0) {
      m.state = "recover";
      m.stateT = heavy ? 0.6 : 0.35;
      m.attackCd = m.def.attackCooldown;
    }
    return;
  }
  if (m.state === "recover") {
    m.vx = approach(m.vx, 0, 900 * dt);
    m.stateT -= dt;
    if (m.stateT <= 0) m.state = "chase";
    return;
  }
  if (m.aggro) {
    m.facing = dir;
    if (dist > m.def.attackRange * 0.75) m.vx = approach(m.vx, dir * m.def.speed, 900 * dt);
    else {
      m.vx = approach(m.vx, 0, 1200 * dt);
      if (m.attackCd <= 0) {
        m.state = "windup";
        m.stateT = heavy ? 0.8 : 0.42;
      }
    }
  } else wander(m, dt);
}

function knight(m: Monster, g: Game, dt: number, dir: 1 | -1, dist: number) {
  m.counter += dt;
  if (m.state === "charge") {
    m.stateT -= dt;
    if (m.stateT > 0.7) {
      m.vx = approach(m.vx, 0, 2000 * dt);
    } else {
      m.vx = m.facing * 760;
      contactDamage(m, g, 1.3);
      if (Math.random() < 0.6) g.burst(m.x - m.facing * 30, 60, "#9b5cff", 1, 60, "spark");
    }
    if (m.stateT <= 0) {
      m.state = "recover";
      m.stateT = 0.7;
      m.counter = 0;
    }
    return;
  }
  if (m.aggro && m.counter > (m.hp < m.maxHp * 0.5 ? 3.2 : 5) && m.state === "chase" && dist > 140) {
    m.state = "charge";
    m.facing = dir;
    m.stateT = 1.4;
    return;
  }
  melee(m, g, dt, dir, dist);
  if (m.state === "idle" && m.aggro) m.state = "chase";
}

function lunger(m: Monster, g: Game, dt: number, dir: 1 | -1, dist: number) {
  if (m.state === "crouch") {
    m.vx = approach(m.vx, 0, 1500 * dt);
    m.stateT -= dt;
    if (m.stateT <= 0) {
      m.state = "lunge";
      m.vx = m.facing * 640;
      m.vy = 300;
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
      m.attackCd = m.def.attackCooldown;
    }
    return;
  }
  if (m.aggro) {
    m.facing = dir;
    if (m.attackCd <= 0 && dist < m.def.attackRange && dist > 60) {
      m.state = "crouch";
      m.stateT = 0.45;
    } else if (m.attackCd > 0 && dist < 160) {
      m.vx = approach(m.vx, -dir * m.def.speed * 0.6, 900 * dt);
    } else m.vx = approach(m.vx, dir * m.def.speed, 1100 * dt);
    contactDamage(m, g, 0.5);
  } else wander(m, dt);
}

function dragon(m: Monster, g: Game, dt: number, dir: 1 | -1) {
  const p = g.player;
  if (m.state === "dive") {
    m.stateT -= dt;
    const t = m.stateT;
    const targetY = t > 0.9 ? 40 : 240;
    m.vy = (targetY - m.y) * 4;
    m.vx = m.facing * 520;
    contactDamage(m, g, 1.2);
    if (t <= 0) {
      m.state = "chase";
      m.attackCd = m.def.attackCooldown;
    }
    return;
  }
  const hoverY = 230 + Math.sin(m.anim * 1.6) * 30;
  const side = m.counter % 2 === 0 ? -1 : 1;
  const targetX = p.x + side * 280;
  m.vx = approach(m.vx, clamp((targetX - m.x) * 2, -m.def.speed, m.def.speed), 600 * dt);
  m.vy = (hoverY - m.y) * 3;
  m.facing = dir;
  if (m.aggro && m.attackCd <= 0) {
    m.counter++;
    if (m.counter % 3 === 0) {
      m.state = "dive";
      m.stateT = 1.8;
      return;
    }
    const mouthX = m.x + m.facing * 120;
    const mouthY = m.y + 70;
    for (let i = 0; i < 3; i++) {
      const tx = p.x + (i - 1) * 90;
      const time = 0.75 + i * 0.08;
      g.spawnEnemyProjectile({
        x: mouthX,
        y: mouthY,
        vx: (tx - mouthX) / time,
        vy: (0 - mouthY) / time + 0.5 * 500 * time,
        gravity: 500,
        damage: m.damage * 0.7,
        radius: 16,
        color: "#ff7a2f",
      });
    }
    g.burst(mouthX, mouthY, "#ffb347", 10, 200, "spark");
    m.attackCd = m.def.attackCooldown * (m.hp < m.maxHp * 0.5 ? 0.7 : 1);
  }
}

function wander(m: Monster, dt: number) {
  m.stateT -= dt;
  if (m.stateT <= 0) {
    m.stateT = rand(1.2, 3);
    const off = m.x - m.homeX;
    m.facing = Math.abs(off) > 200 ? (sign(-off) as 1 | -1) : Math.random() < 0.5 ? -1 : 1;
    m.state = Math.random() < 0.35 ? "idle" : "chase";
  }
  const target = m.state === "idle" ? 0 : m.facing * m.def.speed * 0.35;
  m.vx = approach(m.vx, target, 600 * dt);
}
