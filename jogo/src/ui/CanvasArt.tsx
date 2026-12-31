import { useEffect, useRef } from "react";

export type DrawFn = (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void;

/** Small procedural-art canvas used for portraits, icons and class previews. */
/** Animated art redraws at ~15fps: the HUD portraits only idle-blink, and every redraw forces the page to re-composite. */
const ART_INTERVAL = 1000 / 15;

export function CanvasArt({ draw, width, height, animate = true, className }: { draw: DrawFn; width: number; height: number; animate?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    let raf = 0;
    const start = performance.now();
    let lastDraw = -Infinity;
    const frame = (now: number) => {
      if (animate) raf = requestAnimationFrame(frame);
      if (now - lastDraw < ART_INTERVAL) return;
      lastDraw = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      drawRef.current(ctx, (now - start) / 1000, width, height);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [width, height, animate]);

  return <canvas ref={ref} style={{ width, height }} className={className} />;
}
