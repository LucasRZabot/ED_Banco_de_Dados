// Rebuilds the CC0 models in src/assets/models from the real-3d-models library (Poly Haven sources):
//   node scripts/build-models.mjs [--src dir-with-downloaded-glbs]
// Each model becomes up to three files, loaded on demand by the game:
//   <id>.flat.glb  simplified mesh, one palette colour per face, no textures (Auto/Baixo)
//   <id>.far.glb   coarser flat mesh for distant instances (props only)
//   <id>.pbr.glb   simplified mesh with 256px WebP base colour/normal/ORM textures (Médio/Alto)
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, Logger, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, simplify, textureCompress, transformMesh, weld, clearNodeTransform } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "../src/assets/models");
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
  { id: "pine", src: "pine_tree", tris: 1600, pbrOnly: true },
  { id: "saber", src: "wooden_handle_saber", tris: 1200, weapon: { grip: -0.05, scale: 1.25 } },
  { id: "katana", src: "antique_katana_01", tris: 1200, weapon: { grip: -0.15, scale: 1.15 } },
  { id: "estoc", src: "antique_estoc", tris: 1500, weapon: { grip: -0.1, scale: 0.88 } },
  { id: "dagger", src: "ornate_medieval_dagger", tris: 1200, weapon: { grip: -0.045, scale: 1.5, dropSideX: 0.03 } },
  { id: "hammer", src: "ornate_war_hammer", tris: 1500, weapon: { grip: -0.06, scale: 1.3 } },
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

/** Bakes node transforms into the vertices so every file is in model space. */
function bakeNodes(doc) {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    const world = node.getWorldMatrix();
    for (const c of node.listChildren()) clearNodeTransform(c);
    clearNodeTransform(node);
    if (mesh) transformMesh(mesh, world);
  }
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

async function write(doc, file) {
  await doc.transform(prune(), dedup(), weld(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const bin = await io.writeBinary(doc);
  await fs.writeFile(path.join(OUT, file), bin);
  return bin.byteLength;
}

async function cloneDoc(doc) {
  return io.readBinary(await io.writeBinary(doc));
}

await fs.mkdir(OUT, { recursive: true });
const report = [];
for (const m of MODELS) {
  const doc = await source(m.src);
  const srcTris = triCount(doc);
  bakeNodes(doc);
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
  await pbr.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [256, 256], quality: 80 }));
  row.files.pbr = await write(pbr, `${m.id}.pbr.glb`);
  report.push(row);
  console.log(`${m.id.padEnd(11)} ${String(row.srcTris).padStart(6)} -> ${String(row.tris).padStart(5)} tris  far ${row.farTris ?? "-"}  ${Object.entries(row.files).map(([k, v]) => `${k} ${(v / 1024).toFixed(1)}KB`).join("  ")}`);
}
const total = report.reduce((a, r) => a + Object.values(r.files).reduce((x, y) => x + y, 0), 0);
console.log(`total ${(total / 1024).toFixed(1)} KB`);
await fs.writeFile(path.join(here, "../src/assets/models/manifest.json"), JSON.stringify(report, null, 2) + "\n");
