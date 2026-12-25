import * as THREE from "three";
import { hash } from "../core/math";
import { CHUNK } from "../world/props";
import { getWorldSeed, heightAt, terrainColor } from "../world/terrain";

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
 */
export function buildChunkGeometry(cx: number, cz: number, lod: 0 | 1 | 2): THREE.BufferGeometry {
  const n = CELLS[lod];
  const step = CHUNK / n;
  const fineStep = Math.round(step / FINE_CELL);
  const seed = getWorldSeed();
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const fix = cx * (CHUNK / FINE_CELL);
  const fiz = cz * (CHUNK / FINE_CELL);

  const stride = n + 1;
  const px = new Float32Array(stride * stride);
  const py = new Float32Array(stride * stride);
  const pz = new Float32Array(stride * stride);
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const [jx, jz] = jitter(fix + i * fineStep, fiz + j * fineStep, seed);
      const x = x0 + i * step + jx;
      const z = z0 + j * step + jz;
      const k = j * stride + i;
      px[k] = x;
      pz[k] = z;
      py[k] = heightAt(x, z);
    }
  }

  const triCount = n * n * 2 + n * 4 * 2;
  const pos = new Float32Array(triCount * 9);
  const col = new Float32Array(triCount * 9);
  let o = 0;
  const c: [number, number, number] = [0, 0, 0];

  const emit = (ia: number, ib: number, id: number, shadeSeed: number) => {
    const ax = px[ia], ay = py[ia], az = pz[ia];
    const bx = px[ib], by = py[ib], bz = pz[ib];
    const dx = px[id], dy = py[id], dz = pz[id];
    // face normal (cross of edges); winding chosen so +y points up
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = dx - ax, e2y = dy - ay, e2z = dz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const v0 = [ax, ay, az];
    let v1 = [bx, by, bz];
    let v2 = [dx, dy, dz];
    if (ny < 0) {
      [v1, v2] = [v2, v1];
      ny = -ny;
    }
    const mx = (ax + bx + dx) / 3;
    const mz = (az + bz + dz) / 3;
    const my = (ay + by + dy) / 3;
    terrainColor(mx, mz, my, ny, c);
    const shade = 0.94 + hash(shadeSeed, seed + 5) * 0.1;
    for (const v of [v0, v1, v2]) {
      pos[o] = v[0];
      pos[o + 1] = v[1];
      pos[o + 2] = v[2];
      col[o] = c[0] * shade;
      col[o + 1] = c[1] * shade;
      col[o + 2] = c[2] * shade;
      o += 3;
    }
  };

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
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
    const tri = (p0: number[], p1: number[], p2: number[]) => {
      const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1];
      const nz = e1[0] * e2[1] - e1[1] * e2[0];
      let q1 = p1, q2 = p2;
      if (nx * outX + nz * outZ < 0) [q1, q2] = [p2, p1];
      terrainColor((ax + bx) / 2, (az + bz) / 2, Math.max(ay, by), 1, c);
      for (const v of [p0, q1, q2]) {
        pos[o] = v[0];
        pos[o + 1] = v[1];
        pos[o + 2] = v[2];
        col[o] = c[0] * 0.85;
        col[o + 1] = c[1] * 0.85;
        col[o + 2] = c[2] * 0.85;
        o += 3;
      }
    };
    const A = [ax, ay, az], B = [bx, by, bz];
    const drop = SKIRT[lod];
    const A2 = [ax, ay - drop, az], B2 = [bx, by - drop, bz];
    tri(A, B, B2);
    tri(A, B2, A2);
  };
  for (let i = 0; i < n; i++) {
    skirt(i, i + 1, 0, -1);
    skirt(n * stride + i, n * stride + i + 1, 0, 1);
    skirt(i * stride, (i + 1) * stride, -1, 0);
    skirt(i * stride + n, (i + 1) * stride + n, 1, 0);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, o), 3));
  g.setAttribute("color", new THREE.BufferAttribute(col.subarray(0, o), 3));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
