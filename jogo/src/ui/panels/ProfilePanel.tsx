import { Plus } from "lucide-react";
import { getClass } from "../../game/classes/registry";
import { formatMoney } from "../../game/loot/items";
import { ATTR_BAR_MAX, ATTR_INFO, ATTRIBUTES, MAX_LEVEL, POINTS_PER_LEVEL } from "../../game/stats/attributes";
import { Portrait } from "../art";
import { useGame, useSnapshot } from "../useGame";
import { Panel } from "./Panel";

export function ProfilePanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const cls = getClass(s.classId);
  const stats = [
    ["Vida", `${s.maxHp}`],
    ["Dano base", `${Math.round(game.player.baseDamage(s.equipped.weapon?.damageMult ?? 1))}`],
    ["Crítico", `${Math.round(s.stats.critChance * 100)}% · x${s.stats.critMult.toFixed(2)}`],
    ["Vel. ataque", `x${s.stats.attackSpeed.toFixed(2)}`],
    ["Defesa", `${Math.round(s.stats.defense * 100)}%`],
    ["Movimento", `${Math.round(s.stats.speed)}`],
  ];
  return (
    <Panel title="PERFIL & ATRIBUTOS" onClose={onClose} wide testId="panel-profile">
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex shrink-0 flex-col items-center gap-2 sm:w-44">
          <div className="overflow-hidden rounded-3xl bg-gradient-to-b from-white/30 to-white/5 ring-1 ring-white/60">
            <Portrait appearance={cls.appearance} size={128} expression="happy" />
          </div>
          <div className="text-center">
            <div className="text-xl font-black text-white text-outline">{cls.title}</div>
            <div className="text-sm font-bold text-white/90 text-outline">
              Nível {s.level}/{MAX_LEVEL} · Estágio E{s.prestige}
            </div>
          </div>
          <div className="w-full">
            <div className="h-2 overflow-hidden rounded-full bg-white/30">
              <div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-300" style={{ width: `${(s.xp / s.xpNext) * 100}%` }} />
            </div>
            <div className="mt-0.5 text-center text-[11px] font-bold text-white text-outline">
              XP {s.xp}/{s.xpNext}
            </div>
          </div>
          <div className="glass w-full rounded-2xl p-2 text-center">
            <div className="text-[11px] font-extrabold text-white text-outline">PONTOS DISPONÍVEIS</div>
            <div className="mt-1 flex min-h-5 flex-wrap justify-center gap-1.5">
              {Array.from({ length: Math.min(s.attrPoints, 15) }).map((_, i) => (
                <span
                  key={i}
                  className="animate-orb h-4 w-4 rounded-full"
                  style={{ background: "radial-gradient(circle at 35% 30%, #ffffff, #8fd3ff 45%, #2f86e8)", animationDelay: `${i * 0.12}s` }}
                />
              ))}
              {s.attrPoints === 0 && <span className="text-[11px] font-bold text-white/80">Suba de nível para ganhar {POINTS_PER_LEVEL === 1 ? "1 ponto" : `${POINTS_PER_LEVEL} pontos`}</span>}
              {s.attrPoints > 15 && <span className="text-xs font-black text-white">+{s.attrPoints - 15}</span>}
            </div>
          </div>
        </div>

        <div className="flex-1">
          <div className="glass rounded-3xl px-4 py-3">
            {ATTRIBUTES.map((k) => (
              <div key={k} className="flex items-center gap-2 py-1.5">
                <div className="w-24 shrink-0">
                  <div className="text-[12px] font-black tracking-wider text-white text-outline">{ATTR_INFO[k].label}</div>
                  <div className="text-[9px] font-semibold leading-tight text-white/80">{ATTR_INFO[k].desc}</div>
                </div>
                <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-slate-700/40 ring-1 ring-white/40">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-200 transition-[width] duration-300"
                    style={{ width: `${Math.min(1, s.attrs[k] / ATTR_BAR_MAX) * 100}%` }}
                  />
                </div>
                <div className="w-8 text-right text-sm font-black text-white text-outline">{s.attrs[k]}</div>
                <button
                  data-testid={`add-${k}`}
                  disabled={s.attrPoints <= 0}
                  onClick={() => game.allocate(k)}
                  className="flex h-7 w-7 items-center justify-center rounded-full text-white ring-1 ring-white/70 transition active:scale-90 disabled:opacity-30"
                  style={{ background: s.attrPoints > 0 ? "linear-gradient(180deg,#5fb4ff,#1f7ae0)" : "rgba(255,255,255,0.2)" }}
                >
                  <Plus size={16} strokeWidth={3} />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {stats.map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/15 px-3 py-1.5 ring-1 ring-white/40">
                <div className="text-[10px] font-bold text-white/80">{k}</div>
                <div className="text-sm font-black text-white text-outline">{v}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-2">
            <button
              data-testid="btn-respec"
              onClick={() => game.respecAttributes()}
              className="rounded-full bg-white/20 px-4 py-2 text-sm font-black text-white ring-1 ring-white/60 active:scale-95"
            >
              Resetar Atributos ({formatMoney(s.respecCost)})
            </button>
            {s.canPrestige && (
              <button
                data-testid="btn-prestige"
                onClick={() => game.advancePrestige()}
                className="pill-blue px-4 py-2 text-sm tracking-wide active:scale-95"
              >
                PRESTÍGIO / AVANÇAR ESTÁGIO
              </button>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
