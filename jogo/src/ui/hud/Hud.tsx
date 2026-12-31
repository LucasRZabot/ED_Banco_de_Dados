import { Backpack, Map as MapIcon, Moon, ScrollText, Settings, Sun, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getClass } from "../../game/classes/registry";
import { formatMoney } from "../../game/loot/items";
import { POINTS_PER_LEVEL, pointsLabel } from "../../game/stats/attributes";
import { Portrait, MonsterIcon } from "../art";
import { detectMobile } from "../../game/core/mobile";
import { useGame, useSnapshot } from "../useGame";
import type { PanelId } from "../panels/types";
import { Minimap } from "./Minimap";

function Bar({ value, max, color, label, height = 12, showText = true }: { value: number; max: number; color: string; label?: string; height?: number; showText?: boolean }) {
  const pct = Math.max(0, Math.min(1, value / Math.max(1, max))) * 100;
  return (
    <div className="relative w-full overflow-hidden rounded-full bg-slate-900/35 ring-1 ring-white/50" style={{ height }}>
      <div className="h-full rounded-full transition-[width] duration-150 ease-out" style={{ width: `${pct}%`, background: color }} />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-full bg-white/25" />
      {showText && (
        <div className="absolute inset-0 flex items-center justify-between px-2 text-[9px] font-black leading-none text-white text-outline">
          <span>{label}</span>
          <span>
            {Math.ceil(value)}/{max}
          </span>
        </div>
      )}
    </div>
  );
}

function MenuButton({ onClick, children, badge, label, testId }: { onClick: () => void; children: React.ReactNode; badge?: number; label: string; testId?: string }) {
  return (
    <button
      data-testid={testId}
      aria-label={label}
      onClick={onClick}
      className="glass relative flex h-10 w-10 items-center justify-center rounded-full text-white active:scale-90"
    >
      <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">{children}</span>
      {badge ? (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-slate-900 ring-2 ring-white animate-orb">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

export function Hud({ open }: { open: (p: PanelId) => void }) {
  const game = useGame();
  const s = useSnapshot();
  const cls = getClass(s.classId);
  const q = s.tracked;
  const [biomeBanner, setBiomeBanner] = useState<string | null>(null);
  const lastBiome = useRef(s.biome);
  const finePointer = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
  const mobile = detectMobile();

  useEffect(() => {
    if (lastBiome.current === s.biome) return;
    lastBiome.current = s.biome;
    setBiomeBanner(s.biome);
    const id = setTimeout(() => setBiomeBanner(null), 2600);
    return () => clearTimeout(id);
  }, [s.biome]);

  const objective = q?.def.objectives[0];

  return (
    <div className="pointer-events-none absolute inset-0 select-none">
      {/* Player status */}
      <div
        className="glass pointer-events-auto absolute flex items-center gap-2 rounded-2xl p-1.5 pr-3"
        style={{ left: "max(8px, env(safe-area-inset-left))", top: "max(8px, env(safe-area-inset-top))", width: 228 }}
        onClick={() => open("profile")}
      >
        <div className="relative shrink-0">
          <div className="h-12 w-12 overflow-hidden rounded-full bg-gradient-to-b from-sky-200/80 to-emerald-200/60 ring-2 ring-white/80">
            <Portrait appearance={cls.appearance} size={48} />
          </div>
          <span className="absolute -bottom-1 -right-1 rounded-full px-1.5 text-[10px] font-black text-white ring-2 ring-white" style={{ background: s.accent }}>
            {s.level}
          </span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <Bar value={s.hp} max={s.maxHp} color="linear-gradient(90deg,#ff5a6e,#ff8a5a)" label="HP" height={13} />
          <Bar value={s.stamina} max={s.maxStamina} color="linear-gradient(90deg,#ffc93c,#c6f05a)" label="EST" height={9} showText={false} />
          {s.usesMana && <Bar value={s.mana} max={s.maxMana} color="linear-gradient(90deg,#3d8bff,#7fd4ff)" label="MP" height={9} showText={false} />}
          <Bar value={s.xp} max={s.xpNext} color="linear-gradient(90deg,#a46bff,#e0a6ff)" height={5} showText={false} />
          <div className="text-[10px] font-black leading-none text-white text-outline">
            Nv {s.level} • E{s.prestige}
          </div>
        </div>
      </div>

      {/* Day / night */}
      <div
        data-testid="day-night-hud"
        className="glass absolute flex items-center gap-1.5 rounded-2xl px-2.5 py-1"
        style={{ left: "max(8px, env(safe-area-inset-left))", top: "calc(max(8px, env(safe-area-inset-top)) + 86px)" }}
      >
        {s.night ? <Moon size={14} className="text-indigo-100" /> : <Sun size={14} className="text-amber-200" />}
        <div className="leading-tight">
          <div className="text-[10px] font-black tracking-wide text-white text-outline">{s.night ? "NOITE" : s.dayPhase === "dusk" ? "ANOITECENDO" : s.dayPhase === "dawn" ? "AMANHECENDO" : "DIA"}</div>
          {s.night && <div className="max-w-[240px] text-[9px] font-bold leading-snug text-indigo-100 text-outline">{s.nightLabel}</div>}
        </div>
      </div>

      {/* Mission card (reference: "MISSÃO 1" glass card) */}
      {q && objective && (
        <button
          data-testid="quest-card"
          onClick={() => open("quests")}
          className={`glass pointer-events-auto absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-2xl py-1.5 pl-1.5 pr-3 text-left ${q.complete ? "ring-2 ring-amber-300" : ""}`}
          style={{ top: "max(8px, env(safe-area-inset-top))", minWidth: 200, maxWidth: "36vw" }}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20">
            <MonsterIcon kind={q.def.icon} size={42} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-black italic leading-none tracking-wide text-white text-outline">
              {q.def.kind === "main" ? `MISSÃO ${q.def.number}` : q.def.kind === "daily" ? "DIÁRIA" : "SECUNDÁRIA"}
            </div>
            {q.def.objectives.map((o, i) => (
              <div key={i} className="mt-0.5 truncate text-[11px] font-bold leading-tight text-white text-outline">
                {o.label}: {Math.min(q.progress[i], o.count)}/{o.count}
              </div>
            ))}
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/30">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-300 to-white transition-[width] duration-300"
                style={{ width: `${(Math.min(q.progress[0], objective.count) / objective.count) * 100}%` }}
              />
            </div>
          </div>
        </button>
      )}

      {/* Boss bar */}
      {s.boss && (
        <div data-testid="boss-bar" className="absolute left-1/2 w-[min(520px,60vw)] -translate-x-1/2 animate-pop-in" style={{ top: 74 }}>
          <div className="mb-0.5 text-center text-sm font-black tracking-wider text-white text-outline">
            {s.boss.name.toUpperCase()} <span className="text-amber-200">Nv {s.boss.level}</span>
          </div>
          <Bar value={s.boss.hp} max={s.boss.maxHp} color="linear-gradient(90deg,#b31f3a,#ff5a5a)" height={14} />
        </div>
      )}

      {/* Top right: money + menu */}
      <div className="pointer-events-auto absolute flex items-center gap-1.5" style={{ right: "max(8px, env(safe-area-inset-right))", top: "max(8px, env(safe-area-inset-top))" }}>
        <div className="glass mr-1 rounded-full px-3 py-1.5 text-sm font-black text-amber-100 text-outline" data-testid="coins">
          {formatMoney(s.coins)}
        </div>
        <MenuButton testId="menu-profile" label="Perfil" onClick={() => open("profile")} badge={s.attrPoints}>
          <User size={19} />
        </MenuButton>
        <MenuButton testId="menu-inventory" label="Inventário" onClick={() => open("inventory")}>
          <Backpack size={19} />
        </MenuButton>
        <MenuButton testId="menu-quests" label="Missões" onClick={() => open("quests")} badge={s.claims.length}>
          <ScrollText size={19} />
        </MenuButton>
        <MenuButton testId="menu-map" label="Mapa" onClick={() => open("map")}>
          <MapIcon size={19} />
        </MenuButton>
        <MenuButton testId="menu-options" label="Opções" onClick={() => open("options")}>
          <Settings size={19} />
        </MenuButton>
      </div>

      <Minimap onOpen={() => open("map")} />

      {/* Toasts */}
      <div className="absolute flex flex-col gap-1" style={{ left: "max(8px, env(safe-area-inset-left))", top: 132 }}>
        {s.toasts.slice(-4).map((t) => (
          <div key={t.id} className="animate-float-up w-fit max-w-[52vw] rounded-full bg-slate-900/35 px-3 py-1 text-[12px] font-extrabold backdrop-blur-sm text-outline" style={{ color: t.color }}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Biome title */}
      {biomeBanner && (
        <div className="absolute inset-x-0 top-[28%] text-center animate-float-up">
          <div className="text-3xl font-black italic tracking-wide text-white text-outline">{biomeBanner}</div>
        </div>
      )}

      {/* "A gosma grudou!" (reference caption) */}
      {s.goo && (
        <div className="absolute inset-x-0 bottom-[13%] text-center animate-pop-in" data-testid="goo">
          <span className="text-3xl font-black text-white text-outline sm:text-5xl">A gosma grudou!</span>
        </div>
      )}

      {s.levelUp && (
        <div className="absolute inset-x-0 top-[22%] text-center animate-pop-in">
          <div className="shine-text text-5xl font-black italic drop-shadow-[0_3px_0_rgba(0,0,0,0.3)]">NÍVEL {s.level}!</div>
          <div className="mt-1 text-sm font-extrabold text-white text-outline">{pointsLabel(POINTS_PER_LEVEL)}</div>
        </div>
      )}

      {s.canPrestige && (
        <button
          data-testid="prestige-banner"
          onClick={() => open("profile")}
          className="glass pointer-events-auto absolute left-1/2 top-[18%] -translate-x-1/2 rounded-2xl px-4 py-2 text-center"
        >
          <div className="text-sm font-black text-amber-200 text-outline">NÍVEL 500 — PRESTÍGIO DISPONÍVEL</div>
          <div className="text-[11px] font-bold text-white text-outline">Abra o Perfil para avançar de estágio</div>
        </button>
      )}

      {!mobile && (s.classId !== "aldeao" || s.itemSkills.weapon || s.itemSkills.armor || s.itemSkills.trinket) && (
        <div className="pointer-events-auto absolute bottom-10 left-1/2 flex -translate-x-1/2 gap-2" data-testid="skill-bar">
          {s.classId !== "aldeao" &&
            s.skills.map((sk, i) => (
              <button
                key={sk.name}
                data-testid={`skill-${i + 1}`}
                onClick={() => {
                  const action = i === 0 ? "skill1" : "skill2";
                  game.input.press(action, "hud");
                  game.input.release(action, "hud");
                }}
                className="relative flex h-14 w-14 flex-col items-center justify-center overflow-hidden rounded-2xl text-white glass"
                title={`${sk.name} (${i + 1})`}
              >
                {sk.cd > 0 && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{ background: `conic-gradient(rgba(15,25,45,0.55) ${sk.cd * 360}deg, transparent 0deg)` }}
                  />
                )}
                <span className="relative text-[10px] font-black">{i + 1}</span>
                <span className="relative max-w-[52px] truncate px-0.5 text-[8px] font-bold leading-tight">{sk.name}</span>
              </button>
            ))}
          {(
            [
              ["weapon", "3", "item-skill", s.itemSkills.weapon],
              ["armor", "4", "armor-skill", s.itemSkills.armor],
              ["trinket", "5", "trinket-skill", s.itemSkills.trinket],
            ] as const
          ).map(([slot, key, testId, sk]) =>
            sk ? (
              <button
                key={slot}
                data-testid={testId}
                onClick={() => game.useItemSkill(slot)}
                className="relative flex h-14 w-14 flex-col items-center justify-center overflow-hidden rounded-2xl text-white glass"
                title={`${sk.name} (${key})`}
              >
                {sk.cd > 0 && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{ background: `conic-gradient(rgba(15,25,45,0.55) ${sk.cd * 360}deg, transparent 0deg)` }}
                  />
                )}
                <span className="relative text-[10px] font-black">{key}</span>
                <span className="relative max-w-[52px] truncate px-0.5 text-[8px] font-bold leading-tight">{sk.name}</span>
              </button>
            ) : null,
          )}
        </div>
      )}

      {finePointer && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/30 px-3 py-1 text-[11px] font-bold text-white/90 backdrop-blur-sm">
          WASD mover · Mouse/setas câmera · Espaço pular · J/Clique atacar · 1/2 habilidades · 3/4/5 item · Shift/K rolar · Q poção · E interagir · G mouse livre · P/I/L/M/O menus
        </div>
      )}
    </div>
  );
}
