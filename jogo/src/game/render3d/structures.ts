import * as THREE from "three";
import { structures } from "../world/props";
import { heightAt } from "../world/terrain";
import { colored, merge, place } from "./geo";
import { FX, registerGlow, structureMaterial, type Surface } from "./shaders";
import type { FxTier } from "../settings";
import { lampGlowBoost } from "./sky";

/** Coloured part with the `glowMask` flag the structure material uses for emissive windows and lamps. */
function col(g: THREE.BufferGeometry, color: string, glow = 0) {
  colored(g, color);
  g.setAttribute("glowMask", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(glow), 1));
  return g;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r: number, h: number, seg = 8) => new THREE.ConeGeometry(r, h, seg);

const HOUSE_STYLES = [
  { wall: "#f0e3c3", roof: "#c4553d", trim: "#8a5a34" },
  { wall: "#cfe3ee", roof: "#7a5a3a", trim: "#5a4a3a" },
  { wall: "#f3d9b4", roof: "#3f8f8a", trim: "#8a5a34" },
];

function houseGeometry(style: (typeof HOUSE_STYLES)[number]) {
  return merge([
    col(place(box(6.4, 2.4, 5.4), { y: -0.2 }), "#a79f90"),
    col(place(box(6, 3, 5), { y: 1.5 }), style.wall),
    col(place(cone(4.7, 2.9, 4), { y: 4.45, ry: Math.PI / 4, sz: 0.86 }), style.roof),
    col(place(box(1.1, 2.1, 0.12), { y: 1.05, z: 2.53 }), style.trim),
    col(place(box(0.85, 0.85, 0.1), { x: -1.9, y: 1.9, z: 2.52 }), "#ffd88a", 1),
    col(place(box(0.85, 0.85, 0.1), { x: 1.9, y: 1.9, z: 2.52 }), "#ffd88a", 1),
    col(place(box(0.1, 0.85, 0.85), { x: 3.02, y: 1.9, z: 0 }), "#ffd88a", 1),
    col(place(box(0.1, 0.85, 0.85), { x: -3.02, y: 1.9, z: 0 }), "#ffd88a", 1),
    col(place(box(0.7, 1.8, 0.7), { x: 1.7, y: 5, z: -1 }), "#8c857a"),
  ]);
}

const tentGeometry = (c: string) =>
  merge([col(place(cone(2.5, 2.8, 6), { y: 1.4 }), c), col(place(box(1, 1.5, 0.08), { y: 0.75, z: 1.95 }), "#3a2a1a")]);

const lampGeometry = () =>
  merge([
    col(place(cyl(0.08, 0.11, 3.3, 6), { y: 1.65 }), "#4a4038"),
    col(place(box(0.42, 0.5, 0.42), { y: 3.5 }), "#ffe9a6", 1),
    col(place(cone(0.4, 0.35, 4), { y: 3.95, ry: Math.PI / 4 }), "#4a4038"),
  ]);

const wellGeometry = () =>
  merge([
    col(place(cyl(1.7, 1.8, 1.1, 10), { y: 0.55 }), "#9a9388"),
    col(place(cyl(1.35, 1.35, 0.08, 10), { y: 1.0 }), "#4a9fd8"),
    col(place(cyl(0.1, 0.1, 2.6, 6), { x: -1.5, y: 2.3 }), "#6b4a2f"),
    col(place(cyl(0.1, 0.1, 2.6, 6), { x: 1.5, y: 2.3 }), "#6b4a2f"),
    col(place(cone(2.3, 1.1, 4), { y: 3.9, ry: Math.PI / 4 }), "#b0482f"),
  ]);

const stallGeometry = () =>
  merge([
    col(place(box(3.4, 1, 1.4), { y: 0.5, z: 0.4 }), "#8a5a34"),
    col(place(box(3.6, 0.1, 1.8), { y: 1.05, z: 0.4 }), "#b88652"),
    col(place(cyl(0.07, 0.07, 2.8, 6), { x: -1.7, y: 1.4, z: -0.4 }), "#6b4a2f"),
    col(place(cyl(0.07, 0.07, 2.8, 6), { x: 1.7, y: 1.4, z: -0.4 }), "#6b4a2f"),
    col(place(box(3.9, 0.12, 2.6), { y: 2.9, z: 0.1, rx: -0.18 }), "#cf4b3c"),
    col(place(box(1.3, 0.13, 2.6), { x: -1.3, y: 2.91, z: 0.1, rx: -0.18 }), "#f4ead0"),
    col(place(box(1.3, 0.13, 2.6), { x: 1.3, y: 2.91, z: 0.1, rx: -0.18 }), "#f4ead0"),
    col(place(new THREE.IcosahedronGeometry(0.28, 0), { x: -0.8, y: 1.3, z: 0.5 }), "#e0553a"),
    col(place(new THREE.IcosahedronGeometry(0.28, 0), { x: 0.2, y: 1.3, z: 0.5 }), "#f0b43a"),
    col(place(new THREE.IcosahedronGeometry(0.28, 0), { x: 1, y: 1.3, z: 0.5 }), "#7fcf4a"),
  ]);

const campfireGeometry = () => {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) parts.push(col(place(cyl(0.12, 0.12, 1.3, 5), { y: 0.2, rz: Math.PI / 2 - 0.2, ry: (i / 3) * Math.PI }), "#6b4a2f"));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    parts.push(col(place(new THREE.DodecahedronGeometry(0.3, 0), { x: Math.cos(a) * 1, z: Math.sin(a) * 1, y: 0.15, sy: 0.7 }), "#8a8f98"));
  }
  return merge(parts);
};

const waypointGeometry = () => {
  const parts: THREE.BufferGeometry[] = [col(place(cyl(2.7, 2.9, 0.35, 10), { y: 0.17 }), "#9a9388")];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(col(place(box(0.55, 1.7, 0.55), { x: Math.cos(a) * 2.2, z: Math.sin(a) * 2.2, y: 1.1, ry: a }), "#b9b2a0"));
  }
  return merge(parts);
};

export class Structures {
  readonly group = new THREE.Group();
  private flames: THREE.Mesh[] = [];
  private crystals: THREE.Mesh[] = [];
  private beams: THREE.Mesh[] = [];
  private solids: THREE.Mesh[] = [];
  private mats: Surface[];
  private flameMat: THREE.MeshBasicMaterial;
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor() {
    this.mats = [structureMaterial(0), structureMaterial(1)];
    const mat = this.mats[0];
    this.disposables.push(...this.mats);
    const houseGeos = HOUSE_STYLES.map(houseGeometry);
    const tentGeos = [tentGeometry("#d9a441"), tentGeometry("#4a8fd0")];
    const lamp = lampGeometry();
    const well = wellGeometry();
    const stall = stallGeometry();
    const campfire = campfireGeometry();
    const wp = waypointGeometry();
    this.disposables.push(...houseGeos, ...tentGeos, lamp, well, stall, campfire, wp);

    const flameMat = registerGlow(new THREE.MeshBasicMaterial({ color: "#ffa23a" }), 2.4);
    this.flameMat = flameMat;
    const flameGeo = new THREE.ConeGeometry(0.45, 1.3, 6);
    const crystalMat = registerGlow(new THREE.MeshBasicMaterial({ color: "#5fe6ff" }), 2);
    const crystalGeo = new THREE.OctahedronGeometry(0.75, 0);
    const beamMat = new THREE.MeshBasicMaterial({ color: "#7ff0ff", transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending });
    const beamGeo = new THREE.CylinderGeometry(0.35, 0.8, 26, 8, 1, true);
    this.disposables.push(flameMat, flameGeo, crystalMat, crystalGeo, beamMat, beamGeo);

    for (const s of structures().list) {
      const y = heightAt(s.x, s.z);
      let geo: THREE.BufferGeometry | null = null;
      switch (s.kind) {
        case "house":
          geo = houseGeos[s.variant % houseGeos.length];
          break;
        case "tent":
          geo = tentGeos[s.variant % 2];
          break;
        case "lamp":
          geo = lamp;
          break;
        case "well":
          geo = well;
          break;
        case "stall":
          geo = stall;
          break;
        case "campfire":
          geo = campfire;
          break;
        case "waypoint":
          geo = wp;
          break;
      }
      if (geo) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(s.x, y, s.z);
        m.rotation.y = s.rot;
        m.receiveShadow = true;
        this.solids.push(m);
        this.group.add(m);
      }
      if (s.kind === "campfire") {
        const f = new THREE.Mesh(flameGeo, flameMat);
        f.position.set(s.x, y + 0.9, s.z);
        this.group.add(f);
        this.flames.push(f);
      }
      if (s.kind === "waypoint") {
        const c = new THREE.Mesh(crystalGeo, crystalMat);
        c.scale.set(1, 1.7, 1);
        c.position.set(s.x, y + 2.9, s.z);
        this.group.add(c);
        this.crystals.push(c);
        const b = new THREE.Mesh(beamGeo, beamMat);
        b.position.set(s.x, y + 13, s.z);
        this.group.add(b);
        this.beams.push(b);
      }
    }
  }

  setLevel(level: FxTier) {
    for (const m of this.solids) m.material = this.mats[level > 0 ? 1 : 0];
  }

  setShadows(on: boolean) {
    for (const m of this.solids) m.castShadow = on;
  }

  update(t: number) {
    const glow = (FX.sparkle.value > 0.5 ? 2.4 : 1) * lampGlowBoost();
    this.flameMat.color.set("#ffa23a");
    if (FX.linear.value > 0.5) this.flameMat.color.convertSRGBToLinear();
    this.flameMat.color.multiplyScalar(glow);
    this.flames.forEach((f, i) => {
      const k = 1 + Math.sin(t * 11 + i) * 0.14 + Math.sin(t * 17) * 0.08;
      f.scale.set(k, 0.9 + (k - 1) * 2, k);
    });
    this.crystals.forEach((c, i) => {
      c.rotation.y = t * 1.2 + i;
      c.position.y += Math.sin(t * 2 + i) * 0.004;
    });
    this.beams.forEach((b) => (b.rotation.y = t * 0.3));
  }

  dispose() {
    this.group.removeFromParent();
    this.disposables.forEach((d) => d.dispose());
  }
}
