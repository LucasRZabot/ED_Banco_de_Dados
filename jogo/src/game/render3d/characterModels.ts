import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Appearance, CharacterSkin } from "../classes/types";
import { buildWeapon, MaterialBag, type Figure, type FigurePose } from "./figure";
import { RENDER } from "./shaders";

/**
 * CC0 character skins in `public/models/characters/<skin>.glb`. The procedural humanoid stays on screen until the
 * file loads; a missing file keeps that fallback. See jogo/CREDITOS-MODELOS.md.
 */
export type CharacterClip = "idle" | "walk" | "run" | "attack" | "die" | "roll";

interface Loaded {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

const CLIP_MATCH: Record<CharacterClip, RegExp> = {
  idle: /idle|stand/i,
  walk: /walk/i,
  run: /run/i,
  attack: /dagger_attack$|sword_attack$|staff_attack|bow_attack_shoot|spell1|attack$|punch|slash/i,
  die: /die|death|dead/i,
  roll: /roll/i,
};

const TARGET_HEIGHT = 1.85;
const HAND_BONES = ["WeaponR", "FistR", "PalmR", "RightHand", "FistL", "PalmL", "LeftHand"];

let loader: Promise<GLTFLoader> | null = null;
function getLoader() {
  loader ??= Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(
    ([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  );
  return loader;
}

const pending = new Map<string, Promise<Loaded | null>>();
const ready = new Map<string, Loaded | null>();

const urlOf = (skin: CharacterSkin) => `${import.meta.env.BASE_URL}models/characters/${skin}.glb`;

export function loadCharacterModel(skin: CharacterSkin): Promise<Loaded | null> {
  const hit = pending.get(skin);
  if (hit) return hit;
  const p = getLoader()
    .then((l) => l.loadAsync(urlOf(skin)))
    .then((gltf) => {
      const loaded = { scene: gltf.scene, clips: gltf.animations };
      ready.set(skin, loaded);
      return loaded;
    })
    .catch(() => {
      ready.set(skin, null);
      return null;
    });
  pending.set(skin, p);
  return p;
}

export function getCharacterModel(skin: CharacterSkin): Loaded | null | undefined {
  return ready.get(skin);
}

function pickClip(clips: THREE.AnimationClip[], state: CharacterClip): THREE.AnimationClip | null {
  const re = CLIP_MATCH[state];
  const named = clips.find((c) => re.test(c.name) && !/idle_attack|attacking_idle|attack_idle|run_weapon|run_holding|idle_weapon/i.test(c.name));
  if (named) return named;
  return clips.find((c) => re.test(c.name)) ?? null;
}

function clipForPose(p: FigurePose): CharacterClip {
  if (p.dead > 0) return "die";
  if (p.roll >= 0) return "roll";
  if (p.attack >= 0) return "attack";
  if (p.speed > 0.72) return "run";
  if (p.speed > 0.12) return "walk";
  return "idle";
}

function findBone(root: THREE.Object3D, names: string[]): THREE.Object3D | null {
  for (const name of names) {
    const hit = root.getObjectByName(name);
    if (hit) return hit;
  }
  return null;
}

function modelHasWeapon(root: THREE.Object3D): boolean {
  let found = false;
  root.traverse((o) => {
    if (found || !(o as THREE.Mesh).isMesh) return;
    if (/dagger|sword|staff|bow|axe|weapon/i.test(o.name)) found = true;
  });
  return found;
}

/** Figure driven by the GLB clips. Height is measured after the model is scaled to the game's humanoids. */
export class CharacterFigure implements Figure {
  readonly root = new THREE.Group();
  readonly height: number;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<CharacterClip, THREE.AnimationAction>();
  private current: CharacterClip | null = null;
  private owned: THREE.Material[] = [];
  private bag: MaterialBag | null = null;
  private last = performance.now();

  constructor(loaded: Loaded, look: Appearance, accent: string) {
    const model = cloneSkinned(loaded.scene) as THREE.Group;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      const cloned = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => this.adopt(m));
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
    });

    const box = new THREE.Box3().setFromObject(model);
    const rawH = Math.max(0.2, box.max.y - Math.min(0, box.min.y));
    const scale = ((look.scale ?? 1) * TARGET_HEIGHT) / rawH;
    model.scale.setScalar(scale);
    if (box.min.y < -0.02) model.position.y -= box.min.y * scale;
    this.root.add(model);
    this.height = TARGET_HEIGHT * (look.scale ?? 1);

    this.attachGear(model, look, accent, scale);

    this.mixer = new THREE.AnimationMixer(model);
    for (const state of ["idle", "walk", "run", "attack", "die", "roll"] as CharacterClip[]) {
      const clip = pickClip(loaded.clips, state);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      if (state === "die" || state === "attack") {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(state, action);
    }
    this.play("idle");
  }

  /**
   * Auto/Baixo draw in display space with colour management off, so sRGB maps would come out too dark.
   * Médio/Alto keep the GLB PBR maps. A little emissive from the same map keeps the atlas readable at play distance.
   */
  private adopt(src: THREE.Material): THREE.Material {
    const std = src as THREE.MeshStandardMaterial;
    const map = std.map ?? null;
    if (map) {
      map.colorSpace = THREE.ColorManagement.enabled ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      map.needsUpdate = true;
    }
    let mat: THREE.Material;
    if (RENDER.level === 0) {
      mat = new THREE.MeshLambertMaterial({
        map,
        color: std.color?.clone() ?? new THREE.Color("#ffffff"),
        emissive: map ? new THREE.Color("#ffffff") : new THREE.Color("#000000"),
        emissiveMap: map,
        emissiveIntensity: map ? 0.28 : 0,
        side: src.side,
      });
    } else {
      const cloned = src.clone() as THREE.MeshStandardMaterial;
      cloned.flatShading = false;
      if (map && cloned.emissive) {
        cloned.emissive = new THREE.Color("#ffffff");
        cloned.emissiveMap = map;
        cloned.emissiveIntensity = 0.32;
      }
      mat = cloned;
    }
    mat.userData.linearAsset = true;
    this.owned.push(mat);
    return mat;
  }

  private attachGear(model: THREE.Object3D, look: Appearance, accent: string, modelScale: number) {
    const inv = 1 / Math.max(0.001, modelScale);
    if (!modelHasWeapon(model) && look.weapon !== "fists") {
      const bag = (this.bag ??= new MaterialBag());
      const wpn = buildWeapon(look.weapon, look.weaponColor, accent, bag, false, look.weaponModel);
      const bone = findBone(model, look.weapon === "bow" ? ["FistL", "PalmL", "LeftHand", "WeaponR"] : HAND_BONES);
      if (wpn && bone) {
        wpn.scale.setScalar(inv);
        if (look.weapon === "bow") wpn.rotation.x = 1.3;
        else wpn.rotation.x = -0.75;
        bone.add(wpn);
      }
    }
    if (look.shield) {
      const bag = (this.bag ??= new MaterialBag());
      const bone = findBone(model, ["FistL", "PalmL", "LeftHand"]);
      if (bone) {
        const sh = new THREE.Group();
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 10), bag.mat(look.shield.color));
        disc.rotation.z = Math.PI / 2;
        sh.add(disc);
        sh.scale.setScalar(inv);
        sh.position.set(-0.04 * inv, 0, 0.08 * inv);
        bone.add(sh);
      }
    }
  }

  private play(state: CharacterClip) {
    if (this.current === state) return;
    const next = this.actions.get(state) ?? (state === "run" ? this.actions.get("walk") : null) ?? this.actions.get("idle");
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    next.reset().fadeIn(0.12).play();
    prev?.fadeOut(0.12);
    this.current = state;
  }

  update(p: FigurePose) {
    const state = clipForPose(p);
    this.play(state);
    const walk = this.actions.get(state === "run" ? "run" : "walk") ?? this.actions.get("walk");
    if (walk && (state === "walk" || state === "run")) walk.timeScale = 0.75 + p.speed * 0.7;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.mixer.update(dt);
    const mapSpace = THREE.ColorManagement.enabled ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    for (const m of this.owned) {
      const std = m as THREE.MeshStandardMaterial;
      if (std.map && std.map.colorSpace !== mapSpace) {
        std.map.colorSpace = mapSpace;
        std.map.needsUpdate = true;
      }
      if (!std.emissive) continue;
      if (std.emissiveMap) std.emissiveIntensity = 0.32 + p.flash * 0.7;
      else std.emissive.setScalar(p.flash > 0 ? p.flash * 0.45 : 0);
    }
    this.bag?.flash(p.flash);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    this.owned.forEach((m) => m.dispose());
    this.bag?.dispose();
  }
}

/**
 * Shows the procedural figure immediately, then swaps in the GLB when it arrives. A missing file leaves the fallback.
 */
export function hostSkinnedFigure(fallback: Figure, look: Appearance, accent: string): Figure {
  const skin = look.model;
  if (!skin) return fallback;

  const root = new THREE.Group();
  root.add(fallback.root);
  let live: Figure = fallback;
  let dead = false;
  let height = fallback.height;

  const apply = (loaded: Loaded | null) => {
    if (dead || !loaded) return;
    const next = new CharacterFigure(loaded, look, accent);
    fallback.root.removeFromParent();
    fallback.dispose();
    root.add(next.root);
    live = next;
    height = next.height;
  };

  const cached = getCharacterModel(skin);
  if (cached) apply(cached);
  else if (cached === undefined) loadCharacterModel(skin).then(apply);

  return {
    root,
    get height() {
      return height;
    },
    update(p) {
      live.update(p);
    },
    dispose() {
      dead = true;
      live.dispose();
      root.removeFromParent();
    },
  };
}
