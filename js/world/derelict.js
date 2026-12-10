// Derelict 2000s stretch of lower Market (the Baker Hillside dead end): rubble lot, old garage, used-car lot,
// shuttered storefronts, curbside fruit/T-shirt stalls and a jagged tall back fence. Data: world.json "derelictMarket".
import { hash2 } from './util.js';
import { SURF } from './collide.js';

const TAG = { landmark: true, derelict: true };

export function buildDerelict(cfg, { colliders, raster, plazas, placeFree }) {
  const D = cfg.derelictMarket;
  if (!D) return null;
  for (const [x0, z0, x1, z1, col] of D.lots || []) {
    plazas.push({ x0, z0, x1, z1, col, closed: true });
    raster.fillRect(x0, z0, x1, z1, SURF.plaza);
  }
  const buildings = [];
  for (const s of D.buildings || []) {
    const b = placeFree(s.style, s.at[0], s.at[1], s.w, s.d, s.rot ?? Math.PI, { ...s, force: true });
    b.derelict = true; buildings.push(b);
  }
  for (const [x, z, r] of D.rocks || []) colliders.addCircle(x, z, r * 0.85, TAG);
  for (const s of D.stalls || []) colliders.addOBB(s.at[0], s.at[1], 1.7, 1.25, s.rot || 0, TAG);
  for (const s of D.signs || []) for (const u of [-1, 1]) colliders.addCircle(s.at[0] + Math.cos(s.rot || 0) * u * s.w * 0.4, s.at[1] - Math.sin(s.rot || 0) * u * s.w * 0.4, 0.15, TAG);
  for (const line of D.bunting || []) for (const [x, z] of line) colliders.addCircle(x, z, 0.15, TAG);
  const fence = [];
  const [hMin, hMax] = D.height || [3.6, 5.6];
  for (let i = 1; i < (D.fence || []).length; i++) {
    const [x0, z0] = D.fence[i - 1], [x1, z1] = D.fence[i], len = Math.hypot(x1 - x0, z1 - z0);
    const h = hMin + (hMax - hMin) * hash2(x0 | 0, z0 | 0, 61), kind = Math.floor(hash2(x1 | 0, z1 | 0, 62) * 3);
    fence.push({ x0, z0, x1, z1, height: h, kind });
    colliders.addOBB((x0 + x1) / 2, (z0 + z1) / 2, 0.3, len / 2 + 0.3, Math.atan2(x1 - x0, z1 - z0), TAG);
  }
  return { ...D, buildings, fence, cars: D.cars || [] };
}

const FRUIT = [0xf08a24, 0xd8302a, 0xf2d035, 0x7fb03a, 0x8e3a6a];
const TEES = [0xf2efe6, 0x1f1d24, 0xc23a2a, 0x2f5fa8, 0x3f8a4a, 0xe7b62f, 0x7a4fa0];
const FENCE = [[0x8d8a83, 0x9b5a34], [0xc2a06a, 0xa88a58], [0x5d625f, 0x5d625f]]; // corrugated, plywood, chain-link

export function drawDerelict(D, terrain, sm, sign) {
  if (!D) return;
  const H = (x, z) => terrain.heightAt(x, z);
  // rubble piles: a big mound plus a couple of spilled chunks
  for (const [x, z, r] of D.rocks || []) {
    const y = H(x, z), s = x * 7 + z | 0;
    sm.blob(x, y + r * 0.2, z, r, r * 0.55, r * 0.85, hash2(s, 1, 63) * 3, 0x6d655a, 0xa39a88, 0.32, s);
    for (let k = 0; k < 3; k++) {
      const a = hash2(s, k, 64) * Math.PI * 2, d = r * (0.9 + hash2(s, k, 65) * 0.4), cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
      sm.blob(cx, H(cx, cz) + 0.2, cz, 0.6 + k * 0.2, 0.45, 0.55, a, 0x5f5a52, 0x8f877a, 0.35, s + k);
    }
  }
  // stalls: four posts, striped canopy, a table of fruit crates or a rail of hanging shirts
  for (const st of D.stalls || []) {
    const [x, z] = st.at, rot = st.rot || 0, y = H(x, z), fruit = st.kind === 'fruit';
    const fx = Math.sin(rot), fz = Math.cos(rot), lx = Math.cos(rot), lz = -Math.sin(rot);
    const at = (u, v) => [x + lx * u + fx * v, z + lz * u + fz * v];
    sm.c = 0x6b6f72;
    for (const [u, v] of [[-1.6, -1.1], [1.6, -1.1], [-1.6, 1.1], [1.6, 1.1]]) { const [px, pz] = at(u, v); sm.box(px, H(px, pz) - 0.4, pz, 0.09, y - H(px, pz) + 2.9, 0.09, rot, true, false); }
    for (let k = 0; k < 4; k++) { const [px, pz] = at(-1.2 + k * 0.8, 0); sm.c = k % 2 ? 0xf3efe2 : (fruit ? 0x3f8a4a : 0xc23a2a); sm.box(px, y + 2.5, pz, 0.8, 0.07, 2.6, rot, false, false); }
    const [tx, tz] = at(0, 0.45);
    sm.c = 0x8a6a48; sm.box(tx, y - 0.5, tz, 3.1, 1.35, 1.1, rot, true, false);
    if (fruit) {
      for (let k = 0; k < 3; k++) {
        const [cx, cz] = at(-1 + k, 0.45);
        sm.c = 0xa8875a; sm.box(cx, y + 0.85, cz, 0.9, 0.22, 0.9, rot, true, false);
        const c = FRUIT[Math.floor(hash2(cx * 10 | 0, cz * 10 | 0, 66) * FRUIT.length)];
        sm.blob(cx, y + 1.08, cz, 0.38, 0.16, 0.38, 0, c, c, 0.25, k);
      }
      for (let k = 0; k < 2; k++) { const [cx, cz] = at(-0.6 + k * 1.2, -0.6); sm.c = 0xa8875a; sm.box(cx, H(cx, cz), cz, 0.8, 0.5, 0.8, rot + 0.2 * k, true, false); }
    } else {
      const [ax, az] = at(-1.6, -1), [bx, bz] = at(1.6, -1);
      sm.c = 0x45494d; sm.beam(ax, y + 2.2, az, bx, y + 2.2, bz, 0.05);
      for (let k = 0; k < 5; k++) {
        const [sx, sz] = at(-1.2 + k * 0.6, -1);
        sm.c = TEES[(k + Math.floor(hash2(x | 0, z | 0, 67) * TEES.length)) % TEES.length]; sm.box(sx, y + 1.35, sz, 0.5, 0.75, 0.05, rot, false, false);
      }
      for (let k = 0; k < 3; k++) { const [cx, cz] = at(-0.9 + k * 0.9, 0.45); sm.c = TEES[(k * 3) % TEES.length]; sm.box(cx, y + 0.85, cz, 0.6, 0.18, 0.5, rot, true, false); }
    }
    const [sx, sz] = at(0, 1.32);
    sign(fruit ? 'FRESH FRUIT' : 'T-SHIRTS 3/$10', 2.6, 0.5, sx, y + 2.85, sz, rot, fruit ? { bg: '#2f6a3a', fg: '#fff4d0' } : { bg: '#f1efe6', fg: '#c23a2a' });
  }
  // signs on a pair of rusty posts
  for (const s of D.signs || []) {
    const [x, z] = s.at, rot = s.rot || 0, y = H(x, z), lx = Math.cos(rot), lz = -Math.sin(rot);
    sm.c = 0x6e5b4a;
    for (const u of [-1, 1]) { const px = x + lx * u * s.w * 0.4, pz = z + lz * u * s.w * 0.4; sm.box(px, H(px, pz) - 0.3, pz, 0.12, s.y + s.h / 2 + 0.3, 0.12, rot, true, false); }
    sign(s.text, s.w, s.h, x, y + s.y, z, rot, { bg: s.bg, fg: s.fg });
  }
  // used-car-lot pennant strings
  for (const line of D.bunting || []) {
    const top = line.map(([x, z]) => [x, H(x, z) + 4.2, z]);
    sm.c = 0x8b8f93;
    for (const [x, , z] of top) sm.box(x, H(x, z) - 0.3, z, 0.12, 4.5, 0.12, 0, true, false);
    for (let i = 1; i < top.length; i++) {
      const a = top[i - 1], b = top[i], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.8));
      sm.c = 0x2a2a2a; sm.beam(a[0], a[1], a[2], b[0], b[1], b[2], 0.02);
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 0.7) / n, sag = (t) => -Math.sin(t * Math.PI) * 0.5;
        const p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0 + sag(t0), a[2] + (b[2] - a[2]) * t0];
        const p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1 + sag(t1), a[2] + (b[2] - a[2]) * t1];
        const pm = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.45, (p0[2] + p1[2]) / 2];
        sm.c = [0xd8302a, 0xf2d035, 0x2f5fa8, 0xf3efe2][(i + k) % 4];
        sm.tri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], pm[0], pm[1], pm[2]); sm.tri(p1[0], p1[1], p1[2], p0[0], p0[1], p0[2], pm[0], pm[1], pm[2]);
      }
    }
  }
  // garage forecourt clutter: stacked tyres and oil drums
  const g = (D.buildings || []).find(b => b.style === 'garage');
  if (g) {
    const gx = g.x + g.d / 2 + 2, gz = g.z - g.w / 2 + 1.5;
    for (let k = 0; k < 3; k++) { const z = gz + k * 1.3, h = 2 + (k % 2); for (let j = 0; j < h; j++) { sm.c = 0x1d1d1f; sm.cyl(gx, H(gx, z) + j * 0.28, z, 0.42, 0.42, 0.26, 10, 0, true); } }
    for (let k = 0; k < 2; k++) { const z = g.z + g.w / 2 - 1.5 - k * 0.8; sm.c = k ? 0x2f5fa8 : 0x9b5a34; sm.cyl(gx - 0.5, H(gx - 0.5, z), z, 0.3, 0.3, 0.9, 10, 0, true); }
  }
  // tall jagged back fence: corrugated sheet, plywood or chain-link per segment, ragged panel tops, barbed wire
  for (const f of D.fence || []) {
    const len = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), n = Math.ceil(len / 2.4), rot = Math.atan2(f.x1 - f.x0, f.z1 - f.z0);
    const dx = (f.x1 - f.x0) / n, dz = (f.z1 - f.z0) / n, [c0, c1] = FENCE[f.kind];
    for (let i = 0; i <= n; i++) {
      const px = f.x0 + dx * i, pz = f.z0 + dz * i, py = H(px, pz);
      sm.c = 0x55585a; sm.box(px, py - 0.5, pz, 0.14, f.height + 1.1, 0.14, rot, true, false);
      if (i === n) break;
      const x = px + dx / 2, z = pz + dz / 2, y = H(x, z), top = f.height - hash2(x * 3 | 0, z * 3 | 0, 68) * 0.7;
      if (f.kind === 2) {
        sm.c = c0;
        for (let k = 0; k <= 8; k++) { const t = 0.15 + k * top / 8.5; sm.beam(px, H(px, pz) + t, pz, px + dx, H(px + dx, pz + dz) + t, pz + dz, 0.025); }
        for (let k = 1; k < 5; k++) { const qx = px + dx * k / 5, qz = pz + dz * k / 5, qy = H(qx, qz); sm.beam(qx, qy, qz, qx, qy + top, qz, 0.025); }
      } else {
        sm.c = (i + (f.kind ? 0 : Math.floor(hash2(i, x | 0, 69) * 2))) % 2 ? c1 : c0;
        sm.box(x, y - 0.6, z, 0.08, top + 0.6, Math.hypot(dx, dz) + 0.05, rot + (hash2(i, z | 0, 70) - 0.5) * 0.06, true, false);
      }
      sm.c = 0x3b3d3e;
      for (const h of [0.25, 0.5]) sm.beam(px, H(px, pz) + f.height + h, pz, px + dx, H(px + dx, pz + dz) + f.height + h, pz + dz, 0.02);
    }
  }
}
