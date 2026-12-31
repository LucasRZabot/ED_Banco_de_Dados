import { useEffect, useRef, useState } from "react";
import type { Game } from "../../game/Game";
import { detectMobile } from "../../game/core/mobile";
import type { BiomeId } from "../../game/world/biomes";
import { NPCS } from "../../game/world/npcs";
import { biomeAt, findNearestSpawn, getLairs, getWaypoints, getWorldSeed, heightAt } from "../../game/world/terrain";
import { useGame } from "../useGame";

const RADIUS = 120;
const INTERVAL_MS = 125;
const CELLS = 48;
const SIZE_DESKTOP = 110;
const SIZE_MOBILE = 84;

const BIOME_RGB: Record<BiomeId, [number, number, number]> = {
  vila: [185, 207, 134],
  planicies: [120, 206, 82],
  floresta: [58, 142, 70],
  ruinas: [170, 176, 128],
  montanhas: [214, 226, 238],
};

function minimapSize(): number {
  return detectMobile() ? SIZE_MOBILE : SIZE_DESKTOP;
}

function questTargetOf(game: Game): [number, number] | null {
  const tracked = game.quests.tracked();
  if (!tracked || tracked.state.status === "complete") return null;
  const o = tracked.def.objectives[0];
  if (!o) return null;
  const kind = o.type === "kill" ? o.target : o.tag === "adaga_incomum" ? "goblin" : null;
  if (!kind) return null;
  return findNearestSpawn(kind, game.player.x, game.player.z);
}

function paintTerrain(img: ImageData, px: number, pz: number) {
  const span = RADIUS * 2;
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const x = px + ((i + 0.5) / CELLS - 0.5) * span;
      const z = pz + ((j + 0.5) / CELLS - 0.5) * span;
      const h = heightAt(x, z);
      let rgb = BIOME_RGB[biomeAt(x, z)];
      if (h < 0) rgb = [70, 150, 215];
      else if (h < 1.2) rgb = [rgb[0] * 0.5 + 117, rgb[1] * 0.5 + 110, rgb[2] * 0.5 + 80];
      else if (h > 24) rgb = [240, 245, 250];
      const shade = 0.9 + Math.min(0.2, Math.max(0, h) / 140);
      const k = (j * CELLS + i) * 4;
      img.data[k] = Math.min(255, rgb[0] * shade);
      img.data[k + 1] = Math.min(255, rgb[1] * shade);
      img.data[k + 2] = Math.min(255, rgb[2] * shade);
      img.data[k + 3] = 255;
    }
  }
}

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, scale: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1d4ed8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function Minimap({ onOpen }: { onOpen: () => void }) {
  const game = useGame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState(minimapSize);

  useEffect(() => {
    const onResize = () => setSize(minimapSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const terrain = document.createElement("canvas");
    terrain.width = CELLS;
    terrain.height = CELLS;
    const tctx = terrain.getContext("2d");
    if (!tctx) return;
    const img = tctx.createImageData(CELLS, CELLS);

    let raf = 0;
    let lastDraw = 0;
    let lastPx = Number.NaN;
    let lastPz = Number.NaN;
    let lastSeed = -1;
    let questKey = "";
    let questPos: [number, number] | null = null;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxSize = Math.round(size * dpr);
      if (canvas.width !== pxSize || canvas.height !== pxSize) {
        canvas.width = pxSize;
        canvas.height = pxSize;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const px = game.player.x;
      const pz = game.player.z;
      const seed = getWorldSeed();
      const moved = !(Math.abs(px - lastPx) < 1.5 && Math.abs(pz - lastPz) < 1.5 && seed === lastSeed);
      if (moved) {
        paintTerrain(img, px, pz);
        tctx.putImageData(img, 0, 0);
        lastPx = px;
        lastPz = pz;
        lastSeed = seed;
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 1.5, 0, Math.PI * 2);
      ctx.clip();

      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(terrain, 0, 0, size, size);

      const toMap = (x: number, z: number): [number, number] => [
        ((x - px) / (RADIUS * 2) + 0.5) * size,
        ((z - pz) / (RADIUS * 2) + 0.5) * size,
      ];
      const inRange = (x: number, z: number) => Math.hypot(x - px, z - pz) <= RADIUS;

      for (const n of NPCS) {
        if (!inRange(n.x, n.z)) continue;
        const [mx, my] = toMap(n.x, n.z);
        ctx.fillStyle = "#f4e4b8";
        ctx.beginPath();
        ctx.arc(mx, my, size < 100 ? 2.4 : 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(40, 30, 20, 0.7)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      for (const w of getWaypoints()) {
        if (!game.discovered.has(w.id) || !inRange(w.x, w.z)) continue;
        const [mx, my] = toMap(w.x, w.z);
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = "#5fe6ff";
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-3.5, -3.5, 7, 7);
        ctx.restore();
      }

      for (const l of getLairs()) {
        if (!inRange(l.x, l.z)) continue;
        const [mx, my] = toMap(l.x, l.z);
        const done = game.bossesDefeated.has(l.kind);
        ctx.fillStyle = done ? "rgba(255,255,255,0.75)" : "#e0334d";
        ctx.beginPath();
        ctx.arc(mx, my, size < 100 ? 5 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#fff";
        ctx.font = `bold ${size < 100 ? 8 : 9}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("☠", mx, my + 3);
      }

      const tracked = game.quests.tracked();
      const qid = tracked && tracked.state.status !== "complete" ? tracked.def.id : "";
      const qKey = `${qid}:${Math.round(px / 80)}:${Math.round(pz / 80)}`;
      if (qKey !== questKey) {
        questKey = qKey;
        questPos = questTargetOf(game);
      }
      if (questPos) {
        const dx = questPos[0] - px;
        const dz = questPos[1] - pz;
        const dist = Math.hypot(dx, dz);
        if (dist <= RADIUS) {
          const [mx, my] = toMap(questPos[0], questPos[1]);
          ctx.fillStyle = "#ffd23f";
          ctx.strokeStyle = "#7a4a00";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(mx, my, size < 100 ? 8 : 10, 0, Math.PI * 2);
          ctx.globalAlpha = 0.4;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.stroke();
          ctx.fillStyle = "#ffd23f";
          ctx.font = `900 ${size < 100 ? 10 : 11}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("!", mx, my + 3.5);
        } else if (dist > 0) {
          const ux = dx / dist;
          const uz = dz / dist;
          const edge = size / 2 - (size < 100 ? 9 : 11);
          ctx.save();
          ctx.translate(size / 2 + ux * edge, size / 2 + uz * edge);
          ctx.rotate(Math.atan2(ux, -uz));
          ctx.scale(size < 100 ? 0.55 : 0.65, size < 100 ? 0.55 : 0.65);
          ctx.fillStyle = "#ffd23f";
          ctx.strokeStyle = "#7a4a00";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, -9);
          ctx.lineTo(6, 6);
          ctx.lineTo(0, 3);
          ctx.lineTo(-6, 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      drawArrow(ctx, size / 2, size / 2, Math.PI - game.player.yaw, size < 100 ? 0.72 : 0.85);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = `900 ${size < 100 ? 8 : 9}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("N", size / 2, size < 100 ? 10 : 12);
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastDraw < INTERVAL_MS) return;
      lastDraw = now;
      draw();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [game, size]);

  return (
    <button
      type="button"
      data-testid="minimap"
      aria-label="Abrir mapa"
      onClick={onOpen}
      className="glass pointer-events-auto absolute overflow-hidden rounded-full p-0 active:scale-95"
      style={{
        right: "max(8px, env(safe-area-inset-right))",
        top: "calc(max(8px, env(safe-area-inset-top)) + 50px)",
        width: size,
        height: size,
        zIndex: 12,
      }}
    >
      <canvas ref={canvasRef} data-testid="minimap-canvas" className="block h-full w-full" />
    </button>
  );
}
