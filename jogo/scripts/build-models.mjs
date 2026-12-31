// Rebuilds the CC0 models in src/assets/models from the real-3d-models library (Poly Haven sources):
//   node scripts/build-models.mjs [--src dir-with-downloaded-glbs]
// Each model becomes up to three files, loaded on demand by the game:
//   <id>.flat.glb  simplified mesh, one palette colour per face, no textures (Auto/Baixo)
//   <id>.far.glb   coarser flat mesh for distant instances (props only)
//   <id>.pbr.glb   simplified mesh with 512px WebP base colour/normal/ORM textures (Médio/Alto)
// Environment models (trees, rocks) go to public/models/env/ as three PBR LODs, loaded on demand by Médio/Alto.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { clearNodeTransform, dedup, flatten, meshopt, prune, simplify, textureCompress, transformMesh, weld } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "../src/assets/models");
const ENV_OUT = path.join(here, "../public/models/env");
const BASE_URL = "https://raw.githubusercontent.com/ChrisWu132/real-3d-models/glb/glb/";
const srcArg = process.argv.indexOf("--src");
const SRC = srcArg > 0 ? process.argv[srcArg + 1] : null;

const Y_TO_Z = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

/**
 * Weapons are re-posed to match the procedural ones: grip at the origin, blade or head along +Z.
 * `grip` is the source Y of the hand, `scale` brings the length in line with the game's chunky proportions.
 */
const MODELS = [
  { id: "barrel", src: "Barrel_01", tris: 1000, far: 140 },
  { id: "barrel_b", src: "barrel_03", tris: 900, far: 120 },
  { id: "crate", src: "wooden_crate_01", tris: 1200, far: 60 },
  { id: "crate_long", src: "wooden_crate_02", tris: 1200, far: 60 },
  { id: "chest", src: "treasure_chest", tris: 2000 },
  { id: "saber", src: "wooden_handle_saber", tris: 1200, weapon: { grip: -0.05, scale: 1.25 } },
  { id: "katana", src: "antique_katana_01", tris: 1200, weapon: { grip: -0.15, scale: 1.15 } },
  { id: "estoc", src: "antique_estoc", tris: 1500, weapon: { grip: -0.1, scale: 0.88 } },
  { id: "dagger", src: "ornate_medieval_dagger", tris: 1200, weapon: { grip: -0.045, scale: 1.5, dropSideX: 0.03 } },
  { id: "hammer", src: "ornate_war_hammer", tris: 1500, weapon: { grip: -0.06, scale: 1.3 } },
];

/**
 * Realistic trees and rocks for Médio/Alto. Source bounds are ~2 m; `height` or `width` scales them to the procedural
 * props they replace (oak ~4.7 m, pine ~6 m, boulders ~2 m). Each LOD is a separate GLB: lod0 near, lod2 far.
 */
const ENV = [
  { id: "oak", src: "tree_small_02", height: 4.7, lods: [2200, 700, 220] },
  { id: "pine", src: "pine_tree", height: 6.0, lods: [1600, 520, 180] },
  { id: "rock", src: "rock_07", width: 2.1, lods: [1400, 420, 120] },
  { id: "rock_b", src: "coast_rocks_05", width: 2.4, lods: [1400, 420, 120] },
];

/** The game's flat palette (display sRGB, as authored in structures.ts, figure.ts and World3D.ts). */
const PALETTE = [
  "#8a5a34", "#7a4f2a", "#b88652", "#6b4a2f", "#a0703f", "#5a3a22",
  "#3a2a1a", "#4a4038", "#2e241a",
  "#c9d0d8", "#a3a8b0", "#8c857a", "#6f7683", "#e8e4d4",
  "#d9b24a", "#e0c25a",
  "#c4553d", "#b0482f",
  "#3a8f55", "#25683f",
].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));

const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.WARN)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });

async function source(name) {
  if (SRC) return io.readBinary(new Uint8Array(await fs.readFile(path.join(SRC, `${name}.glb`))));
  const res = await fetch(`${BASE_URL}${name}.glb`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return io.readBinary(new Uint8Array(await res.arrayBuffer()));
}

const prims = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const triCount = (doc) => prims(doc).reduce((a, p) => a + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);

/**
 * Quantized normals are stored as normalized integers. gltf-transform's transform writes the rotated normal back
 * with the decode function, which zeros them. Promote those attributes to float before any transform.
 */
function floatNormals(doc) {
  for (const p of prims(doc)) {
    for (const name of ["NORMAL", "TANGENT"]) {
      const a = p.getAttribute(name);
      if (!a || !a.getNormalized()) continue;
      const n = a.getElementSize();
      const out = new Float32Array(a.getCount() * n);
      const el = [];
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, el);
        for (let k = 0; k < n; k++) out[i * n + k] = el[k];
      }
      a.setArray(out).setNormalized(false);
    }
  }
}

/**
 * Bakes node transforms into the vertices so every file is in model space.
 * `clearNodeTransform` already applies the local matrix, so the world matrix must not be applied again.
 */
async function bakeNodes(doc) {
  await doc.transform(flatten());
  // Parents first so a child's world matrix is already baked into its parent chain.
  const nodes = doc.getRoot().listNodes();
  const depth = (n) => (n.getParentNode() ? 1 + depth(n.getParentNode()) : 0);
  nodes.sort((a, b) => depth(a) - depth(b));
  for (const node of nodes) clearNodeTransform(node);
}

/** Removes triangles of loose parts (e.g. the dagger's scabbard) whose centre sits beyond `maxX`. */
function dropSide(doc, maxX) {
  for (const p of prims(doc)) {
    const pos = p.getAttribute("POSITION");
    const idx = p.getIndices();
    const keep = [];
    const v = [0, 0, 0];
    for (let i = 0; i < idx.getCount(); i += 3) {
      let x = 0;
      for (let k = 0; k < 3; k++) x += pos.getElement(idx.getScalar(i + k), v)[0];
      if (x / 3 <= maxX) keep.push(idx.getScalar(i), idx.getScalar(i + 1), idx.getScalar(i + 2));
    }
    idx.setArray(new Uint32Array(keep));
  }
}

function weaponPose(doc, { grip, scale }) {
  const m = Y_TO_Z.slice();
  for (let i = 0; i < 12; i++) m[i] *= scale;
  m[14] = -grip * scale;
  for (const mesh of doc.getRoot().listMeshes()) transformMesh(mesh, m);
}

async function simplifyTo(doc, target) {
  await doc.transform(weld());
  for (let error = 0.01; triCount(doc) > target * 1.08 && error < 1; error *= 2) {
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, target / triCount(doc)), error, lockBorder: false }));
  }
}

async function decodeBaseColor(prim) {
  const tex = prim.getMaterial()?.getBaseColorTexture();
  const factor = prim.getMaterial()?.getBaseColorFactor() ?? [1, 1, 1, 1];
  if (!tex) return { w: 1, h: 1, data: new Uint8Array([255, 255, 255, 255]), factor };
  const { data, info } = await sharp(Buffer.from(tex.getImage())).resize(128, 128, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, data, factor };
}

const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const dist2 = (a, b) => (a[0] - b[0]) ** 2 * 0.3 + (a[1] - b[1]) ** 2 * 0.59 + (a[2] - b[2]) ** 2 * 0.11;

/** Small weighted k-means: the face colours of one model collapse to a handful of shades. */
function clusters(colors, weights, k) {
  const sorted = colors.map((c, i) => [lum(c), i]).sort((a, b) => a[0] - b[0]);
  let cent = Array.from({ length: k }, (_, j) => colors[sorted[Math.floor(((j + 0.5) / k) * sorted.length)][1]].slice());
  const assign = new Int32Array(colors.length);
  for (let it = 0; it < 12; it++) {
    const acc = cent.map(() => [0, 0, 0, 0]);
    colors.forEach((c, i) => {
      let best = 0;
      for (let j = 1; j < k; j++) if (dist2(c, cent[j]) < dist2(c, cent[best])) best = j;
      assign[i] = best;
      const a = acc[best];
      a[0] += c[0] * weights[i];
      a[1] += c[1] * weights[i];
      a[2] += c[2] * weights[i];
      a[3] += weights[i];
    });
    cent = acc.map((a, j) => (a[3] > 0 ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]] : cent[j]));
  }
  return { cent, assign };
}

/**
 * Turns the textured, simplified document into a flat, untextured one: every triangle gets the colour its UV centre
 * samples, the colours are clustered and each cluster snaps to the nearest palette entry, keeping a little of the
 * original light/dark variation so the faces still read.
 */
async function toFlat(doc) {
  const out = new Document();
  const buffer = out.createBuffer();
  const scene = out.createScene();
  const mat = out.createMaterial("flat").setRoughnessFactor(0.9).setMetallicFactor(0);
  const mesh = out.createMesh("flat");
  const faces = [];
  for (const p of prims(doc)) {
    const tex = await decodeBaseColor(p);
    const pos = p.getAttribute("POSITION");
    const uv = p.getAttribute("TEXCOORD_0");
    const idx = p.getIndices();
    const v = [0, 0, 0];
    const t = [0, 0];
    const n = idx ? idx.getCount() : pos.getCount();
    for (let i = 0; i < n; i += 3) {
      const tri = [];
      let u = 0;
      let w = 0;
      for (let k = 0; k < 3; k++) {
        const vi = idx ? idx.getScalar(i + k) : i + k;
        tri.push(pos.getElement(vi, v).slice());
        if (uv) {
          uv.getElement(vi, t);
          u += t[0] / 3;
          w += t[1] / 3;
        }
      }
      const px = Math.min(tex.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * tex.w)));
      const py = Math.min(tex.h - 1, Math.max(0, Math.floor((w - Math.floor(w)) * tex.h)));
      const o = (py * tex.w + px) * 4;
      if (tex.data[o + 3] < 100) continue;
      const color = [0, 1, 2].map((c) => (tex.data[o + c] / 255) * tex.factor[c]);
      const e1 = tri[1].map((x, c) => x - tri[0][c]);
      const e2 = tri[2].map((x, c) => x - tri[0][c]);
      const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      faces.push({ tri, color, area: Math.hypot(...cr) / 2 + 1e-9 });
    }
  }
  const k = Math.min(4, faces.length);
  const { cent, assign } = clusters(
    faces.map((f) => f.color),
    faces.map((f) => f.area),
    k,
  );
  const snapped = cent.map((c) => PALETTE.reduce((b, p) => (dist2(c, p) < dist2(c, b) ? p : b), PALETTE[0]));
  const positions = new Float32Array(faces.length * 9);
  const colors = new Uint8Array(faces.length * 12);
  faces.forEach((f, i) => {
    const j = assign[i];
    const shade = Math.min(1.15, Math.max(0.85, lum(f.color) / Math.max(0.02, lum(cent[j]))));
    for (let q = 0; q < 3; q++) {
      positions.set(f.tri[q], i * 9 + q * 3);
      for (let c = 0; c < 3; c++) colors[i * 12 + q * 4 + c] = Math.round(Math.min(1, snapped[j][c] * shade) * 255);
      colors[i * 12 + q * 4 + 3] = 255;
    }
  });
  const prim = out
    .createPrimitive()
    .setMaterial(mat)
    .setAttribute("POSITION", out.createAccessor().setType("VEC3").setArray(positions).setBuffer(buffer))
    .setAttribute("COLOR_0", out.createAccessor().setType("VEC4").setArray(colors).setNormalized(true).setBuffer(buffer));
  mesh.addPrimitive(prim);
  scene.addChild(out.createNode("flat").setMesh(mesh));
  return { doc: out, tris: faces.length };
}

async function write(doc, file, dir = OUT) {
  await doc.transform(prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const bin = await io.writeBinary(doc);
  await fs.writeFile(path.join(dir, file), bin);
  return bin.byteLength;
}

/** Axis-aligned bounds of every mesh, in model space (nodes are already baked). */
function bounds(doc) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const v = [0, 0, 0];
  for (const p of prims(doc)) {
    const pos = p.getAttribute("POSITION");
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], v[k]);
        max[k] = Math.max(max[k], v[k]);
      }
    }
  }
  return { min, max };
}

/** Scales the model to the target height or width and sits it on y = 0, centred on xz. */
function fitEnv(doc, spec) {
  const { min, max } = bounds(doc);
  const size = max.map((v, i) => v - min[i]);
  const s = spec.height ? spec.height / size[1] : spec.width / Math.max(size[0], size[2]);
  const cx = (min[0] + max[0]) / 2;
  const cz = (min[2] + max[2]) / 2;
  const m = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -min[1] * s, -cz * s, 1];
  for (const mesh of doc.getRoot().listMeshes()) transformMesh(mesh, m);
}

async function cloneDoc(doc) {
  return io.readBinary(await io.writeBinary(doc));
}

await fs.mkdir(OUT, { recursive: true });
const report = [];
for (const m of MODELS) {
  const doc = await source(m.src);
  const srcTris = triCount(doc);
  floatNormals(doc);
  await bakeNodes(doc);
  await doc.transform(weld());
  if (m.weapon?.dropSideX !== undefined) dropSide(doc, m.weapon.dropSideX);
  if (m.weapon) weaponPose(doc, m.weapon);
  await simplifyTo(doc, m.tris);
  const row = { id: m.id, src: m.src, srcTris, tris: triCount(doc), files: {} };

  if (!m.pbrOnly) {
    const flat = await toFlat(doc);
    row.files.flat = await write(flat.doc, `${m.id}.flat.glb`);
    row.flatTris = flat.tris;
  }
  if (m.far) {
    const lo = await cloneDoc(doc);
    await simplifyTo(lo, m.far);
    const flat = await toFlat(lo);
    row.files.far = await write(flat.doc, `${m.id}.far.glb`);
    row.farTris = flat.tris;
  }
  const pbr = await cloneDoc(doc);
  for (const p of prims(pbr)) p.setAttribute("TANGENT", null);
  await pbr.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], quality: 82 }));
  row.files.pbr = await write(pbr, `${m.id}.pbr.glb`);
  report.push(row);
  console.log(`${m.id.padEnd(11)} ${String(row.srcTris).padStart(6)} -> ${String(row.tris).padStart(5)} tris  far ${row.farTris ?? "-"}  ${Object.entries(row.files).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)}KB`).join("  ")}`);
}
await fs.mkdir(ENV_OUT, { recursive: true });
const envReport = [];
for (const m of ENV) {
  const doc = await source(m.src);
  const srcTris = triCount(doc);
  floatNormals(doc);
  await bakeNodes(doc);
  fitEnv(doc, m);
  await doc.transform(weld());
  const row = { id: m.id, src: m.src, srcTris, lods: [] };
  for (let lod = 0; lod < m.lods.length; lod++) {
    const lodDoc = lod === 0 ? doc : await cloneDoc(doc);
    await simplifyTo(lodDoc, m.lods[lod]);
    // Coast rocks are many loose shards; meshopt stops early, so keep going while a coarser target is still far off.
    for (let error = 0.05; triCount(lodDoc) > m.lods[lod] * 1.15 && error <= 1; error *= 2) {
      await lodDoc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: m.lods[lod] / triCount(lodDoc), error, lockBorder: false }));
    }
    for (const p of prims(lodDoc)) p.setAttribute("TANGENT", null);
    const pbr = await cloneDoc(lodDoc);
    const px = lod === 0 ? 512 : 256;
    await pbr.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [px, px], quality: lod === 0 ? 82 : 76 }));
    const bytes = await write(pbr, `${m.id}.${lod}.glb`, ENV_OUT);
    row.lods.push({ lod, tris: triCount(lodDoc), bytes });
  }
  envReport.push(row);
  console.log(`${m.id.padEnd(11)} ${String(row.srcTris).padStart(6)} -> ${row.lods.map((l) => `${l.tris}t/${(l.bytes / 1024).toFixed(1)}KB`).join("  ")}`);
}
const total = report.reduce((a, r) => a + Object.values(r.files).reduce((x, y) => x + y, 0), 0);
const envTotal = envReport.reduce((a, r) => a + r.lods.reduce((x, l) => x + l.bytes, 0), 0);
console.log(`props ${(total / 1024).toFixed(1)} KB  env ${(envTotal / 1024).toFixed(1)} KB  total ${((total + envTotal) / 1024).toFixed(1)} KB`);
await fs.writeFile(path.join(here, "../src/assets/models/manifest.json"), JSON.stringify({ props: report, env: envReport }, null, 2) + "\n");
