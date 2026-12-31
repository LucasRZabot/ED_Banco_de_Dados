import * as THREE from "three";
import type { FxTier } from "../settings";

/**
 * Uniforms shared by reference across every patched material, so one write per frame animates the whole world.
 * Light tiers keep only the cheapest patches (tree sway, water swell); terrain variation and grass wind need Médio/Alto.
 */
export const FX = {
  time: { value: 0 },
  /** Wind strength multiplier (0 freezes foliage). */
  wind: { value: 1 },
  /** Snow glints and water sun sparkle; 0 on the light tiers. */
  sparkle: { value: 0 },
  /** Emissive strength of village windows and lamps (pushed into HDR when bloom is on). */
  windowGlow: { value: 0.35 },
  /** Colour reflected by water and used for rim light, follows the biome horizon. */
  sky: { value: new THREE.Color("#c9e8f7") },
  rim: { value: new THREE.Color("#fff4dc") },
  /** 1 while Médio/Alto render in linear space. Custom shaders decode their display colours when this is set. */
  linear: { value: 0 },
  /** 1 when a linear frame is drawn straight to the canvas, before the post stack has loaded. */
  encode: { value: 0 },
};

/** GLSL helper shared by the custom shaders: display colour in, pipeline colour out. */
export const FX_COLOR_OUT = /* glsl */ `
uniform float fxLinear;
uniform float fxEncode;
vec3 fxToLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 fxPresent(vec3 c) {
  if (fxLinear > 0.5) c = fxToLinear(c);
  if (fxEncode > 0.5) c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  return c;
}`;

/**
 * Material level, chosen per quality tier: 0 = Lambert (Auto/Baixo), 1 = PBR MeshStandard lit by the sky IBL (Médio),
 * 2 = MeshPhysical extras where they read well: sheen on cloth, clearcoat on metal, iridescence on gems, transmission on slimes (Alto).
 * Materials read it when they are created; the scene rebuilds characters and loot when the tier changes.
 */
export const RENDER = { level: 0 as FxTier };

export type Surface = THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;

/**
 * Colour pipeline. Tier 0 keeps the original display-space look: ColorManagement off, no output encoding, palette hex
 * values used as-is. Médio/Alto render linear (ColorManagement on, sRGB output) so PBR textures and GLB materials
 * light correctly. Vertex and instance colours stay display values on every tier; materials flagged `FX_SRGB_VCOLOR`
 * decode them per fragment, so geometry never has to be rebuilt when the tier changes.
 */
THREE.ShaderChunk.color_fragment = /* glsl */ `
#if defined( FX_SRGB_VCOLOR ) && defined( USE_COLOR_ALPHA )
  diffuseColor *= vec4( pow( max( vColor.rgb, vec3( 0.0 ) ), vec3( 2.2 ) ), vColor.a );
#elif defined( FX_SRGB_VCOLOR ) && defined( USE_COLOR )
  diffuseColor.rgb *= pow( max( vColor.rgb, vec3( 0.0 ) ), vec3( 2.2 ) );
#else
${THREE.ShaderChunk.color_fragment}
#endif`;

export const SRGB_VCOLOR = { FX_SRGB_VCOLOR: "" };

const COLOR_KEYS = ["color", "emissive", "specular", "sheenColor", "attenuationColor"] as const;

/**
 * Re-expresses the colours of long-lived materials (world, sky, rings...) when the pipeline switches between display
 * and linear values. Glow materials (see setGlow), shader materials and GLB assets (always linear) are skipped;
 * a material that was never converted is assumed to have been created under the previous pipeline.
 */
export function convertMaterials(roots: THREE.Object3D[], linear: boolean, extra: THREE.Material[] = []) {
  const seen = new Set<THREE.Material>();
  const convert = (m: THREE.Material) => {
    if (seen.has(m)) return;
    seen.add(m);
    if ((m as THREE.ShaderMaterial).isShaderMaterial || m.userData.linearAsset || glowMats.has(m as THREE.Material & { color: THREE.Color })) return;
    if (m.userData.linear === linear) return;
    m.userData.linear = linear;
    const rec = m as unknown as Record<string, unknown>;
    for (const k of COLOR_KEYS) {
      const c = rec[k];
      if (c instanceof THREE.Color) {
        if (linear) c.convertSRGBToLinear();
        else c.convertLinearToSRGB();
      }
    }
  };
  for (const r of roots) {
    r.traverse((o) => {
      const mat = (o as THREE.Mesh).material;
      if (!mat) return;
      if (Array.isArray(mat)) mat.forEach(convert);
      else convert(mat);
    });
  }
  extra.forEach(convert);
}

export interface PbrOpts {
  roughness?: number;
  metalness?: number;
  /** MeshPhysical-only extras, used at level 2. */
  clearcoat?: number;
  sheen?: number;
  iridescence?: number;
  transmission?: number;
  thickness?: number;
}

/** Flat-shaded surface for the given material level; roughness/metalness keep the matte, painted palette readable. */
export function surface(level: FxTier, base: THREE.MeshLambertMaterialParameters, pbr: PbrOpts = {}): Surface {
  const params = { flatShading: true, ...base };
  if (level === 0) return new THREE.MeshLambertMaterial(params);
  const std = { ...(params as THREE.MeshStandardMaterialParameters), roughness: pbr.roughness ?? 0.82, metalness: pbr.metalness ?? 0 };
  const phys = level === 2 && (pbr.clearcoat || pbr.sheen || pbr.iridescence || pbr.transmission);
  if (!phys) return tagLinear(new THREE.MeshStandardMaterial(std), !!base.vertexColors);
  const m = new THREE.MeshPhysicalMaterial(std);
  if (pbr.clearcoat) {
    m.clearcoat = pbr.clearcoat;
    m.clearcoatRoughness = 0.18;
  }
  if (pbr.sheen) {
    m.sheen = pbr.sheen;
    m.sheenRoughness = 0.65;
    m.sheenColor.set("#ffffff");
  }
  if (pbr.iridescence) {
    m.iridescence = pbr.iridescence;
    m.iridescenceIOR = 1.5;
    m.iridescenceThicknessMinimum = 180;
    m.iridescenceThicknessMaximum = 520;
  }
  if (pbr.transmission) {
    m.transmission = pbr.transmission;
    m.thickness = pbr.thickness ?? 0.6;
    m.ior = 1.33;
  }
  return tagLinear(m, !!base.vertexColors);
}

/** Marks a material created under the current pipeline and, for vertex colours, asks the shader to decode them. */
function tagLinear<T extends THREE.Material>(m: T, vertexColors: boolean): T {
  m.userData.linear = THREE.ColorManagement.enabled;
  if (vertexColors) m.defines = { ...SRGB_VCOLOR };
  return m;
}

export const NOISE = /* glsl */ `
float fxHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fxHash(i), fxHash(i + vec2(1.0, 0.0)), u.x), mix(fxHash(i + vec2(0.0, 1.0)), fxHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/**
 * Sway for instanced foliage. `mask` is a GLSL expression (0..1) that scales the motion per vertex and `pivot` the local
 * height below which nothing moves; the phase comes from the instance position so neighbours do not move in lockstep.
 */
function windChunk(mask: string, pivot: number, amp: number, freq: number) {
  return /* glsl */ `
#ifdef USE_INSTANCING
  vec2 fxOrigin = instanceMatrix[3].xz;
#else
  vec2 fxOrigin = vec2(0.0);
#endif
  float fxH = max(0.0, transformed.y - ${pivot.toFixed(2)});
  float fxPhase = fxTime * ${freq.toFixed(2)} + fxOrigin.x * 0.13 + fxOrigin.y * 0.11;
  float fxGust = 0.65 + 0.35 * sin(fxTime * 0.37 + fxOrigin.x * 0.01);
  float fxK = fxWind * fxGust * fxH * ${amp.toFixed(3)} * (${mask});
  transformed.x += sin(fxPhase) * fxK;
  transformed.z += sin(fxPhase * 0.83 + 1.7) * fxK * 0.7;
`;
}

function addWindUniforms(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.fxTime = FX.time;
  shader.uniforms.fxWind = FX.wind;
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float fxTime;\nuniform float fxWind;");
}

/** Instance colour only tints vertices flagged in `tintMask`; canopies sway in the wind. */
export function treeMaterial(level: FxTier) {
  const m = surface(level, { vertexColors: true }, { roughness: 0.88 });
  m.onBeforeCompile = (shader) => {
    addWindUniforms(shader);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float tintMask;")
      .replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color * mix(vec3(1.0), instanceColor.rgb, tintMask);\n#endif")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${windChunk("tintMask", 1.8, 0.045, 1.4)}`);
  };
  m.customProgramCacheKey = () => "fx-tree";
  return m;
}

/** Grass blades, flowers and bushes bend from the root (Médio/Alto). `alphaMap` turns the material into alpha-tested blade cards. */
export function grassMaterial(level: FxTier, amp = 0.32, freq = 2.3, alphaMap: THREE.Texture | null = null) {
  const m = surface(level, alphaMap ? { color: "#ffffff", alphaMap, alphaTest: 0.5, side: THREE.DoubleSide } : { color: "#ffffff" }, { roughness: 0.95 });
  if (level === 0) return m;
  m.onBeforeCompile = (shader) => {
    addWindUniforms(shader);
    shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n${windChunk("1.0", 0.0, amp, freq)}`);
  };
  m.customProgramCacheKey = () => `fx-grass-${amp}-${freq}-${alphaMap ? 1 : 0}`;
  return m;
}

/** Plain instanced props (rocks, ruins). */
export function propMaterial(level: FxTier, roughness = 0.9) {
  return surface(level, { color: "#ffffff" }, { roughness });
}

/** View-dependent glints on snow-coloured facets; needs `fxSparkle`, `vColor` and `vFxWorld`. */
export const SNOW_GLINT = /* glsl */ `
if (fxSparkle > 0.0) {
  float fxSnow = smoothstep(0.78, 0.9, min(vColor.r, min(vColor.g, vColor.b)));
  vec3 fxEye = vFxWorld - cameraPosition;
  float fxDist = length(fxEye);
  if (fxSnow > 0.0 && fxDist < 70.0) {
    vec2 fxCell = floor(vFxWorld.xz * 7.0);
    float fxView = fxHash(fxCell + floor(normalize(fxEye).xz * 30.0));
    float fxGlint = step(0.985, fxView) * fxSnow * (1.0 - fxDist / 70.0);
    totalEmissiveRadiance += vec3(1.6, 1.65, 1.8) * fxGlint * fxSparkle;
  }
}`;

/**
 * Terrain on Médio/Alto: per-facet macro colour variation (a flat varying keeps every triangle a single colour) and view-dependent
 * glints on snow when sparkle is on.
 */
export function terrainMaterial(level: FxTier) {
  const m = surface(level, { vertexColors: true, flatShading: level === 0 }, { roughness: 0.93 });
  if (level === 0) return m;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fxSparkle = FX.sparkle;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${NOISE}\nflat varying float vFxVar;\nvarying vec3 vFxWorld;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFxWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFxVar = fxNoise(vFxWorld.xz * 0.018) * 0.65 + fxNoise(vFxWorld.xz * 0.09 + 31.0) * 0.35;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE}\nuniform float fxSparkle;\nflat varying float vFxVar;\nvarying vec3 vFxWorld;`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float fxV = vFxVar - 0.5;
diffuseColor.rgb *= 1.0 + fxV * 0.16;
diffuseColor.rgb += vec3(0.035, 0.025, -0.02) * fxV;`,
      )
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${SNOW_GLINT}`);
  };
  m.customProgramCacheKey = () => "fx-terrain";
  return m;
}

/** Village buildings: vertices flagged by `glowMask` (windows, lamps) emit warm light, strong enough to bloom on Médio/Alto. */
export function structureMaterial(level: FxTier) {
  const m = surface(level, { vertexColors: true }, { roughness: 0.8 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fxWindowGlow = FX.windowGlow;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float glowMask;\nvarying float vFxGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFxGlow = glowMask;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float fxWindowGlow;\nvarying float vFxGlow;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vFxGlow * fxWindowGlow;");
  };
  m.customProgramCacheKey = () => "fx-structure";
  return m;
}

/** Soft sky-coloured rim on characters, so they read against the grass the way the painted reference does. */
export function addRimLight<T extends THREE.Material>(m: T, strength = 0.32): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fxRim = FX.rim;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 fxRim;")
      .replace(
        "#include <opaque_fragment>",
        `float fxF = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
outgoingLight += fxRim * pow(fxF, 3.0) * ${strength.toFixed(2)} * diffuseColor.rgb;
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `fx-rim-${strength}`;
  return m;
}

/** Translucent jelly: fresnel rim brightens and thickens the edges, the centre stays see-through. */
export function addJellyFresnel(m: THREE.Material, rim: THREE.ColorRepresentation) {
  const rimColor = new THREE.Color(rim);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fxJellyRim = { value: rimColor };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 fxJellyRim;")
      .replace(
        "#include <opaque_fragment>",
        `float fxF = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.2);
outgoingLight = mix(outgoingLight, fxJellyRim, fxF * 0.55) + fxJellyRim * fxF * 0.25;
diffuseColor.a = mix(diffuseColor.a * 0.82, 1.0, fxF * 0.75);
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => "fx-jelly";
}

const WAVES = /* glsl */ `
float fxWave(vec2 w, float t) {
  return sin(w.x * 0.11 + t * 1.3) * 0.11 + sin(w.y * 0.15 - t * 1.7) * 0.09 + sin((w.x + w.y) * 0.07 + t) * 0.08 - 0.05;
}
`;

/**
 * Water animated on the GPU (the waves used to be rewritten on the CPU every frame): faceted swell, fresnel reflection
 * of the horizon colour, deeper colour looking straight down and sparkle on wave crests.
 */
export function waterMaterial() {
  const m = new THREE.MeshPhongMaterial({
    color: "#3fa9e6",
    transparent: true,
    opacity: 0.72,
    flatShading: true,
    shininess: 120,
    specular: new THREE.Color("#e6f6ff"),
    depthWrite: false,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fxTime = FX.time;
    shader.uniforms.fxSky = FX.sky;
    shader.uniforms.fxSparkle = FX.sparkle;
    shader.uniforms.fxLinear = FX.linear;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${WAVES}\nuniform float fxTime;\nvarying vec3 vFxWorld;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vec3 fxW = (modelMatrix * vec4(transformed, 1.0)).xyz;
transformed.y += fxWave(fxW.xz, fxTime);
vFxWorld = fxW;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE}\nuniform vec3 fxSky;\nuniform float fxTime;\nuniform float fxSparkle;\nuniform float fxLinear;\nvarying vec3 vFxWorld;`)
      .replace(
        "#include <opaque_fragment>",
        `float fxF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
vec3 fxDeep = vec3(0.13, 0.48, 0.72);
if (fxLinear > 0.5) fxDeep = pow(fxDeep, vec3(2.2));
outgoingLight = mix(mix(fxDeep, outgoingLight, 0.7), fxSky * 0.95, clamp(fxF * 0.6, 0.0, 0.55));
#ifdef FX_RIPPLES
{
  float fxRipple = fxNoise(vFxWorld.xz * 0.9 + vec2(fxTime * 0.6, fxTime * 0.45)) * fxNoise(vFxWorld.xz * 1.7 - vec2(fxTime * 0.5, -fxTime * 0.3));
  outgoingLight += vec3(0.85, 0.95, 1.0) * smoothstep(0.45, 0.62, fxRipple) * (0.08 + fxSparkle * 0.3);
}
#endif
diffuseColor.a = mix(diffuseColor.a, 0.96, fxF);
#include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => "fx-water";
  return m;
}

/**
 * Planar-reflection water (Reflector): the mirrored scene is distorted by the facets and ripples, blended with the deep
 * colour by fresnel, plus a sun highlight and the scene fog.
 */
export function reflectiveWaterShader(fog: THREE.Fog, sunDir: THREE.Vector3) {
  return {
    name: "EtherWater",
    uniforms: {
      color: { value: new THREE.Color("#2f8fd0") },
      tDiffuse: { value: null as THREE.Texture | null },
      textureMatrix: { value: new THREE.Matrix4() },
      fxTime: FX.time,
      fxSky: FX.sky,
      fxSparkle: FX.sparkle,
      sunDir: { value: sunDir },
      fogColor: { value: fog.color },
      fogNear: { value: fog.near },
      fogFar: { value: fog.far },
    },
    vertexShader: /* glsl */ `
      ${WAVES}
      uniform mat4 textureMatrix;
      uniform float fxTime;
      varying vec4 vUv;
      varying vec3 vWorld;
      varying float vDepth;
      void main() {
        vec3 p = position;
        vec3 w = (modelMatrix * vec4(p, 1.0)).xyz;
        p.y += fxWave(w.xz, fxTime);
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform float fxTime;
      uniform vec3 fxSky;
      uniform float fxSparkle;
      uniform vec3 sunDir;
      uniform vec3 fogColor;
      uniform float fogNear;
      uniform float fogFar;
      varying vec4 vUv;
      varying vec3 vWorld;
      varying float vDepth;
      void main() {
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        if (n.y < 0.0) n = -n;
        vec2 rip = vec2(fxNoise(vWorld.xz * 0.8 + fxTime * 0.5), fxNoise(vWorld.zx * 0.8 - fxTime * 0.4)) - 0.5;
        vec2 distort = n.xz * 0.12 + rip * 0.03;
        vec4 uv = vUv;
        uv.xy += distort * uv.w;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb * mix(vec3(1.0), color * 1.7, 0.35);
        vec3 v = normalize(cameraPosition - vWorld);
        float f = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
        vec3 deep = mix(color * 0.55, color, 0.5 + 0.5 * n.y);
        vec3 c = mix(deep, refl, clamp(0.18 + f * 0.5, 0.0, 0.65));
        vec3 h = normalize(sunDir + v);
        c += vec3(1.0, 0.96, 0.85) * pow(max(dot(n, h), 0.0), 180.0) * (0.6 + fxSparkle * 1.4);
        float rp = fxNoise(vWorld.xz * 0.9 + vec2(fxTime * 0.6, fxTime * 0.45)) * fxNoise(vWorld.xz * 1.7 - vec2(fxTime * 0.5, -fxTime * 0.3));
        c += vec3(0.85, 0.95, 1.0) * smoothstep(0.45, 0.62, rp) * 0.2;
        c = mix(c, fogColor, smoothstep(fogNear, fogFar, vDepth));
        gl_FragColor = vec4(c, mix(0.8, 0.97, f));
      }`,
  };
}

/** Procedural alpha textures: blade cards for grass, soft vertical fade for loot beams. */
export function makeAlphaTexture(kind: "grass" | "beam"): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = kind === "grass" ? 128 : 8;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  if (kind === "grass") {
    g.fillStyle = "#fff";
    for (let i = 0; i < 11; i++) {
      const x = 8 + i * 10.5 + Math.sin(i * 7.3) * 3;
      const h = 70 + ((i * 37) % 50);
      const lean = Math.sin(i * 3.1) * 14;
      g.beginPath();
      g.moveTo(x - 4, 128);
      g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h);
      g.quadraticCurveTo(x + lean * 0.3 + 2, 128 - h * 0.55, x + 5, 128);
      g.fill();
    }
  } else {
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "#000");
    grad.addColorStop(0.5, "#888");
    grad.addColorStop(1, "#fff");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
  }
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = true;
  return t;
}

/**
 * Emissive things (loot, magic, flames, the sun) are pushed above 1.0 when bloom is on so only they glow;
 * without bloom they keep their authored colour so nothing clips to white.
 */
const glowMats = new Map<THREE.Material & { color: THREE.Color }, { base: THREE.Color; boost: number }>();
let glowOn = false;

export function registerGlow<T extends THREE.Material & { color: THREE.Color }>(m: T, boost = 2.2): T {
  glowMats.set(m, { base: m.color.clone(), boost });
  if (glowOn) m.color.multiplyScalar(boost);
  m.addEventListener("dispose", () => glowMats.delete(m));
  return m;
}

export function setGlow(on: boolean) {
  if (on === glowOn) return;
  glowOn = on;
  for (const [m, g] of glowMats) m.color.copy(g.base).multiplyScalar(on ? g.boost : 1);
  FX.windowGlow.value = on ? 1.5 : 0.35;
}

/** Glow bases are stored in the pipeline that created them; convert them when Médio/Alto switches to linear. */
export function convertGlow(linear: boolean) {
  for (const [m, g] of glowMats) {
    if (!!m.userData.linear === linear) continue;
    if (linear) {
      g.base.convertSRGBToLinear();
      m.color.convertSRGBToLinear();
    } else {
      g.base.convertLinearToSRGB();
      m.color.convertLinearToSRGB();
    }
    m.userData.linear = linear;
  }
}
