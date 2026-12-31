import type { QuestDef } from "../../game/quests/defs";
import { formatMoney } from "../../game/loot/items";
import { pointsLabel } from "../../game/stats/attributes";
import { NPCS } from "../../game/world/npcs";
import { MonsterIcon } from "../art";
import { useGame, useSnapshot } from "../useGame";
import { Panel } from "./Panel";

export function rewardText(def: QuestDef): string[] {
  const r = def.rewards;
  const out = [`+${r.xp} XP`, `+${formatMoney(r.coins)}`];
  if (r.potions) out.push(`+${r.potions} Poção${r.potions > 1 ? "es" : ""}`);
  if (r.attrPoints) out.push(pointsLabel(r.attrPoints));
  if (r.item) out.push(r.item.label);
  return out;
}

export function QuestsPanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const sideAvailable = NPCS.filter((n) => n.role === "quest").flatMap((n) => game.quests.availableFrom(n.id).map((q) => ({ q, npc: n.name })));

  return (
    <Panel title="MISSÕES" onClose={onClose} wide testId="panel-quests">
      <div className="space-y-2">
        {s.active.map(({ def, progress, complete }) => (
          <div key={def.id} className={`glass flex gap-3 rounded-3xl p-3 ${complete ? "ring-2 ring-amber-300" : ""}`}>
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/20">
              <MonsterIcon kind={def.icon} size={60} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-black italic tracking-wider text-sky-100 text-outline">
                {def.kind === "main" ? `MISSÃO ${def.number}` : def.kind === "daily" ? "DIÁRIA" : "SECUNDÁRIA"}
              </div>
              <div className="text-base font-black text-white text-outline">{def.title}</div>
              <p className="text-[12px] font-semibold leading-snug text-white/90">{def.description}</p>
              {def.objectives.map((o, i) => (
                <div key={i} className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/30">
                    <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-white" style={{ width: `${(Math.min(progress[i], o.count) / o.count) * 100}%` }} />
                  </div>
                  <span className="w-40 text-right text-[11px] font-black text-white text-outline">
                    {o.label}: {Math.min(progress[i], o.count)}/{o.count}
                  </span>
                </div>
              ))}
              <div className="mt-1 flex flex-wrap gap-1">
                {rewardText(def).map((r) => (
                  <span key={r} className="rounded-full bg-amber-300/30 px-2 py-0.5 text-[10px] font-black text-amber-50 ring-1 ring-amber-200/60">
                    {r}
                  </span>
                ))}
              </div>
              {complete && (
                <button className="pill-blue mt-2 px-5 py-1 text-sm" onClick={() => game.claimQuest(def.id)}>
                  RESGATAR
                </button>
              )}
            </div>
          </div>
        ))}
        {sideAvailable.length > 0 && (
          <div className="pt-1">
            <div className="mb-1 text-xs font-black tracking-wider text-white text-outline">DISPONÍVEIS NA VILA</div>
            {sideAvailable.map(({ q, npc }) => (
              <div key={q.id} className="mb-1 flex items-center justify-between rounded-2xl bg-white/15 px-3 py-2 ring-1 ring-white/40">
                <span className="text-sm font-bold text-white text-outline">{q.title}</span>
                <span className="text-[11px] font-bold text-white/85">Fale com {npc}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}
