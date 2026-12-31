import * as THREE from "three";
import { FX, FX_COLOR_OUT } from "./shaders";

/** Atlas cells: soft dot, four-point spark, snowflake, leaf. */
export const CELL = { dot: 0, spark: 1, flake: 2, leaf: 3 } as const;

function makeAtlas(): THREE.Texture {
  const s = 64;
  const c = document.createElement("canvas");
  c.width = s * 4;
  c.height = s;
  const g = c.getContext("2d")!;
  const soft = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  soft.addColorStop(0, "rgba(255,255,255,1)");
  soft.addColorStop(0.45, "rgba(255,255,255,0.65)");
  soft.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = soft;
  g.fillRect(0, 0, s, s);

  g.save();
  g.translate(s * 1.5, s / 2);
  g.fillStyle = "#fff";
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? s * 0.48 : s * 0.09;
    const a = (i / 8) * Math.PI * 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.fill();
  g.restore();

  g.save();
  g.translate(s * 2.5, s / 2);
  g.strokeStyle = "#fff";
  g.lineWidth = 5;
  g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(-s * 0.4, 0);
    g.lineTo(s * 0.4, 0);
    g.stroke();
  }
  g.restore();

  g.save();
  g.translate(s * 3.5, s / 2);
  g.rotate(-0.6);
  g.fillStyle = "#fff";
  g.beginPath();
  g.moveTo(0, -s * 0.44);
  g.quadraticCurveTo(s * 0.32, 0, 0, s * 0.44);
  g.quadraticCurveTo(-s * 0.32, 0, 0, -s * 0.44);
  g.fill();
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  return t;
}

const BURST_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 aP;
  attribute vec4 aV;
  attribute vec4 aM;
  attribute vec3 aC;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vCell;
  void main() {
    float age = uTime - aP.w;
    float k = age / aV.w;
    if (age < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 p = aP.xyz + aV.xyz * age - vec3(0.0, 0.5 * aM.z * age * age, 0.0);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float size = aM.x * min(1.0, k / 0.12) * (1.0 - k * 0.55);
    float a = aM.w * age;
    mv.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * size;
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vCell = aM.y;
    vCol = vec4(aC, 1.0 - smoothstep(0.55, 1.0, k));
  }`;

const AMBIENT_VERT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCam;
  uniform vec3 uBox;
  uniform vec3 uAmount;
  attribute vec4 aSeed;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vCell;
  void main() {
    int kind = int(floor(aSeed.w * 3.0));
    float amount = kind == 0 ? uAmount.x : kind == 1 ? uAmount.y : uAmount.z;
    if (amount <= 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float r = fract(aSeed.w * 7.31);
    vec3 vel = kind == 0 ? vec3(0.35, -1.3, 0.2) : kind == 1 ? vec3(0.9, -0.8, 0.45) : vec3(0.12, 0.1, 0.08);
    vec3 start = aSeed.xyz * uBox;
    vec3 rel = mod(start + vel * uTime * (0.7 + r * 0.6) - uCam + uBox * 0.5, uBox) - uBox * 0.5;
    float sway = sin(uTime * (1.2 + r) + aSeed.x * 40.0);
    rel.x += sway * (kind == 1 ? 0.7 : kind == 0 ? 0.25 : 0.4);
    rel.z += cos(uTime * 0.9 + aSeed.z * 30.0) * (kind == 2 ? 0.4 : 0.15);
    vec3 p = uCam + rel;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float size = kind == 0 ? 0.11 : kind == 1 ? 0.2 : 0.06;
    float a = uTime * (kind == 1 ? 2.2 : 0.6) * (r - 0.5) * 2.0;
    vec2 q = position.xy;
    if (kind == 1) q.x *= abs(sin(uTime * 2.4 + r * 9.0)) * 0.8 + 0.2;
    mv.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * q * size;
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vCell = kind == 0 ? 2.0 : kind == 1 ? 3.0 : 0.0;
    vec3 leaf = mix(vec3(0.42, 0.72, 0.25), vec3(0.95, 0.62, 0.2), step(0.6, r));
    vec3 col = kind == 0 ? vec3(1.0) : kind == 1 ? leaf : vec3(1.6, 1.4, 0.8);
    vec3 e = abs(rel) / (uBox * 0.5);
    float edge = 1.0 - smoothstep(0.7, 1.0, max(e.x, max(e.y, e.z)));
    vCol = vec4(col, amount * edge * (kind == 2 ? 0.8 : 0.95));
  }`;

const FRAG = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying vec4 vCol;
  varying float vCell;
  ${FX_COLOR_OUT}
  void main() {
    float a = texture2D(uAtlas, vec2((vCell + vUv.x) * 0.25, vUv.y)).a * vCol.a;
    if (a < 0.02) discard;
    vec3 rgb = fxPresent(vCol.rgb);
    #ifdef ADDITIVE
    gl_FragColor = vec4(rgb * a, 1.0);
    #else
    gl_FragColor = vec4(rgb, a);
    #endif
  }`;

interface Burst {
  geo: THREE.InstancedBufferGeometry;
  p: THREE.InstancedBufferAttribute;
  v: THREE.InstancedBufferAttribute;
  m: THREE.InstancedBufferAttribute;
  c: THREE.InstancedBufferAttribute;
  head: number;
  lo: number;
  hi: number;
}

const CAP = 2048;
const AMBIENT_MAX = 1800;

/**
 * GPU particles: every particle is an instanced billboard whose motion (velocity, gravity, spin, fade) is evaluated in the
 * vertex shader from its spawn data, so the CPU only writes a few floats when something is emitted. Bursts (impacts,
 * magic trails, footstep dust) live in two ring buffers (additive and alpha-blended); ambient snow, leaves and pollen wrap
 * around the camera entirely on the GPU.
 */
export class GpuParticles {
  readonly group = new THREE.Group();
  private atlas = makeAtlas();
  private add: Burst;
  private alpha: Burst;
  private ambientGeo: THREE.InstancedBufferGeometry;
  private ambientMat: THREE.ShaderMaterial;
  private mats: THREE.ShaderMaterial[] = [];
  readonly amount = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(layer: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const mk = (additive: boolean): Burst => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = quad.index;
      geo.setAttribute("position", quad.attributes.position);
      geo.setAttribute("uv", quad.attributes.uv);
      const attr = (n: number, fill = 0) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * n).fill(fill), n);
        a.setUsage(THREE.DynamicDrawUsage);
        return a;
      };
      const p = attr(4, -1e6);
      const v = attr(4, 1);
      const m = attr(4);
      const c = attr(3);
      geo.setAttribute("aP", p);
      geo.setAttribute("aV", v);
      geo.setAttribute("aM", m);
      geo.setAttribute("aC", c);
      geo.instanceCount = CAP;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: FX.time, uAtlas: { value: this.atlas }, fxLinear: FX.linear, fxEncode: FX.encode },
        vertexShader: BURST_VERT,
        fragmentShader: FRAG,
        defines: additive ? { ADDITIVE: "" } : {},
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      this.mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.layers.set(layer);
      mesh.renderOrder = 3;
      this.group.add(mesh);
      return { geo, p, v, m, c, head: 0, lo: CAP, hi: -1 };
    };
    this.add = mk(true);
    this.alpha = mk(false);

    this.ambientGeo = new THREE.InstancedBufferGeometry();
    this.ambientGeo.index = quad.index;
    this.ambientGeo.setAttribute("position", quad.attributes.position);
    this.ambientGeo.setAttribute("uv", quad.attributes.uv);
    const seeds = new Float32Array(AMBIENT_MAX * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    this.ambientGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4));
    this.ambientGeo.instanceCount = 0;
    this.ambientMat = new THREE.ShaderMaterial({
      uniforms: { uTime: FX.time, uAtlas: { value: this.atlas }, uCam: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(56, 26, 56) }, uAmount: { value: this.amount }, fxLinear: FX.linear, fxEncode: FX.encode },
      vertexShader: AMBIENT_VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
    });
    this.mats.push(this.ambientMat);
    const amb = new THREE.Mesh(this.ambientGeo, this.ambientMat);
    amb.frustumCulled = false;
    amb.layers.set(layer);
    amb.renderOrder = 3;
    this.group.add(amb);
  }

  /** Ambient particle count for the tier (0 hides them). */
  setDensity(n: number) {
    this.ambientGeo.instanceCount = Math.min(AMBIENT_MAX, n);
    this.group.visible = n > 0;
  }

  emit(additive: boolean, cell: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.ColorRepresentation, gravity = 0, spin = 0) {
    const b = additive ? this.add : this.alpha;
    const i = b.head;
    b.head = (b.head + 1) % CAP;
    b.p.setXYZW(i, x, y, z, FX.time.value);
    b.v.setXYZW(i, vx, vy, vz, life);
    b.m.setXYZW(i, size, cell, gravity, spin);
    this.col.set(color);
    // Particle colours stay display values; the fragment shader decodes them on the linear tiers.
    if (THREE.ColorManagement.enabled) this.col.convertLinearToSRGB();
    b.c.setXYZ(i, this.col.r, this.col.g, this.col.b);
    b.lo = Math.min(b.lo, i);
    b.hi = Math.max(b.hi, i);
  }

  update(cam: THREE.Vector3) {
    (this.ambientMat.uniforms.uCam.value as THREE.Vector3).copy(cam);
    for (const b of [this.add, this.alpha]) {
      if (b.hi < b.lo) continue;
      for (const a of [b.p, b.v, b.m, b.c]) {
        a.clearUpdateRanges();
        a.addUpdateRange(b.lo * a.itemSize, (b.hi - b.lo + 1) * a.itemSize);
        a.needsUpdate = true;
      }
      b.lo = CAP;
      b.hi = -1;
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.add.geo.dispose();
    this.alpha.geo.dispose();
    this.ambientGeo.dispose();
    this.mats.forEach((m) => m.dispose());
    this.atlas.dispose();
  }
}
