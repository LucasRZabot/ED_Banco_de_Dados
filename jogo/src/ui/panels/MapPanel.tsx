import { useEffect, useMemo, useRef } from "react";
import { BIOMES } from "../../game/world/biomes";
import { biomeAt, findNearestSpawn, getLairs, getWaypoints, getWorldSeed, heightAt } from "../../game/world/terrain";
import { useGame, useSnapshot } from "../useGame";
import { Panel } from "./Panel";

const SIZE = 340;
const RANGE = 1500;
const CELLS = 85;

const BIOME_RGB: Record<string, [number, number, number]> = {
  vila: [185, 207, 134],
  planicies: [120, 206, 82],
  floresta: [58, 142, 70],
  ruinas: [170, 176, 128],
  montanhas: [214, 226, 238],
};

let terrainCache: { seed: number; canvas: HTMLCanvasElement } | null = null;

function terrainLayer(): HTMLCanvasElement {
  const seed = getWorldSeed();
  if (terrainCache && terrainCache.seed === seed) return terrainCache.canvas;
  const c = document.createElement("canvas");
  c.width = c.height = CELLS;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(CELLS, CELLS);
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      const x = ((i + 0.5) / CELLS - 0.5) * RANGE * 2;
      const z = ((j + 0.5) / CELLS - 0.5) * RANGE * 2;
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
  ctx.putImageData(img, 0, 0);
  terrainCache = { seed, canvas: c };
  return c;
}

export function MapPanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const ref = useRef<HTMLCanvasElement>(null);

  const questTarget = useMemo(() => {
    const o = s.tracked?.def.objectives[0];
    if (!o || s.tracked?.complete) return null;
    const kind = o.type === "kill" ? o.target : o.tag === "adaga_incomum" ? "goblin" : null;
    if (!kind) return null;
    return findNearestSpawn(kind, s.playerX, s.playerZ);
  }, [s.tracked?.def.id, s.tracked?.complete, Math.round(s.playerX / 100), Math.round(s.playerZ / 100)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(terrainLayer(), 0, 0, SIZE, SIZE);
    const px = (x: number) => (x / (RANGE * 2) + 0.5) * SIZE;
    const inside = (x: number, z: number) => Math.abs(x) < RANGE && Math.abs(z) < RANGE;

    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(px(0), px(0), (66 / (RANGE * 2)) * SIZE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const l of getLairs()) {
      if (!inside(l.x, l.z)) continue;
      const done = s.bossesDefeated.includes(l.kind);
      ctx.fillStyle = done ? "rgba(255,255,255,0.7)" : "#e0334d";
      ctx.beginPath();
      ctx.arc(px(l.x), px(l.z), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("☠", px(l.x), px(l.z) + 3.5);
    }
    for (const w of getWaypoints()) {
      if (!inside(w.x, w.z)) continue;
      const known = s.discovered.includes(w.id);
      ctx.fillStyle = known ? "#5fe6ff" : "rgba(255,255,255,0.35)";
      ctx.save();
      ctx.translate(px(w.x), px(w.z));
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }
    if (questTarget && inside(questTarget[0], questTarget[1])) {
      const x = px(questTarget[0]);
      const y = px(questTarget[1]);
      ctx.fillStyle = "#ffd23f";
      ctx.strokeStyle = "#7a4a00";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.globalAlpha = 0.35;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.fillStyle = "#ffd23f";
      ctx.font = "900 11px sans-serif";
      ctx.fillText("!", x, y + 4);
    }
    // player arrow, pointing where the camera looks (north = -z)
    const ax = px(Math.max(-RANGE, Math.min(RANGE, s.playerX)));
    const ay = px(Math.max(-RANGE, Math.min(RANGE, s.playerZ)));
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(Math.PI - s.heading);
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
  }, [s.playerX, s.playerZ, s.heading, s.discovered, s.bossesDefeated, questTarget]);

  const waypoints = getWaypoints();
  const dist = questTarget ? Math.round(Math.hypot(questTarget[0] - s.playerX, questTarget[1] - s.playerZ)) : null;

  return (
    <Panel title="MAPA DE ETHER" onClose={onClose} wide testId="panel-map">
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <div className="relative shrink-0 self-center overflow-hidden rounded-2xl ring-2 ring-white/70" style={{ width: SIZE, height: SIZE, maxWidth: "100%" }}>
          <canvas ref={ref} data-testid="map-canvas" style={{ width: SIZE, height: SIZE }} />
          <div className="pointer-events-none absolute left-2 top-1 text-[10px] font-black text-white text-outline">N</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-black tracking-wider text-white text-outline">REGIÕES</div>
          <div className="mt-1 grid grid-cols-1 gap-1 text-[11px] font-bold text-white text-outline">
            {(["planicies", "floresta", "ruinas", "montanhas"] as const).map((id) => (
              <div key={id} className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-white/80" style={{ background: `rgb(${BIOME_RGB[id].join(",")})` }} />
                {BIOMES[id].name}
              </div>
            ))}
            <div className="mt-1 text-white/80">Quanto mais longe da vila, mais fortes os monstros.</div>
            {dist !== null && <div className="text-amber-200">Missão ativa: ~{dist} m (marcador amarelo)</div>}
            <div className="text-white/70">
              Posição: {Math.round(s.playerX)}, {Math.round(s.playerZ)} · Semente {s.seed}
            </div>
          </div>
          <div className="mt-2 text-xs font-black tracking-wider text-white text-outline">VIAGEM RÁPIDA</div>
          <div className="mt-1 grid grid-cols-2 gap-1.5">
            {waypoints.map((w) => {
              const known = s.discovered.includes(w.id);
              return (
                <button
                  key={w.id}
                  data-testid={`travel-${w.id}`}
                  disabled={!known}
                  onClick={() => {
                    game.travel(w.id);
                    onClose();
                  }}
                  className={`rounded-xl px-2 py-1.5 text-left ring-1 ring-white/50 ${known ? "bg-white/20 active:scale-95" : "bg-white/5 opacity-50"}`}
                >
                  <div className="text-[12px] font-black text-white text-outline">{known ? w.name : "???"}</div>
                  <div className="text-[9px] font-bold text-white/80">{known ? "Toque para viajar" : "Explore para descobrir"}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </Panel>
  );
}
