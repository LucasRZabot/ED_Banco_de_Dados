import { hash, mixColor, rgba } from "../core/math";
import { biomeAt, BOSS_LAIRS, isSafe, mountainScaleAt, paletteAt, SAFE_ZONE, WAYPOINTS, type Palette } from "../world/biomes";
import {
  bush,
  campfire,
  flowers,
  house,
  lairTotem,
  marketStall,
  pineTree,
  rock,
  roundTree,
  ruinColumn,
  signpost,
  well,
} from "./props";

export interface Cam {
  x: number;
  y: number;
  w: number;
  h: number;
  S: number;
  groundY: number;
  t: number;
}

/** Iterate deterministic slots of a parallax layer that are on screen. */
function eachSlot(cam: Cam, p: number, spacing: number, margin: number, fn: (lx: number, i: number, sx: number) => void) {
  const half = cam.w / 2 / cam.S + margin;
  const center = cam.x * p;
  const i0 = Math.floor((center - half) / spacing);
  const i1 = Math.ceil((center + half) / spacing);
  for (let i = i0; i <= i1; i++) {
    const lx = i * spacing + (hash(i, p * 1000) - 0.5) * spacing * 0.6;
    fn(lx, i, (lx - center) * cam.S + cam.w / 2);
  }
}

export function drawSky(ctx: CanvasRenderingContext2D, cam: Cam, pal: Palette) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.groundY);
  g.addColorStop(0, pal.skyTop);
  g.addColorStop(1, pal.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cam.w, cam.groundY + 2);

  // sun haze
  const sx = cam.w * 0.78;
  const sy = cam.groundY * 0.18;
  const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, cam.h * 0.6);
  sg.addColorStop(0, "rgba(255,255,240,0.85)");
  sg.addColorStop(0.08, "rgba(255,250,220,0.45)");
  sg.addColorStop(1, "rgba(255,250,220,0)");
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, cam.w, cam.groundY);

  // clouds drift slowly on their own
  const drift = cam.t * 6;
  eachSlot({ ...cam, x: cam.x + drift / 0.05 }, 0.05, 380, 300, (_lx, i, sx2) => {
    if (hash(i, 77) < 0.35) return;
    const y = cam.groundY * (0.08 + hash(i, 78) * 0.32);
    const s = (0.6 + hash(i, 79) * 0.9) * cam.S;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(sx2, y, 60 * s, 18 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(sx2 - 34 * s, y + 4 * s, 34 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(sx2 + 20 * s, y - 12 * s, 36 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function drawMountains(ctx: CanvasRenderingContext2D, cam: Cam, pal: Palette) {
  const p = 0.1;
  const base = cam.groundY - 30 * cam.S;
  const scale = mountainScaleAt(cam.x);
  eachSlot(cam, p, 260, 400, (_lx, i, sx) => {
    const hgt = (150 + hash(i, 5) * 170) * scale * cam.S;
    const wid = (220 + hash(i, 6) * 160) * cam.S;
    const peakOff = (hash(i, 7) - 0.5) * wid * 0.3;
    const g = ctx.createLinearGradient(0, base - hgt, 0, base);
    g.addColorStop(0, mixColor(pal.far, "#ffffff", 0.15));
    g.addColorStop(1, mixColor(pal.far, pal.skyBottom, 0.5));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(sx - wid, base);
    ctx.lineTo(sx + peakOff, base - hgt);
    ctx.lineTo(sx + wid, base);
    ctx.closePath();
    ctx.fill();
    // shaded side
    ctx.fillStyle = "rgba(60,70,110,0.12)";
    ctx.beginPath();
    ctx.moveTo(sx + peakOff, base - hgt);
    ctx.lineTo(sx + wid, base);
    ctx.lineTo(sx + peakOff * 0.3 + wid * 0.15, base);
    ctx.closePath();
    ctx.fill();
    // snow cap
    const capH = hgt * (0.32 + hash(i, 8) * 0.12);
    const lx = sx + peakOff - (wid + peakOff) * (capH / hgt);
    const rx = sx + peakOff + (wid - peakOff) * (capH / hgt);
    ctx.fillStyle = pal.farSnow;
    ctx.beginPath();
    ctx.moveTo(sx + peakOff, base - hgt);
    ctx.lineTo(rx, base - hgt + capH);
    ctx.lineTo(rx - (rx - lx) * 0.25, base - hgt + capH * 0.75);
    ctx.lineTo(sx + peakOff, base - hgt + capH * 1.05);
    ctx.lineTo(lx + (rx - lx) * 0.22, base - hgt + capH * 0.7);
    ctx.lineTo(lx, base - hgt + capH);
    ctx.closePath();
    ctx.fill();
  });
  // atmospheric haze
  const hz = ctx.createLinearGradient(0, base - 120 * cam.S, 0, base + 10);
  hz.addColorStop(0, rgba(pal.skyBottom, 0));
  hz.addColorStop(1, rgba(pal.skyBottom, 0.75));
  ctx.fillStyle = hz;
  ctx.fillRect(0, base - 120 * cam.S, cam.w, 130 * cam.S + 10);
}

function hillY(x: number, seed: number) {
  return Math.sin(x * 0.0035 + seed) * 26 + Math.sin(x * 0.0091 + seed * 2) * 12 + Math.sin(x * 0.0017) * 18;
}

export function drawHills(ctx: CanvasRenderingContext2D, cam: Cam, pal: Palette) {
  const layers: { p: number; lift: number; color: string; seed: number; trees: boolean }[] = [
    { p: 0.25, lift: 70, color: mixColor(pal.mid, pal.skyBottom, 0.45), seed: 1, trees: false },
    { p: 0.45, lift: 34, color: mixColor(pal.mid, pal.skyBottom, 0.15), seed: 4, trees: true },
  ];
  for (const L of layers) {
    const center = cam.x * L.p;
    const base = cam.groundY + 2;
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(0, cam.h);
    for (let sx = 0; sx <= cam.w + 8; sx += 8) {
      const lx = center + (sx - cam.w / 2) / cam.S;
      ctx.lineTo(sx, base - (L.lift + hillY(lx, L.seed)) * cam.S);
    }
    ctx.lineTo(cam.w, cam.h);
    ctx.closePath();
    ctx.fill();
    if (L.trees) {
      eachSlot(cam, L.p, 90, 60, (lx, i, sx) => {
        const worldX = lx / L.p;
        const b = biomeAt(worldX);
        if (hash(i, 31) < (b.id === "floresta" ? 0.15 : 0.55)) return;
        const y = base - (L.lift + hillY(lx, L.seed)) * cam.S + 4;
        ctx.save();
        ctx.translate(sx, y);
        ctx.scale(cam.S * 0.38, cam.S * 0.38);
        const hp = { ...pal, foliage: mixColor(pal.foliage, pal.skyBottom, 0.3), foliageDark: mixColor(pal.foliageDark, pal.skyBottom, 0.3) };
        if (b.id === "montanhas") pineTree(ctx, hp, i, true, 0.8);
        else if (b.id === "vila" && hash(i, 32) < 0.35) house(ctx, i, 0.7);
        else roundTree(ctx, hp, i, cam.t, 0.8);
        ctx.restore();
      });
    }
  }
}

export function drawGround(ctx: CanvasRenderingContext2D, cam: Cam, pal: Palette) {
  const g = ctx.createLinearGradient(0, cam.groundY, 0, cam.h);
  g.addColorStop(0, pal.ground);
  g.addColorStop(1, pal.groundDark);
  ctx.fillStyle = g;
  ctx.fillRect(0, cam.groundY, cam.w, cam.h - cam.groundY);
  // light rim at the horizon line
  ctx.fillStyle = rgba(pal.grass, 0.7);
  ctx.fillRect(0, cam.groundY, cam.w, 3 * cam.S);

  // village path
  const toSx = (x: number) => (x - cam.x) * cam.S + cam.w / 2;
  const a = toSx(SAFE_ZONE.start - 200);
  const b = toSx(SAFE_ZONE.end + 200);
  if (b > 0 && a < cam.w) {
    ctx.fillStyle = "rgba(196,170,130,0.55)";
    ctx.fillRect(a, cam.groundY + 6 * cam.S, b - a, 26 * cam.S);
    for (let x = Math.floor((SAFE_ZONE.start - 200) / 40) * 40; x < SAFE_ZONE.end + 200; x += 40) {
      const sx = toSx(x);
      if (sx < -40 || sx > cam.w + 40) continue;
      ctx.fillStyle = "rgba(150,128,98,0.45)";
      ctx.beginPath();
      ctx.ellipse(sx + hash(x, 3) * 10, cam.groundY + (12 + hash(x, 4) * 14) * cam.S, 12 * cam.S, 4 * cam.S, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // grass speckles
  eachSlot(cam, 1, 22, 40, (lx, i, sx) => {
    const depth = hash(i, 41);
    const y = cam.groundY + (8 + depth * (cam.h - cam.groundY) / cam.S * 0.9) * cam.S;
    if (y > cam.h) return;
    const p2 = paletteAt(lx);
    ctx.strokeStyle = rgba(p2.groundDark, 0.5);
    ctx.lineWidth = 2 * cam.S;
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx + 3 * cam.S, y - 8 * cam.S);
    ctx.moveTo(sx + 4 * cam.S, y);
    ctx.lineTo(sx + 9 * cam.S, y - 6 * cam.S);
    ctx.stroke();
  });
}

/** Props on the gameplay plane, behind entities. */
export function drawProps(ctx: CanvasRenderingContext2D, cam: Cam) {
  const toSx = (x: number) => (x - cam.x) * cam.S + cam.w / 2;
  const sy = cam.groundY + cam.y * cam.S;
  const at = (x: number, fn: () => void, scale = 1, margin = 300) => {
    const sx = toSx(x);
    if (sx < -margin * cam.S || sx > cam.w + margin * cam.S) return;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(cam.S * scale, cam.S * scale);
    fn();
    ctx.restore();
  };

  eachSlot(cam, 1, 230, 300, (lx, i) => {
    const b = biomeAt(lx);
    const pal = paletteAt(lx);
    const r = hash(i, 51);
    if (isSafe(lx) || Math.abs(lx - SAFE_ZONE.start) < 160 || Math.abs(lx - SAFE_ZONE.end) < 160) {
      if (r < 0.5) at(lx, () => flowers(ctx, i, cam.t));
      return;
    }
    if (lx < 520) return;
    at(lx, () => {
      ctx.translate(0, -2);
      switch (b.id) {
        case "planicies":
          if (r < 0.38) roundTree(ctx, pal, i, cam.t);
          else if (r < 0.55) bush(ctx, pal, i);
          else if (r < 0.65) rock(ctx, i, false);
          else flowers(ctx, i, cam.t);
          break;
        case "floresta":
          if (r < 0.5) roundTree(ctx, pal, i, cam.t, 1.25);
          else if (r < 0.75) pineTree(ctx, pal, i, false, 1.1);
          else bush(ctx, pal, i);
          break;
        case "vila":
          if (r < 0.4) ruinColumn(ctx, i, false);
          else if (r < 0.6) roundTree(ctx, pal, i, cam.t);
          else if (r < 0.75) rock(ctx, i, false);
          else bush(ctx, pal, i);
          break;
        case "montanhas":
          if (r < 0.5) pineTree(ctx, pal, i, true, 1.1);
          else if (r < 0.7) rock(ctx, i, true);
          else if (r < 0.8) ruinColumn(ctx, i, true);
          break;
      }
    });
  });

  // Village set pieces
  [7080, 7380, 7700, 8150, 8480].forEach((x, i) => at(x, () => house(ctx, i + 3), 1, 400));
  at(7600, () => well(ctx));
  at(7960, () => marketStall(ctx, cam.t), 1, 300);
  at(SAFE_ZONE.start - 60, () => signpost(ctx, "Vila de Ether"));

  // Waypoints and boss lairs
  for (const wp of WAYPOINTS) {
    if (wp.id === "vila") continue;
    at(wp.x - 70, () => campfire(ctx, cam.t));
    at(wp.x + 60, () => signpost(ctx, wp.name), 0.85);
  }
  const lairColors: Record<string, string> = { reiSlime: "#7fd4ff", cavaleiro: "#b46cff", dragao: "#ff7a2f" };
  for (const lair of BOSS_LAIRS) {
    at(lair.x - 260, () => lairTotem(ctx, cam.t, lairColors[lair.kind]));
    at(lair.x + 260, () => lairTotem(ctx, cam.t + 1, lairColors[lair.kind]));
  }
}

/** Foreground grass / snow tufts drawn over entities' feet. */
export function drawForeground(ctx: CanvasRenderingContext2D, cam: Cam) {
  const p = 1.18;
  const base = cam.groundY + 40 * cam.S;
  eachSlot(cam, p, 26, 60, (lx, i, sx) => {
    const worldX = lx / p;
    const pal = paletteAt(worldX);
    const snowy = biomeAt(worldX).id === "montanhas";
    const y = base + hash(i, 61) * (cam.h - base);
    const h = (18 + hash(i, 62) * 26) * cam.S;
    const sway = Math.sin(cam.t * 1.8 + i * 0.7) * 4 * cam.S;
    if (snowy) {
      if (hash(i, 63) < 0.6) return;
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.ellipse(sx, y, 26 * cam.S, 8 * cam.S, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.fillStyle = rgba(hash(i, 64) < 0.5 ? pal.grass : pal.ground, 0.95);
    for (let k = 0; k < 3; k++) {
      const bx = sx + (k - 1) * 5 * cam.S;
      ctx.beginPath();
      ctx.moveTo(bx - 3 * cam.S, y);
      ctx.quadraticCurveTo(bx + sway * 0.5, y - h * 0.6, bx + sway + (k - 1) * 4 * cam.S, y - h * (0.8 + k * 0.1));
      ctx.quadraticCurveTo(bx + 2 * cam.S, y - h * 0.4, bx + 3 * cam.S, y);
      ctx.fill();
    }
  });
}
