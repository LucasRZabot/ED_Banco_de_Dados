import { useEffect, useState } from "react";
import { QUALITY_LABELS, QUALITY_STEPS, type FxToggle, type QualityPref } from "../../game/settings";
import { useGame, useSnapshot } from "../useGame";
import { Panel } from "./Panel";

const CHOICES: { id: QualityPref; hint: string }[] = [
  { id: "auto", hint: "Ajusta sozinho para manter ~50 fps ou mais, sempre com efeitos leves" },
  { id: "baixo", hint: "Menos resolução, visão curta, sem grama nem sombras" },
  { id: "medio", hint: "Sombras em tempo real, brilho (bloom) e cor cinematográfica" },
  { id: "alto", hint: "Máxima resolução, visão longa, grama densa, sombras nítidas e oclusão ambiente" },
];

const TOGGLES: { id: FxToggle; label: string; hint: string }[] = [
  { id: "reflections", label: "REFLEXOS", hint: "Água espelha o céu e o cenário" },
  { id: "volumetric", label: "LUZ VOLUMÉTRICA", hint: "Raios de sol entre árvores e montanhas" },
  { id: "motionBlur", label: "DESFOQUE DE MOVIMENTO", hint: "Borrão ao girar a câmera" },
  { id: "outlines", label: "CONTORNOS CARTOON", hint: "Linhas escuras nas bordas" },
];

export function OptionsPanel({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const s = useSnapshot();
  const [perf, setPerf] = useState(game.perf);

  useEffect(() => {
    const id = setInterval(() => setPerf({ ...game.perf }), 500);
    return () => clearInterval(id);
  }, [game]);

  const st = QUALITY_STEPS[Math.min(perf.step, QUALITY_STEPS.length - 1)];

  return (
    <Panel title="OPÇÕES" onClose={onClose} testId="panel-options">
      <div className="text-sm font-black tracking-wide text-white text-outline">QUALIDADE GRÁFICA</div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Qualidade gráfica">
        {CHOICES.map((c) => {
          const active = s.quality === c.id;
          return (
            <button
              key={c.id}
              role="radio"
              aria-checked={active}
              data-testid={`quality-${c.id}`}
              onClick={() => game.setQuality(c.id)}
              className={`rounded-2xl px-3 py-2 text-base font-black text-white text-outline ring-2 transition active:scale-95 ${
                active ? "bg-sky-500/70 ring-white" : "bg-white/15 ring-white/30 hover:bg-white/25"
              }`}
            >
              {QUALITY_LABELS[c.id]}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[12px] font-bold text-white/90 text-outline">{CHOICES.find((c) => c.id === s.quality)?.hint}</p>
      <div className="mt-3 text-sm font-black tracking-wide text-white text-outline">ÁUDIO</div>
      <button
        role="switch"
        aria-checked={!s.muted}
        data-testid="toggle-muted"
        onClick={() => game.setMuted(!s.muted)}
        className="mt-2 flex w-full items-center justify-between gap-2 rounded-2xl bg-white/15 px-3 py-2 text-left ring-2 ring-white/30 transition hover:bg-white/25 active:scale-[0.98]"
      >
        <span>
          <span className="block text-sm font-black text-white text-outline">SOM</span>
          <span className="block text-[11px] font-bold text-white/85 text-outline">Efeitos sonoros do combate e da exploração</span>
        </span>
        <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${!s.muted ? "bg-sky-500" : "bg-slate-900/40"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${!s.muted ? "left-[22px]" : "left-0.5"}`} />
        </span>
      </button>
      <div className="mt-3 text-sm font-black tracking-wide text-white text-outline">EFEITOS (MÉDIO E ALTO)</div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {TOGGLES.map((t) => (
          <button
            key={t.id}
            role="switch"
            aria-checked={s[t.id]}
            data-testid={`toggle-${t.id}`}
            onClick={() => game.setFxToggle(t.id, !s[t.id])}
            className="flex w-full items-center justify-between gap-2 rounded-2xl bg-white/15 px-3 py-2 text-left ring-2 ring-white/30 transition hover:bg-white/25 active:scale-[0.98]"
          >
            <span>
              <span className="block text-sm font-black text-white text-outline">{t.label}</span>
              <span className="block text-[11px] font-bold text-white/85 text-outline">{t.hint}</span>
            </span>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${s[t.id] ? "bg-sky-500" : "bg-slate-900/40"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${s[t.id] ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </button>
        ))}
      </div>
      <div className="mt-3 rounded-2xl bg-slate-900/25 px-3 py-2 text-[12px] font-bold text-white text-outline" data-testid="perf-info">
        <div>
          Desempenho agora: <span className="text-amber-200">{perf.fps || "--"} fps</span>
        </div>
        <div>
          Nível em uso: {st.label} · visão {st.radius * 32} m · resolução até x{st.pixelRatio}
        </div>
      </div>
      <p className="mt-2 text-[11px] font-semibold text-white/80 text-outline">A escolha fica salva no jogo e vale na próxima vez que você abrir.</p>
    </Panel>
  );
}
