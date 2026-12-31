import * as THREE from "three";
import { hash } from "../core/math";
import { merge, place } from "./geo";
import { FX, registerGlow, SRGB_VCOLOR } from "./shaders";

const SPAN = 1800;

/** Direction towards the sun; the directional light and its shadows use the same one. */
export const SUN_DIR = new THREE.Vector3(0.52, 0.62, 0.36).normalize();

/** Gradient dome. The horizon follows the biome fog, including the blue-green haze of the Floresta Sussurrante. Sun glow, low-poly sun and drifting clouds. */
export class Sky {
  readonly group = new THREE.Group();
  /** Shared with the fog so distant terrain melts into the horizon. */
  readonly horizon = { value: new THREE.Color("#c9e8f7") };
  readonly ground = { value: new THREE.Color("#92c466") };
  private top = { value: new THREE.Color("#4a98ee") };
  private mid = { value: new THREE.Color("#8ccbf6") };
  private cloudMat: THREE.MeshBasicMaterial | null = null;
  private domeMats: THREE.ShaderMaterial[] = [];
  private domeGeo: THREE.SphereGeometry;
  private dome: THREE.Mesh;
  private sun: THREE.Group;
  private clouds: { mesh: THREE.Mesh; ox: number; oz: number; y: number; speed: number }[] = [];
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor() {
    const geo = new THREE.SphereGeometry(1100, 32, 20);
    this.domeGeo = geo;
    const mat = this.domeMaterial(0);
    this.dome = new THREE.Mesh(geo, mat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
    this.disposables.push(geo, mat);

    this.sun = new THREE.Group();
    const sunGeo = new THREE.IcosahedronGeometry(38, 1);
    const sunMat = registerGlow(new THREE.MeshBasicMaterial({ color: "#fff6c8", fog: false }), 1.6);
    const haloGeo = new THREE.IcosahedronGeometry(70, 1);
    const haloMat = new THREE.MeshBasicMaterial({ color: "#fff2b0", fog: false, transparent: true, opacity: 0.22, depthWrite: false });
    this.sun.add(new THREE.Mesh(sunGeo, sunMat), new THREE.Mesh(haloGeo, haloMat));
    this.sun.position.copy(SUN_DIR).multiplyScalar(950);
    this.group.add(this.sun);
    this.disposables.push(sunGeo, sunMat, haloGeo, haloMat);

    const cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    this.cloudMat = cloudMat;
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

  /**
   * Dome used to bake the image-based lighting: same sky, but the lower hemisphere fades to the biome ground colour so
   * PBR surfaces get green bounce from below and blue from above.
   */
  envDome(): THREE.Mesh {
    const m = new THREE.Mesh(this.domeGeo, this.domeMaterial(1));
    this.disposables.push(m.material as THREE.Material);
    return m;
  }

  private domeMaterial(groundMix: number) {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        top: this.top,
        mid: this.mid,
        horizon: this.horizon,
        ground: this.ground,
        groundMix: { value: groundMix },
        sunDir: { value: SUN_DIR },
        sunGlow: { value: new THREE.Color("#fff2c4") },
        fxEncode: FX.encode,
      },
      // The gradient is per vertex (the dome is fill-rate bound on weak GPUs); only the sun glow is per pixel.
      vertexShader: /* glsl */ `
        uniform vec3 top;
        uniform vec3 mid;
        uniform vec3 horizon;
        uniform vec3 ground;
        uniform float groundMix;
        varying vec3 vDir;
        varying vec3 vSky;
        void main() {
          vDir = normalize(position);
          float h = vDir.y;
          vSky = h < 0.0 ? mix(horizon, ground, smoothstep(0.0, -0.3, h) * groundMix) : h < 0.35 ? mix(horizon, mid, smoothstep(0.0, 0.35, h)) : mix(mid, top, clamp((h - 0.35) / 0.55, 0.0, 1.0));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 sunDir;
        uniform vec3 sunGlow;
        varying vec3 vDir;
        varying vec3 vSky;
        uniform float fxEncode;
        void main() {
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          float s2 = s * s;
          float s8 = s2 * s2 * s2 * s2;
          float s64 = s8 * s8 * s8 * s8 * s8 * s8 * s8 * s8;
          vec3 c = mix(vSky, sunGlow, s8 * 0.45 + s64 * 0.35);
          if (fxEncode > 0.5) c = pow(max(c, 0.0), vec3(1.0 / 2.2));
          gl_FragColor = vec4(c, 1.0);
        }`,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.domeMats.push(mat);
    return mat;
  }

  /**
   * Horizon and ground are the fog and hemisphere colours, converted by the scene. The dome's own zenith colours and
   * the cloud vertex colours are converted here so the sky matches the linear pipeline.
   */
  setLinear(on: boolean) {
    for (const c of [this.top.value, this.mid.value]) {
      if (on) c.convertSRGBToLinear();
      else c.convertLinearToSRGB();
    }
    for (const m of this.domeMats) {
      const glow = m.uniforms.sunGlow.value as THREE.Color;
      if (on) glow.convertSRGBToLinear();
      else glow.convertLinearToSRGB();
    }
    if (!this.cloudMat) return;
    this.cloudMat.defines = on ? { ...SRGB_VCOLOR } : {};
    this.cloudMat.needsUpdate = true;
  }

  update(cam: THREE.Vector3, t: number) {
    this.dome.position.copy(cam);
    this.sun.position.copy(SUN_DIR).multiplyScalar(950).add(cam);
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
