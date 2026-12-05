import { MonsterIcon, Portrait } from "../art";
import { useGame, useSnapshot } from "../useGame";
import { rewardText } from "./QuestsPanel";

export function NpcDialog({ npcId, onClose }: { npcId: string; onClose: () => void }) {
  const game = useGame();
  useSnapshot();
  const npc = game.npcs.find((n) => n.id === npcId);
  if (!npc) return null;
  const offers = game.quests.availableFrom(npc.id);

  return (
    <div className="absolute inset-0 z-30 flex items-end justify-center p-3" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass animate-pop-in flex w-full max-w-2xl gap-3 rounded-[28px] p-3" data-testid="npc-dialog">
        <div className="shrink-0 overflow-hidden rounded-2xl bg-white/20 ring-1 ring-white/60">
          <Portrait appearance={npc.appearance} size={88} expression="happy" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-black text-white text-outline">{npc.name}</div>
          <p className="text-sm font-semibold text-white/95 text-outline">“{npc.greeting}”</p>
          <div className="mt-2 space-y-1.5">
            {offers.length === 0 && <div className="text-xs font-bold text-white/85">Sem novas tarefas por agora. Volte mais tarde!</div>}
            {offers.map((q) => (
              <div key={q.id} className="flex items-center gap-2 rounded-2xl bg-white/15 p-1.5 ring-1 ring-white/40">
                <MonsterIcon kind={q.icon} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-black text-white text-outline">{q.title}</div>
                  <div className="truncate text-[10px] font-bold text-amber-100">{rewardText(q).join(" · ")}</div>
                </div>
                <button
                  className="pill-blue px-4 py-1 text-xs"
                  onClick={() => {
                    game.acceptQuest(q.id);
                  }}
                >
                  ACEITAR
                </button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-end">
            <button onClick={onClose} className="rounded-full bg-white/25 px-4 py-1 text-sm font-black text-white ring-1 ring-white/60">
              Até mais
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
