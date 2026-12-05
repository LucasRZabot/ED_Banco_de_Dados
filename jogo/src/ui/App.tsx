import { useEffect, useState } from "react";
import { Game } from "../game/Game";
import { ClassSelect } from "./ClassSelect";
import { GameCanvas } from "./GameCanvas";
import { Hud } from "./hud/Hud";
import { TouchControls } from "./hud/TouchControls";
import { InventoryPanel } from "./panels/InventoryPanel";
import { MapPanel } from "./panels/MapPanel";
import { NpcDialog } from "./panels/NpcDialog";
import { OptionsPanel } from "./panels/OptionsPanel";
import { ProfilePanel } from "./panels/ProfilePanel";
import { QuestsPanel } from "./panels/QuestsPanel";
import { ShopPanel } from "./panels/ShopPanel";
import type { PanelId } from "./panels/types";
import { QuestBanner } from "./QuestBanner";
import { GameContext, useGame, useSnapshot } from "./useGame";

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
      {!panel && !s.dead && <TouchControls />}
      {!panel && <QuestBanner />}
      {panel === "profile" && <ProfilePanel onClose={close} />}
      {panel === "inventory" && <InventoryPanel onClose={close} />}
      {panel === "quests" && <QuestsPanel onClose={close} />}
      {panel === "map" && <MapPanel onClose={close} />}
      {panel === "options" && <OptionsPanel onClose={close} />}
      {panel === "shop" && <ShopPanel onClose={close} />}
      {panel === "npc" && npcId && <NpcDialog npcId={npcId} onClose={close} />}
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
  return (
    <GameContext.Provider value={game}>
      <div className="fixed inset-0 overflow-hidden">
        <GameCanvas />
        <Screens />
      </div>
    </GameContext.Provider>
  );
}
