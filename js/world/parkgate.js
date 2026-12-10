// Golden Gate Park east entrance (across Laurel St from the Seattle Gallery, a nod to Haight & Stanyan): old concrete
// apron, stone gateposts, a hub fountain, ribbons of weathered sidewalk into the park, a small bowl fountain, benches,
// globe lamps, a few hand-placed trees and a bronze howling wolf. Data: world.json "parkGate".
import { hash2, TAU } from './util.js';
import { SURF } from './collide.js';

const TAG = { landmark: true, parkGate: true };
const LIFT = 0.07;

// Catmull-Rom through the control points, resampled roughly every `step` metres
export function smooth(pts, step = 1.5) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

export const segDist = (x, z, a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};

export function buildParkGate(cfg, { colliders, raster, plazas }) {
  const P = cfg.parkGate;
  if (!P) return null;
  const col = P.concrete ?? 0xb4aea3;
  if (P.apron) {
    const [x0, z0, x1, z1] = P.apron;
    plazas.push({ x0, z0, x1, z1, col });
    raster.fillRect(x0, z0, x1, z1, SURF.plaza);
  }
  const hub = P.hub, paths = (P.paths || []).map(p => ({ w: p.w || 2.8, pts: smooth(p.pts) }));
  const f = hub.fountain || {};
  colliders.addCircle(hub.at[0], hub.at[1], (f.r || 3.4) + 0.3, TAG);
  for (const s of P.fountains || []) colliders.addCircle(s.at[0], s.at[1], (s.r || 1.1) + 0.2, TAG);
  for (const [x, z, r] of P.benches || []) colliders.addOBB(x, z, 0.9, 0.3, r, TAG);
  for (const [x, z] of P.posts || []) colliders.addOBB(x, z, 0.75, 0.75, 0, TAG);
  for (const [x0, z0, x1, z1] of P.walls || []) colliders.addOBB((x0 + x1) / 2, (z0 + z1) / 2, 0.35, Math.hypot(x1 - x0, z1 - z0) / 2, Math.atan2(x1 - x0, z1 - z0), TAG);
  for (const [x, z] of P.lamps || []) colliders.addCircle(x, z, 0.18, TAG);
  if (P.wolf) colliders.addOBB(P.wolf.at[0], P.wolf.at[1], 0.95, 1.3, P.wolf.rot || 0, TAG);
  // keep woods/groves off the walks and out of the open entrance lawn (hand-placed trees are added separately)
  const near = (x, z, m = 2.5) => {
    if (P.clear && x > P.clear[0] && x < P.clear[2] && z > P.clear[1] && z < P.clear[3]) return true;
    if (Math.hypot(x - hub.at[0], z - hub.at[1]) < hub.r + m) return true;
    for (const p of paths) for (let i = 1; i < p.pts.length; i++) if (segDist(x, z, p.pts[i - 1], p.pts[i]) < p.w / 2 + m) return true;
    return false;
  };
  const walkPoints = [];
  for (const p of paths) for (let i = 4; i < p.pts.length; i += 7) walkPoints.push({ x: p.pts[i][0], z: p.pts[i][1] });
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; walkPoints.push({ x: hub.at[0] + Math.cos(a) * (hub.r - 1.6), z: hub.at[1] + Math.sin(a) * (hub.r - 1.6) }); }
  return { ...P, paths, near, walkPoints, trees: P.trees || [] };
}

// concrete ribbon decal: slab-by-slab so each panel gets a slightly different weathered tint, with dark expansion joints
export function drawRibbon(p, H, dm, conc = 0xb4aea3) {
  const JOINT = 0x8d877c;
  const shade = (c, k) => { const m = v => Math.max(0, Math.min(255, Math.round(v * k))); return (m((c >> 16) & 255) << 16) | (m((c >> 8) & 255) << 8) | m(c & 255); };
  const pts = p.pts, hw = p.w / 2, L = [], Rr = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const [x, z] = pts[i];
    L.push([x - dz * hw, z + dx * hw]); Rr.push([x + dz * hw, z - dx * hw]);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = L[i], b = Rr[i], c = Rr[i + 1], d = L[i + 1], slab = i >> 1;
    dm.c = shade(conc, 0.9 + hash2(slab, pts[0][0] | 0, 71) * 0.16);
    dm.flat(a[0], H(a[0], a[1]) + LIFT, a[1], b[0], H(b[0], b[1]) + LIFT, b[1], c[0], H(c[0], c[1]) + LIFT, c[1], d[0], H(d[0], d[1]) + LIFT, d[1]);
    if (i % 2 === 1) { // joint line across the walk
      const e = 0.06, ux = (pts[i + 1][0] - pts[i][0]), uz = (pts[i + 1][1] - pts[i][1]), ul = Math.hypot(ux, uz) || 1, ox = ux / ul * e, oz = uz / ul * e;
      const [lx, lz] = L[i + 1], [rx, rz] = Rr[i + 1];
      dm.c = JOINT;
      dm.flat(lx - ox, H(lx, lz) + LIFT + 0.01, lz - oz, rx - ox, H(rx, rz) + LIFT + 0.01, rz - oz, rx + ox, H(rx, rz) + LIFT + 0.01, rz + oz, lx + ox, H(lx, lz) + LIFT + 0.01, lz + oz);
    }
  }
}

export function drawParkGate(G, terrain, sm, dm, sign) {
  if (!G) return;
  const H = (x, z) => terrain.heightAt(x, z);
  const CONC = G.concrete ?? 0xb4aea3, STONE = 0x9a948a, BRONZE = 0x4e5f50, WATER = 0x6fb3cf;
  const shade = (c, k) => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255, m = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return (m(r) << 16) | (m(g) << 8) | m(b); };

  for (const p of G.paths) drawRibbon(p, H, dm, CONC);

  // hub: round concrete plaza (radial slabs) with an old two-tier fountain in a scalloped basin
  const hub = G.hub, [hx, hz] = hub.at, N = 24;
  for (let ring = 0; ring < 3; ring++) {
    const r0 = hub.r * ring / 3, r1 = hub.r * (ring + 1) / 3;
    for (let k = 0; k < N; k++) {
      const a0 = k / N * TAU, a1 = (k + 1) / N * TAU, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const P = (r, c, s) => [hx + c * r, H(hx + c * r, hz + s * r) + LIFT + 0.02, hz + s * r];
      const A = P(r0, c0, s0), B = P(r1, c0, s0), C = P(r1, c1, s1), D = P(r0, c1, s1);
      dm.c = shade(CONC, 0.92 + hash2(k >> 1, ring, 72) * 0.14);
      dm.flat(A[0], A[1], A[2], D[0], D[1], D[2], C[0], C[1], C[2], B[0], B[1], B[2]);
    }
  }
  const fountain = (x, z, r, tiers) => {
    const g = H(x, z) + LIFT;
    sm.c = STONE; sm.cyl(x, g, z, r, r - 0.08, 0.55, 16, 0, true);
    sm.c = shade(STONE, 1.08); sm.cyl(x, g + 0.55, z, r + 0.08, r + 0.08, 0.1, 16, 0, true);
    sm.c = WATER; sm.cyl(x, g + 0.5, z, r - 0.3, r - 0.3, 0.1, 16, 0, true);
    if (tiers < 1) { sm.c = STONE; sm.cyl(x, g + 0.55, z, 0.18, 0.12, 0.5, 8, 0, true); sm.c = 0xbfe4f2; sm.cyl(x, g + 1.05, z, 0.04, 0.12, 0.3, 6, 0, true); return; }
    sm.c = STONE; sm.cyl(x, g + 0.55, z, 0.5, 0.36, 1.3, 10, 0, true);
    sm.cyl(x, g + 1.85, z, r * 0.45, r * 0.18, 0.32, 14, 0, true);
    sm.c = WATER; sm.cyl(x, g + 2.12, z, r * 0.41, r * 0.41, 0.06, 14, 0, true);
    if (tiers > 1) {
      sm.c = STONE; sm.cyl(x, g + 2.12, z, 0.2, 0.14, 0.8, 8, 0, true); sm.cyl(x, g + 2.9, z, r * 0.2, r * 0.08, 0.2, 10, 0, true);
      sm.c = 0xbfe4f2; sm.cyl(x, g + 3.08, z, 0.08, 0.22, 0.45, 8, 0, true);
    }
    sm.c = 0xbfe4f2; // falling water sheets from the upper bowl
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, ri = r * 0.43, ro = r * 0.62; sm.beam(x + Math.cos(a) * ri, g + 2.05, z + Math.sin(a) * ri, x + Math.cos(a) * ro, g + 0.62, z + Math.sin(a) * ro, 0.07); }
  };
  const hf = hub.fountain || {};
  fountain(hx, hz, hf.r || 3.4, hf.tiers ?? 2);
  for (const s of G.fountains || []) fountain(s.at[0], s.at[1], s.r || 1.1, s.tiers ?? 0);

  for (const [x, z, r] of G.benches || []) { // slatted park benches on cast-iron legs
    const g = H(x, z) + LIFT, s = Math.sin(r), c = Math.cos(r);
    sm.c = 0x5b6b3e; sm.box(x, g + 0.42, z, 1.8, 0.08, 0.5, r, true, false); sm.box(x - s * 0.25, g + 0.55, z - c * 0.25, 1.8, 0.4, 0.07, r, true, false);
    sm.c = 0x26262b; for (const o of [-0.8, 0.8]) sm.box(x + c * o, g, z - s * o, 0.08, 0.44, 0.48, r, true, false);
  }
  for (const [x, z] of G.posts || []) { // rough stone gateposts with a concrete cap
    const g = H(x, z);
    sm.c = STONE; sm.box(x, g - 0.2, z, 1.4, 2.6, 1.4, 0, true, true);
    sm.c = shade(STONE, 0.82); for (let k = 0; k < 3; k++) sm.box(x, g + 0.35 + k * 0.75, z, 1.44, 0.06, 1.44, 0, true, true);
    sm.c = shade(CONC, 1.05); sm.box(x, g + 2.4, z, 1.7, 0.22, 1.7, 0, true, false); sm.cyl(x, g + 2.62, z, 0.45, 0.25, 0.3, 8, 0, true);
  }
  for (const [x0, z0, x1, z1] of G.walls || []) { // low old stone seat walls
    const len = Math.hypot(x1 - x0, z1 - z0), rot = Math.atan2(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 2));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      sm.c = shade(STONE, 0.94 + hash2(i, x0 | 0, 73) * 0.1); sm.box(x, H(x, z) - 0.3, z, 0.65, 0.95, len / n + 0.02, rot, true, false);
    }
  }
  if (G.sign) { // carved name plate set into the low wall
    const [x, z] = G.sign.at, r = G.sign.rot || 0;
    sign(G.sign.text || 'GOLDEN GATE PARK', 3.6, 0.45, x, H(x, z) + 0.36, z, r, { bg: '#7d776c', fg: '#f1ead6' });
  }
  for (const [x, z] of G.lamps || []) { // old acorn-globe park lamps
    const g = H(x, z);
    sm.c = 0x23302a; sm.cyl(x, g, z, 0.16, 0.1, 0.5, 8, 0, true); sm.cyl(x, g + 0.5, z, 0.07, 0.06, 3.3, 6, 0, true);
    sm.c = 0xf4efe0; sm.cyl(x, g + 3.8, z, 0.24, 0.3, 0.42, 8, 0, false); sm.cyl(x, g + 4.22, z, 0.3, 0.08, 0.2, 8, 0, true);
  }

  if (G.wolf) { // bronze howling wolf, seated on a granite plinth; rot faces the snout
    const { at: [x, z], rot: r = 0 } = G.wolf, s = Math.sin(r), c = Math.cos(r), g = H(x, z);
    const W = (u, v) => [x + c * u + s * v, z - s * u + c * v];
    sm.c = 0x8c867c; sm.box(x, g - 0.2, z, 1.7, 1.45, 2.4, r, true, true);
    sm.c = 0xa29c90; sm.box(x, g + 1.25, z, 1.9, 0.14, 2.6, r, true, false);
    const y = g + 1.39;
    const blob = (u, v, h, rx, ry, rz, seed) => { const [px, pz] = W(u, v); sm.blob(px, y + h, pz, rx, ry, rz, r, 0x3f4c41, 0x6a7d68, 0.12, seed); };
    const beam = (u0, v0, h0, u1, v1, h1, t) => { const [ax, az] = W(u0, v0), [bx, bz] = W(u1, v1); sm.c = BRONZE; sm.beam(ax, y + h0, az, bx, y + h1, bz, t); };
    blob(0, -0.45, 0.42, 0.42, 0.42, 0.55, 1);  // haunches
    blob(0, -0.12, 0.8, 0.34, 0.5, 0.4, 2);    // back/belly
    blob(0, 0.2, 1.12, 0.33, 0.42, 0.34, 3);   // chest + ruff
    for (const u of [-0.17, 0.17]) { beam(u, 0.32, 0.95, u, 0.42, 0.06, 0.13); beam(u, 0.42, 0.03, u, 0.6, 0.03, 0.12); } // forelegs + paws
    for (const u of [-0.33, 0.33]) beam(u, -0.25, 0.04, u, 0.08, 0.04, 0.13);   // hind feet
    beam(0, 0.25, 1.35, 0, 0.42, 1.85, 0.3);   // neck, stretched up
    blob(0, 0.48, 1.98, 0.2, 0.19, 0.24, 4);    // head
    beam(0, 0.56, 2.02, 0, 0.8, 2.36, 0.15);   // snout, raised to howl
    for (const u of [-0.1, 0.1]) { const [ex, ez] = W(u, 0.4); sm.c = BRONZE; sm.cyl(ex, y + 2.1, ez, 0.07, 0.0, 0.22, 4, r, true); }
    beam(0, -0.88, 0.32, 0.3, -0.78, 0.07, 0.12); beam(0.3, -0.78, 0.07, 0.48, -0.38, 0.05, 0.1); // tail curled on the plinth
    if (G.wolf.plaque) { const [px, pz] = W(0, 1.21); sign(G.wolf.plaque, 1.4, 0.3, px, g + 0.6, pz, r, { bg: '#3a3630', fg: '#e8d8b0' }); }
  }
}
