import { lazy, Suspense, useEffect, useState } from "react";
import { Game } from "../game/Game";
import { ClassSelect } from "./ClassSelect";
import { Hud } from "./hud/Hud";
import { TouchControls } from "./hud/TouchControls";
import type { PanelId } from "./panels/types";
import { QuestBanner } from "./QuestBanner";
import { GameContext, useGame, useSnapshot } from "./useGame";
import { detectMobile } from "../game/core/mobile";

const GameCanvas = lazy(() => import("./GameCanvas").then((m) => ({ default: m.GameCanvas })));
const InventoryPanel = lazy(() => import("./panels/InventoryPanel").then((m) => ({ default: m.InventoryPanel })));
const MapPanel = lazy(() => import("./panels/MapPanel").then((m) => ({ default: m.MapPanel })));
const NpcDialog = lazy(() => import("./panels/NpcDialog").then((m) => ({ default: m.NpcDialog })));
const OptionsPanel = lazy(() => import("./panels/OptionsPanel").then((m) => ({ default: m.OptionsPanel })));
const ProfilePanel = lazy(() => import("./panels/ProfilePanel").then((m) => ({ default: m.ProfilePanel })));
const QuestsPanel = lazy(() => import("./panels/QuestsPanel").then((m) => ({ default: m.QuestsPanel })));
const ShopPanel = lazy(() => import("./panels/ShopPanel").then((m) => ({ default: m.ShopPanel })));

function Screens() {
  const game = useGame();
  const s = useSnapshot();
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [npcId, setNpcId] = useState<string | null>(null);

  useEffect(() => {
    game.paused = panel !== null;
  }, [game, panel]);

  useEffect(() => {
    const offNpc = game.events.on("openNpc", (id) => {
      const npc = game.npcs.find((n) => n.id === id);
      if (!npc) return;
      setNpcId(id);
      setPanel(npc.role === "merchant" ? "shop" : "npc");
    });
    game.input.onUi = (key) => {
      if (game.mode !== "playing") return;
      if (key === "close") setPanel(null);
      else setPanel((p) => (p === key ? null : key));
    };
    return () => {
      offNpc();
      game.input.onUi = null;
    };
  }, [game]);

  const close = () => setPanel(null);

  if (s.mode === "select") return <ClassSelect />;

  return (
    <>
      <Hud open={setPanel} />
      {detectMobile() && !panel && !s.dead && <TouchControls />}
      {!panel && <QuestBanner />}
      <Suspense fallback={null}>
        {panel === "profile" && <ProfilePanel onClose={close} />}
        {panel === "inventory" && <InventoryPanel onClose={close} />}
        {panel === "quests" && <QuestsPanel onClose={close} />}
        {panel === "map" && <MapPanel onClose={close} />}
        {panel === "options" && <OptionsPanel onClose={close} />}
        {panel === "shop" && <ShopPanel onClose={close} />}
        {panel === "npc" && npcId && <NpcDialog npcId={npcId} onClose={close} />}
      </Suspense>
      {s.dead && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-rose-950/40 backdrop-blur-[2px]">
          <div className="animate-pop-in text-5xl font-black italic text-white text-outline">VOCÊ CAIU</div>
          <div className="mt-1 text-sm font-bold text-white/90 text-outline">Você perderá 10% das moedas.</div>
          <button className="pill-blue mt-4 px-8 py-2 text-base" onClick={() => game.respawn()}>
            RENASCER
          </button>
        </div>
      )}
    </>
  );
}

export default function App() {
  const [game] = useState(() => new Game());
  useEffect(() => {
    (window as unknown as { __game?: Game }).__game = game;
  }, [game]);
  useEffect(() => {
    const unlock = () => game.unlockAudio();
    window.addEventListener("pointerdown", unlock, { capture: true, passive: true });
    window.addEventListener("touchstart", unlock, { capture: true, passive: true });
    window.addEventListener("keydown", unlock, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", unlock, { capture: true });
      window.removeEventListener("touchstart", unlock, { capture: true });
      window.removeEventListener("keydown", unlock, { capture: true });
    };
  }, [game]);
  return (
    <GameContext.Provider value={game}>
      <div className="fixed inset-0 overflow-hidden">
        <Suspense fallback={<div className="absolute inset-0 bg-gradient-to-b from-sky-300 to-emerald-200" />}>
          <GameCanvas />
        </Suspense>
        <Screens />
      </div>
    </GameContext.Provider>
  );
}
