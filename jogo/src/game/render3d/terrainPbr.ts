import * as THREE from "three";
import { FX, NOISE, SNOW_GLINT } from "./shaders";

/**
 * Textured PBR ground for Médio/Alto: four CC0 Poly Haven materials (see jogo/CREDITOS-ASSETS.md) live in three texture
 * arrays (albedo, normal, AO/roughness/height) so the terrain shader needs only three samplers. They are fetched from
 * public/textures/terrain the first time a heavy tier is picked; Auto and Baixo never download them.
 */
export const GROUND_LAYERS = ["grass", "forest", "dirt", "rock"] as const;
export const ROCK_LAYER = 3;

export interface GroundTextures {
  size: number;
  textures: THREE.DataArrayTexture[];
  uniforms: Record<string, THREE.IUniform>;
}

const cache = new Map<number, Promise<GroundTextures>>();

async function decode(url: string, size: number): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
    resizeWidth: size,
    resizeHeight: size,
    resizeQuality: "high",
  });
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(size, size) : Object.assign(document.createElement("canvas"), { width: size, height: size });
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, size, size).data;
}

function arrayTexture(data: Uint8Array, size: number, format: THREE.PixelFormat, srgb: boolean) {
  const t = new THREE.DataArrayTexture(data, size, size, GROUND_LAYERS.length);
  t.format = format;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Loads (once per size) the ground layers at `size` px: 512 on Médio, 1024 on Alto. */
export function loadGroundTextures(size: number): Promise<GroundTextures> {
  let p = cache.get(size);
  if (!p) {
    p = buildGroundTextures(size);
    p.catch(() => cache.delete(size));
    cache.set(size, p);
  }
  return p;
}

async function buildGroundTextures(size: number): Promise<GroundTextures> {
  const base = `${import.meta.env.BASE_URL}textures/terrain/`;
  const px = size * size;
  const albedo = new Uint8Array(px * 4 * GROUND_LAYERS.length);
  const normal = new Uint8Array(px * 2 * GROUND_LAYERS.length);
  const orh = new Uint8Array(px * 4 * GROUND_LAYERS.length);
  await Promise.all(
    GROUND_LAYERS.map(async (name, i) => {
      const [a, n, o] = await Promise.all(["albedo", "normal", "orh"].map((k) => decode(`${base}${name}_${k}.webp`, size)));
      albedo.set(a, i * px * 4);
      orh.set(o, i * px * 4);
      const off = i * px * 2;
      for (let k = 0; k < px; k++) {
        normal[off + k * 2] = n[k * 4];
        normal[off + k * 2 + 1] = n[k * 4 + 1];
      }
    }),
  );
  const textures = [arrayTexture(albedo, size, THREE.RGBAFormat, true), arrayTexture(normal, size, THREE.RGFormat, false), arrayTexture(orh, size, THREE.RGBAFormat, false)];
  return {
    size,
    textures,
    uniforms: {
      fxGAlb: { value: textures[0] },
      fxGNrm: { value: textures[1] },
      fxGOrh: { value: textures[2] },
      // Texture repeats per metre for grass, forest floor, dirt and rock (the scans cover about 2 m each).
      fxGScale: { value: new THREE.Vector4(0.42, 0.4, 0.45, 0.24) },
      // How much each layer takes the biome palette colour, so the painted look and biome hues survive.
      fxGTint: { value: new THREE.Vector4(0.6, 0.5, 0.5, 0.6) },
      fxGNormal: { value: 0.85 },
      fxGFar: { value: 150 },
    },
  };
}

const GROUND_PARS = /* glsl */ `
uniform sampler2DArray fxGAlb;
uniform sampler2DArray fxGNrm;
uniform sampler2DArray fxGOrh;
uniform vec4 fxGScale;
uniform vec4 fxGTint;
uniform float fxGNormal;
uniform float fxGFar;
const mat2 FX_GROT = mat2(0.4536, 0.8912, -0.8912, 0.4536);

struct FxG { vec3 alb; vec3 wn; vec3 orh; };

void fxGFetch(vec2 uv, float layer, float w, inout vec3 alb, inout vec2 tn, inout vec3 orh) {
  vec3 c = vec3(uv, layer);
  alb += texture(fxGAlb, c).rgb * w;
  // OpenGL normal maps point +Y up the image; the arrays are uploaded top row first, so v runs down the image.
  vec2 t = texture(fxGNrm, c).rg * 2.0 - 1.0;
  tn += vec2(t.x, -t.y) * w;
  orh += texture(fxGOrh, c).rgb * w;
}

// One planar projection; a second, rotated and shifted sample is cross-faded in by \`vary\` to break up the tile repeat.
void fxGPlane(vec2 uv, float layer, float vary, out vec3 alb, out vec2 tn, out vec3 orh) {
  alb = vec3(0.0);
  tn = vec2(0.0);
  orh = vec3(0.0);
  if (vary < 0.999) fxGFetch(uv, layer, 1.0 - vary, alb, tn, orh);
  if (vary > 0.001) {
    vec3 a = vec3(0.0);
    vec2 t = vec2(0.0);
    vec3 o = vec3(0.0);
    fxGFetch(FX_GROT * uv + vec2(0.37, 0.61), layer, vary, a, t, o);
    alb += a;
    tn += t * FX_GROT;
    orh += o;
  }
}

// Triplanar sample of one layer. \`n\` picks the projections (weights \`bw\`), \`base\` is the normal the maps perturb
// (whiteout blend); returns the world-space normal in \`wn\`.
FxG fxGTri(vec3 p, vec3 n, vec3 base, vec3 bw, float layer, float vary) {
  FxG g;
  g.alb = vec3(0.0);
  g.wn = vec3(0.0);
  g.orh = vec3(0.0);
  vec3 a;
  vec2 t;
  vec3 o;
  float sx = n.x < 0.0 ? -1.0 : 1.0;
  float sz = n.z < 0.0 ? -1.0 : 1.0;
  if (bw.y > 0.0) {
    fxGPlane(p.xz, layer, vary, a, t, o);
    t *= fxGNormal;
    vec3 w = vec3(t + base.xz, sqrt(max(0.0, 1.0 - dot(t, t))) * base.y);
    g.alb += a * bw.y;
    g.orh += o * bw.y;
    g.wn += w.xzy * bw.y;
  }
  if (bw.x > 0.0) {
    fxGPlane(vec2(p.z * sx, p.y), layer, 0.0, a, t, o);
    t.x *= sx;
    t *= fxGNormal;
    vec3 w = vec3(t + base.zy, sqrt(max(0.0, 1.0 - dot(t, t))) * base.x);
    g.alb += a * bw.x;
    g.orh += o * bw.x;
    g.wn += w.zyx * bw.x;
  }
  if (bw.z > 0.0) {
    fxGPlane(vec2(-p.x * sz, p.y), layer, 0.0, a, t, o);
    t.x *= -sz;
    t *= fxGNormal;
    vec3 w = vec3(t + base.xy, sqrt(max(0.0, 1.0 - dot(t, t))) * base.z);
    g.alb += a * bw.z;
    g.orh += o * bw.z;
    g.wn += w * bw.z;
  }
  g.wn = normalize(g.wn);
  return g;
}

vec3 fxGWeights(vec3 n) {
  vec3 bw = pow(abs(n), vec3(4.0));
  bw /= bw.x + bw.y + bw.z;
  bw = max(bw - 0.06, 0.0);
  return bw / (bw.x + bw.y + bw.z);
}

// Matches a layer to the flat palette colour it replaces: the scan's brightness is scaled to the palette's (the photo
// textures are much darker than the painted look), and \`k\` also pulls its hue to the palette so biomes stay readable.
vec3 fxGTinted(vec3 alb, float layer, vec3 palette, float k) {
  vec3 mean = max(textureLod(fxGAlb, vec3(0.5, 0.5, layer), 16.0).rgb, vec3(0.03));
  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
  vec3 own = alb * (dot(palette, LUM) / dot(mean, LUM));
  vec3 painted = palette * mix(vec3(1.0), alb / mean, 0.75);
  return clamp(mix(own, painted, k), 0.0, 1.0);
}
`;

/** Shared world-space varyings; instanced meshes fold the instance matrix in. */
const WORLD_VERTEX = /* glsl */ `
vec4 fxWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
fxWp = instanceMatrix * fxWp;
#endif
vFxWorld = (modelMatrix * fxWp).xyz;`;

/**
 * Ground blend: per-vertex layer weights (biome, altitude, slope; see terrainSurface) sharpened by each layer's height
 * map, triplanar projection from the smoothed normal so hillsides do not stretch, and a fade back to the flat palette
 * with distance. Weight left over from the four layers (snow, sand, lake bed) keeps the flat colour.
 */
const GROUND_FRAGMENT = /* glsl */ `
float fxGAO = 1.0;
{
  vec3 fxFlatN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float fxDist = length(vFxWorld - cameraPosition);
  vec4 fxW = vFxSurf * (1.0 - smoothstep(fxGFar * 0.55, fxGFar, fxDist));
  float fxSum = fxW.x + fxW.y + fxW.z + fxW.w;
  if (fxSum > 0.004) {
    vec3 fxN = normalize(vFxN);
    vec3 fxBase = normalize(mix(fxFlatN, fxN, 0.4));
    vec3 fxBw = fxGWeights(fxN);
    float fxVary = smoothstep(0.38, 0.62, fxNoise(vFxWorld.xz * 0.09 + 13.0));
    vec3 fxPal = diffuseColor.rgb;
    FxG fxL[4];
    float fxH[4];
    float fxFlat = max(0.0, 1.0 - fxSum);
    float fxHF = fxFlat > 0.004 ? fxFlat + 0.25 : 0.0;
    float fxTop = fxHF;
    for (int i = 0; i < 4; i++) {
      fxL[i] = FxG(vec3(0.0), fxBase, vec3(1.0, 0.9, 0.5));
      fxH[i] = 0.0;
      if (fxW[i] > 0.004) {
        fxL[i] = fxGTri(vFxWorld * fxGScale[i], fxN, fxBase, fxBw, float(i), fxVary);
        fxL[i].alb = fxGTinted(fxL[i].alb, float(i), fxPal, fxGTint[i]);
        fxH[i] = fxW[i] + fxL[i].orh.b * 0.5;
        fxTop = max(fxTop, fxH[i]);
      }
    }
    float fxCut = fxTop - 0.22;
    float fxBF = fxHF > 0.0 ? max(fxHF - fxCut, 0.0) : 0.0;
    float fxTotal = fxBF;
    vec3 fxAlb = fxPal * fxBF;
    vec3 fxWn = fxBase * fxBF;
    vec3 fxOrh = vec3(1.0, roughnessFactor, 0.5) * fxBF;
    for (int i = 0; i < 4; i++) {
      float b = fxH[i] > 0.0 ? max(fxH[i] - fxCut, 0.0) : 0.0;
      fxAlb += fxL[i].alb * b;
      fxWn += fxL[i].wn * b;
      fxOrh += fxL[i].orh * b;
      fxTotal += b;
    }
    fxAlb /= fxTotal;
    fxOrh /= fxTotal;
    diffuseColor.rgb = fxAlb * (1.0 + (vFxVar - 0.5) * 0.12);
    roughnessFactor = fxOrh.g;
    fxGAO = fxOrh.r;
    normal = normalize((viewMatrix * vec4(fxWn, 0.0)).xyz);
  }
}`;

const AO_FRAGMENT = /* glsl */ `
#include <aomap_fragment>
reflectedLight.indirectDiffuse *= mix(1.0, fxGAO, 0.4);
reflectedLight.indirectSpecular *= fxGAO;
reflectedLight.directDiffuse *= mix(1.0, fxGAO, 0.2);`;

/** Terrain chunks on Médio/Alto once the ground textures are in. */
export function groundMaterial(tex: GroundTextures) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: false, roughness: 0.93, metalness: 0 });
  m.defines = { FX_SRGB_VCOLOR: "" };
  m.userData.linear = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, tex.uniforms, { fxSparkle: FX.sparkle });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${NOISE}\nattribute vec4 surf;\nattribute vec3 snrm;\nvarying vec4 vFxSurf;\nvarying vec3 vFxN;\nvarying vec3 vFxWorld;\nflat varying float vFxVar;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
${WORLD_VERTEX}
vFxVar = fxNoise(vFxWorld.xz * 0.018) * 0.65 + fxNoise(vFxWorld.xz * 0.09 + 31.0) * 0.35;
vFxSurf = surf;
vFxN = snrm;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${NOISE}\n${GROUND_PARS}\nuniform float fxSparkle;\nvarying vec4 vFxSurf;\nvarying vec3 vFxN;\nvarying vec3 vFxWorld;\nflat varying float vFxVar;`,
      )
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${GROUND_FRAGMENT}`)
      .replace("#include <aomap_fragment>", AO_FRAGMENT)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${SNOW_GLINT}`);
  };
  m.customProgramCacheKey = () => "fx-ground";
  return m;
}

/** Instanced boulders on Médio/Alto: the rock layer projected in world space, tinted by the instance colour (snow caps). */
export function rockMaterial(tex: GroundTextures) {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", flatShading: false, roughness: 0.9, metalness: 0 });
  m.userData.linear = true;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, tex.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFxWorld;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${WORLD_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${NOISE}\n${GROUND_PARS}\nvarying vec3 vFxWorld;`)
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
float fxGAO = 1.0;
{
  float fxFade = 1.0 - smoothstep(fxGFar * 0.55, fxGFar, length(vFxWorld - cameraPosition));
  if (fxFade > 0.0) {
    vec3 fxN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    float fxL = ${ROCK_LAYER.toFixed(1)};
    FxG g = fxGTri(vFxWorld * fxGScale.w * 1.5, fxN, fxN, fxGWeights(fxN), fxL, smoothstep(0.3, 0.7, fxNoise(vFxWorld.xz * 0.21)));
    diffuseColor.rgb = mix(diffuseColor.rgb, fxGTinted(g.alb, fxL, diffuseColor.rgb, 0.7), fxFade);
    roughnessFactor = mix(roughnessFactor, g.orh.g, fxFade);
    fxGAO = mix(1.0, g.orh.r, fxFade);
    normal = normalize((viewMatrix * vec4(mix(fxN, g.wn, fxFade), 0.0)).xyz);
  }
}`,
      )
      .replace("#include <aomap_fragment>", AO_FRAGMENT);
  };
  m.customProgramCacheKey = () => "fx-rock";
  return m;
}
