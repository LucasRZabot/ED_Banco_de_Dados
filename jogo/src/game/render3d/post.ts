import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { FxTier } from "../settings";

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/**
 * Screen-space volumetric light ("god rays"): marches from each pixel towards the sun on a half-resolution target and
 * accumulates bright sky that is not blocked by geometry, so trees, ruins and mountains cut shafts of light.
 */
class GodRaysPass extends Pass {
  readonly target: THREE.WebGLRenderTarget;
  readonly material: THREE.ShaderMaterial;
  private quad: FullScreenQuad;

  constructor(private camera: THREE.PerspectiveCamera) {
    super();
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        sunUv: { value: new THREE.Vector2(0.5, 0.9) },
        strength: { value: 0 },
        cameraNear: { value: 0.3 },
        cameraFar: { value: 1800 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform vec2 sunUv;
        uniform float strength;
        uniform float cameraNear;
        uniform float cameraFar;
        varying vec2 vUv;
        void main() {
          if (strength <= 0.0) { gl_FragColor = vec4(0.0); return; }
          const int N = 36;
          vec2 delta = (vUv - sunUv) * (0.92 / float(N));
          vec2 uv = vUv;
          float decay = 1.0;
          vec3 acc = vec3(0.0);
          for (int i = 0; i < N; i++) {
            uv -= delta;
            vec2 suv = clamp(uv, 0.001, 0.999);
            float dist = -perspectiveDepthToViewZ(texture2D(tDepth, suv).x, cameraNear, cameraFar);
            float open = smoothstep(500.0, 900.0, dist);
            vec3 c = texture2D(tDiffuse, suv).rgb;
            float b = smoothstep(0.9, 1.4, dot(c, vec3(0.3333)));
            acc += c * b * open * decay;
            decay *= 0.968;
          }
          float falloff = 1.0 - smoothstep(0.0, 1.1, length((vUv - sunUv) * vec2(1.6, 1.0)));
          gl_FragColor = vec4(acc * (6.0 / float(N)) * strength * (0.35 + 0.65 * falloff), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(w: number, h: number) {
    this.target.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  }

  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.cameraNear.value = this.camera.near;
    u.cameraFar.value = this.camera.far;
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

/**
 * One full-screen pass that reads the HDR scene colour and its depth: light SSAO (Alto), cartoon outlines (optional),
 * god rays, optional camera motion blur, ACES tone mapping with saturation compensation, a warm/cool split tone and a
 * soft vignette. Motion blur reprojects each pixel with the previous frame's view-projection and blurs along that velocity;
 * pixels closer than the followed player stay sharp, since they move with the camera.
 */
class CompositePass extends Pass {
  readonly material: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private prev = new THREE.Matrix4();
  private cur = new THREE.Matrix4();
  private hasPrev = false;
  keepDist = 9;

  constructor(
    private camera: THREE.PerspectiveCamera,
    rays: THREE.Texture,
  ) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tRays: { value: rays },
        rays: { value: 0 },
        rayColor: { value: new THREE.Color("#ffe2a8") },
        resolution: { value: new THREE.Vector2(1, 1) },
        cameraNear: { value: 0.3 },
        cameraFar: { value: 1800 },
        proj: { value: new THREE.Vector2(1, 1) },
        ao: { value: 0 },
        outline: { value: 0 },
        exposure: { value: 0.9 },
        saturation: { value: 1.1 },
        invProj: { value: new THREE.Matrix4() },
        camWorld: { value: new THREE.Matrix4() },
        prevViewProj: { value: new THREE.Matrix4() },
        blur: { value: 0.5 },
        keepDist: { value: 9 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform sampler2D tRays;
        uniform float rays;
        uniform vec3 rayColor;
        uniform vec2 resolution;
        uniform float cameraNear;
        uniform float cameraFar;
        uniform vec2 proj;
        uniform float ao;
        uniform float outline;
        uniform float exposure;
        uniform float saturation;
        uniform mat4 invProj;
        uniform mat4 camWorld;
        uniform mat4 prevViewProj;
        uniform float blur;
        uniform float keepDist;
        varying vec2 vUv;

        float viewDist(vec2 uv) {
          return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar);
        }
        vec3 viewPos(vec2 uv, float dist) {
          return vec3((uv * 2.0 - 1.0) / proj * dist, -dist);
        }
        vec3 rrtOdt(vec3 v) {
          vec3 a = v * (v + 0.0245786) - 0.000090537;
          vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
          return a / b;
        }
        vec3 aces(vec3 color) {
          const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
          const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
          // the palette is authored in display space, so tone-map in linear and re-encode
          color = pow(max(color, 0.0), vec3(2.2)) * exposure / 0.6;
          color = OUT * rrtOdt(IN * color);
          return pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
        }
        vec3 acesLinear(vec3 color) {
          const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
          const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
          // the scene is already linear; tone-map and re-encode for the canvas
          color = max(color, 0.0) * exposure / 0.6;
          color = OUT * rrtOdt(IN * color);
          return pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
        }

        void main() {
          float depth = texture2D(tDepth, vUv).x;
          float dist = -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
          bool sky = dist > cameraFar * 0.98;
          vec2 px = 1.0 / resolution;

          #ifdef USE_MOTION
          vec4 view = invProj * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          view /= view.w;
          vec4 prev = prevViewProj * (camWorld * view);
          vec2 vel = (vUv - (prev.xy / prev.w * 0.5 + 0.5)) * blur * smoothstep(keepDist, keepDist + 4.0, dist);
          float vl = length(vel);
          if (vl > 0.045) vel *= 0.045 / vl;
          vec3 col = vec3(0.0);
          for (int i = 0; i < 8; i++) col += texture2D(tDiffuse, vUv - vel * (float(i) / 7.0 - 0.5)).rgb;
          col /= 8.0;
          #else
          vec3 col = texture2D(tDiffuse, vUv).rgb;
          #endif

          #ifdef USE_AO
          if (ao > 0.0 && !sky && dist < 90.0) {
            vec3 p = viewPos(vUv, dist);
            vec3 n = normalize(cross(dFdx(p), dFdy(p)));
            float radius = 1.1;
            float rpx = clamp(radius * proj.y * 0.5 * resolution.y / dist, 2.0, 16.0);
            float occ = 0.0;
            float jitter = 0.4;
            for (int i = 0; i < 8; i++) {
              float fi = float(i);
              float ang = fi * 2.39996 + jitter;
              float r = rpx * (fi + 0.5) / 8.0;
              vec2 suv = vUv + vec2(cos(ang), sin(ang)) * r * px;
              vec3 v = viewPos(suv, viewDist(suv)) - p;
              float len = length(v);
              occ += max(dot(n, v / max(len, 1e-3)) - 0.12, 0.0) * (1.0 - smoothstep(radius * 0.6, radius * 1.6, len));
            }
            occ /= 8.0;
            col *= 1.0 - clamp(occ * 1.2, 0.0, 0.35) * ao * (1.0 - smoothstep(55.0, 90.0, dist));
          }
          #endif

          if (outline > 0.0 && !sky && dist < 120.0) {
            float dl = viewDist(vUv - vec2(px.x, 0.0));
            float dr = viewDist(vUv + vec2(px.x, 0.0));
            float dd = viewDist(vUv - vec2(0.0, px.y));
            float du = viewDist(vUv + vec2(0.0, px.y));
            float lap = abs(dl + dr + dd + du - 4.0 * dist) / dist;
            float edge = smoothstep(0.06, 0.16, lap) * (1.0 - smoothstep(60.0, 120.0, dist));
            col = mix(col, col * vec3(0.16, 0.2, 0.26), edge * 0.85 * outline);
          }

          if (rays > 0.0) col += texture2D(tRays, vUv).rgb * rayColor * rays;

          #ifdef LINEAR_IN
          col = acesLinear(col);
          #else
          col = aces(col);
          #endif
          float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(l), col, saturation);
          col += mix(vec3(-0.012, 0.0, 0.025), vec3(0.03, 0.012, -0.022), smoothstep(0.15, 0.85, l));
          vec2 q = vUv - 0.5;
          col *= 1.0 - smoothstep(0.45, 0.95, length(q * vec2(1.25, 1.0))) * 0.22;
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setDefine(name: string, on: boolean) {
    const has = name in this.material.defines;
    if (has === on) return;
    if (on) this.material.defines[name] = "";
    else delete this.material.defines[name];
    this.material.needsUpdate = true;
    if (name === "USE_MOTION") this.hasPrev = false;
  }

  setSize(w: number, h: number) {
    this.material.uniforms.resolution.value.set(w, h);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.cameraNear.value = this.camera.near;
    u.cameraFar.value = this.camera.far;
    this.cur.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    if (!this.hasPrev) this.prev.copy(this.cur);
    u.invProj.value.copy(this.camera.projectionMatrixInverse);
    u.camWorld.value.copy(this.camera.matrixWorld);
    u.prevViewProj.value.copy(this.prev);
    u.keepDist.value = this.keepDist;
    this.prev.copy(this.cur);
    this.hasPrev = true;
    u.proj.value.set(this.camera.projectionMatrix.elements[0], this.camera.projectionMatrix.elements[5]);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

export interface PostOptions {
  outlines: boolean;
  volumetric: boolean;
  motionBlur: boolean;
}

/**
 * Médio/Alto post stack, all in a HDR (half-float) target:
 * scene -> bloom (only HDR emissives cross the threshold) -> god rays -> composite (SSAO, outlines, rays, motion blur, ACES)
 * -> FXAA (Médio) or SMAA (Alto). Built lazily the first time a heavy tier is used.
 */
export class PostFX {
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private rays: GodRaysPass;
  private composite: CompositePass;
  private fxaa = new FXAAPass();
  private smaa = new SMAAPass();
  private sunPos = new THREE.Vector3();
  private fwd = new THREE.Vector3();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private sunDir: THREE.Vector3,
  ) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(size.x, size.y),
    });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.55, 0.45, 1.2);
    this.composer.addPass(this.bloom);
    this.rays = new GodRaysPass(camera);
    this.composer.addPass(this.rays);
    this.composite = new CompositePass(camera, this.rays.target.texture);
    this.composite.setDefine("LINEAR_IN", true);
    this.composer.addPass(this.composite);
    this.composer.addPass(this.fxaa);
    this.composer.addPass(this.smaa);
  }

  setTier(tier: FxTier, o: PostOptions) {
    this.composite.setDefine("USE_AO", tier >= 2);
    this.composite.setDefine("USE_MOTION", o.motionBlur);
    const u = this.composite.material.uniforms;
    u.ao.value = tier >= 2 ? 0.8 : 0;
    u.outline.value = o.outlines ? 1 : 0;
    this.rays.enabled = o.volumetric;
    u.rays.value = o.volumetric ? 1 : 0;
    this.fxaa.enabled = tier === 1;
    this.smaa.enabled = tier >= 2;
    this.bloom.strength = tier >= 2 ? 0.6 : 0.5;
  }

  setSize(w: number, h: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  /** `keepDist`: distance up to which motion blur leaves pixels sharp (the followed player). */
  render(dt: number, keepDist: number) {
    if (this.rays.enabled) {
      const p = this.sunPos.copy(this.sunDir).multiplyScalar(1000).add(this.camera.position).project(this.camera);
      this.camera.getWorldDirection(this.fwd);
      const facing = this.fwd.dot(this.sunDir);
      const u = this.rays.material.uniforms;
      u.sunUv.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      u.strength.value = THREE.MathUtils.smoothstep(facing, -0.05, 0.45);
    }
    this.composite.keepDist = keepDist;
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.composite.dispose();
    this.rays.dispose();
    this.bloom.dispose();
    this.fxaa.dispose();
    this.smaa.dispose();
    this.composer.renderTarget1.depthTexture?.dispose();
    this.composer.renderTarget2.depthTexture?.dispose();
  }
}
