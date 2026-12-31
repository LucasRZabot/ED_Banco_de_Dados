import { ArrowUp, MessageCircle, Package, ShoppingBag, Sparkles, Swords } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { Action } from "../../game/core/input";
import { detectMobile } from "../../game/core/mobile";
import { useGame, useSnapshot } from "../useGame";

function Joystick() {
  const game = useGame();
  const zone = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [state, setState] = useState<{ ox: number; oy: number; dx: number; dy: number } | null>(null);
  const R = 52;

  const update = (cx: number, cy: number, ox: number, oy: number) => {
    let dx = cx - ox;
    let dy = cy - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    game.input.joystickX = dx / R;
    game.input.joystickY = -dy / R;
    setState({ ox, oy, dx, dy });
  };

  const end = () => {
    pointer.current = null;
    game.input.joystickX = 0;
    game.input.joystickY = 0;
    setState(null);
  };

  return (
    <div
      ref={zone}
      data-testid="joystick"
      className="absolute bottom-0 left-0 h-[55%] w-[42%] touch-none"
      onPointerDown={(e) => {
        if (pointer.current !== null) return;
        e.preventDefault();
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        const rect = zone.current!.getBoundingClientRect();
        const ox = Math.min(Math.max(e.clientX - rect.left, R + 12), rect.width - R - 12);
        const oy = Math.min(Math.max(e.clientY - rect.top, R + 12), rect.height - R - 12);
        update(e.clientX - rect.left, e.clientY - rect.top, ox, oy);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== pointer.current || !state) return;
        const rect = zone.current!.getBoundingClientRect();
        update(e.clientX - rect.left, e.clientY - rect.top, state.ox, state.oy);
      }}
      onPointerUp={(e) => e.pointerId === pointer.current && end()}
      onPointerCancel={(e) => e.pointerId === pointer.current && end()}
      onLostPointerCapture={(e) => e.pointerId === pointer.current && end()}
    >
      <div
        className="pointer-events-none absolute rounded-full transition-opacity duration-200"
        style={{
          width: R * 2 + 24,
          height: R * 2 + 24,
          left: (state?.ox ?? 96) - R - 12,
          top: state ? state.oy - R - 12 : undefined,
          bottom: state ? undefined : 28,
          opacity: state ? 1 : 0.6,
          background: "radial-gradient(circle, rgba(255,255,255,0.18), rgba(255,255,255,0.08))",
          border: "2px solid rgba(255,255,255,0.55)",
          boxShadow: "inset 0 0 20px rgba(255,255,255,0.2), 0 6px 20px rgba(0,0,0,0.15)",
          backdropFilter: "blur(6px)",
        }}
      >
        <div
          className="absolute rounded-full"
          style={{
            width: 56,
            height: 56,
            left: R + 12 - 28 + (state?.dx ?? 0),
            top: R + 12 - 28 + (state?.dy ?? 0),
            background: "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.95), rgba(200,225,255,0.65))",
            boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
          }}
        />
      </div>
    </div>
  );
}

/** Dragging anywhere on the right half rotates the camera; each finger is tracked by pointer id. */
function LookZone() {
  const game = useGame();
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  return (
    <div
      data-testid="look-zone"
      className="pointer-events-auto absolute bottom-0 right-0 touch-none"
      style={{ top: 64, width: "56%" }}
      onPointerDown={(e) => {
        if (pointer.current) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        const p = pointer.current;
        if (!p || p.id !== e.pointerId) return;
        game.input.lookDX += e.clientX - p.x;
        game.input.lookDY += e.clientY - p.y;
        p.x = e.clientX;
        p.y = e.clientY;
      }}
      onPointerUp={(e) => {
        if (pointer.current?.id === e.pointerId) pointer.current = null;
      }}
      onPointerCancel={(e) => {
        if (pointer.current?.id === e.pointerId) pointer.current = null;
      }}
      onLostPointerCapture={(e) => {
        if (pointer.current?.id === e.pointerId) pointer.current = null;
      }}
    />
  );
}

function ActionButton({
  action,
  size,
  style,
  children,
  cooldown = 0,
  label,
  highlight,
  testId,
}: {
  action: Action;
  size: number;
  style: React.CSSProperties;
  children: ReactNode;
  cooldown?: number;
  label?: string;
  highlight?: boolean;
  testId?: string;
}) {
  const game = useGame();
  const [down, setDown] = useState(false);
  const pointers = useRef(new Set<number>());
  const release = (id: number) => {
    if (!pointers.current.delete(id)) return;
    game.input.release(action, `touch${id}`);
    if (pointers.current.size === 0) setDown(false);
  };
  return (
    <button
      data-testid={testId}
      aria-label={label}
      className="absolute flex touch-none select-none flex-col items-center justify-center rounded-full text-white transition-transform duration-75"
      style={{
        width: size,
        height: size,
        transform: down ? "scale(0.9)" : "scale(1)",
        background: highlight
          ? "radial-gradient(circle at 35% 30%, rgba(120,200,255,0.75), rgba(40,120,230,0.55))"
          : "radial-gradient(circle at 35% 30%, rgba(255,255,255,0.42), rgba(255,255,255,0.14))",
        border: `2px solid rgba(255,255,255,${highlight ? 0.95 : 0.6})`,
        boxShadow: highlight
          ? "0 0 22px rgba(90,180,255,0.8), inset 0 1px 0 rgba(255,255,255,0.7)"
          : "0 6px 18px rgba(20,40,80,0.2), inset 0 1px 0 rgba(255,255,255,0.6)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        ...style,
      }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.add(e.pointerId);
        game.input.press(action, `touch${e.pointerId}`);
        setDown(true);
        navigator.vibrate?.(8);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {cooldown > 0 && (
        <span
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ background: `conic-gradient(rgba(15,25,45,0.55) ${cooldown * 360}deg, transparent 0deg)` }}
        />
      )}
      <span className="relative flex flex-col items-center drop-shadow-[0_2px_2px_rgba(0,0,0,0.45)]">{children}</span>
    </button>
  );
}

export function TouchControls() {
  const s = useSnapshot();
  const compact = typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 500;
  if (!detectMobile()) return null;
  const k = compact ? 0.85 : 1;
  const interactIcon =
    s.interaction?.kind === "merchant" ? <ShoppingBag size={22} /> : s.interaction?.kind === "loot" ? <Package size={22} /> : <MessageCircle size={22} />;
  const attackIcon = s.classId === "mago" ? <Sparkles size={34 * k} /> : <Swords size={34 * k} />;

  return (
    <div className="pointer-events-none absolute inset-0">
      <LookZone />
      <div className="pointer-events-auto">
        <Joystick />
      </div>
      <div
        className="pointer-events-auto absolute"
        style={{ right: `max(12px, env(safe-area-inset-right))`, bottom: `max(12px, env(safe-area-inset-bottom))`, width: 250 * k, height: 280 * k }}
      >
        <ActionButton testId="btn-attack" action="attack" size={88 * k} label="Atacar" style={{ right: 8 * k, bottom: 8 * k }}>
          {attackIcon}
          <span className="text-[10px] font-extrabold">ATACAR</span>
        </ActionButton>
        <ActionButton testId="btn-jump" action="jump" size={58 * k} label="Pular" style={{ right: 110 * k, bottom: 4 * k }}>
          <ArrowUp size={24 * k} />
          <span className="text-[9px] font-extrabold">PULAR</span>
        </ActionButton>
        <ActionButton
          testId="btn-roll"
          action="roll"
          size={58 * k}
          label="Rolar"
          cooldown={s.rollCd}
          style={{ right: 96 * k, bottom: 76 * k, opacity: s.stamina < 15 ? 0.55 : 1 }}
        >
          <svg width={24 * k} height={24 * k} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
            <path d="M20 12a8 8 0 1 1-3-6.2" />
            <path d="M17 2v4h4" />
          </svg>
          <span className="text-[9px] font-extrabold">ROLAR</span>
        </ActionButton>
        <ActionButton
          testId="btn-potion"
          action="potion"
          size={52 * k}
          label="Poção"
          cooldown={s.potionCd}
          style={{ right: 26 * k, bottom: 108 * k, opacity: s.potions > 0 ? 1 : 0.5 }}
        >
          <svg width={22 * k} height={22 * k} viewBox="0 0 24 24">
            <path d="M9 2h6v2h-1v4.2a7 7 0 1 1-4 0V4H9z" fill="#ff4d79" stroke="white" strokeWidth={1.6} />
          </svg>
          <span className="absolute -right-3 -top-3 rounded-full bg-rose-500 px-1.5 text-[11px] font-black ring-2 ring-white">x{s.potions}</span>
        </ActionButton>
        {s.classId !== "aldeao" && (
          <>
            <ActionButton
              testId="btn-skill-1"
              action="skill1"
              size={52 * k}
              label={s.skills[0].name}
              cooldown={s.skills[0].cd}
              style={{ right: 168 * k, bottom: 8 * k }}
            >
              <span className="text-[11px] font-black">1</span>
              <span className="max-w-[46px] truncate text-[8px] font-extrabold">{s.skills[0].name}</span>
            </ActionButton>
            <ActionButton
              testId="btn-skill-2"
              action="skill2"
              size={52 * k}
              label={s.skills[1].name}
              cooldown={s.skills[1].cd}
              style={{ right: 168 * k, bottom: 64 * k }}
            >
              <span className="text-[11px] font-black">2</span>
              <span className="max-w-[46px] truncate text-[8px] font-extrabold">{s.skills[1].name}</span>
            </ActionButton>
          </>
        )}
        {s.itemSkills.weapon && (
          <ActionButton
            testId="btn-item-skill"
            action="itemSkill"
            size={52 * k}
            label={s.itemSkills.weapon.name}
            cooldown={s.itemSkills.weapon.cd}
            style={{ right: 168 * k, bottom: 120 * k }}
          >
            <span className="text-[11px] font-black">3</span>
            <span className="max-w-[46px] truncate text-[8px] font-extrabold">{s.itemSkills.weapon.name}</span>
          </ActionButton>
        )}
        {s.interaction && (
          <ActionButton
            testId="btn-interact"
            action="interact"
            size={62 * k}
            label={s.interaction.label}
            highlight
            style={{ right: 168 * k, bottom: (s.itemSkills.weapon ? 176 : 128) * k }}
          >
            <span className="animate-wobble">{interactIcon}</span>
            <span className="text-[9px] font-extrabold">{s.interaction.label.toUpperCase()}</span>
          </ActionButton>
        )}
      </div>
    </div>
  );
}
