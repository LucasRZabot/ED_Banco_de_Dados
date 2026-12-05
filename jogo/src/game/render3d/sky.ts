import * as THREE from "three";
import { hash } from "../core/math";
import { merge, place } from "./geo";

const SPAN = 1800;

/** Gradient dome, low-poly sun and drifting flat-shaded clouds, all unaffected by fog. */
export class Sky {
  readonly group = new THREE.Group();
  private dome: THREE.Mesh;
  private sun: THREE.Group;
  private clouds: { mesh: THREE.Mesh; ox: number; oz: number; y: number; speed: number }[] = [];
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor() {
    const geo = new THREE.SphereGeometry(1100, 24, 14);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const top = new THREE.Color("#4a98ee");
    const mid = new THREE.Color("#8ccbf6");
    const hor = new THREE.Color("#c9e8f7");
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i) / 1100;
      if (h < 0.02) c.copy(hor);
      else if (h < 0.35) c.copy(hor).lerp(mid, h / 0.35);
      else c.copy(mid).lerp(top, Math.min(1, (h - 0.35) / 0.55));
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
    this.disposables.push(geo, mat);

    this.sun = new THREE.Group();
    const sunGeo = new THREE.IcosahedronGeometry(38, 1);
    const sunMat = new THREE.MeshBasicMaterial({ color: "#fff6c8", fog: false });
    const haloGeo = new THREE.IcosahedronGeometry(70, 1);
    const haloMat = new THREE.MeshBasicMaterial({ color: "#fff2b0", fog: false, transparent: true, opacity: 0.22, depthWrite: false });
    this.sun.add(new THREE.Mesh(sunGeo, sunMat), new THREE.Mesh(haloGeo, haloMat));
    this.sun.position.set(0.52, 0.62, 0.36).normalize().multiplyScalar(950);
    this.group.add(this.sun);
    this.disposables.push(sunGeo, sunMat, haloGeo, haloMat);

    const cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.disposables.push(cloudMat);
    for (let i = 0; i < 16; i++) {
      const parts: THREE.BufferGeometry[] = [];
      const blobs = 4 + Math.floor(hash(i, 1) * 3);
      for (let b = 0; b < blobs; b++) {
        const r = 0.7 + hash(i * 10 + b, 2) * 0.7;
        const g = new THREE.IcosahedronGeometry(r, 1);
        place(g, { x: (b - blobs / 2) * 0.9 + hash(i * 10 + b, 3) * 0.4, y: hash(i * 10 + b, 4) * 0.4, z: (hash(i * 10 + b, 5) - 0.5) * 0.8, sy: 0.55 });
        // top-lit gradient baked into vertex colours
        const p = g.attributes.position;
        const arr = new Float32Array(p.count * 3);
        for (let v = 0; v < p.count; v++) {
          const t = Math.min(1, Math.max(0, (p.getY(v) + 0.5) / 1.0));
          const k = 0.8 + 0.2 * t;
          arr.set([k * 0.97, k * 0.99, k], v * 3);
        }
        g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
        parts.push(g);
      }
      const merged = merge(parts);
      this.disposables.push(merged);
      const mesh = new THREE.Mesh(merged, cloudMat);
      const s = 38 + hash(i, 6) * 40;
      mesh.scale.set(s, s * 0.8, s * 0.9);
      mesh.rotation.y = hash(i, 7) * Math.PI;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.clouds.push({ mesh, ox: (hash(i, 8) - 0.5) * SPAN, oz: (hash(i, 9) - 0.5) * SPAN, y: 190 + hash(i, 10) * 90, speed: 3 + hash(i, 11) * 3 });
    }
  }

  update(cam: THREE.Vector3, t: number) {
    this.dome.position.copy(cam);
    this.sun.position.set(cam.x + 494, cam.y + 590, cam.z + 342);
    for (const c of this.clouds) {
      const ox = ((((c.ox + t * c.speed) % SPAN) + SPAN * 1.5) % SPAN) - SPAN / 2;
      c.mesh.position.set(cam.x + ox, c.y, cam.z + c.oz);
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.disposables.forEach((d) => d.dispose());
  }
}
