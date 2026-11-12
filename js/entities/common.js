// Shared helpers for npcs.js / traffic.js / animals.js: stable hashing, a reusable spatial hash, small math.
import { G, hashStr } from '../core.js';

export { hashStr };

/** Deterministic float in [0,1) from up to 3 ints. */
export function h3(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Cheap fixed-seed stream (mulberry32) for per-entity random draws. */
export function stream(seed) {
  let s = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0 || 1;
  const f = () => { let t = (s += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length) % arr.length];
  f.chance = (p) => f() < p;
  return f;
}

/** Spatial hash with allocation-free rebuild/query. */
export class Grid {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); this.used = []; }
  _k(cx, cz) { return (cx + 2048) * 4096 + (cz + 2048); }
  clear() { for (let i = 0; i < this.used.length; i++) this.used[i].length = 0; this.used.length = 0; }
  add(item, x, z) {
    const k = this._k(Math.floor(x / this.cell), Math.floor(z / this.cell));
    let a = this.map.get(k);
    if (!a) { a = []; this.map.set(k, a); }
    if (a.length === 0) this.used.push(a);
    a.push(item);
  }
  /** Pushes items from cells overlapping the circle into out (caller filters by exact distance). */
  query(x, z, r, out) {
    out.length = 0;
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const a = this.map.get(this._k(i, j));
      if (a) for (let n = 0; n < a.length; n++) out.push(a[n]);
    }
    return out;
  }
}

export const TAU = Math.PI * 2;
export const wrapAng = (a) => { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; };
/** Turn current heading toward target by at most maxStep rad. */
export function turnToward(cur, target, maxStep) {
  const d = wrapAng(target - cur);
  return Math.abs(d) <= maxStep ? target : cur + Math.sign(d) * maxStep;
}

export function d2p(x, z) { const p = G.player && G.player.pos; if (!p) return 1e12; const dx = p.x - x, dz = p.z - z; return dx * dx + dz * dz; }

/** Rough "is this point in front of the camera" test (used to avoid popping entities into view). */
export function inView(x, z) {
  const cam = G.camera; if (!cam) return true;
  const e = cam.matrixWorld.elements;
  const fx = -e[8], fz = -e[10];
  const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz) || 1;
  if (d < 20) return true;
  return (dx * fx + dz * fz) / d > -0.3;
}

/** Parameter t in [0,1] of the point on segment AB nearest to P. */
export function projT(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  if (l2 < 1e-6) return 0;
  const t = ((px - ax) * dx + (pz - az) * dz) / l2;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export const isInside = () => G.mode === 'inside';
