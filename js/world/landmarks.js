// Landmarks: Golden Gate Bridge, radio tower, peace pagoda + torii, windmills, polo field + grandstand, buffalo paddock,
// piers + marina boats, parade-ground flagpole, streetcar track/wires/stops, dog-park fence.
import * as THREE from 'three';
import { MeshBuilder, shadeHex, hash2, TAU } from './util.js';
import { R_LIFT, S_LIFT } from './ground.js';
import { makeSignTexture } from './textures.js';
import { SURF } from './collide.js';

const ORANGE = 0xe8602c;
const dq = (mb, a, b, c, d) => { mb.quad(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]); mb.quad(d[0], d[1], d[2], c[0], c[1], c[2], b[0], b[1], b[2], a[0], a[1], a[2]); };

export function buildLandmarks(ctx) {
  const { cfg, terrain, L, makeMat } = ctx;
  const R = L.raster, col = L.colliders, roads = L.roads;
  const sm = new MeshBuilder(false, 4096), fm = new MeshBuilder(false, 4096), dm = new MeshBuilder(false, 1024);
  sm.tile = fm.tile = dm.tile = 0;
  const lines = [];
  const lm = {};
  const group = new THREE.Group(); group.name = 'landmarks';
  const anim = { windmills: [], beacons: [], flags: [] };
  const signMeshes = [];
  const H = (x, z) => terrain.heightAt(x, z);
  const addOBB = (x, z, hw, hd, rot, tag) => col.addOBB(x, z, hw, hd, rot, tag || { landmark: true });
  const signMesh = (text, w, h, x, y, z, rotY, style = {}) => {
    const tex = makeSignTexture(text, { width: 512, height: Math.round(512 * h / w), bg: style.bg || '#f3e1c4', fg: style.fg || '#3a2f55', neon: style.neon });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
    m.position.set(x, y, z); m.rotation.y = rotY; signMeshes.push(m); group.add(m); return m;
  };

  // ================================================================ Golden Gate Bridge
  {
    const bx = -1500, y = 25.35, zS = -1215, zE = -3480, zT1 = -1700, zT2 = -2900, hwid = 14;
    lm.golden_gate_bridge = { x: bx, z: -1280, towerZ: [zT1, zT2], deckY: y };
    const zc = (zS + zE) / 2, zl = Math.abs(zE - zS);
    fm.c = 0x3a3943; fm.box(bx, y - 0.4, zc, hwid * 2, 0.4, zl, 0, true, false);
    fm.c = ORANGE; fm.box(bx, y - 3.2, zc, hwid * 2 - 2, 2.8, zl, 0, true, true);
    fm.c = shadeHex(ORANGE, 0.85); fm.box(bx - hwid + 0.2, y - 0.4, zc, 0.8, 1.4, zl, 0, true, false); fm.box(bx + hwid - 0.2, y - 0.4, zc, 0.8, 1.4, zl, 0, true, false);
    fm.c = 0xf2b632; for (let z = zS - 5; z > zE; z -= 14) fm.box(bx, y, z - 3, 0.25, 0.04, 5, 0, true, false);
    fm.c = ORANGE; fm.beam(bx - hwid + 0.3, y + 1.2, zS, bx - hwid + 0.3, y + 1.2, zE, 0.3); fm.beam(bx + hwid - 0.3, y + 1.2, zS, bx + hwid - 0.3, y + 1.2, zE, 0.3);
    for (let z = zS - 15; z > zT1 + 60; z -= 60) { fm.c = shadeHex(ORANGE, 0.8); fm.box(bx - 9, -6, z, 2.4, y - 3.5 + 6, 2.4, 0, true, false); fm.box(bx + 9, -6, z, 2.4, y - 3.5 + 6, 2.4, 0, true, false); }
    const topY = 150;
    for (const tz of [zT1, zT2]) {
      for (const sx of [-1, 1]) {
        const x = bx + sx * 16;
        for (let k = 0; k < 6; k++) { const y0 = -6 + (topY + 6) * k / 6, y1 = -6 + (topY + 6) * (k + 1) / 6, w0 = 5.4 - 2.2 * (k / 6), w1 = 5.4 - 2.2 * ((k + 1) / 6); fm.c = k % 2 ? shadeHex(ORANGE, 0.92) : ORANGE; fm.box(x, y0, tz, w0, y1 - y0, (w0 + w1) / 2 * 0.95, 0, true, false); }
        fm.c = ORANGE; fm.box(x, topY - 1, tz, 3.4, 4, 3.4, 0, true, false);
      }
      for (const by of [38, 70, 100, 125, 146]) { fm.c = shadeHex(ORANGE, 0.95); fm.box(bx, by, tz, 32, by > 140 ? 4 : 3.2, 2.6, 0, true, false); }
      for (const [a, b2] of [[38, 70], [70, 100], [100, 125]]) { fm.c = ORANGE; fm.beam(bx - 16, a, tz, bx + 16, b2, tz, 1.1); fm.beam(bx + 16, a, tz, bx - 16, b2, tz, 1.1); }
      col.addCircle(bx - 16, tz, 4, { landmark: true }); col.addCircle(bx + 16, tz, 4, { landmark: true });
    }
    const cableY = (z) => {
      if (z <= zT1 && z >= zT2) { const u = (z - (zT1 + zT2) / 2) / ((zT1 - zT2) / 2); return 34 + (topY - 3 - 34) * u * u; }
      if (z > zT1) { const u = Math.min(1, (z - zT1) / (zS - zT1 - 80)); return Math.max(40, topY - 3 - (topY - 43) * u * 0.9 - Math.sin(u * Math.PI) * 6); }
      const u = Math.min(1, (zT2 - z) / (zT2 - zE + 60)); return Math.max(40, topY - 3 - (topY - 43) * u * 0.9 - Math.sin(u * Math.PI) * 6);
    };
    for (const sx of [-1, 1]) {
      const x = bx + sx * 15.5;
      fm.c = shadeHex(ORANGE, 0.9);
      let pz = zS - 70, py = cableY(pz);
      for (let z = pz - 22; z > zE + 20; z -= 22) { const zz = Math.max(z, zE + 20), yy = cableY(zz); fm.beam(x, py, pz, x, yy, zz, 0.85); pz = zz; py = yy; }
      fm.c = 0xd9531f;
      for (let z = zT1 - 24; z > zT2 + 10; z -= 24) fm.beam(x, cableY(z), z, x, y + 1, z, 0.22);
      for (let z = zS - 90; z > zT1 + 10; z -= 26) fm.beam(x, cableY(z), z, x, y + 1, z, 0.2);
    }
    const gz = -1298;
    sm.c = ORANGE; sm.box(bx - 13, y, gz, 0.9, 5.2, 0.9, 0, true, false); sm.box(bx + 13, y, gz, 0.9, 5.2, 0.9, 0, true, false);
    for (let i = 0; i < 8; i++) { sm.c = i % 2 ? 0xf4ecd8 : ORANGE; sm.box(bx - 12.5 + i * 3.2, y + 1.0, gz, 3.2, 0.7, 0.35, 0, true, false); sm.box(bx - 12.5 + i * 3.2, y + 2.2, gz, 3.2, 0.7, 0.35, 0, true, false); }
    signMesh('BRIDGE CLOSED', 12, 1.7, bx, y + 5.3, gz + 0.5, 0, { bg: '#e8602c', fg: '#fff6e4' });
    addOBB(bx, gz - 0.2, 14.5, 0.8, 0, { landmark: true, gate: true });
    addOBB(bx - hwid + 0.3, (zS + gz) / 2 - 10, 0.5, 52, 0, { landmark: true, rail: true }); addOBB(bx + hwid - 0.3, (zS + gz) / 2 - 10, 0.5, 52, 0, { landmark: true, rail: true });
    L.bridge.zTo = gz + 1;
    R.fillRect(L.bridge.x0, L.bridge.zTo, L.bridge.x1, L.bridge.zFrom, SURF.bridge);
  }

  // ================================================================ radio tower
  {
    const tx = -250, tz = 1000, gy = H(tx, tz) - 1, Ht = 120;
    lm.twin_peaks_tower = { x: tx, z: tz, h: Ht, topY: gy + Ht };
    const rad = (yy) => 9 - 6.8 * (yy / Ht);
    const legs = (yy) => [0, 1, 2].map(i => { const a = Math.PI / 2 + i * TAU / 3, r = rad(yy); return [tx + Math.cos(a) * r, gy + yy, tz + Math.sin(a) * r]; });
    const lv = 12;
    for (let k = 0; k < lv; k++) {
      const y0 = Ht * k / lv, y1 = Ht * (k + 1) / lv, a = legs(y0), b = legs(y1), band = (k >> 1) % 2 === 0;
      for (let i = 0; i < 3; i++) {
        fm.c = band ? ORANGE : 0xf4f0e8; fm.beam(a[i][0], a[i][1], a[i][2], b[i][0], b[i][1], b[i][2], 1.0);
        const j = (i + 1) % 3;
        fm.c = band ? 0xf4f0e8 : ORANGE;
        fm.beam(b[i][0], b[i][1], b[i][2], b[j][0], b[j][1], b[j][2], 0.45);
        fm.beam(a[i][0], a[i][1], a[i][2], b[j][0], b[j][1], b[j][2], 0.35);
      }
    }
    for (const [yy, w] of [[88, 9], [100, 7]]) {
      fm.c = 0xd9d5cc; for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * TAU / 3 + TAU / 6, r = rad(yy) + 2.2; fm.box(tx + Math.cos(a) * r, gy + yy, tz + Math.sin(a) * r, w * 0.5, 3.2, 1.2, -a, true, false); }
    }
    fm.c = ORANGE; fm.beam(tx, gy + Ht, tz, tx, gy + Ht + 22, tz, 0.5);
    fm.c = 0xf4f0e8; fm.box(tx, gy + Ht - 3, tz, 3.2, 2.2, 3.2, 0, true, false);
    col.addCircle(tx, tz, 8, { landmark: true });
    const bm = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a, toneMapped: false, fog: false }));
    bm.position.set(tx, gy + Ht + 22.5, tz); group.add(bm); anim.beacons.push(bm);
    sm.c = 0x6a6a72; for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; sm.box(tx + Math.cos(a) * 15, H(tx, tz) + 0.0, tz + Math.sin(a) * 15, 0.12, 1.8, 0.12, 0, true, false); }
  }

  // ================================================================ Japantown peace pagoda
  {
    const jb = L.jBlock, cx = jb.cx, cz = jb.cz, gy = H(cx, cz) + S_LIFT;
    lm.japan_tower = { x: cx, z: cz, h: 42 };
    sm.c = 0xd4ccc0; sm.box(cx, gy, cz, 22, 1.1, 22, 0, true, false); sm.c = 0xe8e0d4; sm.box(cx, gy + 1.1, cz, 19, 0.4, 19, 0, true, false);
    let y = gy + 1.5, wdt = 10.2;
    for (let i = 0; i < 5; i++) {
      const hgt = 3.4;
      sm.c = i % 2 ? 0xf1ebe0 : 0xece3d0; sm.box(cx, y, cz, wdt, hgt, wdt, 0, true, true);
      sm.c = 0xe0502a; for (const sx of [-1, 1]) for (const sz of [-1, 1]) sm.box(cx + sx * (wdt / 2 - 0.2), y, cz + sz * (wdt / 2 - 0.2), 0.4, hgt, 0.4, 0, true, false);
      sm.c = 0x3a2a24; sm.box(cx, y + 0.9, cz + wdt / 2 + 0.01, wdt * 0.45, 1.6, 0.08, 0, true, false);
      sm.c = 0x2f4f5a; sm.hip(cx, y + hgt, cz, wdt + 3.4, wdt + 3.4, 1.6, 0, 0.1, 0);
      sm.c = 0xe0502a; sm.box(cx, y + hgt - 0.3, cz, wdt + 3.2, 0.3, wdt + 3.2, 0, true, false);
      y += hgt + 1.1; wdt -= 1.25;
    }
    sm.c = 0xd9a441; sm.cyl(cx, y - 0.4, cz, 0.5, 0.4, 7, 8, 0, true);
    for (let k = 0; k < 6; k++) sm.cyl(cx, y + 0.8 + k * 0.9, cz, 1.15 - k * 0.12, 0.2, 0.25, 8, 0, true);
    addOBB(cx, cz, 11, 11, 0, { landmark: true });
    for (const gz2 of [jb.z0 + 4, jb.z1 - 4]) {
      const g0 = H(cx, gz2) + S_LIFT;
      sm.c = 0xe0502a;
      for (const sx of [-1, 1]) { sm.cyl(cx + sx * 3.6, g0, gz2, 0.5, 0.42, 7.2, 8, 0, true); col.addCircle(cx + sx * 3.6, gz2, 0.6, { landmark: true }); }
      sm.box(cx, g0 + 6.2, gz2, 10.6, 0.7, 0.9, 0, true, false); sm.c = 0x2a2a30; sm.box(cx, g0 + 6.9, gz2, 11.6, 0.35, 1.2, 0, true, false);
      sm.c = 0xe0502a; sm.box(cx, g0 + 5.0, gz2, 8, 0.4, 0.5, 0, true, false);
    }
    for (const [dx, dz] of [[-16, -16], [16, -16], [-16, 16], [16, 16], [-6, 15], [6, 15], [-6, -15], [6, -15]]) {
      const x = cx + dx, z = cz + dz, y0 = H(x, z) + S_LIFT; sm.c = 0xb8b0a4; sm.cyl(x, y0, z, 0.35, 0.25, 1.1, 6, 0, true); sm.box(x, y0 + 1.1, z, 0.7, 0.6, 0.7, 0, true, false); sm.c = 0x6a5a50; sm.hip(x, y0 + 1.7, z, 1.0, 1.0, 0.45, 0, 0.1, 0);
      col.addCircle(x, z, 0.5, { landmark: true });
    }
  }

  // ================================================================ windmills
  const windmill = (key, x, z) => {
    const gy = H(x, z), top = 17;
    lm[key] = { x, z };
    sm.c = 0xa5593d; sm.cyl(x, gy - 0.3, z, 6.2, 5.6, 2.6, 8, 0.4, true);
    sm.c = 0xf1e8d2; sm.cyl(x, gy + 2.2, z, 5.5, 3.5, top - 2, 8, 0.4, true);
    sm.c = 0x3a3a48; sm.cyl(x, gy + top, z, 4.6, 0.3, 4.6, 8, 0.4, true);
    sm.c = 0x7a5a3a; sm.box(x - 3.5, gy + top - 3, z, 2.4, 1.2, 1.4, 0, true, false);
    addOBB(x, z, 6.2, 6.2, 0, { landmark: true, windmill: true });
    const g = new THREE.Group(), hubX = x - 4.4, hubY = gy + top - 2.2;
    const bm = new MeshBuilder(false, 512); bm.tile = 0;
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a), Lb = 15;
      const P = (r, off) => [0, cs * r - sn * off, sn * r + cs * off];
      bm.c = 0x6b4a34; const e0 = P(1, 0), e1 = P(Lb, 0); bm.beam(e0[0], e0[1], e0[2], e1[0], e1[1], e1[2], 0.35);
      bm.c = 0xf4ecd8; dq(bm, P(3, 0.2), P(Lb - 0.5, 0.2), P(Lb - 0.5, 3.0), P(3, 3.0));
    }
    const mesh = new THREE.Mesh(bm.toGeometry(), makeMat.solid); mesh.castShadow = true; g.add(mesh);
    g.position.set(hubX, hubY, z);
    group.add(g); anim.windmills.push({ g, speed: 0.35 + hash2(x | 0, z | 0, 5) * 0.2 });
  };
  windmill('windmill_n', cfg.landmarks.windmill_n.x, cfg.landmarks.windmill_n.z);
  windmill('windmill_s', cfg.landmarks.windmill_s.x, cfg.landmarks.windmill_s.z);

  // ================================================================ polo field + grandstand
  {
    const pf = cfg.landmarks.polo_field, fx = pf.x, fz = pf.z, fw = pf.w, fd = pf.d, gy = H(fx, fz);
    lm.polo_field = { x: fx, z: fz, w: fw, d: fd };
    for (let i = 0; i < 13; i++) { dm.c = i % 2 ? 0x74cf44 : 0x66bf3c; const x0 = fx - fw / 2 + 8 + i * (fw - 16) / 13, w = (fw - 16) / 13; dm.flat(x0, gy + 0.07, fz - fd / 2 + 8, x0 + w, gy + 0.07, fz - fd / 2 + 8, x0 + w, gy + 0.07, fz + fd / 2 - 8, x0, gy + 0.07, fz + fd / 2 - 8); }
    dm.c = 0xc9a46c; for (const [x0, z0, x1, z1] of [[fx - fw / 2, fz - fd / 2, fx + fw / 2, fz - fd / 2 + 8], [fx - fw / 2, fz + fd / 2 - 8, fx + fw / 2, fz + fd / 2], [fx - fw / 2, fz - fd / 2 + 8, fx - fw / 2 + 8, fz + fd / 2 - 8], [fx + fw / 2 - 8, fz - fd / 2 + 8, fx + fw / 2, fz + fd / 2 - 8]]) dm.flat(x0, gy + 0.06, z0, x1, gy + 0.06, z0, x1, gy + 0.06, z1, x0, gy + 0.06, z1);
    dm.c = 0xf4f0e8; dm.flat(fx - 0.2, gy + 0.09, fz - fd / 2 + 8, fx + 0.2, gy + 0.09, fz - fd / 2 + 8, fx + 0.2, gy + 0.09, fz + fd / 2 - 8, fx - 0.2, gy + 0.09, fz + fd / 2 - 8);
    sm.c = 0xf4f0e8;
    const rail = (x0, z0, x1, z1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 6); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; sm.box(x, gy, z, 0.18, 1.3, 0.18, 0, true, false); if (i < n) { const xn = x0 + (x1 - x0) * (i + 1) / n, zn = z0 + (z1 - z0) * (i + 1) / n; sm.beam(x, gy + 1.15, z, xn, gy + 1.15, zn, 0.1); sm.beam(x, gy + 0.65, z, xn, gy + 0.65, zn, 0.1); } } };
    const ox = fw / 2 + 1, oz = fd / 2 + 1;
    rail(fx - ox, fz - oz, fx + ox, fz - oz); rail(fx + ox, fz - oz, fx + ox, fz + oz); rail(fx + ox, fz + oz, fx + 14, fz + oz); rail(fx - 14, fz + oz, fx - ox, fz + oz); rail(fx - ox, fz + oz, fx - ox, fz - oz);
    for (const sx of [-1, 1]) { sm.c = 0xf4f0e8; for (const o of [-3.5, 3.5]) sm.cyl(fx + sx * (fw / 2 - 12), gy, fz + o, 0.12, 0.1, 4.2, 5, 0, true); sm.c = 0xe27a2c; sm.box(fx + sx * (fw / 2 - 12), gy + 4.0, fz, 0.1, 0.1, 7.2, 0, true, false); }
    const gz = fz + fd / 2 + 24, gW = 110, gD = 26, tiers = 9, rise = 0.95, run = 2.4;
    lm.grandstand = { x: fx, z: gz, w: gW, d: gD };
    let hmax = -99, hmin = 99; for (let dx = -gW / 2; dx <= gW / 2; dx += 20) for (let dz = -gD / 2; dz <= gD / 2; dz += 13) { const h = H(fx + dx, gz + dz); hmax = Math.max(hmax, h); hmin = Math.min(hmin, h); }
    const by = hmax + 0.2;
    sm.c = 0x8a8478; sm.box(fx, hmin - 1, gz, gW, by - hmin + 1, gD, 0, true, false);
    for (let i = 0; i < tiers; i++) {
      const z = gz - gD / 2 + 2 + i * run + run / 2, yy = by + i * rise;
      sm.c = 0xcfc6b8; sm.box(fx, by, z, gW - 2, (i + 1) * rise, run, 0, true, false);
      for (let s = 0; s < 22; s++) { sm.c = (s + i) % 6 < 3 ? 0x5a3d9a : 0xe27a2c; sm.box(fx - gW / 2 + 2.5 + s * (gW - 5) / 22 + 2.2, yy + rise, z + 0.25, 3.6, 0.16, 1.1, 0, true, false); }
    }
    const roofY = by + tiers * rise + 3.2;
    sm.c = 0xf4ecd8; sm.box(fx, by + tiers * rise + 4.0, gz + 3, gW + 6, 0.5, gD - 2, 0, true, false);
    sm.c = 0xe27a2c; sm.box(fx, by + tiers * rise + 3.7, gz - gD / 2 + 2.2, gW + 6, 1.1, 0.5, 0, true, false);
    sm.c = 0xcfc6b8; for (let i = 0; i <= 10; i++) { const x = fx - gW / 2 + i * gW / 10; sm.cyl(x, by, gz - gD / 2 + 2, 0.32, 0.28, roofY - by + 0.9, 6, 0, true); }
    sm.c = 0x6a5a50; sm.box(fx, by, gz + gD / 2 - 0.3, gW, tiers * rise + 4, 0.6, 0, true, false);
    for (let i = 0; i < 5; i++) { sm.c = i % 2 ? 0xe27a2c : 0x5a3d9a; const x = fx - 40 + i * 20; sm.cyl(x, by + tiers * rise + 4.2, gz, 0.07, 0.07, 6, 4, 0, true); sm.box(x + 1.1, by + tiers * rise + 8.7, gz, 2.2, 1.2, 0.05, 0, true, false); }
    addOBB(fx, gz, gW / 2 + 1, gD / 2, 0, { landmark: true, grandstand: true });
  }

  // ================================================================ buffalo paddock
  {
    const pd = cfg.landmarks.buffalo_paddock, px = pd.x, pz = pd.z, w = pd.w, d = pd.d, gy = H(px, pz);
    lm.buffalo_paddock = { x: px, z: pz, w, d };
    dm.c = 0x9a8a62; dm.flat(px - w / 2 + 2, gy + 0.07, pz - d / 2 + 2, px + w / 2 - 2, gy + 0.07, pz - d / 2 + 2, px + w / 2 - 2, gy + 0.07, pz + d / 2 - 2, px - w / 2 + 2, gy + 0.07, pz + d / 2 - 2);
    dm.c = 0x6e8a4a; dm.flat(px - 30, gy + 0.09, pz - 10, px + 10, gy + 0.09, pz - 10, px + 10, gy + 0.09, pz + 14, px - 30, gy + 0.09, pz + 14);
    sm.c = 0x8a6a46;
    const fence = (x0, z0, x1, z1) => {
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 4);
      for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n, y = H(x, z);
        sm.box(x, y - 0.1, z, 0.22, 2.0, 0.22, 0, true, false);
        if (i < n) { const xn = x0 + (x1 - x0) * (i + 1) / n, zn = z0 + (z1 - z0) * (i + 1) / n, yn = H(xn, zn); for (const hh of [0.5, 1.0, 1.5]) sm.beam(x, y + hh, z, xn, yn + hh, zn, 0.12); }
      }
    };
    const gap = 5;
    fence(px - w / 2, pz - d / 2, px + w / 2, pz - d / 2); fence(px + w / 2, pz - d / 2, px + w / 2, pz + d / 2); fence(px - w / 2, pz - d / 2, px - w / 2, pz + d / 2);
    fence(px - w / 2, pz + d / 2, px - gap, pz + d / 2); fence(px + gap, pz + d / 2, px + w / 2, pz + d / 2);
    const fenceTag = { landmark: true, fence: true };
    addOBB(px, pz - d / 2, w / 2, 0.35, 0, fenceTag); addOBB(px + w / 2, pz, 0.35, d / 2, 0, fenceTag); addOBB(px - w / 2, pz, 0.35, d / 2, 0, fenceTag);
    addOBB(px - (w / 2 + gap) / 2, pz + d / 2, (w / 2 - gap) / 2, 0.35, 0, fenceTag); addOBB(px + (w / 2 + gap) / 2, pz + d / 2, (w / 2 - gap) / 2, 0.35, 0, fenceTag);
    const sx = px + w / 2 - 14, sz = pz - d / 2 + 9, sy = H(sx, sz);
    sm.c = 0x8a6a46; sm.box(sx, sy, sz, 10, 3.2, 6, 0, true, true); sm.c = 0x5a4034; sm.gable(sx, sy + 3.2, sz, 10, 6, 1.6, 0, true, 0.5, true);
    addOBB(sx, sz, 5, 3, 0, { landmark: true });
    sm.c = 0x6a6a72; sm.box(px - 40, H(px - 40, pz + 8), pz + 8, 4, 0.8, 1.2, 0, true, false); sm.c = 0x6fb8d8; sm.box(px - 40, H(px - 40, pz + 8) + 0.7, pz + 8, 3.6, 0.1, 0.9, 0, true, true);
    for (let i = 0; i < 5; i++) { sm.c = 0xd9c068; sm.cyl(px + 24 + (i % 3) * 3.5, H(px + 24, pz) + 0.0, pz - 14 + Math.floor(i / 3) * 3.5, 1.1, 1.1, 1.2, 8, 0, true); }
    for (let i = 0; i < 7; i++) { const rx = px - 50 + hash2(i, 1, 9) * 100, rz = pz - 18 + hash2(i, 2, 9) * 36; sm.blob(rx, H(rx, rz) + 0.5, rz, 1.4, 0.9, 1.2, i, 0x6e6e66, 0x9a9a90, 0.3, i); }
    signMesh('BUFFALO PADDOCK', 7, 1.2, px, gy + 2.7, pz + d / 2 + 0.2, 0, { bg: '#7a5a3a', fg: '#f6ead0' });
  }

  // ================================================================ Presidio parade ground
  {
    const px = cfg.landmarks.presidio_parade.x, pz = cfg.landmarks.presidio_parade.z, gy = H(px, pz);
    lm.presidio_parade = { x: px, z: pz };
    sm.c = 0xcfc6b8; sm.cyl(px, gy, pz, 2.6, 2.4, 0.6, 10, 0, true);
    sm.c = 0xf4f0e8; sm.cyl(px, gy + 0.4, pz, 0.16, 0.09, 20, 6, 0, true);
    sm.blob(px, gy + 20.4, pz, 0.35, 0.35, 0.35, 0, 0xd9a441, 0xffd878, 0, 1);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.6, 8, 1), new THREE.MeshStandardMaterial({ color: 0xe27a2c, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(px + 2.2, gy + 18.6, pz); flag.castShadow = true; group.add(flag); anim.flags.push(flag);
    col.addCircle(px, pz, 2.7, { landmark: true });
    sm.c = 0x2a2a30; for (const sx of [-1, 1]) { const x = px + sx * 14, z = pz + 8; sm.cyl(x, H(x, z) + 0.4, z, 0.35, 0.3, 2.4, 8, 0, true); sm.cyl(x, H(x, z), z, 0.7, 0.7, 0.5, 8, 0, true); col.addCircle(x, z, 0.8, { landmark: true }); }
    signMesh('THE PRESIDIO · PARADE GROUND', 8, 1.1, px, gy + 2.4, pz - 10, 0, { bg: '#3a4a3a', fg: '#f6ead0' });
  }

  // ================================================================ piers + marina boats
  for (const p of L.pierRects) {
    const w = p.x1 - p.x0, d = Math.abs(p.z1 - p.z0), cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2, y = p.y;
    sm.c = 0x93724f; sm.box(cx, y - 0.4, cz, w, 0.4, d, 0, true, false);
    sm.c = 0x4a3a2c; const long = w > d;
    const n = Math.max(1, Math.ceil((long ? w : d) / 5)), zlo = Math.min(p.z0, p.z1);
    for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
      const x = long ? p.x0 + w * i / n : cx + s * (w / 2 - 0.3), z = long ? cz + s * (d / 2 - 0.3) : zlo + d * i / n;
      sm.cyl(x, -3, z, 0.22, 0.2, y + 3 - 0.3, 5, 0, false);
    }
    if (w >= 3 && d >= 3 && !(w < 5 && d < 5)) {
      sm.c = 0xe9e2d4;
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        const x = long ? p.x0 + w * i / n : cx + s * (w / 2 - 0.1), z = long ? cz + s * (d / 2 - 0.1) : zlo + d * i / n;
        sm.box(x, y, z, 0.1, 1.0, 0.1, 0, true, false);
        if (i < n) { const x2 = long ? p.x0 + w * (i + 1) / n : x, z2 = long ? z : zlo + d * (i + 1) / n; sm.beam(x, y + 0.95, z, x2, y + 0.95, z2, 0.07); }
      }
    }
  }
  const boat = (x, z, rot, hullC, sail) => {
    const y = 0.15, sn = Math.sin(rot), cs = Math.cos(rot);
    sm.blob(x, y + 0.4, z, 1.5, 0.8, 4.2, rot, shadeHex(hullC, 0.6), hullC, 0.06, Math.floor(x));
    sm.c = 0xf4f0e8; sm.box(x, y + 0.8, z, 1.5, 0.7, 2.2, rot, true, false);
    sm.c = 0xb8b0a4; sm.beam(x, y + 0.8, z, x, y + 9, z, 0.14);
    if (sail) { sm.c = 0xf4ecd8; dq(sm, [x, y + 1.4, z], [x - sn * 3.2, y + 1.4, z - cs * 3.2], [x, y + 8.4, z], [x, y + 8.4, z]); }
  };
  const bc = [0xf4f0e8, 0x5a3d9a, 0xe27a2c, 0x3b7fb0, 0xf0d9a8, 0x2e7d8a];
  let bi = 0;
  for (const px of [-400, -280, -160, -40, 80, 200]) for (let k = 0; k < 4; k++) { const z = -1203 - k * 11, x = px + 11 + (hash2(bi, 2, 3) - 0.5) * 3; if (hash2(bi++, 7, 3) < 0.8) boat(x, z, Math.PI / 2 + (hash2(bi, 1, 8) - 0.5) * 0.1, bc[bi % 6], hash2(bi, 4, 4) < 0.6); }
  for (const [x, z] of [[650, -1215], [730, -1225], [830, -1190], [960, -1215]]) boat(x, z, 0.1 * (x % 5), bc[(x | 0) % 6], true);
  for (let x = -480; x < 380; x += 14) sm.blob(x, 0.8, -1268, 7, 2.4, 3.6, x, 0x7a7a74, 0xa8a8a0, 0.3, x | 0);
  signMesh('PIER 39 · SEA LION VIEWING', 9, 1.2, 880, 3.9, -1150.5, Math.PI, { bg: '#2b1d44', fg: '#f6c36a' });
  lm.marina = { x: -50, z: -1215, w: 800 }; lm.sea_lion_pier = { x: 900, z: -1205 };
  lm.sharon_meadow = { x: cfg.landmarks.sharon_meadow.x, z: cfg.landmarks.sharon_meadow.z };

  {
    const pls = L.buildings.filter(b => b.style === 'painted_lady');
    lm.painted_ladies = pls.length ? { x: pls.reduce((s, b) => s + b.x, 0) / pls.length, z: pls.reduce((s, b) => s + b.z, 0) / pls.length } : { x: cfg.landmarks.painted_ladies.at[0], z: cfg.landmarks.painted_ladies.at[1] };
  }

  // ================================================================ dog park fence (Hayes Green)
  if (L.hg && L.hg.blk) {
    const blk = L.hg.blk, cx = blk.cx, z1 = blk.z1, x0 = cx - 22, x1 = cx + 22, zA = z1 - 38;
    sm.c = 0x4a6a4a;
    const fence = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 3); for (let i = 0; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; sm.box(x, H(x, z) - 0.1, z, 0.1, 1.3, 0.1, 0, true, false); if (i < n) { const xn = ax + (bx - ax) * (i + 1) / n, zn = az + (bz - az) * (i + 1) / n; sm.beam(x, H(x, z) + 1.1, z, xn, H(xn, zn) + 1.1, zn, 0.08); sm.beam(x, H(x, z) + 0.45, z, xn, H(xn, zn) + 0.45, zn, 0.08); } } };
    fence(x0, zA, x1, zA); fence(x0, zA, x0, z1 - 4); fence(x1, zA, x1, z1 - 4);
    const ft = { landmark: true, fence: true };
    addOBB(cx, zA, 22, 0.25, 0, ft); addOBB(x0, (zA + z1 - 4) / 2, 0.25, (z1 - 4 - zA) / 2, 0, ft); addOBB(x1, (zA + z1 - 4) / 2, 0.25, (z1 - 4 - zA) / 2, 0, ft);
    lm.dog_park = { x: cx, z: (zA + z1) / 2, w: 44, d: z1 - zA };
  }

  // ================================================================ streetcar track, wires, stops
  const marketZ = roads.sz[roads.sz.length - 1];
  lm.market_street = { z: marketZ };
  {
    const mn = roads.edges.filter(e => e.name === 'Market St');
    const track = [];
    if (mn.length) {
      const xsA = []; for (const e of mn) { xsA.push(roads.nodes[e.a].x, roads.nodes[e.b].x); }
      const x0 = Math.min(...xsA), x1 = Math.max(...xsA);
      for (let x = x0; x <= x1 + 0.1; x += 12) track.push({ x, z: marketZ, y: terrain.heightAt(x, marketZ) + R_LIFT + 0.04 });
    }
    lm.streetcar_track = track;
    const hwid = 16;
    if (track.length > 1) {
      const rib = (off0, off1, lift, c) => { dm.c = c; for (let i = 0; i < track.length - 1; i++) { const a = track[i], b = track[i + 1], za = a.z + off0, zb = a.z + off1, ya = a.y - 0.04 + lift, yb = b.y - 0.04 + lift; dm.flat(a.x, ya, za, b.x + 0.05, yb, za, b.x + 0.05, yb, zb, a.x, ya, zb); } };
      rib(-1.6, 1.6, 0.0, 0x77737c); rib(-0.78, -0.64, 0.03, 0x3c3a40); rib(0.64, 0.78, 0.03, 0x3c3a40);
      const wy = 6.6;
      for (let i = 0; i < track.length; i += 3) {
        const t = track[i];
        for (const s of [-1, 1]) { const x = t.x, z = marketZ + s * (hwid - 1.4), y = terrain.heightAt(x, z) + S_LIFT; sm.c = 0x2f4a3a; sm.cyl(x, y, z, 0.16, 0.12, 7.4, 6, 0, true); sm.beam(x, y + 7.0, z, x, t.y + wy, marketZ, 0.1); col.addCircle(x, z, 0.25, { landmark: true }); }
      }
      for (let i = 0; i < track.length - 1; i++) { const a = track[i], b = track[i + 1], my = (a.y + b.y) / 2 + wy - 0.12; for (const o of [-0.3, 0.3]) lines.push(a.x, a.y + wy, marketZ + o, (a.x + b.x) / 2, my, marketZ + o, (a.x + b.x) / 2, my, marketZ + o, b.x, b.y + wy, marketZ + o); }
      lm.streetcar_stops = [];
      for (let k = 1; k < 7; k++) {
        const x = track[0].x + (track[track.length - 1].x - track[0].x) * k / 7, z = marketZ - (hwid - 2.8), y = terrain.heightAt(x, z) + S_LIFT;
        lm.streetcar_stops.push({ x, z: marketZ - 3.2 });
        sm.c = 0x2f4a3a; sm.box(x, y + 2.7, z, 5, 0.2, 2.0, 0, true, false); sm.box(x - 2.3, y, z, 0.15, 2.7, 0.15, 0, true, false); sm.box(x + 2.3, y, z, 0.15, 2.7, 0.15, 0, true, false);
        sm.c = 0x7ab8d0; sm.box(x, y + 0.5, z - 0.9, 4.6, 2.0, 0.06, 0, true, false); sm.c = 0x7a5a3a; sm.box(x, y + 0.45, z - 0.5, 3.2, 0.1, 0.5, 0, true, false);
        sm.c = 0xe27a2c; sm.box(x - 3, y, z + 0.8, 0.08, 3.2, 0.08, 0, true, false); sm.box(x - 3, y + 2.6, z + 0.8, 0.6, 0.6, 0.06, 0, true, false);
        col.addCircle(x - 3, z + 0.8, 0.3, { landmark: true });
      }
    }
  }

  // ---------------------------------------------------------------- meshes
  const mk = (b, mat, shadow = true) => { if (!b.n) return null; const m = new THREE.Mesh(b.toGeometry(), mat); m.castShadow = shadow; m.receiveShadow = true; group.add(m); return m; };
  mk(sm, makeMat.solid); mk(fm, makeMat.solidNoFog); mk(dm, makeMat.decal, false);
  if (lines.length) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x23232b })); ln.frustumCulled = false; group.add(ln);
  }
  return { group, anim, landmarks: lm, signMeshes };
}
