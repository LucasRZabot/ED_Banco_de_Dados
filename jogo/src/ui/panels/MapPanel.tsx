import { Skull } from "lucide-react";
import { BIOMES, BOSS_LAIRS, SAFE_ZONE, WAYPOINTS, WORLD_END } from "../../game/world/biomes";
import { useGame, useSnapshot } from "../useGame";
import { Panel } from "./Panel";

const BIOME_COLORS: Record<string, string> = {
  planicies: "linear-gradient(180deg,#8fdc6a,#4fae37)",
  floresta: "linear-gradient(180deg,#4fa85a,#2b7a3a)",
  vila: "linear-gradient(180deg,#b9cf86,#86a85a)",
  montanhas: "linear-gradient(180deg,#f4f8fc,#b9c9dc)",
};

export function MapPanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const pct = (x: number) => `${(x / WORLD_END) * 100}%`;
  const hint = s.tracked?.def.hintX;

  return (
    <Panel title="MAPA DE ETHER" onClose={onClose} wide testId="panel-map">
      <div className="relative mt-6 h-24 w-full">
        <div className="absolute inset-x-0 top-6 flex h-12 overflow-hidden rounded-2xl ring-2 ring-white/70">
          {BIOMES.map((b) => (
            <div key={b.id} className="relative h-full" style={{ width: pct(b.end - b.start), background: BIOME_COLORS[b.id] }}>
              <span className="absolute inset-x-1 bottom-1 truncate text-[10px] font-black text-white text-outline">{b.name}</span>
              <span className="absolute left-1 top-0.5 text-[9px] font-black text-white/90 text-outline">
                Nv {b.levels[0]}-{b.levels[1]}
              </span>
            </div>
          ))}
        </div>
        <div className="absolute top-6 h-12 rounded-xl border-2 border-dashed border-white/90" style={{ left: pct(SAFE_ZONE.start), width: pct(SAFE_ZONE.end - SAFE_ZONE.start) }} />
        {BOSS_LAIRS.map((l) => (
          <div key={l.kind} className="absolute -translate-x-1/2 text-center" style={{ left: pct(l.x), top: 0 }}>
            <Skull size={18} className={s.bossesDefeated.includes(l.kind) ? "text-white/60" : "text-rose-200"} />
          </div>
        ))}
        {hint !== undefined && (
          <div className="absolute -translate-x-1/2 animate-bounce text-lg" style={{ left: pct(hint), top: 76 }}>
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-900">MISSÃO</span>
          </div>
        )}
        <div
          className="absolute top-4 h-16 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_white]"
          style={{ left: pct(s.playerX) }}
        />
      </div>
      <div className="mt-4 text-xs font-black tracking-wider text-white text-outline">VIAGEM RÁPIDA</div>
      <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {WAYPOINTS.map((w) => {
          const known = s.discovered.includes(w.id);
          return (
            <button
              key={w.id}
              disabled={!known}
              onClick={() => {
                game.travel(w.id);
                onClose();
              }}
              className={`rounded-2xl px-3 py-2 text-left ring-1 ring-white/50 ${known ? "bg-white/20 active:scale-95" : "bg-white/5 opacity-50"}`}
            >
              <div className="text-sm font-black text-white text-outline">{known ? w.name : "???"}</div>
              <div className="text-[10px] font-bold text-white/80">{known ? "Toque para viajar" : "Explore para descobrir"}</div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}
