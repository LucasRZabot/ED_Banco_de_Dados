import type { Appearance } from "../classes/types";
import { clamp, shade } from "../core/math";
import { drawHumanoid, roundRect, type Pose } from "./humanoid";

/** Minimal monster state the 2D portrait painter needs (used for UI previews). */
export interface MonsterLike {
  def: { kind: string };
  w: number;
  h: number;
  facing: 1 | -1;
  anim: number;
  squash: number;
  hitFlash: number;
  dead: boolean;
  deathT: number;
  state: string;
  stateT: number;
  vx: number;
  onGround: boolean;
}

export const MONSTER_LOOKS: Record<string, Appearance> = {
  goblin: {
    skin: "#7cc04f",
    ears: "goblin",
    tunic: "#7a5a36",
    tunicShade: "#5e4429",
    pants: "#4d3b28",
    boots: "#2e241a",
    belt: "#3a2a1a",
    weapon: "club",
    weaponColor: "#8a5a32",
    scale: 0.78,
  },
  bandido: {
    skin: "#d79a6c",
    hood: "#5a3b2a",
    mask: "#7a2323",
    tunic: "#5a4632",
    tunicShade: "#463625",
    pants: "#3a3028",
    boots: "#221c18",
    belt: "#2a1d14",
    weapon: "sword",
    weaponColor: "#b9c0c8",
    weaponModel: "saber",
  },
  esqueleto: {
    skin: "#efe9dc",
    skeleton: true,
    glowEyes: "#7fe0ff",
    tunic: "#000000",
    tunicShade: "#000000",
    pants: "#e8e2d4",
    boots: "#e8e2d4",
    weapon: "sword",
    weaponColor: "#a8a08c",
    weaponModel: "katana",
  },
  cavaleiro: {
    skin: "#d79a6c",
    helmet: "#4b4466",
    glowEyes: "#d68cff",
    tunic: "#3b3550",
    tunicShade: "#2a2540",
    armor: "#5a5378",
    cape: "#5b2a86",
    pants: "#2b2638",
    boots: "#1c1926",
    belt: "#8a6cff",
    weapon: "sword",
    weaponColor: "#cdb8ff",
    shield: { color: "#3b3550", rim: "#9b7bff" },
    scale: 1.35,
  },
};

function monsterPose(m: MonsterLike, t: number): Pose {
  let attack = -1;
  if (m.state === "windup") attack = 0.3 * clamp(1 - m.stateT / 0.42, 0, 1);
  else if (m.state === "strike") attack = 0.62;
  else if (m.state === "recover") attack = 0.95;
  else if (m.state === "charge") attack = m.stateT > 0.7 ? 0.3 : 0.6;
  const moving = Math.abs(m.vx) > 15;
  return {
    t,
    walk: m.anim * (Math.abs(m.vx) / 26),
    speed: moving ? clamp(Math.abs(m.vx) / 120, 0.4, 1) : 0,
    airborne: !m.onGround,
    attack,
    combo: 0,
    roll: -1,
    expression: m.hitFlash > 0 ? "surprised" : "angry",
    flash: m.hitFlash > 0 ? 1 : 0,
    seed: m.anim,
  };
}

export function drawMonster(ctx: CanvasRenderingContext2D, m: MonsterLike, t: number) {
  ctx.save();
  if (m.dead) {
    const k = clamp(m.deathT / 0.5, 0, 1);
    ctx.globalAlpha = k;
    ctx.scale(1 + (1 - k) * 0.3, k);
  }
  const look = MONSTER_LOOKS[m.def.kind];
  if (look) {
    ctx.scale(m.facing, 1);
    if (m.def.kind === "cavaleiro") drawAura(ctx, t, "#9b5cff", 70, 120);
    drawHumanoid(ctx, look, monsterPose(m, t));
  } else {
    switch (m.def.kind) {
      case "slime":
        drawSlime(ctx, m.w, m.h, t + m.anim, m.squash, m.hitFlash > 0, m.facing, false);
        break;
      case "reiSlime":
        drawSlime(ctx, m.w, m.h, t + m.anim, m.squash, m.hitFlash > 0, m.facing, true);
        break;
      case "lobo":
        ctx.scale(m.facing, 1);
        drawWolf(ctx, m, t);
        break;
      case "golem":
        ctx.scale(m.facing, 1);
        drawGolem(ctx, m, t);
        break;
      case "dragao":
      case "dragaoNevado":
      case "dragaoRubro":
        ctx.scale(m.facing, 1);
        drawDragon(ctx, m, t);
        break;
    }
  }
  ctx.restore();
}

function drawAura(ctx: CanvasRenderingContext2D, t: number, color: string, w: number, h: number) {
  const g = ctx.createRadialGradient(0, -h * 0.7, 10, 0, -h * 0.7, w * 1.6);
  g.addColorStop(0, `${color}55`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.7, w * 1.4 + Math.sin(t * 4) * 6, h * 1.1, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Translucent blue slime, the reference monster. Origin at bottom center. */
export function drawSlime(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  squash: number,
  flash: boolean,
  facing: number,
  king: boolean,
) {
  const wob = Math.sin(t * 5) * 0.035;
  const sx = 1 + squash * 0.55 + wob;
  const sy = 1 - squash * 0.6 - wob;
  const W = (w / 2) * sx;
  const H = h * sy;

  // ground glow like the reference
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, W * 1.3);
  glow.addColorStop(0, "rgba(120,255,230,0.45)");
  glow.addColorStop(1, "rgba(120,255,230,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(0, 0, W * 1.3, 9 * sx, 0, 0, Math.PI * 2);
  ctx.fill();

  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-W, 0);
    ctx.bezierCurveTo(-W * 1.05, -H * 0.55, -W * 0.55, -H, 0, -H);
    ctx.bezierCurveTo(W * 0.55, -H, W * 1.05, -H * 0.55, W, 0);
    ctx.quadraticCurveTo(0, H * 0.08, -W, 0);
    ctx.closePath();
  };
  const g = ctx.createLinearGradient(0, -H, 0, 0);
  g.addColorStop(0, flash ? "rgba(255,255,255,0.95)" : "rgba(150,226,255,0.82)");
  g.addColorStop(0.6, flash ? "rgba(220,245,255,0.9)" : "rgba(70,170,240,0.78)");
  g.addColorStop(1, flash ? "rgba(200,240,255,0.9)" : "rgba(30,120,220,0.88)");
  ctx.fillStyle = g;
  body();
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // inner core & bubbles
  ctx.save();
  body();
  ctx.clip();
  ctx.fillStyle = "rgba(20,110,200,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, -H * 0.12, W * 0.75, H * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  for (let i = 0; i < 4; i++) {
    const bx = Math.sin(i * 2.3) * W * 0.6;
    const by = -(((t * 0.35 + i * 0.27) % 1) * H * 0.85);
    ctx.beginPath();
    ctx.arc(bx, by, 2 + (i % 2) * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // highlight
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-W * 0.42, -H * 0.72, W * 0.16, H * 0.08, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-W * 0.2, -H * 0.86, Math.max(1.5, W * 0.04), 0, Math.PI * 2);
  ctx.fill();

  // face
  const fx = facing * W * 0.12;
  const ey = -H * 0.48;
  const er = Math.max(2.5, W * 0.075);
  ctx.fillStyle = "#14243a";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(fx + s * W * 0.22, ey, er, er * 1.35, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(fx + s * W * 0.22 + er * 0.35, ey - er * 0.5, er * 0.38, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#14243a";
  ctx.lineWidth = Math.max(1.4, W * 0.03);
  ctx.beginPath();
  ctx.arc(fx, ey + er * 1.6, er * 0.9, 0.2, Math.PI - 0.2);
  ctx.stroke();
  if (king) {
    ctx.beginPath();
    for (const s of [-1, 1]) {
      ctx.moveTo(fx + s * W * 0.34, ey - er * 2.6);
      ctx.lineTo(fx + s * W * 0.1, ey - er * 1.7);
    }
    ctx.lineWidth = 4;
    ctx.stroke();
    // crown
    const cy = -H * 0.97;
    const cw = W * 0.5;
    const cg = ctx.createLinearGradient(0, cy - 40, 0, cy);
    cg.addColorStop(0, "#fff1a8");
    cg.addColorStop(1, "#e0a520");
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(-cw, cy);
    ctx.lineTo(-cw, cy - 22);
    ctx.lineTo(-cw * 0.5, cy - 10);
    ctx.lineTo(0, cy - 34);
    ctx.lineTo(cw * 0.5, cy - 10);
    ctx.lineTo(cw, cy - 22);
    ctx.lineTo(cw, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ff4d6d";
    ctx.beginPath();
    ctx.arc(0, cy - 9, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWolf(ctx: CanvasRenderingContext2D, m: MonsterLike, t: number) {
  const run = Math.abs(m.vx) > 20 ? m.anim * (Math.abs(m.vx) / 30) : 0;
  const crouch = m.state === "crouch" ? 8 : 0;
  const body = m.hitFlash > 0 ? "#bdb3e6" : "#3b3452";
  const dark = shade(body, -0.25);
  const legs = [-30, -18, 22, 32];
  legs.forEach((lx, i) => {
    const a = Math.sin(run + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * 0.6;
    ctx.strokeStyle = i % 2 ? dark : body;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(lx, -30 + crouch);
    ctx.lineTo(lx + Math.sin(a) * 26, -2);
    ctx.stroke();
  });
  // tail
  ctx.strokeStyle = body;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-40, -38 + crouch);
  ctx.quadraticCurveTo(-62, -44 + Math.sin(t * 8) * 6, -66, -28);
  ctx.stroke();
  // body
  const g = ctx.createLinearGradient(0, -56, 0, -20);
  g.addColorStop(0, shade(body, 0.15));
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -36 + crouch, 44, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  // head
  ctx.save();
  ctx.translate(44, -48 + crouch * 1.4);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -4);
  ctx.lineTo(30, 4);
  ctx.lineTo(10, 10);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-8, -8);
  ctx.lineTo(-4, -24);
  ctx.lineTo(4, -10);
  ctx.fill();
  ctx.fillStyle = "#ff4f8b";
  ctx.shadowColor = "#ff4f8b";
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.ellipse(6, -3, 3, 2, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
  // shadow mist
  ctx.fillStyle = "rgba(120,80,200,0.18)";
  ctx.beginPath();
  ctx.ellipse(-10, -30, 52, 22, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGolem(ctx: CanvasRenderingContext2D, m: MonsterLike, t: number) {
  const stone = m.hitFlash > 0 ? "#e6e2da" : "#8d8a83";
  const dark = shade(stone, -0.25);
  const walk = Math.abs(m.vx) > 10 ? Math.sin(m.anim * 4) : 0;
  const raise = m.state === "windup" ? 1 : m.state === "strike" ? -0.4 : 0;
  ctx.fillStyle = dark;
  roundRect(ctx, -34, -46 + walk * 3, 26, 46 - walk * 3, 8);
  ctx.fill();
  roundRect(ctx, 8, -46 - walk * 3, 26, 46 + walk * 3, 8);
  ctx.fill();
  const g = ctx.createLinearGradient(-50, -130, 50, -40);
  g.addColorStop(0, shade(stone, 0.15));
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  roundRect(ctx, -48, -122, 96, 82, 20);
  ctx.fill();
  ctx.fillStyle = "#6fae4f";
  ctx.beginPath();
  ctx.ellipse(-20, -120, 24, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = stone;
  roundRect(ctx, -18, -150, 40, 32, 10);
  ctx.fill();
  const runeGlow = 0.6 + Math.sin(t * 3) * 0.3;
  ctx.fillStyle = `rgba(255,170,60,${runeGlow})`;
  ctx.shadowColor = "#ffa53c";
  ctx.shadowBlur = 12;
  ctx.fillRect(2, -139, 6, 5);
  ctx.fillRect(13, -139, 6, 5);
  ctx.beginPath();
  ctx.moveTo(0, -90);
  ctx.lineTo(10, -76);
  ctx.lineTo(0, -62);
  ctx.lineTo(-10, -76);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  // arms
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * 46, -110);
    ctx.rotate(s === 1 ? -raise * 2.2 - walk * 0.2 : -raise * 1.6 + walk * 0.2);
    ctx.fillStyle = s === 1 ? stone : dark;
    roundRect(ctx, -14, 0, 28, 70, 12);
    ctx.fill();
    ctx.restore();
  }
}

function drawDragon(ctx: CanvasRenderingContext2D, m: MonsterLike, t: number) {
  const red = m.hitFlash > 0 ? "#ffd0c8" : "#c0392b";
  const belly = "#f5b041";
  const flap = Math.sin(t * (m.state === "dive" ? 14 : 7));
  ctx.translate(0, -70);
  // back wing
  ctx.fillStyle = shade(red, -0.3);
  wing(ctx, -10, -20, flap * 0.9 + 0.3, 0.85);
  // tail
  ctx.strokeStyle = red;
  ctx.lineWidth = 18;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-60, 10);
  ctx.quadraticCurveTo(-130, 20 + Math.sin(t * 3) * 14, -170, -10 + Math.sin(t * 3 + 1) * 18);
  ctx.stroke();
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.moveTo(-170, -10 + Math.sin(t * 3 + 1) * 18);
  ctx.lineTo(-195, -24 + Math.sin(t * 3 + 1) * 18);
  ctx.lineTo(-186, 4 + Math.sin(t * 3 + 1) * 18);
  ctx.fill();
  // body
  const g = ctx.createLinearGradient(0, -40, 0, 40);
  g.addColorStop(0, shade(red, 0.15));
  g.addColorStop(1, shade(red, -0.25));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 80, 38, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = belly;
  ctx.beginPath();
  ctx.ellipse(10, 18, 58, 16, -0.05, 0, Math.PI);
  ctx.fill();
  // legs
  ctx.strokeStyle = shade(red, -0.2);
  ctx.lineWidth = 14;
  for (const lx of [-35, 35]) {
    ctx.beginPath();
    ctx.moveTo(lx, 20);
    ctx.lineTo(lx + 8, 52);
    ctx.stroke();
  }
  // neck & head
  ctx.strokeStyle = red;
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(55, -10);
  ctx.quadraticCurveTo(100, -40, 112, -62);
  ctx.stroke();
  ctx.save();
  ctx.translate(122, -70);
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.ellipse(0, 0, 30, 20, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(10, -6);
  ctx.lineTo(48, 6);
  ctx.lineTo(16, 16);
  ctx.fill();
  ctx.fillStyle = "#f3e7c9";
  for (const hx of [-14, -2]) {
    ctx.beginPath();
    ctx.moveTo(hx, -14);
    ctx.lineTo(hx - 16, -40);
    ctx.lineTo(hx + 6, -16);
    ctx.fill();
  }
  ctx.fillStyle = "#ffe14d";
  ctx.shadowColor = "#ffb000";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(10, -6, 5, 3, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
  // front wing
  ctx.fillStyle = shade(red, -0.05);
  wing(ctx, 0, -24, flap, 1);
}

function wing(ctx: CanvasRenderingContext2D, x: number, y: number, flap: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.rotate(-0.2 - flap * 0.6);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-40, -120);
  ctx.quadraticCurveTo(-60, -60, -110, -40);
  ctx.quadraticCurveTo(-70, -30, -80, 0);
  ctx.quadraticCurveTo(-40, -10, 0, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-40, -120);
  ctx.moveTo(-6, -4);
  ctx.lineTo(-108, -40);
  ctx.moveTo(-4, -2);
  ctx.lineTo(-78, -2);
  ctx.stroke();
  ctx.restore();
}
