import * as THREE from "three";
import type { Game } from "../Game";
import { heightAt } from "../world/terrain";

interface Label {
  el: HTMLDivElement;
  name: HTMLDivElement;
  bar: HTMLDivElement;
  fill: HTMLDivElement;
  hp: HTMLDivElement;
}

const TEXT_OUTLINE = "-1px -1px 0 #0b1b33, 1px -1px 0 #0b1b33, -1px 1px 0 #0b1b33, 1px 1px 0 #0b1b33, 0 2px 3px rgba(0,0,0,.45)";

/** DOM labels (HP bars, NPC names, floating damage) projected over the WebGL canvas. */
export class Overlay {
  private monsterLabels = new Map<string, Label>();
  private npcLabels = new Map<string, { el: HTMLDivElement; mark: HTMLDivElement }>();
  private floatEls = new Map<string, HTMLDivElement>();
  private v = new THREE.Vector3();

  constructor(private root: HTMLElement) {}

  private project(x: number, y: number, z: number, cam: THREE.Camera, w: number, h: number): [number, number, number] | null {
    this.v.set(x, y, z).project(cam);
    if (this.v.z > 1 || this.v.z < -1) return null;
    return [(this.v.x * 0.5 + 0.5) * w, (-this.v.y * 0.5 + 0.5) * h, this.v.z];
  }

  private makeMonsterLabel(): Label {
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:1px;will-change:transform;white-space:nowrap";
    const name = document.createElement("div");
    name.style.cssText = `font:800 11px system-ui,sans-serif;color:#fff;text-shadow:${TEXT_OUTLINE}`;
    const bar = document.createElement("div");
    bar.style.cssText = "width:62px;height:7px;border-radius:99px;background:rgba(10,20,40,.55);box-shadow:0 0 0 1px rgba(255,255,255,.7);overflow:hidden";
    const fill = document.createElement("div");
    fill.style.cssText = "height:100%;background:linear-gradient(90deg,#ff4d5e,#ff8a5a);border-radius:99px;transition:width .12s";
    bar.appendChild(fill);
    const hp = document.createElement("div");
    hp.style.cssText = `font:800 9px system-ui,sans-serif;color:#fff;text-shadow:${TEXT_OUTLINE}`;
    el.append(name, bar, hp);
    this.root.appendChild(el);
    return { el, name, bar, fill, hp };
  }

  update(game: Game, cam: THREE.Camera, w: number, h: number, t: number) {
    const p = game.player;
    const playing = game.mode === "playing" && !game.paused;
    const seen = new Set<string>();
    for (const m of game.monsters) {
      if (m.dead) continue;
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      const show = playing && (m.def.boss || (m.def.elite && m.aggro) ? false : d < 34);
      let lab = this.monsterLabels.get(m.id);
      if (!show) {
        if (lab) lab.el.style.display = "none";
        continue;
      }
      const sp = this.project(m.x, m.y + m.height + 0.55, m.z, cam, w, h);
      if (!lab) {
        lab = this.makeMonsterLabel();
        this.monsterLabels.set(m.id, lab);
      }
      seen.add(m.id);
      if (!sp) {
        lab.el.style.display = "none";
        continue;
      }
      lab.el.style.display = "flex";
      lab.el.style.transform = `translate(${sp[0]}px,${sp[1]}px) translate(-50%,-100%)`;
      lab.el.style.opacity = String(clampOpacity(1 - (d - 22) / 12));
      lab.name.textContent = `${m.def.name} Nv ${m.level}`;
      lab.fill.style.width = `${(Math.max(0, m.hp) / m.maxHp) * 100}%`;
      lab.hp.textContent = `${Math.ceil(m.hp)}/${m.maxHp}`;
    }
    for (const [id, lab] of this.monsterLabels) {
      if (!seen.has(id) && !game.monsters.some((m) => m.id === id && !m.dead)) {
        lab.el.remove();
        this.monsterLabels.delete(id);
      }
    }

    const seenNpc = new Set<string>();
    for (const n of game.npcs) {
      seenNpc.add(n.id);
      let e = this.npcLabels.get(n.id);
      if (!e) {
        const el = document.createElement("div");
        el.style.cssText = `position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;font:800 11px system-ui,sans-serif;color:#fff;text-shadow:${TEXT_OUTLINE};white-space:nowrap;will-change:transform`;
        const mark = document.createElement("div");
        mark.style.cssText = `font:900 20px system-ui,sans-serif;color:#ffd23f;text-shadow:${TEXT_OUTLINE}`;
        const name = document.createElement("div");
        name.textContent = n.name;
        el.append(mark, name);
        this.root.appendChild(el);
        e = { el, mark };
        this.npcLabels.set(n.id, e);
      }
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      const sp = playing && d < 28 ? this.project(n.x, heightAt(n.x, n.z) + 2.45, n.z, cam, w, h) : null;
      if (!sp) {
        e.el.style.display = "none";
        continue;
      }
      e.el.style.display = "flex";
      const bob = Math.sin(t * 4) * 3;
      e.el.style.transform = `translate(${sp[0]}px,${sp[1] + bob}px) translate(-50%,-100%)`;
      let mark = "";
      if (n.role === "merchant") mark = "$";
      else if (game.quests.pendingClaims().some((q) => !q.giver || q.giver === n.id)) mark = "?";
      else if (game.quests.availableFrom(n.id).length) mark = "!";
      e.mark.textContent = mark;
      e.mark.style.color = mark === "$" ? "#7dffb0" : "#ffd23f";
    }

    const seenF = new Set<string>();
    for (const f of game.floats) {
      seenF.add(f.id);
      let el = this.floatEls.get(f.id);
      if (!el) {
        el = document.createElement("div");
        el.style.cssText = `position:absolute;left:0;top:0;font-weight:900;font-family:system-ui,sans-serif;white-space:nowrap;text-shadow:${TEXT_OUTLINE};will-change:transform`;
        el.textContent = f.text;
        el.style.color = f.color;
        el.style.fontSize = `${Math.round(f.size * 0.85)}px`;
        this.root.appendChild(el);
        this.floatEls.set(f.id, el);
      }
      const sp = this.project(f.x, f.y, f.z, cam, w, h);
      if (!sp) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "block";
      const k = f.life / f.max;
      el.style.opacity = String(Math.min(1, k * 2));
      el.style.transform = `translate(${sp[0]}px,${sp[1]}px) translate(-50%,-100%) scale(${0.85 + (1 - k) * 0.25})`;
    }
    for (const [id, el] of this.floatEls) {
      if (!seenF.has(id)) {
        el.remove();
        this.floatEls.delete(id);
      }
    }
  }

  dispose() {
    this.monsterLabels.forEach((l) => l.el.remove());
    this.npcLabels.forEach((l) => l.el.remove());
    this.floatEls.forEach((l) => l.remove());
    this.monsterLabels.clear();
    this.npcLabels.clear();
    this.floatEls.clear();
  }
}

const clampOpacity = (v: number) => Math.max(0, Math.min(1, v));
