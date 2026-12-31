import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Figure, FigurePose } from "./figure";

/**
 * Optional animated monster models. Drop a GLB at `public/models/monsters/<kind>.glb` (see the README there) and
 * Médio/Alto play it with an AnimationMixer. A missing file, a failed load, or Auto/Baixo keeps the procedural figure.
 * Nothing from the OpenGame database is committed: its licence forbids redistributing the files.
 */
export type MonsterClip = "idle" | "walk" | "attack" | "die";

interface Loaded {
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
}

const CLIP_MATCH: Record<MonsterClip, RegExp> = {
  idle: /idle|stand|breath/i,
  walk: /walk|run|move|locom/i,
  attack: /attack|slash|punch|hit|bite|swing|cast/i,
  die: /die|death|dead|defeat/i,
};

let loader: Promise<GLTFLoader> | null = null;
function getLoader() {
  loader ??= Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(
    ([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  );
  return loader;
}

const pending = new Map<string, Promise<Loaded | null>>();
const ready = new Map<string, Loaded | null>();

const urlOf = (kind: string) => `${import.meta.env.BASE_URL}models/monsters/${kind}.glb`;

/** Loads `<kind>.glb` once. A 404 is cached as null so a missing file is not requested every spawn. */
export function loadMonsterModel(kind: string): Promise<Loaded | null> {
  const hit = pending.get(kind);
  if (hit) return hit;
  const p = getLoader()
    .then((l) => l.loadAsync(urlOf(kind)))
    .then((gltf) => {
      const loaded = { scene: gltf.scene, clips: gltf.animations };
      ready.set(kind, loaded);
      return loaded;
    })
    .catch(() => {
      ready.set(kind, null);
      return null;
    });
  pending.set(kind, p);
  return p;
}

export function getMonsterModel(kind: string): Loaded | null | undefined {
  return ready.get(kind);
}

function pickClip(clips: THREE.AnimationClip[], state: MonsterClip): THREE.AnimationClip | null {
  const re = CLIP_MATCH[state];
  return clips.find((c) => re.test(c.name)) ?? null;
}

function clipForPose(p: FigurePose): MonsterClip {
  if (p.dead > 0) return "die";
  if (p.attack >= 0) return "attack";
  if (p.speed > 0.15) return "walk";
  return "idle";
}

/** Figure driven by the GLB clips. `height` is measured from the bind pose so nameplates sit above the model. */
export class MonsterFigure implements Figure {
  readonly root = new THREE.Group();
  readonly height: number;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<MonsterClip, THREE.AnimationAction>();
  private current: MonsterClip | null = null;
  private owned: THREE.Material[] = [];
  private last = performance.now();

  constructor(loaded: Loaded) {
    const model = cloneSkinned(loaded.scene) as THREE.Group;
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      const cloned = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
        const c = m.clone();
        c.userData.linearAsset = true;
        if ("flatShading" in c) (c as THREE.MeshStandardMaterial).flatShading = false;
        this.owned.push(c);
        return c;
      });
      mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
    });
    this.root.add(model);
    const box = new THREE.Box3().setFromObject(model);
    this.height = Math.max(0.6, box.max.y - Math.min(0, box.min.y));
    // Sit the model on the ground if the author left the origin at the centre.
    if (box.min.y < -0.05) model.position.y -= box.min.y;
    this.mixer = new THREE.AnimationMixer(model);
    for (const state of ["idle", "walk", "attack", "die"] as MonsterClip[]) {
      const clip = pickClip(loaded.clips, state);
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      if (state === "die") {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions.set(state, action);
    }
    this.play("idle");
  }

  private play(state: MonsterClip) {
    if (this.current === state) return;
    const next = this.actions.get(state) ?? this.actions.get("idle");
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    next.reset().fadeIn(0.15).play();
    prev?.fadeOut(0.15);
    this.current = state;
  }

  update(p: FigurePose) {
    const state = clipForPose(p);
    this.play(state);
    const walk = this.actions.get("walk");
    if (walk && state === "walk") walk.timeScale = 0.7 + p.speed * 0.8;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.mixer.update(dt);
    if (p.flash > 0) {
      for (const m of this.owned) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.emissive) std.emissive.setScalar(p.flash * 0.45);
      }
    } else {
      for (const m of this.owned) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.emissive) std.emissive.setScalar(0);
      }
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    this.owned.forEach((m) => m.dispose());
  }
}

/**
 * Returns a GLB figure when the model is already loaded. Otherwise starts the download and returns null so the caller
 * keeps the procedural monster; the next spawn picks the model up.
 */
export function tryMonsterFigure(kind: string): Figure | null {
  const hit = getMonsterModel(kind);
  if (hit) return new MonsterFigure(hit);
  if (hit === undefined) loadMonsterModel(kind);
  return null;
}
