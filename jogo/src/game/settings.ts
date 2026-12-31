export type QualityPref = "auto" | "baixo" | "medio" | "alto";

export interface GameSettings {
  quality: QualityPref;
}

/** One rung of the quality ladder; index 0 is the best looking, the last is the cheapest. */
export interface QualityStep {
  label: string;
  /** Upper bound for the render pixel ratio (also capped by the device). */
  pixelRatio: number;
  /** Terrain streaming radius in chunks. */
  radius: number;
  /** Chunks around the player that get grass and flowers. */
  grassRadius: number;
  /** Fraction of the grass/flowers that is drawn. */
  grassDensity: number;
  /** Chunk distance (Chebyshev) up to which props use their full-detail model. */
  lodNear: number;
  /** Blob shadows under characters. */
  shadows: boolean;
  /** Removes backdrop blur from the HUD, which is costly to composite over a live canvas. */
  lite: boolean;
}

export const QUALITY_STEPS: QualityStep[] = [
  { label: "Alto", pixelRatio: 2, radius: 7, grassRadius: 3, grassDensity: 1, lodNear: 2, shadows: true, lite: false },
  { label: "Alto-", pixelRatio: 1.5, radius: 6, grassRadius: 3, grassDensity: 0.7, lodNear: 2, shadows: true, lite: false },
  { label: "Médio", pixelRatio: 1.25, radius: 5, grassRadius: 2, grassDensity: 0.5, lodNear: 1, shadows: true, lite: false },
  { label: "Médio-", pixelRatio: 1, radius: 4, grassRadius: 1, grassDensity: 0.3, lodNear: 1, shadows: false, lite: true },
  { label: "Baixo", pixelRatio: 0.8, radius: 3, grassRadius: 0, grassDensity: 0, lodNear: 0, shadows: false, lite: true },
  { label: "Mínimo", pixelRatio: 0.6, radius: 2, grassRadius: 0, grassDensity: 0, lodNear: 0, shadows: false, lite: true },
];

/** Ladder position that each fixed preset pins. The last rung is an Auto-only emergency level. */
export const PRESET_STEP: Record<Exclude<QualityPref, "auto">, number> = { alto: 0, medio: 2, baixo: 4 };

export const QUALITY_LABELS: Record<QualityPref, string> = { auto: "Auto", baixo: "Baixo", medio: "Médio", alto: "Alto" };

export const DEFAULT_SETTINGS: GameSettings = { quality: "auto" };

const SETTINGS_KEY = "ether2050-settings";

export function sanitizeSettings(raw: unknown): GameSettings {
  const q = (raw as Partial<GameSettings> | null | undefined)?.quality;
  return { quality: q === "auto" || q === "baixo" || q === "medio" || q === "alto" ? q : DEFAULT_SETTINGS.quality };
}

export function loadSettings(): GameSettings {
  try {
    const url = new URLSearchParams(window.location.search).get("quality");
    const fromUrl = url ? sanitizeSettings({ quality: url }) : null;
    if (url && fromUrl) return fromUrl;
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? sanitizeSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function storeSettings(s: GameSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage may be unavailable */
  }
}
