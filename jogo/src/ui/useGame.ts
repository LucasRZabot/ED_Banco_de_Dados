import { createContext, useContext, useSyncExternalStore } from "react";
import type { Game, GameSnapshot } from "../game/Game";

export const GameContext = createContext<Game | null>(null);

export function useGame(): Game {
  const g = useContext(GameContext);
  if (!g) throw new Error("GameContext ausente");
  return g;
}

export function useSnapshot(): GameSnapshot {
  const g = useGame();
  return useSyncExternalStore(g.subscribe, g.getSnapshot);
}
