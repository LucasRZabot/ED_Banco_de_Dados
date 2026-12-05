import { hash, shade } from "../core/math";
import type { Palette } from "../world/biomes";
import { roundRect } from "./humanoid";

/** All props draw in local units with the ground at y=0 and up as negative y. */

export function roundTree(ctx: CanvasRenderingContext2D, p: Palette, seed: number, t: number, size = 1) {
  const h = (130 + hash(seed, 1) * 90) * size;
  const r = (48 + hash(seed, 2) * 28) * size;
  const sway = Math.sin(t * 1.2 + seed) * 2 * size;
  ctx.fillStyle = "#6b4a33";
  ctx.beginPath();
  ctx.moveTo(-7 * size, 0);
  ctx.quadraticCurveTo(-4 * size, -h * 0.5, -3 * size + sway * 0.3, -h + r * 0.4);
  ctx.lineTo(4 * size + sway * 0.3, -h + r * 0.4);
  ctx.quadraticCurveTo(5 * size, -h * 0.5, 8 * size, 0);
  ctx.fill();
  const blobs: [number, number, number][] = [
    [-r * 0.55, -h + r * 0.15, r * 0.7],
    [r * 0.55, -h + r * 0.2, r * 0.68],
    [0, -h - r * 0.25, r * 0.8],
    [-r * 0.15, -h + r * 0.35, r * 0.65],
  ];
  ctx.fillStyle = p.foliageDark;
  for (const [x, y, rr] of blobs) {
    ctx.beginPath();
    ctx.arc(x + sway, y + 4, rr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = p.foliage;
  for (const [x, y, rr] of blobs) {
    ctx.beginPath();
    ctx.arc(x + sway - rr * 0.08, y - rr * 0.08, rr * 0.86, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = shade(p.foliage, 0.22);
  ctx.beginPath();
  ctx.arc(-r * 0.25 + sway, -h - r * 0.4, r * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-r * 0.75 + sway, -h + r * 0.02, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

export function pineTree(ctx: CanvasRenderingContext2D, p: Palette, seed: number, snowy: boolean, size = 1) {
  const h = (160 + hash(seed, 3) * 100) * size;
  const w = (50 + hash(seed, 4) * 20) * size;
  ctx.fillStyle = "#5a3d2a";
  ctx.fillRect(-5 * size, -24 * size, 10 * size, 24 * size);
  for (let i = 0; i < 3; i++) {
    const y0 = -20 * size - i * h * 0.26;
    const ww = w * (1 - i * 0.25);
    ctx.fillStyle = i % 2 ? p.foliage : p.foliageDark;
    ctx.beginPath();
    ctx.moveTo(-ww, y0);
    ctx.quadraticCurveTo(0, y0 + 8 * size, ww, y0);
    ctx.lineTo(0, y0 - h * 0.42);
    ctx.closePath();
    ctx.fill();
    if (snowy) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(-ww * 0.45, y0 - h * 0.22);
      ctx.quadraticCurveTo(0, y0 - h * 0.17, ww * 0.45, y0 - h * 0.22);
      ctx.lineTo(0, y0 - h * 0.42);
      ctx.closePath();
      ctx.fill();
    }
  }
}

export function bush(ctx: CanvasRenderingContext2D, p: Palette, seed: number) {
  const r = 18 + hash(seed, 5) * 14;
  ctx.fillStyle = p.foliageDark;
  ctx.beginPath();
  ctx.arc(-r * 0.6, -r * 0.5, r * 0.8, 0, Math.PI * 2);
  ctx.arc(r * 0.6, -r * 0.5, r * 0.75, 0, Math.PI * 2);
  ctx.arc(0, -r * 0.9, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.foliage;
  ctx.beginPath();
  ctx.arc(-r * 0.3, -r * 1.05, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

export function rock(ctx: CanvasRenderingContext2D, seed: number, snowy: boolean) {
  const w = 22 + hash(seed, 6) * 30;
  const h = 14 + hash(seed, 7) * 20;
  ctx.fillStyle = "#8f949c";
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.quadraticCurveTo(-w * 0.9, -h, -w * 0.2, -h * 1.1);
  ctx.quadraticCurveTo(w * 0.8, -h, w, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = snowy ? "#ffffff" : "#aab0b8";
  ctx.beginPath();
  ctx.ellipse(-w * 0.2, -h * 0.85, w * 0.45, h * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function flowers(ctx: CanvasRenderingContext2D, seed: number, t: number) {
  const colors = ["#ffffff", "#ffe066", "#ff8fab", "#b8a1ff"];
  for (let i = 0; i < 5; i++) {
    const x = (hash(seed, 10 + i) - 0.5) * 60;
    const h = 8 + hash(seed, 20 + i) * 14;
    const sway = Math.sin(t * 2 + i + seed) * 2;
    ctx.strokeStyle = "#3f8f32";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + sway, -h);
    ctx.stroke();
    ctx.fillStyle = colors[Math.floor(hash(seed, 30 + i) * colors.length)];
    ctx.beginPath();
    ctx.arc(x + sway, -h, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffcc33";
    ctx.beginPath();
    ctx.arc(x + sway, -h, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function house(ctx: CanvasRenderingContext2D, seed: number, size = 1) {
  const w = (150 + hash(seed, 8) * 60) * size;
  const h = (95 + hash(seed, 9) * 30) * size;
  const roofs = ["#c9533b", "#b8452f", "#d9774a", "#8f4a3a"];
  const roof = roofs[Math.floor(hash(seed, 11) * roofs.length)];
  ctx.fillStyle = "#f1e6cf";
  ctx.fillRect(-w / 2, -h, w, h);
  ctx.fillStyle = "#d8c9a9";
  ctx.fillRect(-w / 2, -h, w * 0.12, h);
  // timber
  ctx.fillStyle = "#7a5638";
  ctx.fillRect(-w / 2, -h, w, 6 * size);
  ctx.fillRect(-w / 2, -6 * size, w, 6 * size);
  ctx.fillRect(-w * 0.1, -h, 6 * size, h);
  // roof
  ctx.fillStyle = roof;
  ctx.beginPath();
  ctx.moveTo(-w / 2 - 14 * size, -h + 2);
  ctx.lineTo(0, -h - w * 0.42);
  ctx.lineTo(w / 2 + 14 * size, -h + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(roof, -0.2);
  ctx.beginPath();
  ctx.moveTo(0, -h - w * 0.42);
  ctx.lineTo(w / 2 + 14 * size, -h + 2);
  ctx.lineTo(w * 0.2, -h + 2);
  ctx.closePath();
  ctx.fill();
  // door & window
  ctx.fillStyle = "#6b4630";
  roundRect(ctx, w * 0.12, -50 * size, 28 * size, 50 * size, 10 * size);
  ctx.fill();
  ctx.fillStyle = "#a9d6f0";
  ctx.fillRect(-w * 0.36, -h * 0.68, 26 * size, 22 * size);
  ctx.strokeStyle = "#7a5638";
  ctx.lineWidth = 3 * size;
  ctx.strokeRect(-w * 0.36, -h * 0.68, 26 * size, 22 * size);
}

export function marketStall(ctx: CanvasRenderingContext2D, t: number) {
  ctx.fillStyle = "#8b5a2b";
  ctx.fillRect(-90, -110, 8, 110);
  ctx.fillRect(82, -110, 8, 110);
  ctx.fillStyle = "#a8743f";
  ctx.fillRect(-96, -46, 192, 46);
  ctx.fillStyle = "#c48a4f";
  ctx.fillRect(-96, -50, 192, 8);
  // awning stripes
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? "#ffffff" : "#e67e22";
    const x = -104 + i * 26;
    ctx.beginPath();
    ctx.moveTo(x, -132);
    ctx.lineTo(x + 26, -132);
    ctx.lineTo(x + 26, -112 + Math.sin(t * 2 + i) * 1);
    ctx.quadraticCurveTo(x + 13, -100, x, -112);
    ctx.closePath();
    ctx.fill();
  }
  // goods
  const goods = ["#e74c3c", "#f1c40f", "#2ecc71", "#9b59b6", "#3498db"];
  goods.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(-70 + i * 34, -58, 9, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function ruinColumn(ctx: CanvasRenderingContext2D, seed: number, snowy: boolean) {
  const h = 70 + hash(seed, 12) * 110;
  ctx.fillStyle = "#b7b0a2";
  ctx.fillRect(-24, -12, 48, 12);
  ctx.fillStyle = "#cfc8b8";
  ctx.beginPath();
  ctx.moveTo(-16, -12);
  ctx.lineTo(-16, -h);
  ctx.lineTo(-4, -h - 12);
  ctx.lineTo(6, -h + 4);
  ctx.lineTo(16, -h - 6);
  ctx.lineTo(16, -12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.08)";
  ctx.fillRect(4, -h, 12, h - 12);
  ctx.fillStyle = "#6fae4f";
  ctx.beginPath();
  ctx.ellipse(-10, -h * 0.4, 8, 14, 0.3, 0, Math.PI * 2);
  ctx.fill();
  if (snowy) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-17, -h - 4, 34, 6);
  }
}

export function campfire(ctx: CanvasRenderingContext2D, t: number) {
  ctx.fillStyle = "#6b4a33";
  ctx.save();
  ctx.rotate(0.3);
  ctx.fillRect(-22, -6, 44, 7);
  ctx.restore();
  ctx.save();
  ctx.rotate(-0.3);
  ctx.fillRect(-22, -6, 44, 7);
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    const f = Math.sin(t * 12 + i * 2) * 3;
    ctx.fillStyle = ["#ff7a2f", "#ffb347", "#fff1a8"][i];
    ctx.beginPath();
    ctx.moveTo(-14 + i * 5, -4);
    ctx.quadraticCurveTo(-10 + i * 4, -30 - f - (2 - i) * 6, 0, -40 + i * 10 - f);
    ctx.quadraticCurveTo(10 - i * 4, -30 + f, 14 - i * 5, -4);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(0, -20, 4, 0, -20, 90);
  g.addColorStop(0, "rgba(255,180,80,0.25)");
  g.addColorStop(1, "rgba(255,180,80,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -20, 90, 0, Math.PI * 2);
  ctx.fill();
}

export function signpost(ctx: CanvasRenderingContext2D, label: string) {
  ctx.fillStyle = "#7a5638";
  ctx.fillRect(-4, -90, 8, 90);
  ctx.fillStyle = "#c79a64";
  roundRect(ctx, -60, -96, 120, 30, 6);
  ctx.fill();
  ctx.fillStyle = "#4a3220";
  ctx.font = "bold 15px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, -80);
}

export function well(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#a8a39a";
  roundRect(ctx, -34, -40, 68, 40, 8);
  ctx.fill();
  ctx.fillStyle = "#7a5638";
  ctx.fillRect(-30, -100, 6, 60);
  ctx.fillRect(24, -100, 6, 60);
  ctx.fillStyle = "#c9533b";
  ctx.beginPath();
  ctx.moveTo(-44, -96);
  ctx.lineTo(0, -128);
  ctx.lineTo(44, -96);
  ctx.closePath();
  ctx.fill();
}

export function lairTotem(ctx: CanvasRenderingContext2D, t: number, color: string) {
  ctx.fillStyle = "#5c5560";
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.lineTo(-14, -120);
  ctx.lineTo(14, -128);
  ctx.lineTo(20, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14 + Math.sin(t * 3) * 6;
  ctx.beginPath();
  ctx.arc(0, -90, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
}
