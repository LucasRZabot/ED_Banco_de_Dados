export type Action = "attack" | "roll" | "jump" | "potion" | "interact" | "skill1" | "skill2" | "itemSkill" | "armorSkill" | "trinketSkill";
export type UiShortcut = "profile" | "inventory" | "quests" | "map" | "options" | "close";

const KEY_ACTIONS: Record<string, Action> = {
  KeyJ: "attack",
  KeyK: "roll",
  ShiftLeft: "roll",
  ShiftRight: "roll",
  Space: "jump",
  KeyQ: "potion",
  KeyH: "potion",
  KeyE: "interact",
  KeyF: "interact",
  Digit1: "skill1",
  Digit2: "skill2",
  Digit3: "itemSkill",
  Digit4: "armorSkill",
  Digit5: "trinketSkill",
  Numpad1: "skill1",
  Numpad2: "skill2",
  Numpad3: "itemSkill",
  Numpad4: "armorSkill",
  Numpad5: "trinketSkill",
};

const KEY_UI: Record<string, UiShortcut> = {
  KeyP: "profile",
  KeyC: "profile",
  KeyI: "inventory",
  Tab: "inventory",
  KeyL: "quests",
  KeyM: "map",
  KeyO: "options",
  Escape: "close",
};

/** Rescales |v| from [dz, 1] to [0, 1] so small stick drift neither turns nor walks. */
function deadzone(v: number, dz: number) {
  const a = Math.abs(v);
  return a <= dz ? 0 : (Math.sign(v) * (Math.min(1, a) - dz)) / (1 - dz);
}

/**
 * Unified input state. Keyboard, mouse and the touch HUD all write here, so the
 * game logic never cares where an action came from. Each touch control owns its
 * own pointer id, which is what makes simultaneous multi-touch work.
 */
export class Input {
  /** Virtual joystick axes, -1..1. y is +1 when pushed forward. */
  joystickX = 0;
  joystickY = 0;
  /** Camera look deltas (pixels) accumulated by touch drag / mouse, consumed by the game. */
  lookDX = 0;
  lookDY = 0;
  zoom = 0;
  /** True while the game canvas owns pointer lock (desktop mouse look). */
  pointerLocked = false;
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

  isKey(code: string) {
    return this.keys.has(code);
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

  /**
   * Tank-style movement intent: x turns (+1 right), y walks along the facing (+1 forward). Both axes are
   * independent so turning while walking keeps full speed. Keyboard wins over the joystick.
   */
  moveVec(): { x: number; y: number } {
    let kx = 0;
    let ky = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) kx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) kx += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) ky += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) ky -= 1;
    if (kx !== 0 || ky !== 0) return { x: kx, y: ky };
    return { x: deadzone(this.joystickX, 0.22), y: deadzone(this.joystickY, 0.15) };
  }

  /** Consumes accumulated look deltas. */
  takeLook() {
    const out = { dx: this.lookDX, dy: this.lookDY, zoom: this.zoom };
    this.lookDX = 0;
    this.lookDY = 0;
    this.zoom = 0;
    return out;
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
      this.joystickY = 0;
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
