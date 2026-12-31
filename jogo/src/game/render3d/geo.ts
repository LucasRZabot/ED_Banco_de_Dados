import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Palette hex values are authored as final display colours (flat, cartoon look), so skip colour-space conversion.
THREE.ColorManagement.enabled = false;

/** Returns the same geometry with a constant vertex colour. All parts must carry colours to be merged. */
export function colored(g: THREE.BufferGeometry, color: string | number): THREE.BufferGeometry {
  // Vertex colours stay display values on every tier; Médio/Alto decode them in the shader.
  const c = new THREE.Color();
  if (typeof color === "number") c.setRGB(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, THREE.LinearSRGBColorSpace);
  else c.setStyle(color, THREE.LinearSRGBColorSpace);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return g;
}

export interface PartOpts {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

export function place(g: THREE.BufferGeometry, o: PartOpts = {}): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0));
  m.compose(new THREE.Vector3(o.x ?? 0, o.y ?? 0, o.z ?? 0), q, new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
  g.applyMatrix4(m);
  return g;
}

/** Merges parts into one flat-shaded mesh geometry; non-indexed so every face keeps its own shade. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute("uv");
    g.deleteAttribute("normal");
    return g;
  });
  const out = mergeGeometries(flat, false);
  if (!out) throw new Error("merge failed");
  out.computeBoundingSphere();
  return out;
}

export const lambert = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export const vertexLambert = (extra: THREE.MeshLambertMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });
