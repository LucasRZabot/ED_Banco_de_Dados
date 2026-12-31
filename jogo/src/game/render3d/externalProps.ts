import * as THREE from "three";
import type { FxTier } from "../settings";
import { getModel, hasVariant, loadModel, nearVariant, type ModelId, type ModelVariant } from "./externalModels";

interface ExtSet {
  meshes: THREE.InstancedMesh[];
  count: number;
  cap: number;
  near: boolean;
}

const DEFAULT_CAP = 260;

/**
 * Instanced sets for the CC0 props (barrels, crates). Light tiers use the flat mesh up close and the coarse far LOD;
 * Médio/Alto use the PBR mesh at every distance. A model that is still loading reports false from `push`.
 */
export class ExternalProps {
  readonly group = new THREE.Group();
  private level: FxTier = 0;
  private shadows = false;
  private sets = new Map<string, ExtSet>();
  private disposed = false;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpP = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private yAxis = new THREE.Vector3(0, 1, 0);

  constructor(private onReady: () => void) {}


  private variant(id: ModelId, near: boolean): ModelVariant | null {
    // Far props on Médio/Alto keep the PBR mesh; the flat far LOD is only for the light tiers.
    const v: ModelVariant = this.level > 0 ? "pbr" : near ? nearVariant(this.level) : "far";
    return hasVariant(id, v) ? v : null;
  }

  /** The set for this model and variant, created on first use once its file has loaded. */
  private set(id: ModelId, v: ModelVariant, near: boolean): ExtSet | null {
    const key = `${id}.${v}`;
    const hit = this.sets.get(key);
    if (hit) return hit;
    const parts = getModel(id, v);
    if (!parts) {
      loadModel(id, v).then((p) => {
        if (p && !this.disposed) this.onReady();
      });
      return null;
    }
    const cap = DEFAULT_CAP;
    const meshes = parts.map((part) => {
      const m = new THREE.InstancedMesh(part.geometry, part.material, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.count = 0;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.castShadow = this.shadows && near;
      this.group.add(m);
      return m;
    });
    const s = { meshes, count: 0, cap, near };
    this.sets.set(key, s);
    return s;
  }

  /** True when the instances were last built for another material level or shadow setting. */
  stale(level: FxTier, shadows: boolean) {
    return level !== this.level || shadows !== this.shadows;
  }

  /** Starts a rebuild with World3D's current material level and shadow setting. */
  begin(level: FxTier, shadows: boolean) {
    this.level = level;
    for (const s of this.sets.values()) {
      s.count = 0;
      if (shadows !== this.shadows) for (const m of s.meshes) m.castShadow = shadows && s.near;
    }
    this.shadows = shadows;
  }

  push(id: ModelId, near: boolean, x: number, y: number, z: number, rot: number, scale: number, color: THREE.Color): boolean {
    const v = this.variant(id, near);
    if (!v) return false;
    const s = this.set(id, v, near);
    if (!s) return false;
    if (s.count >= s.cap) return true;
    this.tmpQ.setFromAxisAngle(this.yAxis, rot);
    this.tmpM.compose(this.tmpP.set(x, y, z), this.tmpQ, this.tmpS.setScalar(scale));
    for (const m of s.meshes) {
      m.setMatrixAt(s.count, this.tmpM);
      m.setColorAt(s.count, color);
    }
    s.count++;
    return true;
  }

  /** Uploads this frame's instances and returns how many were drawn. */
  end(): number {
    let total = 0;
    for (const s of this.sets.values()) {
      for (const m of s.meshes) {
        m.count = s.count;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
      total += s.count;
    }
    return total;
  }

  dispose() {
    this.disposed = true;
    for (const s of this.sets.values()) s.meshes.forEach((m) => m.dispose());
    this.sets.clear();
    this.group.removeFromParent();
  }
}
