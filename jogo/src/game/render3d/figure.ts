import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WeaponType } from "../classes/types";
import { addRimLight, registerGlow, RENDER, surface, type PbrOpts, type Surface } from "./shaders";
import { getModel, loadModel, nearVariant, sharedMesh, type ModelId, type ModelPart } from "./externalModels";

THREE.ColorManagement.enabled = false;

export type Expression = "neutral" | "angry" | "surprised" | "happy" | "hurt";

/** Animation inputs shared by every procedural character, player, NPC or monster. */
export interface FigurePose {
  t: number;
  /** Walk phase in radians. */
  walk: number;
  /** 0..1 how fast the figure is moving. */
  speed: number;
  airborne: boolean;
  /** Attack progress 0..1 (windup < .35, strike < .6, recover after), -1 when idle. */
  attack: number;
  ranged: boolean;
  /** Roll progress 0..1, -1 when not rolling. */
  roll: number;
  expression: Expression;
  flash: number;
  /** 0 alive .. 1 fully collapsed. */
  dead: number;
  squash: number;
  /** Hit stun / charge-up state used by creature models. */
  state: string;
}

export interface Figure {
  root: THREE.Group;
  /** Creature height in metres, used for UI anchors. */
  height: number;
  update(p: FigurePose): void;
  dispose(): void;
}

export const IDLE_POSE: FigurePose = {
  t: 0,
  walk: 0,
  speed: 0,
  airborne: false,
  attack: -1,
  ranged: false,
  roll: -1,
  expression: "neutral",
  flash: 0,
  dead: 0,
  squash: 0,
  state: "idle",
};

// ------------------------------------------------------------------ shared geometry

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export const G = {
  sphere: (r: number, w = 14, h = 10) => geo(`s${r}/${w}/${h}`, () => new THREE.SphereGeometry(r, w, h)),
  ico: (r: number, d = 1) => geo(`i${r}/${d}`, () => new THREE.IcosahedronGeometry(r, d)),
  cyl: (rt: number, rb: number, h: number, seg = 8) => geo(`c${rt}/${rb}/${h}/${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)),
  cone: (r: number, h: number, seg = 8) => geo(`k${r}/${h}/${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
  box: (w: number, h: number, d: number) => geo(`b${w}/${h}/${d}`, () => new THREE.BoxGeometry(w, h, d)),
  torus: (r: number, t: number, seg = 8, arc = Math.PI * 2) => geo(`t${r}/${t}/${seg}/${arc}`, () => new THREE.TorusGeometry(r, t, 6, seg, arc)),
  oct: (r: number) => geo(`o${r}`, () => new THREE.OctahedronGeometry(r, 0)),
  dodeca: (r: number) => geo(`d${r}`, () => new THREE.DodecahedronGeometry(r, 0)),
  cap: (r: number, thetaLen: number) =>
    geo(`cap${r}/${thetaLen}`, () => new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, thetaLen)),
  hood: (r: number) =>
    geo(`hood${r}`, () => new THREE.SphereGeometry(r, 14, 10, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, 2.5)),
};

/** Owns a set of per-figure materials so hit flashes only tint this one character. */
/** Default look of character parts: matte, with a soft cloth sheen on Alto. */
const CLOTH: PbrOpts = { roughness: 0.72, sheen: 0.55 };
/** Blades, buckles and crowns. */
export const METAL: PbrOpts = { roughness: 0.32, metalness: 0.75, clearcoat: 0.5 };

export class MaterialBag {
  private list: Surface[] = [];
  private extra: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  owns(m: THREE.Material | THREE.Material[]): m is Surface {
    return !Array.isArray(m) && this.list.includes(m as Surface);
  }

  trackGeometry(g: THREE.BufferGeometry) {
    this.geos.push(g);
    return g;
  }

  mat(color: string, opts: THREE.MeshLambertMaterialParameters = {}, pbr: PbrOpts = CLOTH) {
    const m = addRimLight(surface(RENDER.level, { color, ...opts }, pbr));
    m.userData.pbr = pbr;
    this.list.push(m);
    return m;
  }

  glow(color: string) {
    const m = registerGlow(new THREE.MeshBasicMaterial({ color }), 1.8);
    this.extra.push(m);
    return m;
  }

  track(m: THREE.Material) {
    this.extra.push(m);
    return m;
  }

  flash(f: number) {
    for (const m of this.list) m.emissive.setScalar(f * 0.75);
  }

  dispose() {
    this.list.forEach((m) => m.dispose());
    this.extra.forEach((m) => m.dispose());
    this.geos.forEach((g) => g.dispose());
  }
}

/**
 * Collapses the static meshes of each rigid part (a limb, the torso, the head, a weapon) into one vertex-coloured
 * mesh. A character drops from ~40 draw calls to ~15 while every joint group keeps animating as before.
 * Meshes listed in `keep` (eyes, brows, mouth...) are animated individually and stay untouched.
 */
export function bakeRig(root: THREE.Object3D, bag: MaterialBag, keep: ReadonlySet<THREE.Object3D>) {
  const visit = (node: THREE.Object3D) => {
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const c of node.children) {
      const m = c as THREE.Mesh;
      if (!m.isMesh || keep.has(m) || !bag.owns(m.material)) continue;
      const mat = m.material as Surface;
      const k = `${mat.side}|${JSON.stringify(mat.userData.pbr ?? {})}`;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(m);
    }
    for (const meshes of buckets.values()) {
      const first = meshes[0].material as Surface;
      const side = first.side;
      if (meshes.length < 2) continue;
      const parts = meshes.map((m) => {
        m.updateMatrix();
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrix);
        const flat = g.index ? g.toNonIndexed() : g;
        flat.deleteAttribute("uv");
        flat.deleteAttribute("normal");
        const c = (m.material as Surface).color;
        // bakeRig runs after the tier is chosen; store display values so the shader decode matches every other mesh.
        const shown = THREE.ColorManagement.enabled ? c.clone().convertLinearToSRGB() : c;
        const n = flat.attributes.position.count;
        const arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          arr[i * 3] = shown.r;
          arr[i * 3 + 1] = shown.g;
          arr[i * 3 + 2] = shown.b;
        }
        flat.setAttribute("color", new THREE.BufferAttribute(arr, 3));
        return flat;
      });
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      if (!merged) continue;
      bag.trackGeometry(merged);
      for (const m of meshes) node.remove(m);
      node.add(new THREE.Mesh(merged, bag.mat("#ffffff", { vertexColors: true, side }, first.userData.pbr)));
    }
    for (const c of [...node.children]) if (!(c as THREE.Mesh).isMesh) visit(c);
  };
  visit(root);
}

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
}

export function group(x = 0, y = 0, z = 0) {
  const o = new THREE.Group();
  o.position.set(x, y, z);
  return o;
}

export const shadeHex = (hex: string, k: number) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
};

// ------------------------------------------------------------------ weapons

const WEAPON_MODELS: Partial<Record<WeaponType, ModelId>> = { sword: "estoc", daggers: "dagger", club: "hammer" };

/** CC0 model that replaces the procedural weapon, if there is one for this type. */
export const weaponModel = (type: WeaponType, pick?: ModelId): ModelId | null => (type === "sword" && pick ? pick : WEAPON_MODELS[type] ?? null);

/**
 * Swaps the procedural stand-in inside `w` for a CC0 model once its file is loaded (immediately when it already is).
 * The material is cloned so a colour can tint it; geometry stays shared. `dispose` frees what the stand-in owned.
 */
export function swapInModel(w: THREE.Group, id: ModelId, opts: { tint?: string; y?: number; track?: (m: THREE.Material) => void; dispose?: boolean } = {}) {
  const level = RENDER.level;
  const variant = nearVariant(level);
  const apply = (parts: ModelPart[] | null | undefined) => {
    if (!parts || RENDER.level !== level) return;
    if (opts.dispose)
      w.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && !m.userData.sharedModel) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    w.clear();
    for (const part of parts) {
      const m = sharedMesh(part);
      const mat = part.material.clone() as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
      // Médio/Alto keep the authored PBR colour. Auto/Baixo tint the flat stand-in toward the class colour.
      if (opts.tint && level === 0) mat.color.lerp(new THREE.Color(opts.tint), 0.35);
      opts.track?.(mat);
      m.material = mat;
      m.position.y = opts.y ?? 0;
      m.castShadow = true;
      w.add(m);
    }
    w.userData.model = id;
  };
  const ready = getModel(id, variant);
  if (ready) apply(ready);
  else loadModel(id, variant).then(apply);
}

export function buildWeapon(type: WeaponType, color: string | undefined, accent: string, bag: MaterialBag, second = false, pick?: ModelId): THREE.Group | null {
  const w = group();
  const metal = bag.mat(color ?? "#c9d0d8", {}, METAL);
  const wood = bag.mat(color ?? "#7a4f2a");
  const dark = bag.mat("#3a2a1a");
  switch (type) {
    case "sword": {
      w.add(mesh(G.cyl(0.03, 0.03, 0.22, 6), dark, 0, 0, 0.02).rotateX(Math.PI / 2));
      w.add(mesh(G.box(0.3, 0.05, 0.06), bag.mat("#d9b24a"), 0, 0, 0.16));
      w.add(mesh(G.box(0.028, 0.11, 0.9), metal, 0, 0, 0.64));
      w.add(mesh(G.cone(0.058, 0.18, 4), metal, 0, 0, 1.17).rotateX(Math.PI / 2).rotateY(Math.PI / 4));
      break;
    }
    case "daggers": {
      const s = second ? -1 : 1;
      w.add(mesh(G.cyl(0.028, 0.028, 0.16, 6), dark, 0, 0, 0.02).rotateX(Math.PI / 2));
      w.add(mesh(G.box(0.16, 0.04, 0.05), dark, 0, 0, 0.12));
      w.add(mesh(G.box(0.024, 0.07, 0.4), metal, 0, 0, 0.34));
      w.add(mesh(G.cone(0.04, 0.14, 4), metal, 0, 0, 0.6).rotateX(Math.PI / 2).rotateY(Math.PI / 4));
      w.rotation.z = s * 0.06;
      break;
    }
    case "staff": {
      w.add(mesh(G.cyl(0.032, 0.04, 1.8, 6), wood, 0, 0, 0.3).rotateX(Math.PI / 2));
      const orb = mesh(G.ico(0.14, 1), bag.glow(accent), 0, 0, 1.28);
      w.add(orb);
      w.add(mesh(G.torus(0.17, 0.025, 8), dark, 0, 0, 1.28));
      break;
    }
    case "bow": {
      const arc = new THREE.TorusGeometry(0.62, 0.028, 6, 16, Math.PI);
      arc.rotateZ(-Math.PI / 2);
      arc.rotateY(-Math.PI / 2);
      const bowMesh = new THREE.Mesh(arc, wood);
      bowMesh.name = "bowArc";
      w.add(bowMesh);
      const string = mesh(G.cyl(0.006, 0.006, 1.24, 3), bag.mat("#e8e4d4"), 0, 0, 0);
      string.rotation.x = 0;
      string.name = "bowString";
      w.add(string);
      w.userData.bow = true;
      break;
    }
    case "club": {
      w.add(mesh(G.cyl(0.05, 0.1, 0.75, 6), wood, 0, 0, 0.4).rotateX(Math.PI / 2));
      w.add(mesh(G.ico(0.13, 0), wood, 0, 0, 0.8));
      w.add(mesh(G.cone(0.03, 0.1, 4), bag.mat("#d8d2c0"), 0.1, 0, 0.78).rotateZ(-Math.PI / 2));
      break;
    }
    case "axe": {
      w.add(mesh(G.cyl(0.035, 0.04, 1.0, 6), wood, 0, 0, 0.35).rotateX(Math.PI / 2));
      w.add(mesh(G.box(0.05, 0.3, 0.26), metal, 0, 0, 0.8));
      w.add(mesh(G.cone(0.15, 0.1, 3), metal, 0, 0.16, 0.8));
      break;
    }
    default:
      return null;
  }
  const model = weaponModel(type, pick);
  if (model) swapInModel(w, model, { tint: color, track: (m) => bag.track(m) });
  return w;
}
