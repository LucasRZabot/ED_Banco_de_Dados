import { MonsterIcon } from "./art";
import { rewardText } from "./panels/QuestsPanel";
import { useGame, useSnapshot } from "./useGame";

/** Animated "MISSÃO CONCLUÍDA!" banner with the claim button. */
export function QuestBanner() {
  const game = useGame();
  const s = useSnapshot();
  const def = s.claims[0];
  if (!def) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[16%] z-20 flex justify-center px-3">
      <div key={def.id} className="glass pointer-events-auto animate-pop-in relative w-full max-w-md overflow-hidden rounded-[28px] px-4 py-3 text-center" data-testid="quest-banner">
        <div className="absolute -inset-x-10 -top-20 h-40 rotate-6 bg-gradient-to-b from-amber-200/40 to-transparent blur-xl" />
        <div className="shine-text relative text-3xl font-black italic tracking-wide drop-shadow-[0_2px_0_rgba(0,0,0,0.25)] sm:text-4xl">MISSÃO CONCLUÍDA!</div>
        <div className="relative mt-1 flex items-center justify-center gap-2">
          <MonsterIcon kind={def.icon} size={44} />
          <div className="text-left">
            <div className="text-[11px] font-black text-sky-100 text-outline">
              {def.kind === "main" ? `MISSÃO ${def.number}` : def.kind === "daily" ? "DIÁRIA" : "SECUNDÁRIA"}
            </div>
            <div className="text-lg font-black leading-tight text-white text-outline">{def.title}</div>
          </div>
        </div>
        <div className="relative mt-2 flex flex-wrap justify-center gap-1">
          {rewardText(def).map((r) => (
            <span key={r} className="rounded-full bg-amber-300/35 px-2 py-0.5 text-[11px] font-black text-amber-50 ring-1 ring-amber-200/70 text-outline">
              {r}
            </span>
          ))}
        </div>
        <button data-testid="claim" className="pill-blue relative mt-3 px-8 py-2 text-base tracking-wider active:scale-95" onClick={() => game.claimQuest(def.id)}>
          RESGATAR
        </button>
      </div>
    </div>
  );
}
