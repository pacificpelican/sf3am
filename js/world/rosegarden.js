// Golden Gate Park Rose Garden (just inside the park off Fulton at Cherry, across from Foghorn Bakery; finish of the Rose Garden Rush bike race):
// a clipped hedge square with rose-covered arbors at the four gaps, gravel cross walks, a sundial circle with benches,
// and quadrants of one-colour rose beds, plus a thick wood and a concrete sidewalk between the garden and Kennedy Dr.
// Data: world.json "roseGarden" (woods trees are planted in layout.js).
import { hash2, TAU } from './util.js';
import { smooth, segDist, drawRibbon } from './parkgate.js';

const TAG = { landmark: true, roseGarden: true };
const LIFT = 0.07;
const hex = c => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16));

export function buildRoseGarden(cfg, { colliders }) {
  const P = cfg.roseGarden;
  if (!P) return null;
  const [x0, z0, x1, z1] = P.rect, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const walk = P.walk || 3.2, hw = walk / 2, gap = walk / 2 + 0.6, r = P.center?.r || 5;
  const depth = P.bedDepth || 1.8, period = depth + (P.bedGap || 2.6), hedgeT = 0.8;
  const colors = (P.roses || ['#d8344f']).map(hex);

  // perimeter hedge runs, split at the walk gaps: [ax, az, bx, bz]
  const hedges = [];
  for (const z of [z0, z1]) hedges.push([x0, z, cx - gap, z], [cx + gap, z, x1, z]);
  for (const x of [x0, x1]) hedges.push([x, z0, x, cz - gap], [x, cz + gap, x, z1]);

  // rose beds: rows along x in each quadrant, shortened where they would crowd the sundial circle
  const beds = [], inset = hedgeT / 2 + 1.6, off = hw + 1.0;
  let n = 0;
  for (const [qx0, qx1, side] of [[x0 + inset, cx - off, -1], [cx + off, x1 - inset, 1]]) {
    for (const [qz0, qz1] of [[z0 + inset, cz - off], [cz + off, z1 - inset]]) {
      for (let z = qz0 + depth / 2; z + depth / 2 <= qz1 + 0.01; z += period) {
        let a = qx0, b = qx1;
        const clear = r + 3, dz = Math.abs(z - cz);
        if (dz < clear) { const lim = Math.sqrt(clear * clear - dz * dz); if (side < 0) b = Math.min(b, cx - lim); else a = Math.max(a, cx + lim); }
        if (b - a < 2.5) continue;
        beds.push({ x0: a, x1: b, z, c: colors[n++ % colors.length] });
      }
    }
  }

  const arbors = [[cx, z0, 0], [cx, z1, 0], [x0, cz, Math.PI / 2], [x1, cz, Math.PI / 2]];
  const centerBenches = [];
  for (let k = 0; k < 4; k++) { // on the diagonals, facing the sundial
    const a = TAU * (k + 0.5) / 4, d = r + 1.3;
    centerBenches.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d, Math.atan2(-Math.cos(a), -Math.sin(a))]);
  }
  const benches = [...centerBenches, ...(P.benches || [])];

  for (const [ax, az, bx, bz] of hedges) colliders.addOBB((ax + bx) / 2, (az + bz) / 2, hedgeT / 2, Math.hypot(bx - ax, bz - az) / 2, Math.atan2(bx - ax, bz - az), TAG);
  for (const b of beds) colliders.addOBB((b.x0 + b.x1) / 2, b.z, depth / 2 + 0.2, (b.x1 - b.x0) / 2 + 0.2, Math.PI / 2, TAG);
  for (const [x, z, rot] of arbors) {
    const s = Math.sin(rot), c = Math.cos(rot);
    for (const u of [-(hw + 0.35), hw + 0.35]) for (const v of [-0.6, 0.6]) colliders.addCircle(x + c * u + s * v, z - s * u + c * v, 0.15, TAG);
  }
  colliders.addCircle(cx, cz, 0.9, TAG); // sundial pedestal
  for (const [x, z, rot] of benches) colliders.addOBB(x, z, 0.9, 0.3, rot, TAG);
  for (const [x, z] of P.lamps || []) colliders.addCircle(x, z, 0.18, TAG);

  const pad = 3;
  // sidewalk from the south arbor down to Kennedy Dr, running along the east edge of the woods
  const W = P.woods || null;
  const path = W?.path ? { w: W.path.w || 2.6, pts: smooth(W.path.pts) } : null;
  for (const [x, z, rot] of W?.benches || []) colliders.addOBB(x, z, 0.9, 0.3, rot, TAG);
  for (const [x, z] of W?.lamps || []) colliders.addCircle(x, z, 0.18, TAG);
  const onPath = (x, z, m = 2.5) => !!path && path.pts.some((p, i) => i > 0 && segDist(x, z, path.pts[i - 1], p) < path.w / 2 + m);
  const near = (x, z, m = pad) => (x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m) || onPath(x, z);
  const inWoods = (x, z) => !!W && (W.rects || []).some(r => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  const walkPoints = [];
  for (let t = 0.12; t < 1; t += 0.19) walkPoints.push({ x: cx, z: z0 + (z1 - z0) * t }, { x: x0 + (x1 - x0) * t, z: cz });
  if (path) for (let i = 3; i < path.pts.length; i += 6) walkPoints.push({ x: path.pts[i][0], z: path.pts[i][1] });
  return { ...P, cx, cz, walk, r, depth, hedgeT, hedges, beds, arbors, benches, near, walkPoints, path, inWoods, woods: W };
}

export function drawRoseGarden(G, terrain, sm, dm, sign) {
  if (!G) return;
  const H = (x, z) => terrain.heightAt(x, z);
  const [x0, z0, x1, z1] = G.rect, { cx, cz, walk, r, depth, hedgeT } = G;
  const GRAVEL = hex(G.gravel ?? '#cbbf9f'), EDGE = 0xa89c80, SOIL = 0x5a4130, HEDGE = 0x2f5a2c, HEDGE_TOP = 0x4c7a3a;
  const LEAF = 0x2e5b2b, LEAF_TOP = 0x4f8a3c, WHITE = 0xf1eee6, STONE = 0xb3ab9c;
  const shade = (c, k) => { const m = v => Math.max(0, Math.min(255, Math.round(v * k))); return (m((c >> 16) & 255) << 16) | (m((c >> 8) & 255) << 8) | m(c & 255); };
  const quad = (ax, az, bx, bz, cx2, cz2, dx, dz, lift) => dm.flat(ax, H(ax, az) + lift, az, bx, H(bx, bz) + lift, bz, cx2, H(cx2, cz2) + lift, cz2, dx, H(dx, dz) + lift, dz);

  // gravel cross walks in ~2 m panels so they follow the ground, with a stone edging strip
  if (G.path) drawRibbon(G.path, H, dm, hex(G.woods.path.concrete ?? '#b4aea3'));
  const hw = walk / 2;
  const strip = (alongZ, a, b, fixed) => {
    const n = Math.max(1, Math.ceil((b - a) / 2));
    for (let i = 0; i < n; i++) {
      const s0 = a + (b - a) * i / n, s1 = a + (b - a) * (i + 1) / n;
      dm.c = shade(GRAVEL, 0.95 + hash2(i, alongZ ? 1 : 2, 81) * 0.08);
      if (alongZ) quad(fixed - hw, s0, fixed + hw, s0, fixed + hw, s1, fixed - hw, s1, LIFT);
      else quad(s0, fixed + hw, s0, fixed - hw, s1, fixed - hw, s1, fixed + hw, LIFT);
      dm.c = EDGE;
      for (const e of [-hw, hw]) {
        const e0 = e - 0.12, e1 = e + 0.12;
        if (alongZ) quad(fixed + e0, s0, fixed + e1, s0, fixed + e1, s1, fixed + e0, s1, LIFT + 0.01);
        else quad(s0, fixed + e1, s0, fixed + e0, s1, fixed + e0, s1, fixed + e1, LIFT + 0.01);
      }
    }
  };
  strip(true, z0 - 2.5, z1 + 0.5, cx);
  strip(false, x0 - 0.5, x1 + 0.5, cz);
  const N = 28; // sundial circle
  for (let k = 0; k < N; k++) {
    const a0 = k / N * TAU, a1 = (k + 1) / N * TAU;
    dm.c = shade(GRAVEL, 0.93 + hash2(k, 3, 82) * 0.08);
    quad(cx, cz, cx + Math.cos(a0) * r, cz + Math.sin(a0) * r, cx + Math.cos(a1) * r, cz + Math.sin(a1) * r, cx, cz, LIFT + 0.02);
  }

  // clipped perimeter hedge
  for (const [ax, az, bx, bz] of G.hedges) {
    const len = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 3));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, g = H(x, z);
      sm.c = shade(HEDGE, 0.95 + hash2(i, ax | 0, 83) * 0.12); sm.box(x, g - 0.1, z, hedgeT, 1.15, len / n + 0.03, rot, true, false);
      sm.c = HEDGE_TOP; sm.box(x, g + 1.05, z, hedgeT - 0.1, 0.06, len / n - 0.05, rot, true, false);
    }
  }

  // rose beds: dark soil, a row of bushes, blooms in the bed's colour
  for (const b of G.beds) {
    dm.c = SOIL; quad(b.x0, b.z - depth / 2, b.x0, b.z + depth / 2, b.x1, b.z + depth / 2, b.x1, b.z - depth / 2, LIFT + 0.015);
    const n = Math.max(2, Math.round((b.x1 - b.x0) / 1.3));
    for (let i = 0; i < n; i++) {
      const x = b.x0 + 0.55 + (b.x1 - b.x0 - 1.1) * (i / (n - 1)), seed = (x * 7 | 0) + (b.z | 0);
      const z = b.z + (hash2(i, b.z | 0, 84) - 0.5) * 0.4, g = H(x, z), hgt = 0.42 + hash2(i, b.z | 0, 85) * 0.14;
      sm.blob(x, g + hgt, z, 0.55, hgt, 0.5, hash2(i, 1, 86) * 3, LEAF, LEAF_TOP, 0.25, seed);
      for (let k = 0; k < 4; k++) {
        const a = hash2(i, k, 87) * TAU, d = 0.12 + hash2(i, k, 88) * 0.3;
        sm.blob(x + Math.cos(a) * d, g + hgt * 1.8 - d * 0.35, z + Math.sin(a) * d, 0.22, 0.16, 0.22, a, shade(b.c, 0.78), b.c, 0.2, seed + k);
      }
    }
  }

  // white arbors over each hedge gap, climbing roses on the posts and across the top
  const climb = hex(G.arborRose ?? '#e4566f');
  for (const [x, z, rot] of G.arbors) {
    const s = Math.sin(rot), c = Math.cos(rot), g = H(x, z);
    const W = (u, v) => [x + c * u + s * v, z - s * u + c * v], pu = hw + 0.35, top = 2.7;
    sm.c = WHITE;
    for (const u of [-pu, pu]) for (const v of [-0.6, 0.6]) { const [px, pz] = W(u, v); sm.box(px, g, pz, 0.16, top, 0.16, rot, true, false); }
    for (const v of [-0.6, 0.6]) { const [a, b2] = [W(-pu - 0.3, v), W(pu + 0.3, v)]; sm.beam(a[0], g + top + 0.08, a[1], b2[0], g + top + 0.08, b2[1], 0.12); }
    for (let k = -3; k <= 3; k++) { const [a, b2] = [W(k * 0.6, -0.85), W(k * 0.6, 0.85)]; sm.beam(a[0], g + top + 0.22, a[1], b2[0], g + top + 0.22, b2[1], 0.07); }
    for (const u of [-pu, pu]) for (let k = 0; k < 4; k++) {
      const [px, pz] = W(u + (hash2(k, x | 0, 89) - 0.5) * 0.3, (k % 2 ? 0.6 : -0.6));
      sm.blob(px, g + 0.5 + k * 0.6, pz, 0.32, 0.28, 0.26, k, LEAF, LEAF_TOP, 0.3, k + (x | 0));
      sm.blob(px, g + 0.68 + k * 0.6, pz, 0.18, 0.13, 0.18, k, shade(climb, 0.8), climb, 0.2, k + 9);
    }
    for (let k = -2; k <= 2; k++) {
      const [px, pz] = W(k * 0.75, (hash2(k, z | 0, 90) - 0.5) * 0.6);
      sm.blob(px, g + top + 0.4, pz, 0.45, 0.22, 0.5, k, LEAF, LEAF_TOP, 0.3, k + 20);
      sm.blob(px, g + top + 0.58, pz, 0.2, 0.13, 0.2, k, shade(climb, 0.8), climb, 0.2, k + 30);
    }
  }

  // sundial on a stone pedestal at the crossing
  { const g = H(cx, cz) + LIFT;
    sm.c = STONE; sm.cyl(cx, g, cz, 0.75, 0.75, 0.2, 10, 0, true); sm.cyl(cx, g + 0.2, cz, 0.32, 0.26, 0.85, 8, 0, true);
    sm.c = shade(STONE, 1.1); sm.cyl(cx, g + 1.05, cz, 0.55, 0.55, 0.08, 12, 0, true);
    sm.c = 0x8a6a3c; sm.box(cx, g + 1.13, cz + 0.05, 0.04, 0.3, 0.42, 0, true, false); }

  for (const [x, z, rot] of [...G.benches, ...(G.woods?.benches || [])]) { // slatted benches on cast-iron legs
    const g = H(x, z) + LIFT, s = Math.sin(rot), c = Math.cos(rot);
    sm.c = 0x5b6b3e; sm.box(x, g + 0.42, z, 1.8, 0.08, 0.5, rot, true, false); sm.box(x - s * 0.25, g + 0.55, z - c * 0.25, 1.8, 0.4, 0.07, rot, true, false);
    sm.c = 0x26262b; for (const o of [-0.8, 0.8]) sm.box(x + c * o, g, z - s * o, 0.08, 0.44, 0.48, rot, true, false);
  }
  for (const [x, z] of [...(G.lamps || []), ...(G.woods?.lamps || [])]) { // acorn-globe park lamps, matching the park entrance
    const g = H(x, z);
    sm.c = 0x23302a; sm.cyl(x, g, z, 0.16, 0.1, 0.5, 8, 0, true); sm.cyl(x, g + 0.5, z, 0.07, 0.06, 3.3, 6, 0, true);
    sm.c = 0xf4efe0; sm.cyl(x, g + 3.8, z, 0.24, 0.3, 0.42, 8, 0, false); sm.cyl(x, g + 4.22, z, 0.3, 0.08, 0.2, 8, 0, true);
  }
  if (G.sign) { // name board on two low posts
    const [x, z] = G.sign.at, rot = G.sign.rot || 0, s = Math.sin(rot), c = Math.cos(rot), g = H(x, z);
    sm.c = 0x4a3a2a; for (const o of [-1.4, 1.4]) sm.box(x + c * o, g, z - s * o, 0.12, 1.25, 0.12, rot, true, false);
    sign(G.sign.text || 'ROSE GARDEN', 3.2, 0.55, x, g + 0.95, z, rot, { bg: '#2f4a2c', fg: '#f6e7d8' });
  }
}
