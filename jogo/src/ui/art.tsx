import type { Appearance } from "../game/classes/types";
import { MONSTERS } from "../game/entities/monsterDefs";
import type { Item } from "../game/loot/items";
import { drawHumanoid, idlePose } from "../game/render/humanoid";
import { drawItemIcon, drawPotion } from "../game/render/icons";
import { drawMonster, type MonsterLike } from "../game/render/monsters";
import { CanvasArt } from "./CanvasArt";

export function Portrait({ appearance, size, expression = "neutral" }: { appearance: Appearance; size: number; expression?: "neutral" | "happy" | "angry" }) {
  return (
    <CanvasArt
      width={size}
      height={size}
      draw={(ctx, t, w, h) => {
        const k = w / 56;
        ctx.translate(w / 2 - 3 * k, h * (appearance.hat ? 0.62 : 0.52) + 103 * k);
        ctx.scale(k, k);
        drawHumanoid(ctx, { ...appearance, scale: 1 }, idlePose(t, expression));
      }}
    />
  );
}

const previewMonsters = new Map<string, MonsterLike>();

function previewMonster(kind: string): MonsterLike {
  const def = MONSTERS[kind];
  return {
    def: { kind },
    w: def.w,
    h: def.h,
    facing: 1,
    anim: 0,
    squash: 0,
    hitFlash: 0,
    dead: false,
    deathT: 0,
    state: "idle",
    stateT: 0,
    vx: 0,
    onGround: true,
  };
}

export function MonsterIcon({ kind, size }: { kind: string; size: number }) {
  return (
    <CanvasArt
      width={size}
      height={size}
      draw={(ctx, t, w, h) => {
        let m = previewMonsters.get(kind);
        if (!m) {
          m = previewMonster(kind);
          previewMonsters.set(kind, m);
        }
        const def = MONSTERS[kind];
        const flying = def.flying;
        const extent = Math.max(def.w * (flying ? 0.9 : 1.2), def.h * 1.25);
        const k = (Math.min(w, h) / extent) * 1;
        ctx.translate(w / 2, h * (flying ? 0.82 : 0.9));
        ctx.scale(k, k);
        m.anim = t;
        drawMonster(ctx, m, t);
      }}
    />
  );
}

export function ItemIcon({ item, size }: { item: Pick<Item, "type" | "weaponType" | "rarity">; size: number }) {
  return (
    <CanvasArt
      width={size}
      height={size}
      draw={(ctx, t, w, h) => {
        ctx.translate(w / 2, h / 2);
        const k = size / 60;
        ctx.scale(k, k);
        drawItemIcon(ctx, item, t);
      }}
    />
  );
}

export function PotionIcon({ size }: { size: number }) {
  return (
    <CanvasArt
      width={size}
      height={size}
      animate={false}
      draw={(ctx, _t, w, h) => {
        ctx.translate(w / 2, h / 2 + 2);
        ctx.scale(size / 44, size / 44);
        drawPotion(ctx);
      }}
    />
  );
}
