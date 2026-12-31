import * as THREE from "three";
import { hash } from "../core/math";
import { CHUNK } from "../world/props";
import { getWorldSeed, heightAt, terrainColor, terrainSurface, type Surf } from "../world/terrain";

const FINE_CELL = 2;
const JITTER = 0.5;
const SKIRT = [4, 4, 7];
const CELLS = [16, 8, 4];

/** Deterministic xz jitter per fine-grid vertex, so neighbouring chunks agree on shared vertices. */
function jitter(ix: number, iz: number, seed: number): [number, number] {
  const k = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663);
  return [(hash(k, seed) - 0.5) * 2 * JITTER, (hash(k, seed + 77) - 0.5) * 2 * JITTER];
}

/**
 * Builds a flat-shaded, non-indexed terrain patch. lod 0 = 16x16 cells, lod 1 = 8x8, lod 2 = 4x4.
 * Each triangle gets one colour sampled from the biome palette (slope, altitude, shore).
 * The textured ground of Médio/Alto also reads two per-vertex attributes: `surf`, the grass / forest / dirt / rock
 * layer weights, and `snrm`, a smoothed normal used to blend the triplanar projections without seams between facets.
 */
export function buildChunkGeometry(cx: number, cz: number, lod: 0 | 1 | 2, smooth = false): THREE.BufferGeometry {
  if (smooth) return buildSmoothChunk(cx, cz, lod);
  const n = CELLS[lod];
  const step = CHUNK / n;
  const fineStep = Math.round(step / FINE_CELL);
  const seed = getWorldSeed();
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const fix = cx * (CHUNK / FINE_CELL);
  const fiz = cz * (CHUNK / FINE_CELL);

  // The grid carries one extra ring outside the chunk so edge normals match the neighbouring chunk.
  const stride = n + 3;
  const px = new Float32Array(stride * stride);
  const py = new Float32Array(stride * stride);
  const pz = new Float32Array(stride * stride);
  for (let j = -1; j <= n + 1; j++) {
    for (let i = -1; i <= n + 1; i++) {
      const [jx, jz] = jitter(fix + i * fineStep, fiz + j * fineStep, seed);
      const x = x0 + i * step + jx;
      const z = z0 + j * step + jz;
      const k = (j + 1) * stride + i + 1;
      px[k] = x;
      pz[k] = z;
      py[k] = heightAt(x, z);
    }
  }
  const at = (i: number, j: number) => (j + 1) * stride + i + 1;

  const vn = new Float32Array(stride * stride * 3);
  const vs = new Float32Array(stride * stride * 4);
  const s: Surf = [0, 0, 0, 0];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const k = at(i, j);
      const l = at(i - 1, j), r = at(i + 1, j), d = at(i, j - 1), u = at(i, j + 1);
      const tx = px[r] - px[l], ty = py[r] - py[l], tz = pz[r] - pz[l];
      const bx = px[u] - px[d], by = py[u] - py[d], bz = pz[u] - pz[d];
      let nx = bz * ty - by * tz;
      let ny = bx * tz - bz * tx;
      let nz = by * tx - bx * ty;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      vn.set([nx, ny, nz], k * 3);
      vs.set(terrainSurface(px[k], pz[k], py[k], ny, s), k * 4);
    }
  }

  const triCount = n * n * 2 + n * 4 * 2;
  const pos = new Float32Array(triCount * 9);
  const col = new Float32Array(triCount * 9);
  const surf = new Uint8Array(triCount * 12);
  const snrm = new Int8Array(triCount * 9);
  let o = 0;
  const c: [number, number, number] = [0, 0, 0];

  const vertex = (k: number, y: number, r: number, g: number, b: number) => {
    pos[o] = px[k];
    pos[o + 1] = y;
    pos[o + 2] = pz[k];
    col[o] = r;
    col[o + 1] = g;
    col[o + 2] = b;
    for (let q = 0; q < 3; q++) snrm[o + q] = Math.round(vn[k * 3 + q] * 127);
    const so = (o / 3) * 4;
    for (let q = 0; q < 4; q++) surf[so + q] = Math.round(Math.min(1, vs[k * 4 + q]) * 255);
    o += 3;
  };

  const emit = (ia: number, ib: number, id: number, shadeSeed: number) => {
    const ax = px[ia], ay = py[ia], az = pz[ia];
    const bx = px[ib], by = py[ib], bz = pz[ib];
    const dx = px[id], dy = py[id], dz = pz[id];
    // face normal (cross of edges); winding chosen so +y points up
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = dx - ax, e2y = dy - ay, e2z = dz - az;
    const nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    ny /= Math.hypot(nx, ny, nz) || 1;
    let k1 = ib;
    let k2 = id;
    if (ny < 0) {
      [k1, k2] = [k2, k1];
      ny = -ny;
    }
    terrainColor((ax + bx + dx) / 3, (az + bz + dz) / 3, (ay + by + dy) / 3, ny, c);
    const shade = 0.94 + hash(shadeSeed, seed + 5) * 0.1;
    for (const k of [ia, k1, k2]) vertex(k, py[k], c[0] * shade, c[1] * shade, c[2] * shade);
  };

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const d = at(i, j + 1);
      const e = at(i + 1, j + 1);
      const sid = (fix + i * fineStep) * 7919 + (fiz + j * fineStep);
      if ((i + j) % 2 === 0) {
        emit(a, d, b, sid);
        emit(b, d, e, sid + 1);
      } else {
        emit(a, d, e, sid);
        emit(a, e, b, sid + 1);
      }
    }
  }

  // Skirts hide cracks between chunks of different detail levels.
  const skirt = (ia: number, ib: number, outX: number, outZ: number) => {
    const ax = px[ia], ay = py[ia], az = pz[ia];
    const bx = px[ib], by = py[ib], bz = pz[ib];
    terrainColor((ax + bx) / 2, (az + bz) / 2, Math.max(ay, by), 1, c);
    const r = c[0] * 0.85, g = c[1] * 0.85, b = c[2] * 0.85;
    const drop = SKIRT[lod];
    // Corners as [grid index, y]; the lower pair reuses the upper vertices' attributes.
    const tri = (p0: [number, number], p1: [number, number], p2: [number, number]) => {
      const e1x = px[p1[0]] - px[p0[0]], e1y = p1[1] - p0[1], e1z = pz[p1[0]] - pz[p0[0]];
      const e2x = px[p2[0]] - px[p0[0]], e2y = p2[1] - p0[1], e2z = pz[p2[0]] - pz[p0[0]];
      const nx = e1y * e2z - e1z * e2y;
      const nz = e1x * e2y - e1y * e2x;
      let q1 = p1, q2 = p2;
      if (nx * outX + nz * outZ < 0) [q1, q2] = [p2, p1];
      for (const v of [p0, q1, q2]) vertex(v[0], v[1], r, g, b);
    };
    const A: [number, number] = [ia, ay], B: [number, number] = [ib, by];
    const A2: [number, number] = [ia, ay - drop], B2: [number, number] = [ib, by - drop];
    tri(A, B, B2);
    tri(A, B2, A2);
  };
  for (let i = 0; i < n; i++) {
    skirt(at(i, 0), at(i + 1, 0), 0, -1);
    skirt(at(i, n), at(i + 1, n), 0, 1);
    skirt(at(0, i), at(0, i + 1), -1, 0);
    skirt(at(n, i), at(n, i + 1), 1, 0);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, o), 3));
  g.setAttribute("color", new THREE.BufferAttribute(col.subarray(0, o), 3));
  g.setAttribute("surf", new THREE.BufferAttribute(surf.subarray(0, (o / 3) * 4), 4, true));
  g.setAttribute("snrm", new THREE.BufferAttribute(snrm.subarray(0, o), 3, true));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * Indexed terrain for Médio/Alto (`fx >= 1`): shared vertices, `computeVertexNormals()`, then border normals replaced by a
 * finite difference of `heightAt` so neighbouring chunks light the same way. The material keeps `flatShading` only at `fx === 0`.
 * Skirts stay, to hide LOD cracks.
 */
function buildSmoothChunk(cx: number, cz: number, lod: 0 | 1 | 2): THREE.BufferGeometry {
  const n = CELLS[lod];
  const step = CHUNK / n;
  const fineStep = Math.round(step / FINE_CELL);
  const seed = getWorldSeed();
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const fix = cx * (CHUNK / FINE_CELL);
  const fiz = cz * (CHUNK / FINE_CELL);
  const side = n + 1;
  const count = side * side;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const surf = new Uint8Array(count * 4);
  const snrm = new Int8Array(count * 3);
  const c: [number, number, number] = [0, 0, 0];
  const s: Surf = [0, 0, 0, 0];

  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const [jx, jz] = jitter(fix + i * fineStep, fiz + j * fineStep, seed);
      const x = x0 + i * step + jx;
      const z = z0 + j * step + jz;
      const y = heightAt(x, z);
      const k = j * side + i;
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z;
      terrainColor(x, z, y, 1, c);
      col[k * 3] = c[0];
      col[k * 3 + 1] = c[1];
      col[k * 3 + 2] = c[2];
    }
  }

  const index: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * side + i;
      const b = a + 1;
      const d = a + side;
      const e = d + 1;
      if ((i + j) % 2 === 0) index.push(a, d, b, b, d, e);
      else index.push(a, d, e, a, e, b);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();

  const nrm = g.attributes.normal;
  const eps = Math.max(0.6, step * 0.35);
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const k = j * side + i;
      const border = i === 0 || j === 0 || i === n || j === n;
      let nx = nrm.getX(k);
      let ny = nrm.getY(k);
      let nz = nrm.getZ(k);
      if (border) {
        const x = pos[k * 3];
        const z = pos[k * 3 + 2];
        const hx = heightAt(x + eps, z) - heightAt(x - eps, z);
        const hz = heightAt(x, z + eps) - heightAt(x, z - eps);
        nx = -hx;
        ny = 2 * eps;
        nz = -hz;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        nrm.setXYZ(k, nx, ny, nz);
      }
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
        nrm.setXYZ(k, nx, ny, nz);
      }
      snrm[k * 3] = Math.round(nx * 127);
      snrm[k * 3 + 1] = Math.round(ny * 127);
      snrm[k * 3 + 2] = Math.round(nz * 127);
      terrainSurface(pos[k * 3], pos[k * 3 + 2], pos[k * 3 + 1], ny, s);
      for (let q = 0; q < 4; q++) surf[k * 4 + q] = Math.round(Math.min(1, s[q]) * 255);
      // Re-sample the palette with the real slope so cliffs stay rocky.
      terrainColor(pos[k * 3], pos[k * 3 + 2], pos[k * 3 + 1], ny, c);
      col[k * 3] = c[0];
      col[k * 3 + 1] = c[1];
      col[k * 3 + 2] = c[2];
    }
  }

  const drop = SKIRT[lod];
  const skirtPos: number[] = [];
  const skirtCol: number[] = [];
  const skirtNrm: number[] = [];
  const skirtSurf: number[] = [];
  const skirtIdx: number[] = [];
  const edge = (ia: number, ib: number, outX: number, outZ: number) => {
    const base = count + skirtPos.length / 3;
    for (const k of [ia, ib]) {
      skirtPos.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], pos[k * 3], pos[k * 3 + 1] - drop, pos[k * 3 + 2]);
      for (let t = 0; t < 2; t++) {
        skirtCol.push(col[k * 3] * 0.85, col[k * 3 + 1] * 0.85, col[k * 3 + 2] * 0.85);
        skirtNrm.push(outX, 0, outZ);
        for (let q = 0; q < 4; q++) skirtSurf.push(surf[k * 4 + q]);
      }
    }
    // ia-top, ia-bot, ib-top, ib-bot
    skirtIdx.push(base, base + 2, base + 3, base, base + 3, base + 1);
  };
  for (let i = 0; i < n; i++) {
    edge(i, i + 1, 0, -1);
    edge(n * side + i, n * side + i + 1, 0, 1);
    edge(i * side, (i + 1) * side, -1, 0);
    edge(i * side + n, (i + 1) * side + n, 1, 0);
  }

  const allPos = new Float32Array(pos.length + skirtPos.length);
  allPos.set(pos);
  allPos.set(skirtPos, pos.length);
  const allCol = new Float32Array(col.length + skirtCol.length);
  allCol.set(col);
  allCol.set(skirtCol, col.length);
  const allNrm = new Float32Array(nrm.array.length + skirtNrm.length);
  allNrm.set(nrm.array as Float32Array);
  allNrm.set(skirtNrm, nrm.array.length);
  const allSurf = new Uint8Array(surf.length + skirtSurf.length);
  allSurf.set(surf);
  allSurf.set(skirtSurf, surf.length);
  const allSn = new Int8Array(snrm.length + (skirtNrm.length / 3) * 3);
  allSn.set(snrm);
  for (let i = 0; i < skirtNrm.length; i++) allSn[snrm.length + i] = Math.round(skirtNrm[i] * 127);

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(allPos, 3));
  out.setAttribute("color", new THREE.BufferAttribute(allCol, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(allNrm, 3));
  out.setAttribute("surf", new THREE.BufferAttribute(allSurf, 4, true));
  out.setAttribute("snrm", new THREE.BufferAttribute(allSn, 3, true));
  out.setIndex([...index, ...skirtIdx.map((v) => v)]);
  out.computeBoundingSphere();
  out.computeBoundingBox();
  g.dispose();
  return out;
}
