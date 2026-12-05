import { useEffect, useRef } from "react";
import { render } from "../game/render/renderer";
import { useGame } from "./useGame";

/** Owns the canvas, the requestAnimationFrame loop, resizing and mouse input. */
export function GameCanvas() {
  const game = useGame();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d", { alpha: false })!;
    let raf = 0;
    let last = performance.now();
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      game.resize(w, h);
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      game.update(dt);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      render(game, ctx);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const detachKeys = game.input.attach(window);
    const onVisibility = () => document.hidden && game.save();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      detachKeys();
    };
  }, [game]);

  const mouseAction = (button: number) => (button === 2 ? "roll" : button === 0 ? "attack" : null);

  return (
    <canvas
      ref={ref}
      className="absolute inset-0"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse") return;
        const a = mouseAction(e.button);
        if (a) game.input.press(a, `mouse${e.button}`);
      }}
      onPointerUp={(e) => {
        if (e.pointerType !== "mouse") return;
        const a = mouseAction(e.button);
        if (a) game.input.release(a, `mouse${e.button}`);
      }}
      onPointerLeave={() => {
        game.input.release("attack", "mouse0");
        game.input.release("roll", "mouse2");
      }}
    />
  );
}
