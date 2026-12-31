import { useEffect, useRef } from "react";
import { Scene3D } from "../game/render3d/Scene3D";
import { useGame } from "./useGame";

/** Owns the WebGL canvas, the DOM label overlay, the frame loop and mouse/keyboard camera input. */
export function GameCanvas() {
  const game = useGame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const scene = new Scene3D(game, canvas, overlayRef.current!);
    (window as unknown as { __scene?: Scene3D }).__scene = scene;
    let raf = 0;
    let last = performance.now();

    const resize = () => scene.resize(window.innerWidth, window.innerHeight);
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      game.update(dt);
      scene.frame(dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const detachKeys = game.input.attach(window);
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyG" || e.repeat) return;
      if (document.pointerLockElement) document.exitPointerLock();
      else canvas.requestPointerLock?.();
    };
    window.addEventListener("keydown", onKey);
    const onMove = (e: MouseEvent) => {
      if (document.pointerLockElement === canvas) {
        game.input.lookDX += e.movementX;
        game.input.lookDY += e.movementY;
      }
    };
    window.addEventListener("mousemove", onMove);
    const onVisibility = () => document.hidden && game.save();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousemove", onMove);
      document.removeEventListener("visibilitychange", onVisibility);
      detachKeys();
      scene.dispose();
      delete (window as unknown as { __scene?: Scene3D }).__scene;
    };
  }, [game]);

  const dragging = useRef<number | null>(null);

  return (
    <>
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="absolute inset-0 touch-none"
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          game.input.zoom += e.deltaY;
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") return;
          if (e.button === 0) game.input.press("attack", "mouse0");
          if (e.button === 2) {
            dragging.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse" && dragging.current === e.pointerId) {
            game.input.lookDX += e.movementX;
            game.input.lookDY += e.movementY;
          }
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== "mouse") return;
          if (e.button === 0) game.input.release("attack", "mouse0");
          if (e.button === 2) dragging.current = null;
        }}
        onPointerLeave={() => game.input.release("attack", "mouse0")}
      />
      <div ref={overlayRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </>
  );
}
