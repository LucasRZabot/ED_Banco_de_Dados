import type { Appearance, WeaponType } from "../classes/types";
import { clamp, lerp, shade } from "../core/math";
import type { Expression } from "../entities/player";

export interface Pose {
  t: number;
  walk: number;
  /** 0..1 how much the walk cycle applies. */
  speed: number;
  airborne: boolean;
  /** -1 when idle, otherwise attack progress 0..1. */
  attack: number;
  combo: number;
  /** -1 when not rolling, otherwise roll progress 0..1. */
  roll: number;
  expression: Expression;
  flash: number;
  /** Seed for blinking so crowds don't blink in sync. */
  seed?: number;
}

export const idlePose = (t: number, expression: Expression = "neutral"): Pose => ({
  t,
  walk: 0,
  speed: 0,
  airborne: false,
  attack: -1,
  combo: 0,
  roll: -1,
  expression,
  flash: 0,
});

const OUTLINE = "rgba(30,24,30,0.18)";
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface Arm {
  upper: number;
  bend: number;
}

/** Arm angles are measured from straight down, positive towards the facing direction. */
function armPose(weapon: WeaponType, pose: Pose, front: boolean, swing: number): Arm {
  const k = pose.attack;
  if (pose.roll >= 0) return { upper: front ? 1.2 : 0.9, bend: 1.4 };
  if (pose.airborne && k < 0) return { upper: front ? 2.2 : -0.6, bend: 0.5 };
  if (k < 0) {
    if (weapon === "bow" && front) return { upper: 0.25 + swing * 0.5, bend: 0.25 };
    if (weapon === "staff" && front) return { upper: 0.35 + swing * 0.4, bend: 0.9 };
    if (weapon === "sword" && front) return { upper: 0.25 + swing * 0.5, bend: 1.0 };
    if (weapon === "club" || weapon === "axe") return { upper: (front ? 0.2 : 0.1) + swing, bend: 0.9 };
    return { upper: swing, bend: 0.35 + Math.abs(swing) * 0.3 };
  }
  switch (weapon) {
    case "sword":
    case "club":
    case "axe": {
      if (!front) return { upper: 0.6 + k * 0.4, bend: 1.2 };
      const alt = pose.combo % 2 === 1;
      if (k < 0.35) {
        const u = easeOut(k / 0.35);
        return alt ? { upper: lerp(0.3, -0.2, u), bend: lerp(1, 0.3, u) } : { upper: lerp(0.3, 3.5, u), bend: lerp(1, 0.2, u) };
      }
      const u = easeOut((k - 0.35) / 0.65);
      return alt ? { upper: lerp(-0.2, 2.6, u), bend: 0.15 } : { upper: lerp(3.5, 0.55, u), bend: lerp(0.2, 0.1, u) };
    }
    case "daggers": {
      const mine = (pose.combo % 2 === 0) === front;
      const thrust = mine ? Math.sin(clamp(k, 0, 1) * Math.PI) : 0;
      return { upper: lerp(0.7, 1.65, thrust), bend: lerp(1.3, 0.05, thrust) };
    }
    case "staff": {
      const thrust = Math.sin(clamp(k, 0, 1) * Math.PI);
      return front ? { upper: lerp(0.6, 1.75, thrust), bend: lerp(0.8, 0.1, thrust) } : { upper: 0.4, bend: 0.8 };
    }
    case "bow": {
      const draw = k < 0.55 ? easeOut(k / 0.55) : 1 - (k - 0.55) / 0.45;
      return front ? { upper: 1.57, bend: 0 } : { upper: 1.57, bend: lerp(0.2, 2.6, draw) };
    }
    default: {
      const thrust = Math.sin(clamp(k, 0, 1) * Math.PI);
      const mine = (pose.combo % 2 === 0) === front;
      return { upper: lerp(0.4, mine ? 1.6 : 0.6, thrust), bend: lerp(1.6, 0.1, mine ? thrust : 0) };
    }
  }
}

function limb(ctx: CanvasRenderingContext2D, x: number, y: number, a1: number, l1: number, a2: number, l2: number, width: number, color: string) {
  const kx = x + Math.sin(a1) * l1;
  const ky = y + Math.cos(a1) * l1;
  const ex = kx + Math.sin(a1 + a2) * l2;
  const ey = ky + Math.cos(a1 + a2) * l2;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(kx, ky);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  return { kx, ky, ex, ey, angle: a1 + a2 };
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawWeapon(ctx: CanvasRenderingContext2D, type: WeaponType, color: string, glow = 0) {
  // Local space: +y points along the weapon away from the grip.
  ctx.lineCap = "round";
  switch (type) {
    case "sword": {
      ctx.fillStyle = "#6b4a2b";
      roundRect(ctx, -2.5, -12, 5, 12, 2);
      ctx.fill();
      ctx.fillStyle = "#d9b44a";
      roundRect(ctx, -9, -1, 18, 4, 2);
      ctx.fill();
      const grad = ctx.createLinearGradient(-4, 0, 4, 0);
      grad.addColorStop(0, shade(color, 0.3));
      grad.addColorStop(1, shade(color, -0.25));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-4, 3);
      ctx.lineTo(4, 3);
      ctx.lineTo(3.5, 56);
      ctx.lineTo(0, 64);
      ctx.lineTo(-3.5, 56);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(0, 56);
      ctx.stroke();
      break;
    }
    case "daggers": {
      ctx.fillStyle = "#3b2a1e";
      roundRect(ctx, -2, -8, 4, 8, 1.5);
      ctx.fill();
      ctx.fillStyle = "#9aa3ad";
      roundRect(ctx, -5, -1, 10, 3, 1.5);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-3, 2);
      ctx.lineTo(3, 2);
      ctx.quadraticCurveTo(3, 18, 0, 26);
      ctx.quadraticCurveTo(-1, 16, -3, 2);
      ctx.fill();
      break;
    }
    case "staff": {
      ctx.strokeStyle = "#7a4f2a";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, 40);
      ctx.lineTo(0, -52);
      ctx.stroke();
      const g = ctx.createRadialGradient(0, -58, 1, 0, -58, 16 + glow * 10);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.35, color);
      g.addColorStop(1, "rgba(120,200,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -58, 16 + glow * 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, -58, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c9a24a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -55, 8, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      break;
    }
    case "bow": {
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(-14, 0, 34, -1.05, 1.05);
      ctx.stroke();
      ctx.strokeStyle = "rgba(240,240,240,0.85)";
      ctx.lineWidth = 1.2;
      const ex = -14 + Math.cos(1.05) * 34;
      const ey = Math.sin(1.05) * 34;
      ctx.beginPath();
      ctx.moveTo(ex, -ey);
      ctx.lineTo(ex - glow * 22, 0);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      break;
    }
    case "club": {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-3, -6);
      ctx.lineTo(3, -6);
      ctx.lineTo(7, 34);
      ctx.quadraticCurveTo(0, 42, -7, 34);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "axe": {
      ctx.strokeStyle = "#6b4a2b";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 38);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 26);
      ctx.quadraticCurveTo(18, 22, 20, 36);
      ctx.quadraticCurveTo(10, 40, 0, 38);
      ctx.closePath();
      ctx.fill();
      break;
    }
    default:
      break;
  }
}

function drawFace(ctx: CanvasRenderingContext2D, ap: Appearance, pose: Pose, hx: number, hy: number) {
  const fx = hx + 3.5;
  const blink = ((pose.t + (pose.seed ?? 0)) % 3.7) < 0.12;
  const ink = "#2a1c16";
  const ex = 5.6;
  const ey = hy - 1;
  ctx.fillStyle = ap.skeleton ? "#1d1d24" : ink;
  ctx.strokeStyle = ink;
  ctx.lineCap = "round";
  if (ap.skeleton) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(fx + s * ex, ey, 3.6, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      if (ap.glowEyes) {
        ctx.fillStyle = ap.glowEyes;
        ctx.beginPath();
        ctx.arc(fx + s * ex, ey, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1d1d24";
      }
    }
    ctx.fillRect(fx - 1, hy + 4, 2, 3);
    ctx.strokeStyle = "#1d1d24";
    ctx.lineWidth = 1;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(fx + i * 2.2, hy + 9);
      ctx.lineTo(fx + i * 2.2, hy + 12);
      ctx.stroke();
    }
    return;
  }
  const expr = pose.expression;
  if (ap.glowEyes) {
    ctx.fillStyle = ap.glowEyes;
    ctx.shadowColor = ap.glowEyes;
    ctx.shadowBlur = 8;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(fx + s * ex, ey, 2.6, 1.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    return;
  }
  ctx.lineWidth = 1.8;
  for (const s of [-1, 1]) {
    const x = fx + s * ex;
    if (expr === "happy") {
      ctx.beginPath();
      ctx.arc(x, ey + 1.5, 2.6, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (expr === "hurt" || blink) {
      ctx.beginPath();
      ctx.moveTo(x - 2.4, ey);
      ctx.lineTo(x + 2.4, ey);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(x, ey, expr === "surprised" ? 2.2 : 1.9, expr === "surprised" ? 3 : 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.arc(x + 0.6, ey - 0.9, 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink;
    }
    // Eyebrows carry most of the expression, like in the reference art.
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (expr === "angry") {
      ctx.moveTo(x - s * 3, ey - 4);
      ctx.lineTo(x + s * 3, ey - 7);
    } else if (expr === "surprised") {
      ctx.moveTo(x - 3, ey - 7.5);
      ctx.quadraticCurveTo(x, ey - 9, x + 3, ey - 7.5);
    } else {
      ctx.moveTo(x - 3, ey - 5.6);
      ctx.lineTo(x + 3, ey - 5.6);
    }
    ctx.stroke();
    ctx.lineWidth = 1.8;
  }
  ctx.beginPath();
  if (ap.mask) return;
  if (expr === "surprised") {
    ctx.ellipse(fx, hy + 8, 2.2, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (expr === "happy") {
    ctx.arc(fx, hy + 5, 4, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else if (expr === "angry" || expr === "hurt") {
    ctx.moveTo(fx - 3.5, hy + 8);
    ctx.lineTo(fx + 3.5, hy + 7.5);
    ctx.stroke();
  } else {
    ctx.moveTo(fx - 3, hy + 7.5);
    ctx.lineTo(fx + 3, hy + 7.5);
    ctx.stroke();
  }
}

function drawHead(ctx: CanvasRenderingContext2D, ap: Appearance, pose: Pose, hx: number, hy: number) {
  const R = 16;
  if (ap.hood) {
    ctx.fillStyle = ap.hood;
    ctx.beginPath();
    ctx.moveTo(hx - 21, hy + 22);
    ctx.quadraticCurveTo(hx - 25, hy - 26, hx - 2, hy - 25);
    ctx.quadraticCurveTo(hx + 22, hy - 25, hx + 22, hy + 2);
    ctx.lineTo(hx + 20, hy + 22);
    ctx.closePath();
    ctx.fill();
  }
  if (ap.helmet) {
    const g = ctx.createLinearGradient(hx - R, hy - R, hx + R, hy + R);
    g.addColorStop(0, shade(ap.helmet, 0.25));
    g.addColorStop(1, shade(ap.helmet, -0.3));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(hx + 1, hy, R + 3, R + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#15121c";
    roundRect(ctx, hx - 4, hy - 4, 22, 6, 3);
    ctx.fill();
    ctx.fillStyle = ap.glowEyes ?? "#c77dff";
    ctx.shadowColor = ctx.fillStyle as string;
    ctx.shadowBlur = 10;
    ctx.fillRect(hx + 3, hy - 2.5, 4, 2.5);
    ctx.fillRect(hx + 11, hy - 2.5, 4, 2.5);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = shade(ap.helmet, 0.4);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx - 2, hy - R - 3);
    ctx.quadraticCurveTo(hx - 14, hy - R - 16, hx - 22, hy - R - 8);
    ctx.stroke();
    return;
  }
  const skin = ap.skeleton ? "#efe9dc" : ap.skin;
  const g = ctx.createRadialGradient(hx + 4, hy - 5, 2, hx, hy, R + 2);
  g.addColorStop(0, shade(skin, 0.12));
  g.addColorStop(1, shade(skin, -0.06));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(hx + (ap.hood ? 1.5 : 0), hy + (ap.hood ? 2 : 0), ap.hood ? R - 2 : R, ap.hood ? R - 1 : R + 1, 0, 0, Math.PI * 2);
  ctx.fill();
  if (ap.ears === "goblin") {
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(hx - 12, hy - 4);
    ctx.lineTo(hx - 30, hy - 12);
    ctx.lineTo(hx - 12, hy + 4);
    ctx.fill();
  } else if (!ap.hood && !ap.skeleton) {
    ctx.fillStyle = shade(skin, -0.08);
    ctx.beginPath();
    ctx.ellipse(hx - 10, hy + 1, 3.2, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (ap.hair && !ap.hood) {
    ctx.fillStyle = ap.hair;
    ctx.beginPath();
    ctx.moveTo(hx - R - 1, hy + 2);
    ctx.quadraticCurveTo(hx - R - 3, hy - R - 4, hx + 2, hy - R - 2);
    ctx.quadraticCurveTo(hx + R + 2, hy - R + 1, hx + R + 1, hy - 4);
    ctx.quadraticCurveTo(hx + 4, hy - 11, hx - 6, hy - 7);
    ctx.quadraticCurveTo(hx - 9, hy - 1, hx - R - 1, hy + 2);
    ctx.fill();
  }
  if (ap.mask) {
    ctx.fillStyle = ap.mask;
    ctx.beginPath();
    ctx.moveTo(hx - 14, hy + 2);
    ctx.lineTo(hx + 17, hy + 1);
    ctx.quadraticCurveTo(hx + 14, hy + 16, hx + 2, hy + 17);
    ctx.quadraticCurveTo(hx - 12, hy + 14, hx - 14, hy + 2);
    ctx.fill();
  }
  drawFace(ctx, ap, pose, hx, hy);
  if (ap.hat) {
    ctx.fillStyle = ap.hat.color;
    ctx.beginPath();
    ctx.ellipse(hx + 1, hy - 12, 25, 6, -0.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hx - 13, hy - 13);
    ctx.quadraticCurveTo(hx - 4, hy - 34, hx - 16, hy - 52 + Math.sin(pose.t * 2) * 1.5);
    ctx.quadraticCurveTo(hx + 8, hy - 38, hx + 14, hy - 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = ap.hat.band;
    ctx.beginPath();
    ctx.moveTo(hx - 13, hy - 13);
    ctx.lineTo(hx + 14, hy - 13);
    ctx.lineTo(hx + 12, hy - 18);
    ctx.lineTo(hx - 11, hy - 18);
    ctx.fill();
  }
}

/** Draws a full humanoid with feet at (0,0), facing +x. Caller sets transform and facing flip. */
export function drawHumanoid(ctx: CanvasRenderingContext2D, ap: Appearance, pose: Pose) {
  const s = ap.scale ?? 1;
  ctx.save();
  ctx.scale(s, s);
  if (pose.flash > 0) ctx.filter = `brightness(${1 + pose.flash * 1.6})`;

  const walkAmt = pose.speed;
  const legA = Math.sin(pose.walk) * 0.55 * walkAmt;
  const bob = -Math.abs(Math.sin(pose.walk)) * 3 * walkAmt + Math.sin(pose.t * 2.2) * 0.8 * (1 - walkAmt);

  if (pose.roll >= 0) {
    ctx.translate(0, -36);
    ctx.rotate(pose.roll * Math.PI * 2);
    ctx.scale(0.82, 0.82);
    ctx.translate(0, 40);
  }

  const hipY = -46 + bob;
  const shoulderY = -82 + bob;
  const headY = -103 + bob;
  const lean = pose.attack >= 0 && ap.weapon !== "bow" ? 3 : 0;

  // Cape
  if (ap.cape) {
    const flutter = Math.sin(pose.t * 6) * 3 + walkAmt * 10;
    ctx.fillStyle = ap.cape;
    ctx.beginPath();
    ctx.moveTo(-10 + lean, shoulderY - 2);
    ctx.quadraticCurveTo(-24 - flutter, hipY + 10, -18 - flutter * 1.3, -14);
    ctx.lineTo(-2, -20);
    ctx.lineTo(8 + lean, shoulderY);
    ctx.fill();
  }

  // Back limbs
  const backArmSwing = -legA * 0.9;
  const frontArmSwing = legA * 0.9;
  const backArm = armPose(ap.weapon, pose, false, backArmSwing);
  const frontArm = armPose(ap.weapon, pose, true, frontArmSwing);
  const sleeve = ap.skeleton ? "#e8e2d4" : ap.sleeves ?? ap.armor ?? ap.tunic;
  const armW = ap.skeleton ? 4.5 : 8.5;
  const legW = ap.skeleton ? 5 : 10.5;
  const legColor = ap.skeleton ? "#e8e2d4" : ap.pants;
  const kneeBend = (phase: number) => (pose.airborne ? -1.1 : -(0.1 + 0.6 * Math.max(0, Math.sin(phase))) * walkAmt);
  const rolling = pose.roll >= 0;

  const bArm = limb(ctx, -3 + lean, shoulderY + 2, backArm.upper, 19, backArm.bend, 18, armW, shade(sleeve, -0.18));
  if (ap.weapon === "daggers") drawHeld(ctx, ap, bArm, pose, true);
  if (!ap.skeleton) drawHand(ctx, ap, bArm.ex, bArm.ey, true);

  const backLegA = rolling ? 1.6 : pose.airborne ? -0.35 : -legA;
  const frontLegA = rolling ? 1.9 : pose.airborne ? 0.55 : legA;
  const bl = limb(ctx, -3, hipY, backLegA, 23, rolling ? -2.4 : kneeBend(pose.walk + Math.PI), 22, legW, shade(legColor, -0.15));
  drawBoot(ctx, ap, bl.ex, bl.ey, bl.angle, true);
  const fl = limb(ctx, 3, hipY, frontLegA, 23, rolling ? -2.4 : kneeBend(pose.walk), 22, legW, legColor);
  drawBoot(ctx, ap, fl.ex, fl.ey, fl.angle, false);

  // Torso
  if (ap.skeleton) {
    ctx.strokeStyle = "#e8e2d4";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lean * 0.5, hipY);
    ctx.lineTo(lean, shoulderY - 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const y = shoulderY + 6 + i * 7;
      ctx.beginPath();
      ctx.moveTo(-10 + lean, y);
      ctx.quadraticCurveTo(lean, y + 4, 11 + lean, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(0, hipY + 2, 11, 5, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const tg = ctx.createLinearGradient(-15, 0, 15, 0);
    tg.addColorStop(0, ap.tunicShade);
    tg.addColorStop(0.6, ap.tunic);
    tg.addColorStop(1, shade(ap.tunic, 0.08));
    ctx.fillStyle = tg;
    if (ap.robe) {
      ctx.beginPath();
      ctx.moveTo(-13 + lean, shoulderY - 4);
      ctx.lineTo(13 + lean, shoulderY - 4);
      ctx.quadraticCurveTo(18, hipY + 10, 22 + walkAmt * 4, -6);
      ctx.quadraticCurveTo(0, -1, -20 - walkAmt * 4, -6);
      ctx.quadraticCurveTo(-17, hipY + 10, -13 + lean, shoulderY - 4);
      ctx.fill();
      ctx.strokeStyle = ap.belt ?? "#f2c94c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-20 - walkAmt * 4, -8);
      ctx.quadraticCurveTo(0, -3, 22 + walkAmt * 4, -8);
      ctx.stroke();
    } else {
      roundRect(ctx, -14 + lean, shoulderY - 5, 28, hipY - shoulderY + 14, 8);
      ctx.fill();
      // tunic skirt
      ctx.beginPath();
      ctx.moveTo(-14 + lean * 0.5, hipY);
      ctx.lineTo(14 + lean * 0.5, hipY);
      ctx.lineTo(16, hipY + 12);
      ctx.lineTo(-16, hipY + 12);
      ctx.closePath();
      ctx.fill();
    }
    if (ap.armor) {
      const ag = ctx.createLinearGradient(-12, shoulderY, 12, hipY);
      ag.addColorStop(0, shade(ap.armor, 0.15));
      ag.addColorStop(1, shade(ap.armor, -0.2));
      ctx.fillStyle = ag;
      roundRect(ctx, -12 + lean, shoulderY - 2, 25, hipY - shoulderY - 4, 9);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-4 + lean, shoulderY + 4);
      ctx.quadraticCurveTo(4 + lean, shoulderY + 14, 2 + lean, hipY - 8);
      ctx.stroke();
    }
    if (ap.belt) {
      ctx.fillStyle = ap.belt;
      roundRect(ctx, -15 + lean * 0.5, hipY - 4, 30, 6, 2);
      ctx.fill();
      ctx.fillStyle = "#d9b44a";
      ctx.fillRect(4 + lean * 0.5, hipY - 3.5, 5, 5);
    }
    if (ap.hood) {
      ctx.fillStyle = ap.hood;
      ctx.beginPath();
      ctx.ellipse(lean, shoulderY - 1, 15, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1;
  }

  // Shield on the back arm, in front of the torso
  if (ap.shield) {
    const sx = bArm.ex + 6;
    const sy = bArm.ey - 4;
    const g = ctx.createRadialGradient(sx - 4, sy - 5, 2, sx, sy, 20);
    g.addColorStop(0, shade(ap.shield.color, 0.2));
    g.addColorStop(1, shade(ap.shield.color, -0.2));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 8, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ap.shield.rim;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#d9d9d9";
    ctx.beginPath();
    ctx.ellipse(sx + 1, sy, 3, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head
  ctx.fillStyle = ap.skeleton ? "#e8e2d4" : shade(ap.skin, -0.1);
  ctx.fillRect(-3 + lean, shoulderY - 10, 7, 8);
  drawHead(ctx, ap, pose, 1 + lean, headY);

  // Front arm + weapon
  const fArm = limb(ctx, 3 + lean, shoulderY + 2, frontArm.upper, 19, frontArm.bend, 18, armW, sleeve);
  if (ap.weapon !== "fists") drawHeld(ctx, ap, fArm, pose, false);
  if (!ap.skeleton) drawHand(ctx, ap, fArm.ex, fArm.ey, false);
  ctx.restore();
}

function drawHand(ctx: CanvasRenderingContext2D, ap: Appearance, x: number, y: number, back: boolean) {
  ctx.fillStyle = back ? shade(ap.skin, -0.1) : ap.skin;
  ctx.beginPath();
  ctx.arc(x, y, 4.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoot(ctx: CanvasRenderingContext2D, ap: Appearance, x: number, y: number, angle: number, back: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-angle * 0.5);
  ctx.fillStyle = ap.skeleton ? "#e8e2d4" : back ? shade(ap.boots, -0.15) : ap.boots;
  roundRect(ctx, -5, -4, 15, 8, 4);
  ctx.fill();
  ctx.restore();
}

function drawHeld(
  ctx: CanvasRenderingContext2D,
  ap: Appearance,
  arm: { ex: number; ey: number; angle: number },
  pose: Pose,
  back: boolean,
) {
  const color = ap.weaponColor ?? "#dfe6ee";
  ctx.save();
  ctx.translate(arm.ex, arm.ey);
  let a = arm.angle;
  const attacking = pose.attack >= 0;
  if (ap.weapon === "sword" || ap.weapon === "club" || ap.weapon === "axe") a = attacking ? arm.angle : arm.angle + 1.9;
  if (ap.weapon === "daggers") a = arm.angle + (attacking ? 0 : 1.2);
  if (ap.weapon === "staff") a = Math.PI;
  if (ap.weapon === "bow") a = 0;
  ctx.rotate(-a);
  if (ap.weapon === "bow") {
    const draw = attacking ? (pose.attack < 0.55 ? pose.attack / 0.55 : 0) : 0;
    drawBowUpright(ctx, color, draw);
  } else {
    if (back) ctx.scale(0.9, 0.9);
    const glow = ap.weapon === "staff" ? (attacking ? Math.sin(pose.attack * Math.PI) : 0.2 + Math.sin(pose.t * 3) * 0.1) : 0;
    drawWeapon(ctx, ap.weapon, color, glow);
  }
  ctx.restore();
}

function drawBowUpright(ctx: CanvasRenderingContext2D, color: string, draw: number) {
  // Local frame here: +y is down on screen after the rotation above (a = 0).
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-16, 0, 36, -1.0, 1.0);
  ctx.stroke();
  const tx = -16 + Math.cos(1.0) * 36;
  const ty = Math.sin(1.0) * 36;
  ctx.strokeStyle = "rgba(245,245,245,0.9)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(tx, -ty);
  ctx.lineTo(tx - draw * 26, 0);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  if (draw > 0.05) {
    ctx.strokeStyle = "#8b5a2b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx - draw * 26, 0);
    ctx.lineTo(tx - draw * 26 + 50, 0);
    ctx.stroke();
    ctx.fillStyle = "#cfd6de";
    ctx.beginPath();
    ctx.moveTo(tx - draw * 26 + 56, 0);
    ctx.lineTo(tx - draw * 26 + 48, -3);
    ctx.lineTo(tx - draw * 26 + 48, 3);
    ctx.fill();
  }
}
