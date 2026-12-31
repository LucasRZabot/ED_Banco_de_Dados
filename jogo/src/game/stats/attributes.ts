export const ATTRIBUTES = ["forca", "destreza", "vigor", "estamina", "velocidade", "percepcao", "sorte"] as const;
export type AttrKey = (typeof ATTRIBUTES)[number];
export type Attributes = Record<AttrKey, number>;

export const ATTR_INFO: Record<AttrKey, { label: string; desc: string }> = {
  forca: { label: "FORÇA", desc: "Dano corpo a corpo" },
  destreza: { label: "DESTREZA", desc: "Velocidade de ataque e dano à distância" },
  vigor: { label: "VIGOR", desc: "Vida máxima e defesa" },
  estamina: { label: "ESTAMINA", desc: "Estamina máxima e regeneração" },
  velocidade: { label: "VELOCIDADE", desc: "Velocidade de movimento" },
  percepcao: { label: "PERCEPÇÃO", desc: "Chance crítica e poder mágico" },
  sorte: { label: "SORTE", desc: "Drops raros e moedas" },
};

/** Soft cap used only for drawing attribute bars. */
export const ATTR_BAR_MAX = 25;
export const POINTS_PER_LEVEL = 1;
export { MAX_LEVEL } from "../balance";

export const pointsLabel = (n: number) => `+${n} ponto${n === 1 ? "" : "s"} de atributo`;

export const emptyAttributes = (): Attributes => ({
  forca: 0,
  destreza: 0,
  vigor: 0,
  estamina: 0,
  velocidade: 0,
  percepcao: 0,
  sorte: 0,
});

export const addAttributes = (a: Attributes, b: Partial<Attributes>): Attributes => {
  const out = { ...a };
  for (const k of ATTRIBUTES) out[k] += b[k] ?? 0;
  return out;
};

export const xpToNext = (level: number) => Math.round(45 * Math.pow(level, 1.6) + 15);

export interface DerivedStats {
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  maxMana: number;
  manaRegen: number;
  speed: number;
  critChance: number;
  critMult: number;
  attackSpeed: number;
  defense: number;
  luck: number;
  pickupRadius: number;
}

export function deriveStats(a: Attributes, level: number, hpBonus = 0): DerivedStats {
  return {
    maxHp: Math.round(80 + a.vigor * 12 + level * 6 + hpBonus),
    maxStamina: Math.round(60 + a.estamina * 8),
    staminaRegen: 20 + a.estamina * 1.6,
    maxMana: Math.round(40 + a.percepcao * 6 + level * 2),
    manaRegen: 6 + a.percepcao * 0.5,
    speed: 230 + a.velocidade * 9,
    critChance: Math.min(0.75, 0.05 + a.percepcao * 0.012),
    critMult: 1.8 + a.sorte * 0.02,
    attackSpeed: 1 + a.destreza * 0.03,
    defense: Math.min(0.6, a.vigor * 0.008),
    luck: a.sorte,
    pickupRadius: 70 + a.percepcao * 3,
  };
}
