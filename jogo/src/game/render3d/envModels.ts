import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * Realistic trees and rocks for Médio/Alto (CC0, see jogo/CREDITOS-MODELOS.md). Each GLB is fetched once, its primitives
 * are merged into a single geometry with material groups, and World3D drops that geometry into the existing instanced
 * sets. Auto/Baixo never download these files and keep the procedural meshes.
 */
export type EnvId = "oak" | "pine" | "rock" | "rock_b";
export type EnvLod = 0 | 1 | 2;

export interface EnvMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
}

const IDS: EnvId[] = ["oak", "pine", "rock", "rock_b"];
const FOLIAGE = /leaf|leaves|needle|branch|twig/i;

let loader: Promise<GLTFLoader> | null = null;
function getLoader() {
  loader ??= Promise.all([import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(
    ([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
  );
  return loader;
}

const pending = new Map<string, Promise<EnvMesh | null>>();
const ready = new Map<string, EnvMesh>();

const keyOf = (id: EnvId, lod: EnvLod) => `${id}.${lod}`;
const urlOf = (id: EnvId, lod: EnvLod) => `${import.meta.env.BASE_URL}models/env/${id}.${lod}.glb`;

/** Meshopt stores positions as normalized integers. Expand them before baking the node matrix. */
function dequantize(g: THREE.BufferGeometry) {
  for (const name of ["position", "normal", "uv"] as const) {
    const a = g.attributes[name];
    if (!a?.normalized) continue;
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) {
      arr[i * a.itemSize] = a.getX(i);
      if (a.itemSize > 1) arr[i * a.itemSize + 1] = a.getY(i);
      if (a.itemSize > 2) arr[i * a.itemSize + 2] = a.getZ(i);
    }
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
}

/** Keeps the authored PBR maps. Foliage cards stay alpha-tested and double-sided, with no flat shading. */
function adopt(src: THREE.Material): THREE.Material {
  const m = src as THREE.MeshStandardMaterial;
  m.flatShading = false;
  m.userData.linearAsset = true;
  if (FOLIAGE.test(m.name) || m.alphaTest > 0 || m.transparent) {
    if (m.alphaTest > 0 || m.transparent || /leaf|leaves|needle/i.test(m.name)) m.alphaTest = Math.max(m.alphaTest, 0.4);
    m.transparent = false;
    m.side = THREE.DoubleSide;
    m.depthWrite = true;
  }
  m.needsUpdate = true;
  return m;
}

function meshFrom(root: THREE.Object3D): EnvMesh {
  root.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry.clone();
    dequantize(g);
    g.applyMatrix4(mesh.matrixWorld);
    g.deleteAttribute("uv1");
    const nrm = g.attributes.normal;
    if (!nrm || Math.hypot(nrm.getX(0), nrm.getY(0), nrm.getZ(0)) < 0.1) g.computeVertexNormals();
    geos.push(g);
    const src = mesh.material;
    mats.push(adopt(Array.isArray(src) ? src[0] : src));
  });
  if (geos.length === 1) {
    geos[0].computeBoundingSphere();
    return { geometry: geos[0], material: mats[0] };
  }
  const geometry = mergeGeometries(geos, true);
  geos.forEach((g) => g.dispose());
  if (!geometry) throw new Error("env merge failed");
  geometry.computeBoundingSphere();
  return { geometry, material: mats };
}

export function getEnv(id: EnvId, lod: EnvLod): EnvMesh | undefined {
  return ready.get(keyOf(id, lod));
}

export function loadEnv(id: EnvId, lod: EnvLod): Promise<EnvMesh | null> {
  const key = keyOf(id, lod);
  let p = pending.get(key);
  if (!p) {
    p = getLoader()
      .then((l) => l.loadAsync(urlOf(id, lod)))
      .then((gltf) => {
        const mesh = meshFrom(gltf.scene);
        ready.set(key, mesh);
        return mesh;
      })
      .catch((err) => {
        console.warn(`modelo de ambiente ${key} não carregou`, err);
        return null;
      });
    pending.set(key, p);
  }
  return p;
}

/** Starts every LOD download. Resolves when the near LODs are in, so the world can swap without waiting on the far ones. */
export function loadEnvNear(onAny: () => void) {
  for (const id of IDS) {
    for (const lod of [0, 1, 2] as EnvLod[]) {
      loadEnv(id, lod).then((m) => {
        if (m) onAny();
      });
    }
  }
}

export function envReady(id: EnvId, lod: EnvLod) {
  return ready.has(keyOf(id, lod));
}
