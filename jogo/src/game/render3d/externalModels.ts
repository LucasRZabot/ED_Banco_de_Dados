import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { FxTier } from "../settings";
import { surface } from "./shaders";

/**
 * CC0 models from real-3d-models (Poly Haven), simplified by scripts/build-models.mjs. Each comes as `flat` (palette
 * colour per face, Auto/Baixo), `far` (coarse flat LOD for distant props) and `pbr` (256px textures, Médio/Alto).
 * Files are fetched only when a tier first needs them; see jogo/CREDITOS-MODELOS.md.
 */
const URLS = import.meta.glob("../../assets/models/*.glb", { query: "?url", import: "default", eager: true }) as Record<string, string>;

export type ModelId = "barrel" | "barrel_b" | "crate" | "crate_long" | "chest" | "saber" | "katana" | "estoc" | "dagger" | "hammer";
export type ModelVariant = "flat" | "far" | "pbr";

export interface ModelPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

const urlOf = (id: ModelId, v: ModelVariant) => URLS[`../../assets/models/${id}.${v}.glb`];
export const hasVariant = (id: ModelId, v: ModelVariant) => !!urlOf(id, v);

/** Variant used up close for a material level. */
export const nearVariant = (level: FxTier): ModelVariant => (level > 0 ? "pbr" : "flat");

let loader: Promise<GLTFLoader> | null = null;
function getLoader() {
  loader ??= Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(
    ([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  );
  return loader;
}

const pending = new Map<string, Promise<ModelPart[] | null>>();
const ready = new Map<string, ModelPart[]>();

/** Flat variants use the palette material. PBR variants keep the GLB maps, colour space and smooth normals. */
function adoptMaterial(src: THREE.Material, variant: ModelVariant): THREE.Material {
  if (variant !== "pbr") return surface(0, { vertexColors: true });
  const s = src as THREE.MeshStandardMaterial;
  s.flatShading = false;
  s.userData.linearAsset = true;
  s.needsUpdate = true;
  return s;
}

function partsOf(root: THREE.Object3D, variant: ModelVariant): ModelPart[] {
  root.updateMatrixWorld(true);
  const parts: ModelPart[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const geometry = m.geometry.clone();
    for (const name of ["position", "normal", "uv"] as const) {
      const a = geometry.attributes[name];
      if (!a?.normalized) continue;
      const arr = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) {
        arr[i * a.itemSize] = a.getX(i);
        if (a.itemSize > 1) arr[i * a.itemSize + 1] = a.getY(i);
        if (a.itemSize > 2) arr[i * a.itemSize + 2] = a.getZ(i);
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
    }
    geometry.applyMatrix4(m.matrixWorld);
    const nrm = geometry.attributes.normal;
    if (!nrm || Math.hypot(nrm.getX(0), nrm.getY(0), nrm.getZ(0)) < 0.1) geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    parts.push({ geometry, material: adoptMaterial(m.material as THREE.Material, variant) });
  });
  return parts;
}

/** Shared parts once loaded; callers must not dispose them. */
export function getModel(id: ModelId, v: ModelVariant): ModelPart[] | undefined {
  return ready.get(`${id}.${v}`);
}

export function loadModel(id: ModelId, v: ModelVariant): Promise<ModelPart[] | null> {
  const key = `${id}.${v}`;
  const url = urlOf(id, v);
  if (!url) return Promise.resolve(null);
  let p = pending.get(key);
  if (!p) {
    p = getLoader()
      .then((l) => l.loadAsync(url))
      .then((gltf) => {
        const parts = partsOf(gltf.scene, v);
        ready.set(key, parts);
        return parts;
      })
      .catch((err) => {
        console.warn(`modelo ${key} não carregou`, err);
        return null;
      });
    pending.set(key, p);
  }
  return p;
}

/** Marks meshes built from shared parts so scene clean-up leaves their geometry and material alone. */
export function sharedMesh(part: ModelPart): THREE.Mesh {
  const m = new THREE.Mesh(part.geometry, part.material);
  m.userData.sharedModel = true;
  return m;
}
