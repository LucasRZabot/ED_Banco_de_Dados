import type { Item } from "../loot/items";
import { RARITY_INFO } from "../loot/items";
import { roundRect, drawWeapon } from "./humanoid";

/** Draws an item icon centred at the origin, roughly 48 units tall. */
export function drawItemIcon(ctx: CanvasRenderingContext2D, item: Pick<Item, "type" | "weaponType" | "rarity">, t = 0) {
  const color = RARITY_INFO[item.rarity].color;
  ctx.save();
  if (item.type === "weapon" && item.weaponType) {
    const tint = item.rarity === "comum" ? "#dfe6ee" : color;
    switch (item.weaponType) {
      case "sword":
        ctx.rotate(Math.PI * 0.75);
        ctx.translate(0, -26);
        ctx.scale(0.8, 0.8);
        drawWeapon(ctx, "sword", tint);
        break;
      case "daggers":
        ctx.save();
        ctx.rotate(Math.PI * 0.8);
        ctx.translate(-6, -14);
        drawWeapon(ctx, "daggers", tint);
        ctx.restore();
        ctx.rotate(-Math.PI * 0.8);
        ctx.translate(-6, -14);
        drawWeapon(ctx, "daggers", tint);
        break;
      case "staff":
        ctx.rotate(Math.PI * 0.2);
        ctx.translate(0, 16);
        ctx.scale(0.55, 0.55);
        drawWeapon(ctx, "staff", tint, 0.4 + Math.sin(t * 3) * 0.2);
        break;
      case "bow":
        ctx.rotate(-Math.PI * 0.25);
        ctx.translate(10, 0);
        ctx.scale(0.75, 0.75);
        drawWeapon(ctx, "bow", item.rarity === "comum" ? "#9b6a3b" : color, 0);
        break;
      default:
        ctx.rotate(Math.PI * 0.75);
        ctx.translate(0, -16);
        drawWeapon(ctx, item.weaponType, "#8a5a32");
    }
  } else if (item.type === "armor") {
    const g = ctx.createLinearGradient(-16, -18, 16, 18);
    g.addColorStop(0, "#e0e6ee");
    g.addColorStop(1, color === "#f4f6fb" ? "#8d97a6" : color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-18, -16);
    ctx.lineTo(-8, -20);
    ctx.quadraticCurveTo(0, -12, 8, -20);
    ctx.lineTo(18, -16);
    ctx.lineTo(14, 18);
    ctx.quadraticCurveTo(0, 24, -14, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.strokeStyle = "#d9b44a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -8, 12, Math.PI * 0.1, Math.PI * 0.9, true);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(10, 12);
    ctx.lineTo(0, 22);
    ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}

export function drawPotion(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#c79a64";
  roundRect(ctx, -5, -22, 10, 7, 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-4, -2, 2, 0, 2, 16);
  g.addColorStop(0, "#ff9bb0");
  g.addColorStop(1, "#d81b4a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-5, -16);
  ctx.lineTo(5, -16);
  ctx.lineTo(5, -10);
  ctx.quadraticCurveTo(15, -4, 14, 6);
  ctx.quadraticCurveTo(12, 16, 0, 16);
  ctx.quadraticCurveTo(-12, 16, -14, 6);
  ctx.quadraticCurveTo(-15, -4, -5, -10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.ellipse(-6, 0, 2.5, 5, 0.3, 0, Math.PI * 2);
  ctx.fill();
}

export function drawCoins(ctx: CanvasRenderingContext2D, t: number) {
  for (let i = 0; i < 3; i++) {
    const y = -i * 5;
    const g = ctx.createLinearGradient(-10, y - 6, 10, y + 6);
    g.addColorStop(0, "#fff1a8");
    g.addColorStop(1, "#e0a520");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(i === 1 ? 3 : 0, y, 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#b8860b";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  const glint = (t * 1.5) % 2;
  if (glint < 0.3) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(4, -12, 2 * (1 - glint / 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawChest(ctx: CanvasRenderingContext2D, color: string, t: number) {
  const g = ctx.createRadialGradient(0, -14, 4, 0, -14, 50);
  g.addColorStop(0, `${color}88`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -14, 50 + Math.sin(t * 4) * 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8b5a2b";
  roundRect(ctx, -24, -28, 48, 28, 4);
  ctx.fill();
  ctx.fillStyle = "#a8743f";
  ctx.beginPath();
  ctx.moveTo(-24, -26);
  ctx.quadraticCurveTo(0, -46, 24, -26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-24, -28, 48, 4);
  ctx.fillRect(-3, -34, 6, 14);
  ctx.fillStyle = "#ffe066";
  ctx.fillRect(-4, -22, 8, 7);
}
