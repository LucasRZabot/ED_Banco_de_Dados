import { useEffect, useMemo, useRef, useState } from "react";
import { getClass, listSelectableClasses } from "../game/classes/registry";
import type { ClassDef } from "../game/classes/types";
import { Game } from "../game/Game";
import { drawHumanoid, type Pose } from "../game/render/humanoid";
import { ATTR_INFO, ATTRIBUTES } from "../game/stats/attributes";
import { CanvasArt } from "./CanvasArt";
import { useGame } from "./useGame";

function ClassPreview({ cls, size }: { cls: ClassDef; size: number }) {
  return (
    <CanvasArt
      width={size}
      height={Math.round(size * 1.15)}
      draw={(ctx, t, w, h) => {
        const cycle = t % 2.6;
        const attacking = cycle > 1.8 && cycle < 1.8 + cls.attack.duration * 1.6;
        const pose: Pose = {
          t,
          walk: 0,
          speed: 0,
          airborne: false,
          attack: attacking ? (cycle - 1.8) / (cls.attack.duration * 1.6) : -1,
          combo: Math.floor(t / 2.6),
          roll: -1,
          expression: attacking ? "angry" : "neutral",
          flash: 0,
        };
        const glow = ctx.createRadialGradient(w / 2, h * 0.9, 4, w / 2, h * 0.9, w * 0.45);
        glow.addColorStop(0, `${cls.accent}66`);
        glow.addColorStop(1, `${cls.accent}00`);
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "rgba(20,50,20,0.25)";
        ctx.beginPath();
        ctx.ellipse(w / 2, h * 0.9, w * 0.2, w * 0.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(w / 2 - 6, h * 0.9);
        const k = h / 175;
        ctx.scale(k, k);
        drawHumanoid(ctx, cls.appearance, pose);
      }}
    />
  );
}

export function ClassSelect() {
  const game = useGame();
  const classes = useMemo(() => listSelectableClasses(), []);
  const [index, setIndex] = useState(1);
  const [slots, setSlots] = useState(() => Game.listSlots());
  const [slot, setSlot] = useState(1);
  const [picking, setPicking] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const selected = classes[index];
  const compact = typeof window !== "undefined" && window.innerHeight < 480;
  const cardW = compact ? 168 : 220;
  const current = slots[slot - 1];

  useEffect(() => {
    const el = scroller.current?.children[1] as HTMLElement | undefined;
    if (el && scroller.current) scroller.current.scrollLeft = el.offsetLeft + el.offsetWidth / 2 - scroller.current.clientWidth / 2;
  }, []);

  const scrollTo = (i: number) => {
    setIndex(i);
    const el = scroller.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-sky-900/10 via-transparent to-emerald-950/30 px-3 py-[max(10px,env(safe-area-inset-top))]">
      <div className="mt-1 text-center animate-pop-in">
        <div className={`font-black italic tracking-tight text-white text-outline ${compact ? "text-3xl" : "text-5xl"}`}>
          ETHER <span className="text-sky-200">2050</span>
        </div>
        <div className={`mt-1 font-semibold text-white/95 text-outline ${compact ? "text-xs" : "text-sm"}`}>
          Você é apenas um aldeão das planícies. Escolha seu destino.
        </div>
      </div>

      <div
        ref={scroller}
        className="no-scrollbar flex w-full max-w-5xl snap-x snap-mandatory gap-3 overflow-x-auto py-2"
        style={{ touchAction: "pan-x", paddingInline: `calc(50% - ${cardW / 2}px)` }}
        onScroll={(e) => {
          const el = e.currentTarget;
          const center = el.scrollLeft + el.clientWidth / 2;
          let best = 0;
          let bestD = Infinity;
          Array.from(el.children).forEach((c, i) => {
            const ce = c as HTMLElement;
            const d = Math.abs(ce.offsetLeft + ce.offsetWidth / 2 - center);
            if (d < bestD) {
              bestD = d;
              best = i;
            }
          });
          if (best !== index) setIndex(best);
        }}
      >
        {classes.map((c, i) => {
          const active = i === index;
          return (
            <button
              key={c.id}
              onClick={() => scrollTo(i)}
              className={`glass relative shrink-0 snap-center overflow-hidden rounded-3xl text-left transition-all duration-300 ${
                active ? "scale-100 opacity-100" : "scale-90 opacity-70"
              }`}
              style={{
                width: cardW,
                boxShadow: active ? `0 0 0 2px ${c.accent}, 0 0 30px ${c.accent}88` : undefined,
              }}
            >
              <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent" />
              <div className="flex justify-center">
                <ClassPreview cls={c} size={compact ? 120 : 170} />
              </div>
              <div className="px-3 pb-3">
                <div className={`font-black tracking-wide text-white text-outline ${compact ? "text-xl" : "text-2xl"}`}>{c.title}</div>
                {!compact && <p className="mt-1 line-clamp-3 text-[12px] font-semibold leading-snug text-white/90 text-outline">{c.description}</p>}
                <div className="mt-2 flex flex-wrap gap-1">
                  {c.traits.map((t) => (
                    <span key={t} className="rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-bold text-white text-outline">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex w-full max-w-xl flex-col items-center gap-2 pb-[max(8px,env(safe-area-inset-bottom))]">
        <div className="grid w-full grid-cols-3 gap-2" data-testid="save-slots">
          {slots.map((info, i) => {
            const n = i + 1;
            const active = slot === n;
            return (
              <button
                key={n}
                data-testid={`slot-${n}`}
                onClick={() => {
                  setSlot(n);
                  setPicking(false);
                }}
                className={`glass rounded-2xl px-2 py-2 text-left ${active ? "ring-2 ring-sky-200" : ""}`}
              >
                <div className="text-[10px] font-black text-white/80 text-outline">SLOT {n}</div>
                {info ? (
                  <>
                    <div className="truncate text-[12px] font-black text-white text-outline">{getClass(info.classId).name}</div>
                    <div className="text-[11px] font-bold text-white/90 text-outline">
                      Nv {info.level} · E{info.prestige}
                    </div>
                  </>
                ) : (
                  <div className="text-[12px] font-bold text-white/80 text-outline">Vazio</div>
                )}
              </button>
            );
          })}
        </div>
        {!compact && picking && (
          <div className="glass grid w-full grid-cols-7 gap-1 rounded-2xl px-3 py-2">
            {ATTRIBUTES.map((k) => (
              <div key={k} className="text-center">
                <div className="text-[9px] font-extrabold text-white/90 text-outline">{ATTR_INFO[k].label.slice(0, 4)}</div>
                <div className="mx-auto mt-1 flex h-10 w-2 flex-col justify-end overflow-hidden rounded-full bg-white/30">
                  <div
                    className="w-full rounded-full bg-gradient-to-t from-sky-500 to-sky-200 transition-all duration-300"
                    style={{ height: `${(selected.baseAttributes[k] / 10) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {current && !picking && (
            <button
              data-testid="continue-slot"
              className="glass rounded-full px-4 py-2 text-sm font-extrabold text-white text-outline"
              onClick={() => game.continueSave(slot)}
            >
              Continuar
            </button>
          )}
          {!picking && (
            <button
              data-testid="new-game"
              className="pill-blue px-5 py-2 text-sm tracking-wide active:scale-95"
              onClick={() => setPicking(true)}
            >
              Novo Jogo
            </button>
          )}
          {picking && (
            <button
              data-testid="start"
              className="pill-blue px-7 py-2.5 text-base tracking-wide active:scale-95"
              onClick={() => game.chooseClass(selected.id, slot)}
            >
              TORNAR-SE {selected.title}
            </button>
          )}
          {current && (
            <button
              data-testid="delete-slot"
              className="rounded-full bg-rose-500/70 px-4 py-2 text-sm font-extrabold text-white ring-1 ring-white/60"
              onClick={() => {
                Game.deleteSlot(slot);
                setSlots(Game.listSlots());
                setPicking(false);
              }}
            >
              Apagar Slot
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
