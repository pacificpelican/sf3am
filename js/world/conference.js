// Southspan Conference Center: a black steel-and-glass hall raised on columns over two South of Market blocks, with a street
// running underneath and a cantilevered space-frame roof (after McCormick Place, Chicago). Data: world.json "conferenceCenter".
// Ground height is one value per (x, z), so the stair + terrace are a solid block beside the street; the hall itself stays open below.
import * as THREE from 'three';
import { MeshBuilder } from './util.js';
import { S_LIFT } from './ground.js';
import { SURF } from './collide.js';

const DECK = 1.4, COL_HALF = 0.85;

export function buildConference(cfg, terrain, { colliders, raster, plazas, pierRects, newB, districtAt }) {
  const C = cfg.conferenceCenter;
  if (!C) return null;
  const [x0, z0, x1, z1] = C.roof, [nx, nz] = C.bays, bx = (x1 - x0) / nx, bz = (z1 - z0) / nz;
  const hall = { x0: x0 + bx, z0: z0 + bz, x1: x1 - bx, z1: z1 - bz };
  let top = -Infinity;
  for (let x = hall.x0; x <= hall.x1; x += 6) for (let z = hall.z0; z <= hall.z1; z += 6) top = Math.max(top, terrain.heightAt(x, z));
  const soffit = top + C.clear, floor = soffit + DECK;
  const tag = { landmark: true, conference: true };

  for (const p of C.paved) {
    plazas.push({ x0: p[0], z0: p[1], x1: p[2], z1: p[3], col: C.paveColor ?? 0x8d9094, closed: true });
    raster.fillRect(p[0], p[1], p[2] - 0.01, p[3] - 0.01, SURF.plaza);
  }

  const columns = [];
  for (let i = 1; i < nx; i += 2) for (let j = 2; j < nz - 1; j += 2) {
    const x = x0 + i * bx, z = z0 + j * bz;
    if (x > C.street[0] && x < C.street[1]) continue;
    columns.push([x, z]);
    colliders.addOBB(x, z, COL_HALF, COL_HALF, 0, tag);
  }

  // stair (rises toward -x) + terrace; z spans and x edges sit on the 3 m raster so feet change level exactly at the edges
  const S = C.stairs, [sz0, sz1] = S.z, [tx0, tx1] = S.terrace, foot = S.foot, zc = (sz0 + sz1) / 2;
  const footY = terrain.heightAt(foot, zc) + S_LIFT;
  const deck = (a, b, o) => {
    pierRects.push({ x0: a, z0: sz0, x1: b, z1: sz1, venue: true, ...o });
    raster.fillRect(a, sz0, b - 0.01, sz1 - 0.01, SURF.pier);
  };
  deck(tx0, tx1, { y: floor });
  deck(tx1, foot, { y: floor, y1: footY, axis: 'x' });
  const midX = (tx0 + foot) / 2, half = (foot - tx0) / 2;
  colliders.addOBB(midX, sz0, half, 0.15, 0, tag);
  colliders.addOBB(midX, (sz1 + hall.z0) / 2 + 0.1, half, (hall.z0 - sz1) / 2 + 0.1, 0, tag);
  colliders.addOBB(tx0, (sz0 + hall.z0) / 2, 0.15, (hall.z0 - sz0) / 2, 0, tag);
  // bollards keep cars off the steps but leave room to walk
  const bollards = [sz0, zc, sz1].map(z => [foot + 1, z]);
  for (const [x, z] of bollards) colliders.addCircle(x, z, 0.2, tag);
  const pylon = C.pylon;
  if (pylon) colliders.addOBB(pylon[0], pylon[1], 0.4, 1.5, 0, tag);

  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const b = newB({ style: 'convention', x: cx, z: cz, w: x1 - x0, d: z1 - z0, rot: Math.PI, floors: 2, district: districtAt(cx, cz), seed: 0.5, colors: { body: 0x17191c, trim: 0x2b2e33, roof: 0x101214, accent: 0xf08a2c, awning: 0x17191c }, type: C.type, name: C.name });
  Object.assign(b, { key: C.key, signText: C.sign, interior: C.interior, enterable: true, raised: true, exitHeading: Math.PI / 2, y: floor, h: C.hallH + C.trussH });
  b.door = { x: S.doorX, z: sz1 - 1, rot: b.rot + Math.PI, y: floor };
  return { ...C, hall, bx, bz, soffit, floor, footY, columns, bollards, building: b };
}

/** Returns the building as its own group, so its shadow casters can be chosen separately from the other landmarks. */
export function drawConference(C, terrain, solidMat, signMesh) {
  if (!C) return null;
  const group = new THREE.Group(); group.name = 'conference';
  const sign = (...a) => group.add(signMesh(...a));
  // Only `cast` throws shadows. The roof's shadow already covers the hall and deck, and letting the
  // other building-sized layers cast too cost up to 4 ms a frame on integrated graphics with no visible difference.
  const cast = new MeshBuilder(false, 1024), sm = new MeshBuilder(false, 16384);
  const H = (x, z) => terrain.heightAt(x, z);
  const [x0, z0, x1, z1] = C.roof, { hall, bx, bz, soffit, floor } = C, [nx, nz] = C.bays;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = hall.x1 - hall.x0, hd = hall.z1 - hall.z0;
  const y0 = floor + C.hallH, y1 = y0 + C.trussH;
  const STEEL = 0x2b2e34, EDGE = 0x4b5058, PALE = 0xb9b6ab, CONC = 0x9fa1a4;
  const lit = new MeshBuilder(false, 2048), glass = new MeshBuilder(false, 64);
  cast.tile = sm.tile = lit.tile = glass.tile = 0; glass.c = 0xffffff;

  // ---- columns and the underside of the deck
  for (const [x, z] of C.columns) {
    const g = H(x, z) - 0.6;
    cast.c = CONC; cast.box(x, g, z, 1.7, 1.5, 1.7, 0, true, false);
    cast.c = STEEL; cast.box(x, g, z, 1.5, soffit - g, 0.5, 0, true, true); cast.box(x, g, z, 0.5, soffit - g, 1.5, 0, true, true);
    cast.box(x, soffit - 0.5, z, 3.2, 0.5, 3.2, 0, false, true);
  }
  sm.c = STEEL; sm.box(cx, soffit, cz, hw + 1.2, DECK, hd + 1.2, 0, false, false);
  sm.c = EDGE;
  for (let i = 1; i < nx; i++) sm.box(x0 + i * bx, soffit - 0.35, cz, 0.35, 0.35, hd, 0, false, true);
  for (let j = 1; j < nz; j++) sm.box(cx, soffit - 0.35, z0 + j * bz, hw, 0.35, 0.35, 0, false, true);
  lit.c = 0xf2ead6;
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < nz - 1; j++) lit.box(x0 + (i + 0.5) * bx, soffit - 0.08, z0 + (j + 0.5) * bz, 0.5, 0.06, bz * 0.6, 0, false, true);

  // ---- hall: dark glass, mullions, and a warm strip where the show floor glows through
  glass.box(cx, floor, cz, hw, C.hallH, hd, 0, true, true);
  sm.c = EDGE;
  const mull = (x, z) => sm.box(x, floor, z, 0.22, C.hallH, 0.22, 0, true, true);
  for (let x = hall.x0; x <= hall.x1 + 0.01; x += bx / 3) { mull(x, hall.z0); mull(x, hall.z1); }
  for (let z = hall.z0; z <= hall.z1 + 0.01; z += bz / 3) { mull(hall.x0, z); mull(hall.x1, z); }
  const band = (mb, y, h, out) => {
    for (const z of [hall.z0 - out, hall.z1 + out]) mb.box(cx, y, z, hw, h, 0.08, 0, false, false);
    for (const x of [hall.x0 - out, hall.x1 + out]) mb.box(x, y, cz, 0.08, h, hd, 0, false, false);
  };
  band(sm, floor + C.hallH * 0.55, 0.25, 0.1);
  lit.c = 0xe8a765; band(lit, floor + 0.35, 0.5, 0.03);

  // ---- roof: thick slab over an open space frame that cantilevers one bay past the walls. Pale translucent panels (a clerestory
  // behind the frame, ceiling panels on its bottom chord) silhouette the black diagonals; the end bays stay open to the sky.
  lit.c = PALE; lit.box(cx, y0, cz, hw - 1, C.trussH, hd - 1, 0, true, true);
  cast.c = STEEL; cast.box(cx, y1, cz, x1 - x0 + 0.6, 1.0, z1 - z0 + 0.6, 0, false, false);
  sm.c = EDGE; sm.box(cx, y1 + 1.0, cz, x1 - x0 + 1.4, 0.3, z1 - z0 + 1.4, 0, false, false);
  sm.c = STEEL;
  const truss = (ax, az, ex, ez, n) => {
    const P = t => [ax + (ex - ax) * t, az + (ez - az) * t], [mx, mz] = P(0.5);
    const alongX = Math.abs(ex - ax) > Math.abs(ez - az), len = Math.hypot(ex - ax, ez - az) + 0.5;
    sm.box(mx, y0 - 0.3, mz, alongX ? len : 0.5, 0.6, alongX ? 0.5 : len, 0, false, false);
    for (let i = 0; i < n; i++) {
      const [lx, lz] = P(i / n), [ux, uz] = P((i + 0.5) / n), [rx, rz] = P((i + 1) / n);
      sm.beam(lx, y0, lz, ux, y1, uz, 0.42); sm.beam(ux, y1, uz, rx, y0, rz, 0.42);
      sm.beam(lx, y0, lz, lx, y1, lz, 0.34); sm.beam(ux, y0, uz, ux, y1, uz, 0.28);
    }
    const [lx, lz] = P(1); sm.beam(lx, y0, lz, lx, y1, lz, 0.34);
  };
  for (const z of [z0, hall.z0, hall.z1, z1]) truss(x0, z, x1, z, nx);
  for (const x of [x0, hall.x0, hall.x1, x1]) truss(x, z0, x, z1, nz);
  for (let i = 2; i < nx - 1; i++) { const x = x0 + i * bx; truss(x, z0, x, hall.z0, 1); truss(x, hall.z1, x, z1, 1); }
  for (let j = 2; j < nz - 1; j++) { const z = z0 + j * bz; truss(x0, z, hall.x0, z, 1); truss(hall.x1, z, x1, z, 1); }
  for (let i = 1; i < nx - 1; i++) for (const z of [z0 + bz / 2, z1 - bz / 2]) lit.box(x0 + (i + 0.5) * bx, y0 - 0.26, z, bx - 1.2, 0.06, bz - 1.2, 0, false, false);

  // ---- stair, terrace and entrance
  const S = C.stairs, [sz0] = S.z, [tx0, tx1] = S.terrace, foot = S.foot, rise = floor - C.footY;
  const dz = hall.z0 - sz0, mz = (sz0 + hall.z0) / 2, n = Math.ceil(rise / 0.17), run = (foot - tx1) / n;
  const base = Math.min(H(tx0, mz), H(foot, mz)) - 1;
  sm.c = STEEL; sm.box((tx0 + tx1) / 2, base, mz, tx1 - tx0, floor - base, dz, 0, true, false);
  sm.c = 0x767c85; sm.box((tx0 + tx1) / 2, floor, mz, tx1 - tx0 - 0.2, 0.02, dz - 0.2, 0, true, false);
  for (let i = 0; i < n; i++) {
    const y = C.footY + rise * (i + 0.5) / n, x = foot - (i + 0.5) * run;
    sm.c = i % 2 ? 0x6b7078 : 0x767c85; sm.box(x, base, mz, run + 0.01, y - base, dz, 0, true, false);
    sm.c = 0xf08a2c; if (i % 4 === 0) sm.box(x + run / 2 - 0.03, y, mz, 0.06, 0.015, dz - 0.5, 0, true, false);
  }
  const Y = x => (x <= tx1 ? floor : floor - rise * (x - tx1) / (foot - tx1));
  sm.c = 0xc9ccd2;
  const rail = (ax, az, ex, ez) => {
    const k = Math.max(1, Math.ceil(Math.hypot(ex - ax, ez - az) / 2));
    for (let i = 0; i <= k; i++) {
      const x = ax + (ex - ax) * i / k, z = az + (ez - az) * i / k, y = Y(x);
      sm.box(x, y, z, 0.08, 1.05, 0.08, 0, true, false);
      if (i === k) break;
      const xn = ax + (ex - ax) * (i + 1) / k, zn = az + (ez - az) * (i + 1) / k;
      for (const h of [0.35, 0.7, 1.05]) sm.beam(x, y + h, z, xn, Y(xn) + h, zn, 0.07);
    }
  };
  rail(tx0, sz0, tx1, sz0); rail(tx1, sz0, foot, sz0); rail(tx1, hall.z0 - 0.35, foot, hall.z0 - 0.35); rail(tx0, sz0, tx0, hall.z0);
  for (const [x, z] of C.bollards) { const g = H(x, z) + S_LIFT; sm.c = STEEL; sm.cyl(x, g, z, 0.18, 0.18, 0.95, 8, 0, true); sm.c = 0xf08a2c; sm.cyl(x, g + 0.75, z, 0.19, 0.19, 0.1, 8, 0, true); }
  const face = hall.z0 - 0.16;
  lit.c = 0xffe0b0; for (const s of [-1, 1]) lit.box(S.doorX + s * 1.15, floor + 0.05, face, 2.1, 2.9, 0.06, 0, true, false);
  sm.c = 0xc9ccd2; for (const s of [-0.18, 0.18]) sm.box(S.doorX + s, floor + 0.9, face - 0.1, 0.07, 1.1, 0.07, 0, true, false);
  sm.c = STEEL; sm.box(S.doorX, floor + 3.0, face - 0.9, 6, 0.3, 2, 0, false, false);
  for (const s of [-1, 1]) sm.box(S.doorX + s * 2.35, floor, face, 0.25, 3, 0.25, 0, true, false);

  // ---- signs
  const style = { bg: '#121417', fg: '#f6efe2', neon: true }, mid = (C.street[0] + C.street[1]) / 2;
  sign(C.sign, 11, 1.1, S.doorX, floor + 4.3, face - 0.05, Math.PI, style);
  sign(C.sign, 15, 1.2, mid, soffit + DECK / 2, hall.z0 - 0.68, Math.PI, style);
  sign(C.sign, 15, 1.2, mid, soffit + DECK / 2, hall.z1 + 0.68, 0, style);
  for (const s of [-1, 1]) {
    const [x, z] = C.columns.filter(c => (c[0] - mid) * s > 0).reduce((a, c) => (Math.abs(c[0] - mid) + c[1] < Math.abs(a[0] - mid) + a[1] ? c : a));
    (C.show || []).forEach((line, i) => sign(line, 2.6, 0.75, x, H(x, z) + 4.4 - i * 0.78, z - 0.95, Math.PI, { bg: '#f08a2c', fg: '#17191c' }));
  }
  if (C.pylon) {
    const [x, z] = C.pylon, g = H(x, z);
    sm.c = STEEL; sm.box(x, g - 0.3, z, 0.6, 4.6, 2.8, 0, true, false);
    for (const s of [-1, 1]) {
      sign(C.sign, 2.6, 0.5, x + s * 0.32, g + 3.7, z, s * Math.PI / 2, { bg: '#121417', fg: '#ffd9a0' });
      sign(s > 0 ? '← STAIRS · LEVEL 2' : 'STAIRS · LEVEL 2 →', 2.6, 0.6, x + s * 0.32, g + 3.05, z, s * Math.PI / 2, { bg: '#f08a2c', fg: '#17191c' });
    }
  }

  const add = (mb, mat, name, shadow, receive = shadow) => { const m = new THREE.Mesh(mb.toGeometry(), mat); m.name = name; m.castShadow = shadow; m.receiveShadow = receive; group.add(m); };
  add(cast, solidMat, 'conference-casters', true); add(sm, solidMat, 'conference-steel', false, true);
  add(glass, new THREE.MeshStandardMaterial({ color: 0x1c2530, roughness: 0.18, metalness: 0.2 }), 'conference-glass', false, true);
  add(lit, new THREE.MeshBasicMaterial({ vertexColors: true }), 'conference-lights', false);
  return group;
}
