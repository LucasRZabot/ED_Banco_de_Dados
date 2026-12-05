export type Action = "attack" | "roll" | "jump" | "potion" | "interact";
export type UiShortcut = "profile" | "inventory" | "quests" | "map" | "close";

const KEY_ACTIONS: Record<string, Action> = {
  KeyJ: "attack",
  KeyK: "roll",
  ShiftLeft: "roll",
  ShiftRight: "roll",
  Space: "jump",
  KeyW: "jump",
  ArrowUp: "jump",
  KeyQ: "potion",
  KeyH: "potion",
  KeyE: "interact",
  KeyF: "interact",
};

const KEY_UI: Record<string, UiShortcut> = {
  KeyP: "profile",
  KeyC: "profile",
  KeyI: "inventory",
  Tab: "inventory",
  KeyL: "quests",
  KeyM: "map",
  Escape: "close",
};

/**
 * Unified input state. Keyboard, mouse and the touch HUD all write here, so the
 * game logic never cares where an action came from. Each touch control owns its
 * own pointer id, which is what makes simultaneous multi-touch work.
 */
export class Input {
  /** Analog horizontal axis from the virtual joystick, -1..1. */
  joystickX = 0;
  private keys = new Set<string>();
  private held = new Set<Action>();
  private sources = new Map<Action, Set<string>>();
  private queued = new Set<Action>();
  onUi: ((s: UiShortcut) => void) | null = null;

  press(action: Action, source = "default") {
    let set = this.sources.get(action);
    if (!set) this.sources.set(action, (set = new Set()));
    if (set.size === 0) this.queued.add(action);
    set.add(source);
    this.held.add(action);
  }

  release(action: Action, source = "default") {
    const set = this.sources.get(action);
    set?.delete(source);
    if (!set || set.size === 0) this.held.delete(action);
  }

  isHeld(action: Action) {
    return this.held.has(action);
  }

  /** Returns true once per press. */
  consume(action: Action) {
    if (this.queued.has(action)) {
      this.queued.delete(action);
      return true;
    }
    return false;
  }

  clearQueued() {
    this.queued.clear();
  }

  moveX(): number {
    let k = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) k -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) k += 1;
    if (k !== 0) return k;
    return Math.abs(this.joystickX) < 0.15 ? 0 : this.joystickX;
  }

  attach(target: Window): () => void {
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const ui = KEY_UI[e.code];
      if (ui) {
        e.preventDefault();
        if (!e.repeat) this.onUi?.(ui);
        return;
      }
      const action = KEY_ACTIONS[e.code];
      if (action) {
        e.preventDefault();
        if (!e.repeat) this.press(action, `key:${e.code}`);
      }
      if (e.code.startsWith("Arrow")) e.preventDefault();
      this.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      const action = KEY_ACTIONS[e.code];
      if (action) this.release(action, `key:${e.code}`);
    };
    const blur = () => {
      this.keys.clear();
      this.held.clear();
      this.sources.clear();
      this.joystickX = 0;
    };
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    target.addEventListener("blur", blur);
    return () => {
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
      target.removeEventListener("blur", blur);
    };
  }
}
