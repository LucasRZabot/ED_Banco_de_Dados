export type QualityPref = "auto" | "baixo" | "medio" | "alto";

export interface GameSettings {
  quality: QualityPref;
  /** Cartoon outlines. This and the toggles below only apply on the heavy tiers (Médio and Alto). */
  outlines: boolean;
  /** Camera motion blur. */
  motionBlur: boolean;
  /** Screen-space god rays from the sun. */
  volumetric: boolean;
  /** Planar reflection on water. */
  reflections: boolean;
  /** Silence procedural sound effects. */
  muted: boolean;
}

export type FxToggle = "outlines" | "motionBlur" | "volumetric" | "reflections";
export const FX_TOGGLES: FxToggle[] = ["outlines", "motionBlur", "volumetric", "reflections"];

/**
 * Heavy rendering features: 0 = none (Lambert materials, forward render straight to the canvas). 1 = PBR materials with
 * sky IBL, real-time shadows, HDR bloom + ACES, FXAA, GPU particles, alpha-tested grass and the optional god rays,
 * reflections, motion blur and outlines. 2 = MeshPhysical extras, sharper/larger shadows, SSAO, SMAA, finer reflections.
 */
export type FxTier = 0 | 1 | 2;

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
  /** Heavy effects for this rung when it is pinned by a preset; Auto always renders with tier 0. */
  fx: FxTier;
}

export const QUALITY_STEPS: QualityStep[] = [
  { label: "Alto", pixelRatio: 2, radius: 7, grassRadius: 3, grassDensity: 1, lodNear: 2, shadows: true, lite: false, fx: 2 },
  { label: "Alto-", pixelRatio: 1.5, radius: 6, grassRadius: 3, grassDensity: 0.7, lodNear: 2, shadows: true, lite: false, fx: 2 },
  { label: "Médio", pixelRatio: 1.25, radius: 5, grassRadius: 2, grassDensity: 0.5, lodNear: 1, shadows: true, lite: false, fx: 1 },
  { label: "Médio-", pixelRatio: 1, radius: 4, grassRadius: 1, grassDensity: 0.3, lodNear: 1, shadows: false, lite: true, fx: 0 },
  { label: "Baixo", pixelRatio: 0.8, radius: 3, grassRadius: 0, grassDensity: 0, lodNear: 0, shadows: false, lite: true, fx: 0 },
  { label: "Mínimo", pixelRatio: 0.6, radius: 2, grassRadius: 0, grassDensity: 0, lodNear: 0, shadows: false, lite: true, fx: 0 },
];

/** Ladder position that each fixed preset pins. The last rung is an Auto-only emergency level. */
export const PRESET_STEP: Record<Exclude<QualityPref, "auto">, number> = { alto: 0, medio: 2, baixo: 4 };

export const QUALITY_LABELS: Record<QualityPref, string> = { auto: "Auto", baixo: "Baixo", medio: "Médio", alto: "Alto" };

export const DEFAULT_SETTINGS: GameSettings = {
  quality: "auto",
  outlines: false,
  motionBlur: false,
  volumetric: true,
  reflections: true,
  muted: false,
};

const SETTINGS_KEY = "ether2050-settings";

export function sanitizeSettings(raw: unknown): GameSettings {
  const r = raw as Partial<GameSettings> | null | undefined;
  const q = r?.quality;
  return {
    quality: q === "auto" || q === "baixo" || q === "medio" || q === "alto" ? q : DEFAULT_SETTINGS.quality,
    outlines: typeof r?.outlines === "boolean" ? r.outlines : DEFAULT_SETTINGS.outlines,
    motionBlur: typeof r?.motionBlur === "boolean" ? r.motionBlur : DEFAULT_SETTINGS.motionBlur,
    volumetric: typeof r?.volumetric === "boolean" ? r.volumetric : DEFAULT_SETTINGS.volumetric,
    reflections: typeof r?.reflections === "boolean" ? r.reflections : DEFAULT_SETTINGS.reflections,
    muted: typeof r?.muted === "boolean" ? r.muted : DEFAULT_SETTINGS.muted,
  };
}

/** `?quality=` and `?outlines=` / `?motionBlur=` / `?volumetric=` / `?reflections=` / `?muted=` (0|1) override the stored choice. */
export function applyUrlSettings(s: GameSettings): GameSettings {
  try {
    const q = new URLSearchParams(window.location.search);
    const out = { ...s };
    const quality = q.get("quality");
    if (quality) out.quality = sanitizeSettings({ quality }).quality;
    for (const k of FX_TOGGLES) {
      const v = q.get(k);
      if (v === "0" || v === "1") out[k] = v === "1";
    }
    const muted = q.get("muted");
    if (muted === "0" || muted === "1") out.muted = muted === "1";
    return out;
  } catch {
    return s;
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return applyUrlSettings(raw ? sanitizeSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS });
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
