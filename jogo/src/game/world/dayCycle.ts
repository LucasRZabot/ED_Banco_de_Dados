import { clamp, smoothstep } from "../core/math";

/** Full day/night loop in real seconds (~8 minutes). */
export const DAY_SECONDS = 480;

/** Clear morning: sun already up, matching the old fixed daylight look. */
export const DAY_START = 0.33;

/** Shared 0..1 clock. Scene3D advances it; structures read it for lamp and fire glow. */
export const dayClock = { value: DAY_START };

export function wrap01(t: number) {
  return ((t % 1) + 1) % 1;
}

export function setDayClock(t: number) {
  dayClock.value = wrap01(t);
}

/** Optional `?hora=0.9` jumps the clock (tests and screenshots). */
export function applyUrlDayClock() {
  try {
    const q = new URLSearchParams(window.location.search).get("hora");
    if (q == null || q === "") return;
    const t = Number(q);
    if (Number.isFinite(t)) setDayClock(t);
  } catch {
    /* no window (tests) */
  }
}

/** 1 in deep night, 0 in full day; dawn and dusk sit in between. */
export function nightAmount(t = dayClock.value): number {
  const u = wrap01(t);
  if (u >= 0.3 && u <= 0.68) return 0;
  if (u < 0.3) return 1 - smoothstep(clamp((u - 0.18) / 0.12, 0, 1));
  return smoothstep(clamp((u - 0.68) / 0.14, 0, 1));
}

/** Warm gold around sunrise. */
export function dawnAmount(t = dayClock.value): number {
  const u = wrap01(t);
  if (u < 0.2 || u > 0.34) return 0;
  const mid = 0.26;
  return u < mid ? smoothstep((u - 0.2) / 0.06) : 1 - smoothstep((u - mid) / 0.08);
}

/** Orange-violet around sunset. */
export function duskAmount(t = dayClock.value): number {
  const u = wrap01(t);
  if (u < 0.66 || u > 0.84) return 0;
  const mid = 0.75;
  return u < mid ? smoothstep((u - 0.66) / 0.09) : 1 - smoothstep((u - mid) / 0.09);
}

/** Night combat rules kick in once the sky is mostly dark. */
export const NIGHT_THRESHOLD = 0.55;

export function isNight(t = dayClock.value): boolean {
  return nightAmount(t) >= NIGHT_THRESHOLD;
}

export type DayPhase = "day" | "dusk" | "night" | "dawn";

export function dayPhase(t = dayClock.value): DayPhase {
  if (isNight(t)) return "night";
  if (duskAmount(t) > 0.28) return "dusk";
  if (dawnAmount(t) > 0.28) return "dawn";
  return "day";
}
