// Autopilot walking for the Helper agent: A* over a lazily built passability grid (world colliders + water),
// string-pulled into a few waypoints, followed each frame by feeding input.auto (the same path a player's keys take).
import { G } from '../core.js';
import { input } from '../input.js';

const CELL = 3, CLEAR = 0.8, CLEAR_LOS = 0.6;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];

let grid = null, search = 0;

function ensureGrid() {
  const w = G.world;
  if (grid && grid.world === w) return grid;
  const b = w.bounds, nx = Math.ceil((b.maxX - b.minX) / CELL), nz = Math.ceil((b.maxZ - b.minZ) / CELL), n = nx * nz;
  grid = { world: w, nx, nz, minX: b.minX, minZ: b.minZ, s: new Uint8Array(n), g: new Float32Array(n), seen: new Uint32Array(n), done: new Uint32Array(n), from: new Int32Array(n) };
  return grid;
}

function openAt(x, z, r) {
  const w = G.world;
  if (w.isWater(x, z)) return false;
  const c = w.collide(x, z, r);
  return Math.abs(c.x - x) < 0.2 && Math.abs(c.z - z) < 0.2;
}

function cellOpen(g, i, j) {
  if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return false;
  const k = j * g.nx + i;
  if (!g.s[k]) g.s[k] = openAt(g.minX + (i + 0.5) * CELL, g.minZ + (j + 0.5) * CELL, CLEAR) ? 1 : 2;
  return g.s[k] === 1;
}

function nearestOpen(g, i, j, R) {
  for (let r = 0; r <= R; r++) {
    let best = null, bd = 1e9;
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !cellOpen(g, i + di, j + dj)) continue;
      const d = di * di + dj * dj; if (d < bd) { bd = d; best = [i + di, j + dj]; }
    }
    if (best) return best;
  }
  return null;
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

const lineClear = (ax, az, bx, bz) => {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az));
  for (let k = 1; k <= n; k++) if (!openAt(ax + (bx - ax) * k / n, az + (bz - az) * k / n, CLEAR_LOS)) return false;
  return true;
};

/** Plans a walkable route; resolves to [{x,z}, ...] (ending at the exact goal) or null. Yields to the event loop while searching. */
export async function findPath(x0, z0, x1, z1, cancelled = () => false) {
  const g = ensureGrid(), id = ++search;
  const cell = (x, z) => [Math.max(0, Math.min(g.nx - 1, Math.floor((x - g.minX) / CELL))), Math.max(0, Math.min(g.nz - 1, Math.floor((z - g.minZ) / CELL)))];
  const [si, sj] = cell(x0, z0), [ei, ej] = cell(x1, z1);
  const s = nearestOpen(g, si, sj, 8), e = nearestOpen(g, ei, ej, 10);
  if (!s || !e) return null;
  const S = s[1] * g.nx + s[0], E = e[1] * g.nx + e[0];
  const hz = (i, j) => { const dx = Math.abs(i - e[0]), dz = Math.abs(j - e[1]); return (dx + dz + (1.4142 - 2) * Math.min(dx, dz)) * 1.1; };
  const heap = new Heap();
  g.g[S] = 0; g.seen[S] = id; g.from[S] = -1; heap.push(hz(s[0], s[1]), S);
  let found = false, steps = 0;
  while (heap.size) {
    const u = heap.pop();
    if (g.done[u] === id) continue;
    g.done[u] = id;
    if (u === E) { found = true; break; }
    if (++steps % 2500 === 0) { await new Promise(r => setTimeout(r, 0)); if (cancelled()) return null; }
    if (steps > 400000) break;
    const ui = u % g.nx, uj = (u - ui) / g.nx;
    for (const [di, dj, cost] of DIRS) {
      const vi = ui + di, vj = uj + dj;
      if (!cellOpen(g, vi, vj)) continue;
      if (di && dj && (!cellOpen(g, ui + di, uj) || !cellOpen(g, ui, uj + dj))) continue; // no corner cutting
      const v = vj * g.nx + vi, ng = g.g[u] + cost;
      if (g.done[v] === id || (g.seen[v] === id && ng >= g.g[v])) continue;
      g.seen[v] = id; g.g[v] = ng; g.from[v] = u;
      heap.push(ng + hz(vi, vj), v);
    }
  }
  if (!found) return null;
  const cells = [];
  for (let c = E; c >= 0; c = g.from[c]) { const ci = c % g.nx; cells.push({ x: g.minX + (ci + 0.5) * CELL, z: g.minZ + ((c - ci) / g.nx + 0.5) * CELL }); }
  cells.reverse();
  cells[0] = { x: x0, z: z0 };
  // string-pull: jump to the farthest waypoint that is still in a clear straight line
  const out = [cells[0]]; let i = 0;
  while (i < cells.length - 1) {
    let j = Math.min(cells.length - 1, i + 30);
    while (j > i + 1 && !lineClear(cells[i].x, cells[i].z, cells[j].x, cells[j].z)) j--;
    out.push(cells[j]); i = j;
  }
  out.push({ x: x1, z: z1 });
  return out;
}

export const pathLength = p => p.reduce((a, q, i) => (i ? a + Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) : 0), 0);

/**
 * Per-frame follower. step(dt) returns undefined while walking, 'ok' at the goal, 'stuck' if blocked, 'taken' if the player grabbed the controls.
 * `live` (optional) returns a moving goal such as an NPC; the last leg then chases it.
 */
export function follower(path, { stop = 1.6, run = false, live = null } = {}) {
  let k = 1, lastX = 0, lastZ = 0, still = 0, probe = 0, sidestep = 0;
  const P = G.player;
  return function step(dt) {
    if (input.manual > 0.3) return 'taken';
    const last = path.length - 1;
    if (live) { const goal = live(); path[last] = { x: goal.x, z: goal.z }; }
    let t = path[Math.min(k, last)], dx = t.x - P.pos.x, dz = t.z - P.pos.z, d = Math.hypot(dx, dz);
    while (k < last && d < 1.8) { k++; t = path[k]; dx = t.x - P.pos.x; dz = t.z - P.pos.z; d = Math.hypot(dx, dz); }
    if (k >= last && d < stop) return 'ok';
    probe += dt;
    if (probe >= 0.5) {
      probe = 0;
      if (Math.hypot(P.pos.x - lastX, P.pos.z - lastZ) < 0.25) still += 0.5; else still = 0;
      lastX = P.pos.x; lastZ = P.pos.z;
      if (still >= 3) return 'stuck';
      if (still >= 1) sidestep = 1.2; // nudge sideways around small obstacles
    }
    let wx = dx / Math.max(d, 1e-3), wz = dz / Math.max(d, 1e-3);
    if (sidestep > 0) { sidestep -= dt; const sx = -wz, sz = wx; wx += sx * 0.9; wz += sz * 0.9; const m = Math.hypot(wx, wz); wx /= m; wz /= m; }
    input.auto = { wx, wz, run: run && d > 6 };
  };
}

export function stopWalking() { input.auto = null; }
