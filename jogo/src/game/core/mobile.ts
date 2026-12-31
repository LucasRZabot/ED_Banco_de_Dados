/**
 * Touch UI is for phones and tablets. `?mobile=1` forces it on and `?mobile=0` forces it off.
 * Otherwise a coarse pointer counts, or touch points on a small screen.
 */
export function detectMobile(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search);
  if (q.get("mobile") === "1") return true;
  if (q.get("mobile") === "0") return false;
  if (window.matchMedia?.("(pointer: coarse)").matches) return true;
  const small = Math.min(window.innerWidth, window.innerHeight) < 900;
  return navigator.maxTouchPoints > 0 && small;
}
