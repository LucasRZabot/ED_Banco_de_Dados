import { clamp, rgba } from "../core/math";
import type { Game } from "../Game";
import type { Monster } from "../entities/types";
import { RARITY_INFO, rarityAtLeast } from "../loot/items";
import { questDef } from "../quests/defs";
import { paletteAt } from "../world/biomes";
import { drawForeground, drawGround, drawHills, drawMountains, drawProps, drawSky, type Cam } from "./background";
import { drawHumanoid, roundRect } from "./humanoid";
import { drawChest, drawCoins, drawItemIcon, drawPotion } from "./icons";
import { drawMonster } from "./monsters";

export function render(g: Game, ctx: CanvasRenderingContext2D) {
  const { w, h, scale: S, groundY } = g.view;
  const shakeX = g.shakeAmt ? (Math.random() - 0.5) * g.shakeAmt : 0;
  const shakeY = g.shakeAmt ? (Math.random() - 0.5) * g.shakeAmt : 0;
  const cam: Cam = { x: g.camX - shakeX / S, y: g.camY, w, h, S, groundY: groundY + shakeY, t: g.time };
  const pal = paletteAt(g.camX);

  drawSky(ctx, cam, pal);
  drawMountains(ctx, cam, pal);
  drawHills(ctx, cam, pal);
  drawGround(ctx, cam, pal);
  drawProps(ctx, cam);

  const toS = (x: number, y: number) => [(x - cam.x) * S + w / 2, cam.groundY - (y - cam.y) * S] as const;
  const visible = (x: number, margin = 300) => Math.abs(x - cam.x) * S < w / 2 + margin * S;

  // NPCs
  for (const n of g.npcs) {
    if (!visible(n.x)) continue;
    const [sx, sy] = toS(n.x, 0);
    shadow(ctx, sx, cam.groundY + cam.y * S, 26 * S, 1);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(S * n.facing, S);
    drawHumanoid(ctx, n.appearance, {
      t: g.time,
      walk: 0,
      speed: 0,
      airborne: false,
      attack: -1,
      combo: 0,
      roll: -1,
      expression: Math.abs(n.x - g.player.x) < 160 ? "happy" : "neutral",
      flash: 0,
      seed: n.x,
    });
    ctx.restore();
    const hasQuest =
      n.role === "quest" &&
      (g.quests.availableFrom(n.id).length > 0 ||
        g.quests.active.some((q) => q.status === "complete" && questDef(q.id).giver === n.id));
    label(ctx, sx, sy - 150 * S, n.name, S, hasQuest ? "#ffd23f" : "#ffffff");
    if (hasQuest || n.role === "merchant") {
      const bob = Math.sin(g.time * 3) * 4 * S;
      ctx.fillStyle = n.role === "merchant" ? "#4aa3ff" : "#ffd23f";
      ctx.font = `900 ${Math.round(28 * S)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 4 * S;
      const mark = n.role === "merchant" ? "R$" : "!";
      ctx.strokeText(mark, sx, sy - 172 * S + bob);
      ctx.fillText(mark, sx, sy - 172 * S + bob);
    }
  }

  // Loot
  for (const l of g.loot) {
    if (!visible(l.x)) continue;
    const [sx, sy] = toS(l.x, l.y);
    shadow(ctx, sx, cam.groundY + cam.y * S, 14 * S, clamp(1 - l.y / 200, 0.2, 1));
    const bob = l.y <= 0 ? Math.sin(g.time * 3 + l.t) * 3 : 0;
    ctx.save();
    ctx.translate(sx, sy - (16 + bob) * S);
    ctx.scale(S, S);
    if (l.kind === "coins") drawCoins(ctx, g.time + l.t);
    else if (l.kind === "potion") drawPotion(ctx);
    else if (l.item) {
      const info = RARITY_INFO[l.item.rarity];
      if (l.chest) {
        ctx.translate(0, 16);
        drawChest(ctx, info.color, g.time);
      } else {
        if (rarityAtLeast(l.item.rarity, "raro")) {
          const beam = ctx.createLinearGradient(0, -220, 0, 10);
          beam.addColorStop(0, rgba(info.color, 0));
          beam.addColorStop(1, rgba(info.color, 0.55));
          ctx.fillStyle = beam;
          ctx.fillRect(-10 - Math.sin(g.time * 4) * 2, -220, 20 + Math.sin(g.time * 4) * 4, 230);
        }
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 38);
        glow.addColorStop(0, rgba(info.color, 0.75));
        glow.addColorStop(1, rgba(info.color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 38 + Math.sin(g.time * 5) * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(Math.sin(g.time * 2 + l.t) * 0.15);
        drawItemIcon(ctx, l.item, g.time);
      }
    }
    ctx.restore();
  }

  // Monsters
  for (const m of g.monsters) {
    if (!visible(m.x, m.def.boss ? 500 : 200)) continue;
    const [sx, sy] = toS(m.x, m.y);
    shadow(ctx, sx, cam.groundY + cam.y * S, (m.w * 0.5) * S, clamp(1 - m.y / 400, 0.25, 1));
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(S, S);
    drawMonster(ctx, m, g.time);
    ctx.restore();
    if (!m.dead && !m.def.boss) hpBar(ctx, m, sx, sy, S);
  }

  // Player
  drawPlayer(g, ctx, cam, toS);

  // Interaction hint ring
  if (g.interaction) {
    const target =
      g.interaction.kind === "loot" ? g.loot.find((l) => l.id === g.interaction!.targetId)?.x : g.npcs.find((n) => n.id === g.interaction!.targetId)?.x;
    if (target !== undefined) {
      const [sx] = toS(target, 0);
      const r = (40 + Math.sin(g.time * 5) * 4) * S;
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = 2 * S;
      ctx.beginPath();
      ctx.ellipse(sx, cam.groundY + cam.y * S, r, r * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Projectiles
  for (const p of g.projectiles) {
    const [sx, sy] = toS(p.x, p.y);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(S, S);
    if (p.kind === "arrow") {
      ctx.rotate(Math.atan2(-p.vy, p.vx));
      ctx.strokeStyle = "#7a4f2a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.fillStyle = "#dfe6ee";
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(6, -5);
      ctx.lineTo(6, 5);
      ctx.fill();
      ctx.fillStyle = "#e74c3c";
      ctx.fillRect(-30, -4, 8, 3);
      ctx.fillRect(-30, 1, 8, 3);
    } else {
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, p.radius * 2.4);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(0.35, p.color);
      glow.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Particles
  for (const pt of g.particles) {
    const [sx, sy] = toS(pt.x, pt.y);
    const a = clamp(pt.life / pt.max, 0, 1);
    if (pt.shape === "ring") {
      const k = 1 - a;
      ctx.strokeStyle = rgba(pt.color, a);
      ctx.lineWidth = 6 * a * S;
      ctx.beginPath();
      ctx.ellipse(sx, sy, (30 + k * 220) * S, (8 + k * 50) * S, 0, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = rgba(pt.color, a);
    ctx.beginPath();
    ctx.arc(sx, sy, pt.size * S * (pt.shape === "spark" ? a + 0.3 : 1), 0, Math.PI * 2);
    ctx.fill();
  }

  drawForeground(ctx, cam);

  // Floating combat text
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const f of g.floats) {
    const [sx, sy] = toS(f.x, f.y);
    const age = f.max - f.life;
    const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.6 : 1.2 - Math.min(0.2, (age - 0.12) * 0.6);
    const size = Math.max(11, f.size * S * pop);
    ctx.globalAlpha = clamp(f.life / 0.35, 0, 1);
    ctx.font = `900 ${size}px system-ui, "Segoe UI", sans-serif`;
    ctx.lineWidth = Math.max(3, size * 0.22);
    ctx.strokeStyle = "rgba(20,24,40,0.8)";
    ctx.strokeText(f.text, sx, sy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1;

  // Soft vignette
  const v = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.45, w / 2, h * 0.55, Math.max(w, h) * 0.8);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(10,30,50,0.22)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

function drawPlayer(g: Game, ctx: CanvasRenderingContext2D, cam: Cam, toS: (x: number, y: number) => readonly [number, number]) {
  const p = g.player;
  const S = cam.S;
  const [sx, sy] = toS(p.x, p.y);
  shadow(ctx, sx, cam.groundY + cam.y * S, 28 * S, clamp(1 - p.y / 250, 0.3, 1));
  if (p.slowT > 0) {
    ctx.fillStyle = "rgba(110,200,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(sx, cam.groundY + cam.y * S, 34 * S, 9 * S, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const blink = p.invulnT > 0 && !p.rolling && Math.floor(g.time * 20) % 2 === 0;
  ctx.save();
  ctx.translate(sx, sy);
  if (p.dead) {
    ctx.translate(0, 0);
    ctx.rotate(p.facing * -Math.min(Math.PI / 2, p.deadT * 4));
  }
  ctx.scale(S * p.facing, S);
  if (blink) ctx.globalAlpha = 0.55;
  const a = p.cls.attack;
  drawHumanoid(ctx, p.cls.appearance, {
    t: p.anim,
    walk: p.walkPhase,
    speed: p.onGround ? clamp(Math.abs(p.vx) / 200, 0, 1) : 0,
    airborne: !p.onGround,
    attack: p.attacking ? clamp(p.attackT / (a.duration / p.stats.attackSpeed), 0, 1) : -1,
    combo: p.combo,
    roll: p.rolling ? 1 - p.rollT / 0.42 : -1,
    expression: p.expression(),
    flash: p.hurtT > 0.2 ? 0.8 : 0,
  });
  ctx.restore();

  // Melee swing arc
  if (p.attacking && a.kind === "melee") {
    const k = clamp(p.attackT / (a.duration / p.stats.attackSpeed), 0, 1);
    if (k > 0.3 && k < 0.85) {
      const alpha = Math.sin(((k - 0.3) / 0.55) * Math.PI) * 0.7;
      ctx.save();
      ctx.translate(sx, sy - 60 * S);
      ctx.scale(p.facing, 1);
      const r = a.range * S * 0.95;
      const grad = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(1, `rgba(255,255,255,${alpha})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      const alt = p.combo % 2 === 1;
      const start = alt ? 0.9 : -1.3;
      const end = alt ? -1.0 : 1.0;
      ctx.arc(0, 0, r, Math.min(start, end), Math.max(start, end));
      ctx.arc(0, 0, r * 0.55, Math.max(start, end), Math.min(start, end), true);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, k: number) {
  ctx.fillStyle = `rgba(20,50,20,${0.22 * k})`;
  ctx.beginPath();
  ctx.ellipse(x, y + 2, r * (0.6 + 0.4 * k), r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
}

function label(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, S: number, color: string) {
  ctx.font = `700 ${Math.max(10, Math.round(13 * S))}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + 14 * S;
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  roundRect(ctx, x - w / 2, y - 11 * S, w, 22 * S, 11 * S);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.strokeStyle = "rgba(0,0,0,0.35)";
  ctx.lineWidth = 3;
  ctx.strokeText(text, x, y + 1);
  ctx.fillText(text, x, y + 1);
}

function hpBar(ctx: CanvasRenderingContext2D, m: Monster, sx: number, sy: number, S: number) {
  const w = Math.max(44, Math.min(90, m.w)) * S;
  const h = 7 * S;
  const top = sy - (m.h + 22) * S;
  const k = clamp(m.hp / m.maxHp, 0, 1);
  ctx.fillStyle = "rgba(20,30,40,0.45)";
  roundRect(ctx, sx - w / 2, top, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = k > 0.5 ? "#6ee36a" : k > 0.25 ? "#ffd23f" : "#ff5a5a";
  roundRect(ctx, sx - w / 2 + 1, top + 1, Math.max(h - 2, (w - 2) * k), h - 2, (h - 2) / 2);
  ctx.fill();
  ctx.font = `800 ${Math.max(9, Math.round(11 * S))}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  const txt = `${Math.ceil(m.hp)}/${m.maxHp}`;
  ctx.strokeText(txt, sx, top - 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(txt, sx, top - 2);
  ctx.textAlign = "right";
  ctx.font = `800 ${Math.max(8, Math.round(10 * S))}px system-ui, sans-serif`;
  ctx.fillStyle = "#ffe9a8";
  ctx.strokeText(`Nv${m.level}`, sx - w / 2 - 3, top + h + 2);
  ctx.fillText(`Nv${m.level}`, sx - w / 2 - 3, top + h + 2);
}
