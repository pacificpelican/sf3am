// Race route geometry: build a smooth uniformly-sampled polyline from race data (road anchors, free waypoints or an ellipse),
// sample it by arc length and compute corner-limited speed profiles for the AI.
import { G, clamp, angDiff } from '../core.js';

export const STEP = 4;

function fillet(pts, closed, R) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const prev = closed ? pts[(i - 1 + n) % n] : pts[i - 1], cur = pts[i], next = closed ? pts[(i + 1) % n] : pts[i + 1];
    if (!prev || !next) { out.push(cur); continue; }
    const ax = cur.x - prev.x, az = cur.z - prev.z, bx = next.x - cur.x, bz = next.z - cur.z;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-3 || lb < 1e-3) { out.push(cur); continue; }
    const ux = ax / la, uz = az / la, vx = bx / lb, vz = bz / lb;
    const ang = Math.acos(clamp(ux * vx + uz * vz, -1, 1));
    if (ang < 0.05) { out.push(cur); continue; }
    const t = Math.min(R * Math.tan(ang / 2), la * 0.45, lb * 0.45);
    const p0x = cur.x - ux * t, p0z = cur.z - uz * t, p2x = cur.x + vx * t, p2z = cur.z + vz * t;
    const k = Math.max(3, Math.ceil(ang * 5));
    for (let j = 0; j <= k; j++) {
      const s = j / k, a = (1 - s) * (1 - s), b = 2 * (1 - s) * s, c = s * s;
      out.push({ x: a * p0x + b * cur.x + c * p2x, z: a * p0z + b * cur.z + c * p2z });
    }
  }
  return out;
}

function spline(pts, closed) {
  const n = pts.length, out = [], P = i => (closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const L = Math.hypot(p2.x - p1.x, p2.z - p1.z), k = Math.max(4, Math.ceil(L / 6));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  if (!closed) out.push({ x: pts[n - 1].x, z: pts[n - 1].z });
  return out;
}

function roadPoints(anchors, closed) {
  const roads = G.world.roads;
  const ids = anchors.map(a => roads.nearestNode(a[0], a[1]).id);
  const seq = closed ? [...ids, ids[0]] : ids;
  const list = [ids[0]];
  for (let i = 1; i < seq.length; i++) {
    const p = roads.findPath(seq[i - 1], seq[i]);
    if (!p) return null;
    for (let k = 1; k < p.length; k++) list.push(p[k]);
  }
  let minW = 99;
  for (let i = 1; i < list.length; i++) {
    for (const eid of roads.adj.get(list[i - 1])) {
      const e = roads.edges[eid];
      if (e.a === list[i] || e.b === list[i]) { minW = Math.min(minW, e.width); break; }
    }
  }
  const pts = list.map(id => ({ x: roads.nodes[id].x, z: roads.nodes[id].z }));
  if (closed && pts.length > 1) pts.pop();
  return { pts, hw: clamp(minW / 2 - 0.6, 4, 8.5) };
}

/** Nudge samples sideways around trees/props (free-mode routes only) with a smooth falloff so the line stays flowing. */
function repairRoute(X, Z, n, closed) {
  const w = G.world, R = 2.6, nxz = new Float32Array(n * 2);
  const idx = i => (closed ? (i + n) % n : clamp(i, 0, n - 1));
  for (let i = 0; i < n; i++) {
    const a = idx(i - 1), b = idx(i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1;
    nxz[i * 2] = -dz / l; nxz[i * 2 + 1] = dx / l;
  }
  const free = (x, z) => { const c = w.collide(x, z, R); return Math.hypot(c.x - x, c.z - z) < 0.1 && !w.isWater(x, z); };
  const off = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (free(X[i], Z[i])) continue;
    for (let k = 1; k <= 8; k++) {
      let done = false;
      for (const s of [1, -1]) {
        const o = s * k * 1.6;
        if (free(X[i] + nxz[i * 2] * o, Z[i] + nxz[i * 2 + 1] * o)) {
          for (let j = -6; j <= 6; j++) { const q = idx(i + j), v = o * (1 - Math.abs(j) / 7); if (Math.abs(v) > Math.abs(off[q])) off[q] = v; }
          done = true; break;
        }
      }
      if (done) break;
    }
  }
  for (let i = 0; i < n; i++) if (off[i]) { X[i] += nxz[i * 2] * off[i]; Z[i] += nxz[i * 2 + 1] * off[i]; }
}

/** Build {n, closed, step, len, X, Z, TX, TZ, Y, K, hw} for a race definition (null if it cannot be built). */
export function buildRoute(def) {
  const w = G.world, spec = def.route || {}, closed = !!def.closed;
  let pts = null, hw = def.halfWidth || 6;
  if (spec.mode === 'road') {
    const r = roadPoints(spec.anchors, closed); if (!r) return null;
    // optional off-node start/finish (e.g. mid-block outside a shop, or through a plaza): extra [x,z] points before the first / after the last road anchor, joined with straight filleted legs
    const head = closed ? [] : (spec.head || []).map(p => ({ x: p[0], z: p[1] }));
    const tail = closed ? [] : (spec.tail || []).map(p => ({ x: p[0], z: p[1] }));
    pts = fillet([...head, ...r.pts, ...tail], closed, spec.cornerRadius || 9); hw = def.halfWidth || r.hw;
  } else if (spec.mode === 'ellipse') {
    const N = 96, a0 = spec.startAngle || 0, dir = spec.dir || 1;
    pts = [];
    for (let i = 0; i < N; i++) { const a = a0 + dir * (i / N) * Math.PI * 2; pts.push({ x: spec.cx + Math.cos(a) * spec.rx, z: spec.cz + Math.sin(a) * spec.rz }); }
  } else {
    const raw = (spec.waypoints || []).map(p => ({ x: p[0], z: p[1] }));
    if (raw.length < 2) return null;
    pts = spline(raw, closed);
  }
  if (pts.length < 2) return null;
  const m = pts.length, segs = closed ? m : m - 1, cum = new Float64Array(segs + 1);
  for (let i = 0; i < segs; i++) { const a = pts[i], b = pts[(i + 1) % m]; cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.z - a.z); }
  const len = cum[segs];
  if (len < 20) return null;
  const n = closed ? Math.max(8, Math.round(len / STEP)) : Math.max(8, Math.ceil(len / STEP) + 1);
  const step = closed ? len / n : len / (n - 1);
  const X = new Float32Array(n), Z = new Float32Array(n);
  let seg = 0;
  for (let i = 0; i < n; i++) {
    const d = i * step;
    while (seg < segs - 1 && cum[seg + 1] < d) seg++;
    const a = pts[seg], b = pts[(seg + 1) % m], l = Math.max(1e-6, cum[seg + 1] - cum[seg]), f = clamp((d - cum[seg]) / l, 0, 1);
    X[i] = a.x + (b.x - a.x) * f; Z[i] = a.z + (b.z - a.z) * f;
  }
  const TX = new Float32Array(n), TZ = new Float32Array(n), Y = new Float32Array(n), K = new Float32Array(n);
  if (spec.mode === 'free') repairRoute(X, Z, n, closed);
  for (let i = 0; i < n; i++) {
    const p = closed ? (i - 1 + n) % n : Math.max(0, i - 1), q = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    const dx = X[q] - X[p], dz = Z[q] - Z[p], l = Math.hypot(dx, dz) || 1;
    TX[i] = dx / l; TZ[i] = dz / l; Y[i] = w.groundAt(X[i], Z[i]);
  }
  for (let i = 0; i < n; i++) { // curvature (rad/m) over +-2 samples
    const p = closed ? (i - 2 + n) % n : Math.max(0, i - 2), q = closed ? (i + 2) % n : Math.min(n - 1, i + 2);
    const d = Math.abs(angDiff(Math.atan2(TX[p], TZ[p]), Math.atan2(TX[q], TZ[q])));
    K[i] = d / (step * (closed ? 4 : Math.max(1, q - p)));
  }
  return { n, closed, step, len, X, Z, TX, TZ, Y, K, hw };
}

export function wrapIdx(r, i) { return r.closed ? ((i % r.n) + r.n) % r.n : clamp(i, 0, r.n - 1); }

/** Position/tangent at arc length s (extrapolates past open ends). out = {x,z,tx,tz,y,h} */
export function sampleRoute(r, s, out) {
  let u = s / r.step;
  if (r.closed) u = ((u % r.n) + r.n) % r.n;
  else if (u <= 0) { out.tx = r.TX[0]; out.tz = r.TZ[0]; out.x = r.X[0] + out.tx * s; out.z = r.Z[0] + out.tz * s; out.y = r.Y[0]; out.h = Math.atan2(out.tx, out.tz); return out; }
  else if (u >= r.n - 1) { const e = r.n - 1, over = s - e * r.step; out.tx = r.TX[e]; out.tz = r.TZ[e]; out.x = r.X[e] + out.tx * over; out.z = r.Z[e] + out.tz * over; out.y = r.Y[e]; out.h = Math.atan2(out.tx, out.tz); return out; }
  const i0 = Math.floor(u), f = u - i0, i1 = r.closed ? (i0 + 1) % r.n : Math.min(i0 + 1, r.n - 1);
  out.x = r.X[i0] + (r.X[i1] - r.X[i0]) * f; out.z = r.Z[i0] + (r.Z[i1] - r.Z[i0]) * f; out.y = r.Y[i0] + (r.Y[i1] - r.Y[i0]) * f;
  const tx = r.TX[i0] + (r.TX[i1] - r.TX[i0]) * f, tz = r.TZ[i0] + (r.TZ[i1] - r.TZ[i0]) * f, l = Math.hypot(tx, tz) || 1;
  out.tx = tx / l; out.tz = tz / l; out.h = Math.atan2(out.tx, out.tz);
  return out;
}

/** Corner speed limit per sample, with a backward braking pass so the AI slows down before bends. */
export function speedProfile(r, { vmax, vmin = 7, aLat = 14, decel = 14 }) {
  const V = new Float32Array(r.n);
  for (let i = 0; i < r.n; i++) V[i] = clamp(Math.sqrt(aLat / Math.max(r.K[i], 1e-4)), vmin, vmax);
  const passes = r.closed ? 2 : 1;
  for (let p = 0; p < passes; p++) {
    for (let i = r.n - 1; i >= 0; i--) {
      const j = r.closed ? (i + 1) % r.n : Math.min(i + 1, r.n - 1);
      V[i] = Math.min(V[i], Math.sqrt(V[j] * V[j] + 2 * decel * r.step));
    }
  }
  return V;
}

/** Quality-check a route: how many samples are blocked by collision / water (for tuning data). */
export function auditRoute(r) {
  const w = G.world; let blocked = 0, water = 0; const bad = [];
  for (let i = 0; i < r.n; i += 2) {
    const c = w.collide(r.X[i], r.Z[i], 1.4);
    if (Math.hypot(c.x - r.X[i], c.z - r.Z[i]) > 0.4) { blocked++; if (bad.length < 12) bad.push([Math.round(r.X[i]), Math.round(r.Z[i])]); }
    if (w.isWater(r.X[i], r.Z[i])) water++;
  }
  return { len: Math.round(r.len), samples: r.n, hw: r.hw, blocked, water, bad };
}
