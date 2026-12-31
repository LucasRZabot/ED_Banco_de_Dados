import * as THREE from "three";
import { clamp, hash, lerp, smoothstep } from "../core/math";
import { merge, place } from "./geo";
import { FX, registerGlow, SRGB_VCOLOR } from "./shaders";

const SPAN = 1800;

/** Full day/night loop in real seconds (~8 minutes). */
export const DAY_SECONDS = 480;

/** Clear morning: sun already up, matching the old fixed daylight look. */
export const DAY_START = 0.33;

/** Shared 0..1 clock. Scene3D advances it; structures read it for lamp and fire glow. */
export const dayClock = { value: DAY_START };

/** Direction towards the sun; below the horizon at night. Water and god rays still read this. */
export const SUN_DIR = new THREE.Vector3(0.52, 0.62, 0.36).normalize();

/** Direction of the key light: the sun by day, a readable moon by night. */
export const LIGHT_DIR = new THREE.Vector3().copy(SUN_DIR);

const SUNRISE = 0.22;
const SUNSET = 0.78;

interface SkyKey {
  t: number;
  top: string;
  mid: string;
  glow: string;
  cloud: string;
}

const SKY_KEYS: SkyKey[] = [
  { t: 0, top: "#0c1a38", mid: "#1a3058", glow: "#9bb0d4", cloud: "#6a7a98" },
  { t: 0.18, top: "#122044", mid: "#243a62", glow: "#a8b8d8", cloud: "#7a88a4" },
  { t: 0.24, top: "#6a7eb8", mid: "#f0b888", glow: "#ffd090", cloud: "#f0d0b0" },
  { t: 0.33, top: "#4a98ee", mid: "#8ccbf6", glow: "#fff2c4", cloud: "#ffffff" },
  { t: 0.5, top: "#3d8ee8", mid: "#86c8f4", glow: "#fff6d0", cloud: "#ffffff" },
  { t: 0.66, top: "#4a90e0", mid: "#8cc4ee", glow: "#ffe8b0", cloud: "#fff6ea" },
  { t: 0.74, top: "#3a3a78", mid: "#e07858", glow: "#ff8855", cloud: "#f0b090" },
  { t: 0.8, top: "#2a2858", mid: "#6a4878", glow: "#c090b0", cloud: "#8a7898" },
  { t: 0.86, top: "#0c1a38", mid: "#1a3058", glow: "#9bb0d4", cloud: "#6a7a98" },
  { t: 1, top: "#0c1a38", mid: "#1a3058", glow: "#9bb0d4", cloud: "#6a7a98" },
];

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

function wrap01(t: number) {
  return ((t % 1) + 1) % 1;
}

function keyIndex(t: number) {
  const u = wrap01(t);
  let i = 0;
  while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].t < u) i++;
  return i;
}

function sampleKey(t: number, field: keyof Omit<SkyKey, "t">, out: THREE.Color) {
  const i = keyIndex(t);
  const a = SKY_KEYS[i];
  const b = SKY_KEYS[i + 1];
  const span = Math.max(1e-6, b.t - a.t);
  const k = smoothstep(clamp((wrap01(t) - a.t) / span, 0, 1));
  tmpA.set(a[field]);
  tmpB.set(b[field]);
  out.copy(tmpA).lerp(tmpB, k);
}

/** 1 in deep night, 0 in full day; dawn and dusk sit in between. */
export function nightAmount(t = dayClock.value): number {
  const u = wrap01(t);
  if (u >= 0.3 && u <= 0.68) return 0;
  if (u < 0.3) return 1 - smoothstep(clamp((u - 0.18) / 0.12, 0, 1));
  return smoothstep(clamp((u - 0.68) / 0.14, 0, 1));
}

/** Warm gold around sunrise. */
export function dawnAmount(t = dayClock.value): number {
  const u = wrap01(t);
  if (u < 0.2 || u > 0.34) return 0;
  const mid = 0.26;
  return u < mid ? smoothstep((u - 0.2) / 0.06) : 1 - smoothstep((u - mid) / 0.08);
}

/** Orange-violet around sunset. */
export function duskAmount(t = dayClock.value): number {
  const u = wrap01(t);
  if (u < 0.66 || u > 0.84) return 0;
  const mid = 0.75;
  return u < mid ? smoothstep((u - 0.66) / 0.09) : 1 - smoothstep((u - mid) / 0.09);
}

/** Multiplier for village windows, lamps and the campfire. Day stays at the authored glow. */
export function lampGlowBoost(t = dayClock.value): number {
  return 1 + nightAmount(t) * 2.4 + duskAmount(t) * 0.95 + dawnAmount(t) * 0.35;
}

export interface DayLight {
  sun: number;
  hemi: number;
  env: number;
  shadow: number;
}

/** Key-light, fill and IBL scales. Night keeps a high hemisphere so the world stays readable. */
export function dayLight(t = dayClock.value): DayLight {
  const night = nightAmount(t);
  const warm = Math.max(dawnAmount(t), duskAmount(t));
  return {
    sun: lerp(1.05, 0.34, night) * lerp(1, 0.82, warm),
    hemi: lerp(1, 0.94, night),
    env: lerp(0.5, 0.64, night),
    shadow: lerp(0.6, 0.28, night),
  };
}

/**
 * RGB scales applied on top of the biome fog / bounce colours.
 * Hue stays with the biome (the Floresta Sussurrante keeps its blue-green haze); only warmth and night dimming change.
 */
export function atmosphereScale(t = dayClock.value): { r: number; g: number; b: number } {
  const night = nightAmount(t);
  const dawn = dawnAmount(t);
  const dusk = duskAmount(t);
  return {
    r: lerp(1, 0.4, night) * lerp(1, 1.12, dawn) * lerp(1, 1.18, dusk),
    g: lerp(1, 0.48, night) * lerp(1, 0.98, dawn) * lerp(1, 0.82, dusk),
    b: lerp(1, 0.62, night) * lerp(1, 0.78, dawn) * lerp(1, 0.88, dusk),
  };
}

/** Places the sun on its arc and the key light on the sun or the moon. */
export function updateCelestial(t = dayClock.value) {
  const u = wrap01(t);
  const elev = Math.sin(((u - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI);
  const az = (u - 0.25) * Math.PI * 2;
  const horiz = Math.sqrt(Math.max(0, 1 - elev * elev));
  SUN_DIR.set(Math.cos(az) * horiz, elev, Math.sin(az) * horiz);
  if (SUN_DIR.lengthSq() < 1e-8) SUN_DIR.set(0, 1, 0);
  else SUN_DIR.normalize();

  if (SUN_DIR.y >= 0.04) LIGHT_DIR.copy(SUN_DIR);
  else {
    LIGHT_DIR.set(-SUN_DIR.x, Math.max(0.28, -SUN_DIR.y), -SUN_DIR.z);
    if (LIGHT_DIR.lengthSq() < 1e-8) LIGHT_DIR.set(0.2, 0.7, 0.15);
    LIGHT_DIR.normalize();
  }
}

updateCelestial(DAY_START);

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
  private moon: THREE.Group;
  private sunMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.MeshBasicMaterial;
  private moonMat: THREE.MeshBasicMaterial;
  private clouds: { mesh: THREE.Mesh; ox: number; oz: number; y: number; speed: number }[] = [];
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];
  private linear = false;
  private scratch = new THREE.Color();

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
    this.sunMat = sunMat;
    this.haloMat = haloMat;
    this.sun.add(new THREE.Mesh(sunGeo, sunMat), new THREE.Mesh(haloGeo, haloMat));
    this.sun.position.copy(SUN_DIR).multiplyScalar(950);
    this.group.add(this.sun);
    this.disposables.push(sunGeo, sunMat, haloGeo, haloMat);

    this.moon = new THREE.Group();
    const moonGeo = new THREE.IcosahedronGeometry(26, 1);
    const moonMat = registerGlow(new THREE.MeshBasicMaterial({ color: "#d8e4f8", fog: false }), 1.15);
    this.moonMat = moonMat;
    this.moon.add(new THREE.Mesh(moonGeo, moonMat));
    this.moon.visible = false;
    this.group.add(this.moon);
    this.disposables.push(moonGeo, moonMat);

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
    this.applySkyPalette();
  }

  /**
   * Dome used to bake the image-based lighting: same sky, but the lower hemisphere fades to the biome ground colour so
   * PBR surfaces get green bounce from below and blue from above.
   */
  envDome(): THREE.Mesh {
    const m = new THREE.Mesh(this.domeGeo, this.domeMaterial(1));
    this.disposables.push(m.material as THREE.Material);
    this.applySkyPalette();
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
        sunDir: { value: LIGHT_DIR },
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
    this.linear = on;
    this.applySkyPalette();
    if (!this.cloudMat) return;
    this.cloudMat.defines = on ? { ...SRGB_VCOLOR } : {};
    this.cloudMat.needsUpdate = true;
  }

  /** Writes zenith, glow and cloud tint for the current clock, in the active colour space. */
  applySkyPalette() {
    const t = dayClock.value;
    sampleKey(t, "top", this.top.value);
    sampleKey(t, "mid", this.mid.value);
    sampleKey(t, "glow", this.scratch);
    if (this.linear) {
      this.top.value.convertSRGBToLinear();
      this.mid.value.convertSRGBToLinear();
      this.scratch.convertSRGBToLinear();
    }
    const glowFade = SUN_DIR.y > 0.02 ? 1 : lerp(0.22, 0.55, clamp((-SUN_DIR.y + 0.02) / 0.4, 0, 1));
    for (const m of this.domeMats) {
      (m.uniforms.sunGlow.value as THREE.Color).copy(this.scratch).multiplyScalar(glowFade);
    }
    if (this.cloudMat) {
      sampleKey(t, "cloud", this.cloudMat.color);
      if (this.linear) this.cloudMat.color.convertSRGBToLinear();
    }
    this.paintBody(this.sunMat, "#fff6c8", 1.6);
    this.paintBody(this.haloMat, "#fff2b0", 1);
    this.paintBody(this.moonMat, "#d8e4f8", 1.15);
  }

  private paintBody(mat: THREE.MeshBasicMaterial, hex: string, boost: number) {
    mat.color.set(hex);
    if (this.linear) mat.color.convertSRGBToLinear();
    if (FX.sparkle.value > 0.5) mat.color.multiplyScalar(boost);
  }

  update(cam: THREE.Vector3, t: number) {
    updateCelestial(dayClock.value);
    this.applySkyPalette();
    this.dome.position.copy(cam);
    const sunUp = SUN_DIR.y > -0.06;
    this.sun.visible = sunUp;
    if (sunUp) this.sun.position.copy(SUN_DIR).multiplyScalar(950).add(cam);
    this.haloMat.opacity = 0.22 * clamp((SUN_DIR.y + 0.04) / 0.2, 0, 1);
    const night = nightAmount();
    this.moon.visible = night > 0.12;
    if (this.moon.visible) this.moon.position.copy(LIGHT_DIR).multiplyScalar(920).add(cam);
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
