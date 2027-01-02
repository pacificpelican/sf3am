// Landmarks: Golden Gate Bridge, radio tower, peace pagoda + torii, windmills, polo field + grandstand, buffalo paddock,
// piers + marina boats, parade-ground flagpole, streetcar track/wires/stops, dog-park fence.
import * as THREE from 'three';
import { MeshBuilder, shadeHex, hash2, TAU } from './util.js';
import { R_LIFT, S_LIFT } from './ground.js';
import { makeSignTexture } from './textures.js';
import { SURF } from './collide.js';
import { drawSouthEdge } from './south.js';
import { drawDerelict } from './derelict.js';
import { drawParkGate } from './parkgate.js';
import { drawRoseGarden } from './rosegarden.js';
import { drawConference } from './conference.js';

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
  drawSouthEdge(L.southEdge, terrain, sm, signMesh);
  drawDerelict(L.derelict, terrain, sm, signMesh);
  const conference = drawConference(L.conference, terrain, makeMat.solid, signMesh);
  if (conference) group.add(conference);
  drawParkGate(L.parkGate, terrain, sm, dm, signMesh);
  if (L.parkGate) lm.park_gate = { x: L.parkGate.hub.at[0], z: L.parkGate.hub.at[1], name: L.parkGate.name || 'Golden Gate Park Entrance' };
  drawRoseGarden(L.roseGarden, terrain, sm, dm, signMesh);
  if (L.roseGarden) lm.rose_garden = { x: L.roseGarden.cx, z: L.roseGarden.cz, name: L.roseGarden.name || 'Rose Garden' };
  // Crissy Field: an open bayside lawn (layout.js keeps trees off it) with a park sign on two posts at its south edge
  if (cfg.landmarks.crissy_field) {
    const c = cfg.landmarks.crissy_field, sx = c.x + 30, sz = c.z + c.rz - 3, gy = H(sx, sz);
    lm.crissy_field = { x: c.x, z: c.z, rx: c.rx, rz: c.rz, name: c.name || 'Crissy Field' };
    sm.c = 0x6a4a2c; for (const dx of [-3.1, 3.1]) sm.box(sx + dx, gy + 1.45, sz, 0.22, 2.9, 0.22);
    addOBB(sx, sz, 3.3, 0.2, 0);
    signMesh(`${(c.name || 'Crissy Field').toUpperCase()} · GOLDEN GATE N.R.A.`, 6.6, 0.9, sx, gy + 2.0, sz + 0.13, 0, { bg: '#3a4a3a', fg: '#f6ead0' });
  }

  if (cfg.landmarks.glass_pyramid) {
    const { x, z, w, d, h, name } = cfg.landmarks.glass_pyramid, gy = H(x, z) + S_LIFT;
    const pg = new THREE.Group(); pg.name = 'glass-pyramid'; group.add(pg);
    const structure = new MeshBuilder(false, 2048); structure.tile = 0;
    structure.c = 0xe4e5da; structure.box(x, gy, z, w + 1, 0.3, d + 1);
    const base = gy + 0.3;
    // The stepped floors stay inside the sloping glass envelope.
    for (let k = 0; k < 8; k++) {
      const y = base + k * 7, scale = (1 - (k * 7 + 6) / h) * 0.82;
      structure.c = k % 2 ? 0xd3d9d2 : 0xe8e9df;
      structure.box(x, y, z, w * scale, 5.8, d * scale);
      structure.c = 0xf3f0df; structure.box(x, y + 5.8, z, w * scale + 1, 0.35, d * scale + 1);
    }
    const corners = [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
    structure.c = 0x293f42;
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4];
      structure.beam(a[0], base, a[1], x, base + h, z, 0.38);
      structure.beam(a[0], base, a[1], b[0], base, b[1], 0.38);
      for (let j = 1; j < 8; j++) {
        const t = j / 8, ax = a[0] + (x - a[0]) * t, az = a[1] + (z - a[1]) * t;
        const bx = b[0] + (x - b[0]) * t, bz = b[1] + (z - b[1]) * t;
        structure.beam(ax, base + h * t, az, bx, base + h * t, bz, 0.16);
        structure.beam(a[0] + (b[0] - a[0]) * t, base, a[1] + (b[1] - a[1]) * t, x, base + h, z, 0.12);
      }
    }
    const frame = new THREE.Mesh(structure.toGeometry(), makeMat.solid);
    frame.name = 'pyramid-structure'; frame.castShadow = frame.receiveShadow = true; pg.add(frame);
    const shell = new THREE.ConeGeometry(w / Math.SQRT2, h, 4, 1, true);
    shell.rotateY(Math.PI / 4); shell.scale(1, 1, d / w);
    const glass = new THREE.Mesh(shell, new THREE.MeshStandardMaterial({
      color: 0xb5dcd3, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.32,
      side: THREE.DoubleSide, depthWrite: false,
    }));
    glass.name = 'pyramid-glass'; glass.position.set(x, base + h / 2, z); pg.add(glass);
    signMesh('GLASS PYRAMID', 7, 1, x + w / 2 + 0.8, gy + 1.4, z, Math.PI / 2, { bg: '#293f42', fg: '#e8e9df' });
    lm.glass_pyramid = { x, z, w, d, h, name, approachX: x + w / 2 + 4 };
  }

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
      // run the main cable back to a concrete anchorage on the bluff
      const az = zS + 35, ay = H(x, az) + 2.5;
      fm.beam(x, ay, az, x, py, pz, 0.85);
      sm.c = 0x8f8b84; sm.box(x + sx, ay - 4, az + 2, 5, 6, 9, 0, true, false);
      addOBB(x + sx, az + 2, 2.5, 4.5, 0, { landmark: true });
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

  // ================================================================ windmill road parking garage
  const garage = cfg.landmarks.windmill_garage;
  if (garage) {
    const { x, z, rot, w, d, h } = garage, s = Math.sin(rot), c = Math.cos(rot), gy = H(x, z);
    lm.windmill_garage = { x, z };
    const box = (u, v, y, bw, bh, bd, color) => {
      sm.c = color; sm.box(x + c * u + s * v, gy + y, z - s * u + c * v, bw, bh, bd, rot, true, false);
    };
    box(0, -d / 2, -0.5, w, S_LIFT + 0.51, d, 0x484951);
    box(-w / 2 + 0.5, -d / 2, -1, 1, h + 1, d, 0xada99f);
    box(w / 2 - 0.5, -d / 2, -1, 1, h + 1, d, 0xada99f);
    box(0, -d + 0.5, -1, w, h + 1, 1, 0x55565a);
    box(0, -d / 2, 5.8, w, 0.6, d, 0x8f8d88);
    box(0, -d / 2, h, w + 0.8, 0.6, d + 0.8, 0xbdb8aa);
    for (const side of [-1, 1]) {
      box(side * (w / 2 + 6) / 2, 0, -0.5, w / 2 - 6, 6.3, 1, 0xada99f);
      box(side * 6, 0.55, 0.15, 0.3, 1.2, 0.3, 0xe4b637);
    }
    box(0, -5, S_LIFT + 0.025, 0.15, 0.025, 10, 0xd9ca8c);
    box(0, -0.1, 6.4, w, h - 6.4, 0.7, 0x373b3d);
    for (const y of [7, 8.2, 9.4, 10.6]) box(0, 0.3, y, w, 0.35, 0.5, 0xb8b2a5);
    for (const u of [-9, -3, 3, 9]) box(u, 0.4, 6.4, 0.45, h - 6.4, 0.5, 0xada99f);
    signMesh('WINDMILL PARKING', 10, 1.2, x + s * 0.8, gy + 6.8, z + c * 0.8, rot, { bg: '#28483c', fg: '#f3e9c9' });
    for (const [u, text] of [[3, 'IN'], [-3, 'OUT']]) {
      signMesh(text, 2, 0.65, x + c * u + s * 0.8, gy + 5.2, z - s * u + c * 0.8, rot, { bg: '#28483c', fg: '#f3e9c9' });
      box(u, -2, S_LIFT + 0.025, 0.15, 0.025, 4, 0xd9ca8c);
    }
  }

  // ================================================================ 3 SF3AM Place (silver oval UFO-donut campus with woodsy courtyard)
  const ufo = cfg.landmarks.sf3am_place;
  if (ufo) {
    const { x, z, rx, rz, ringW, h } = ufo, N = 32;
    const gy = H(x, z);
    const mrx = rx - ringW / 2, mrz = rz - ringW / 2;
    lm.sf3am_place = { x, z, doorX: x + rx, rx, rz, ringW };
    const SILVER = 0xd6dde6, VISOR = 0xedf2f8, GLASS = 0x1c2b3c, ROOF = 0xc5ced9, TRIM = 0x9aa8b8;

    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU, am = (a0 + a1) / 2;
      const isDoor = Math.abs(Math.atan2(Math.sin(am), Math.cos(am))) < 0.14;
      const x0 = x + Math.cos(a0) * mrx, z0 = z + Math.sin(a0) * mrz;
      const x1 = x + Math.cos(a1) * mrx, z1 = z + Math.sin(a1) * mrz;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const segLen = Math.hypot(x1 - x0, z1 - z0) + 0.65;
      const rot = Math.atan2(x1 - x0, z1 - z0);

      // Ground floor (open walk-through breezeway at the east streetside front door)
      if (!isDoor) {
        sm.c = SILVER; sm.box(cx, gy - 0.8, cz, ringW + 0.5, 1.4, segLen, rot, true, false);
        sm.c = GLASS; sm.box(cx, gy + 0.6, cz, ringW, 3.6, segLen, rot, true, false);
      }
      // Upper 2 floors bridge smoothly all the way around (including over the front entrance)
      sm.c = GLASS; sm.box(cx, gy + 4.7, cz, ringW, 3.6, segLen, rot, true, false);
      sm.c = GLASS; sm.box(cx, gy + 8.8, cz, ringW, 3.6, segLen, rot, true, false);

      // Sweeping UFO cantilevered silver-white visor fins between every floor and at the roofline
      sm.c = VISOR;
      sm.box(cx, gy + 4.2, cz, ringW + 3.2, 0.52, segLen + 0.35, rot, true, false);
      sm.box(cx, gy + 8.3, cz, ringW + 3.6, 0.52, segLen + 0.4, rot, true, false);
      sm.box(cx, gy + 12.4, cz, ringW + 4.0, 0.62, segLen + 0.45, rot, true, false);
      // Brushed silver roof deck + subtle recessed solar/skylight band
      sm.c = ROOF; sm.box(cx, gy + 13.0, cz, ringW + 1.2, 0.55, segLen + 0.2, rot, true, false);
      sm.c = TRIM; sm.box(cx, gy + 13.55, cz, ringW * 0.52, 0.18, segLen * 0.72, rot, true, false);
    }

    // Streetside front entrance portal (east side facing Octavia Construction) + "3 SF3AM PLACE" sign
    const ex = x + rx, egy = H(ex, z);
    // Silver portal pillars framing the open glass vestibule
    sm.c = SILVER;
    sm.box(ex + 0.4, egy - 0.4, z - 3.6, 1.4, 4.7, 0.9, 0, true, false);
    sm.box(ex + 0.4, egy - 0.4, z + 3.6, 1.4, 4.7, 0.9, 0, true, false);
    // Frosted glass sidelights & gleaming entrance canopy
    sm.c = 0x7cb6d8;
    sm.box(ex + 0.3, egy + 0.1, z - 2.35, 0.18, 3.7, 1.4, 0, true, false);
    sm.box(ex + 0.3, egy + 0.1, z + 2.35, 0.18, 3.7, 1.4, 0, true, false);
    sm.c = VISOR;
    sm.box(ex + 1.4, egy + 4.1, z, 3.6, 0.45, 9.4, 0, true, false);
    // Architectural sign reading "3 SF3AM PLACE" mounted prominently facing the street (+x)
    signMesh('3 SF3AM PLACE', 8.4, 1.35, ex + 3.26, egy + 5.15, z, Math.PI / 2, { bg: '#18212c', fg: '#eef4fa', neon: true });

    // Subtle courtyard park benches inside the woodsy hollow center
    for (const [bx, bz, br] of [[x + 12, z - 7, 0.3], [x - 10, z + 8, -0.4], [x - 16, z - 6, 0.8]]) {
      const by = H(bx, bz);
      sm.c = 0x8a5e3b; sm.box(bx, by + 0.46, bz, 1.8, 0.08, 0.5, br, true, false);
      sm.c = 0x3b424c; sm.box(bx, by, bz, 1.6, 0.46, 0.42, br, true, false);
    }
  }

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
  const deckY = (p, x, z) => (p.y1 == null ? p.y : p.y + (p.y1 - p.y) * (p.axis === 'x' ? (x - p.x0) / (p.x1 - p.x0) : (z - p.z0) / (p.z1 - p.z0)));
  for (const p of L.pierRects) {
    if (p.fwy || p.venue) continue; // drawn as the freeway viaduct below / the conference center stair
    const w = p.x1 - p.x0, d = p.z1 - p.z0, cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2, y = p.y, long = w > d;
    const Y = (x, z) => deckY(p, x, z);
    sm.c = p.deck ?? 0x93724f;
    if (p.y1 == null) sm.box(cx, y - 0.4, cz, w, 0.4, d, 0, true, false);
    else dq(sm, [p.x0, Y(p.x0, p.z0), p.z0], [p.x0, Y(p.x0, p.z1), p.z1], [p.x1, Y(p.x1, p.z1), p.z1], [p.x1, Y(p.x1, p.z0), p.z0]);
    if (p.solid) { // concrete sides down to the ground: a skateable ledge rather than a pile deck
      sm.c = 0xa8a39a;
      const side = (ax, az, bx, bz) => dq(sm, [ax, H(ax, az) - 0.3, az], [bx, H(bx, bz) - 0.3, bz], [bx, Y(bx, bz) - 0.02, bz], [ax, Y(ax, az) - 0.02, az]);
      side(p.x0, p.z0, p.x1, p.z0); side(p.x1, p.z0, p.x1, p.z1); side(p.x1, p.z1, p.x0, p.z1); side(p.x0, p.z1, p.x0, p.z0);
    } else {
      sm.c = 0x4a3a2c;
      const n = Math.max(1, Math.ceil((long ? w : d) / 5));
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        const x = long ? p.x0 + w * i / n : cx + s * (w / 2 - 0.3), z = long ? cz + s * (d / 2 - 0.3) : p.z0 + d * i / n;
        sm.cyl(x, -3, z, 0.22, 0.2, Y(x, z) + 3 - 0.3, 5, 0, false);
      }
    }
    const rails = p.rails ?? (w >= 3 && d >= 3 && !(w < 5 && d < 5) ? (long ? ['-z', '+z'] : ['-x', '+x']) : []);
    for (const sd of rails) {
      const alongX = sd[1] === 'z', fixed = sd === '-z' ? p.z0 + 0.1 : sd === '+z' ? p.z1 - 0.1 : sd === '-x' ? p.x0 + 0.1 : p.x1 - 0.1;
      const a0 = alongX ? p.x0 : p.z0, a1 = alongX ? p.x1 : p.z1, n = Math.max(1, Math.ceil((a1 - a0) / 5));
      const P = t => (alongX ? [t, fixed] : [fixed, t]), open = t => (p.gaps || []).some(g => t > g[0] && t < g[1]);
      sm.c = 0xe9e2d4;
      for (let i = 0; i < n; i++) {
        const ta = a0 + (a1 - a0) * i / n, tb = a0 + (a1 - a0) * (i + 1) / n;
        if (open((ta + tb) / 2)) continue;
        const [xa, za] = P(ta), [xb, zb] = P(tb), ya = Y(xa, za), yb = Y(xb, zb);
        sm.box(xa, ya, za, 0.1, 1.0, 0.1, 0, true, false); sm.box(xb, yb, zb, 0.1, 1.0, 0.1, 0, true, false);
        sm.beam(xa, ya + 0.95, za, xb, yb + 0.95, zb, 0.07); sm.beam(xa, ya + 0.5, za, xb, yb + 0.5, zb, 0.04);
        if (p.railCol) addOBB((xa + xb) / 2, (za + zb) / 2, alongX ? (tb - ta) / 2 : 0.15, alongX ? 0.15 : (tb - ta) / 2, 0);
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
  for (const [x, z] of [[650, -1235], [730, -1252], [830, -1222], [1030, -1240], [1160, -1230]]) boat(x, z, 0.1 * (x % 5), bc[(x | 0) % 6], true);
  for (let x = -480; x < 380; x += 14) sm.blob(x, 0.8, -1268, 7, 2.4, 3.6, x, 0x7a7a74, 0xa8a8a0, 0.3, x | 0);
  lm.marina = { x: -50, z: -1215, w: 800 }; lm.sea_lion_pier = { x: cfg.landmarks.sea_lion_pier.x, z: cfg.landmarks.sea_lion_pier.z };
  // ================================================================ Fisherman's Wharf promenade (old-school 2000s look)
  if (cfg.wharf) {
    const wy = 2.42, P = (x, z) => H(x, z) + S_LIFT;
    // Pier 39 entrance arch, readable from the promenade
    sm.c = 0x2b1d44; for (const x of [879.6, 892.4]) sm.box(x, wy, -1186, 0.5, 4.6, 0.5, 0, true, false);
    sm.box(886, wy + 4.4, -1186, 13.4, 0.5, 0.6, 0, true, false);
    signMesh('PIER 39 · SEA LION VIEWING', 11, 1.3, 886, wy + 5.4, -1185.6, 0, { bg: '#2b1d44', fg: '#f6c36a' });
    signMesh('SEA LIONS ↓ FLOATS', 3.2, 0.7, 886, wy + 1.3, -1231.4, 0, { bg: '#f6ead0', fg: '#2b1d44' });
    // crab ship's-wheel sign on a brick pillar
    {
      const x = 965, z = -1168, g = P(x, z), cy = g + 6.4, R0 = 2.5;
      sm.c = 0x8e3b2e; sm.box(x, g, z, 1.6, 4.0, 1.6, 0, true, true); sm.c = 0xd8d0c4; sm.box(x, g + 4.0, z, 1.9, 0.3, 1.9, 0, true, true);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(R0 - 0.2, R0 - 0.2, 0.25, 28), new THREE.MeshStandardMaterial({ color: 0x23406a, roughness: 0.7 }));
      disc.rotation.x = Math.PI / 2; disc.position.set(x, cy, z); disc.castShadow = true; group.add(disc);
      sm.c = 0x7a4a24;
      for (let k = 0; k < 20; k++) { const a0 = k / 20 * TAU, a1 = (k + 1) / 20 * TAU; sm.beam(x + Math.cos(a0) * R0, cy + Math.sin(a0) * R0, z, x + Math.cos(a1) * R0, cy + Math.sin(a1) * R0, z, 0.22); }
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; sm.beam(x + Math.cos(a) * R0, cy + Math.sin(a) * R0, z, x + Math.cos(a) * (R0 + 0.9), cy + Math.sin(a) * (R0 + 0.9), z, 0.16); }
      sm.beam(x, g + 4.3, z, x, cy - R0, z, 0.2);
      for (const s of [-1, 1]) { // the crab, on both faces
        const fz = z + s * 0.3;
        sm.blob(x, cy + 0.2, fz, 1.15, 0.75, 0.3, 0, 0xb8321f, 0xe8552f, 0.05, 7);
        sm.c = 0xd8442a;
        for (const sx of [-1, 1]) {
          for (let l = 0; l < 3; l++) sm.beam(x + sx * 0.8, cy - 0.1 + l * 0.25, fz, x + sx * 1.7, cy - 0.6 + l * 0.15, fz, 0.07);
          sm.beam(x + sx * 0.7, cy + 0.6, fz, x + sx * 1.3, cy + 1.3, fz, 0.1); sm.blob(x + sx * 1.35, cy + 1.45, fz, 0.32, 0.26, 0.12, 0, 0xb8321f, 0xe8552f, 0.05, 3);
        }
        signMesh("FISHERMAN'S WHARF", 3.6, 0.55, x, cy - 1.05, z + s * 0.16, s > 0 ? 0 : Math.PI, { bg: '#23406a', fg: '#f6ead0' });
        signMesh('OF SAN FRANCISCO', 2.6, 0.4, x, cy + 1.75, z + s * 0.16, s > 0 ? 0 : Math.PI, { bg: '#23406a', fg: '#f6c36a' });
      }
      col.addCircle(x, z, 1.3, { landmark: true });
      lm.wharf_sign = { x, z };
    }
    // octagonal info kiosk with a pagoda-ish two-tier roof
    {
      const x = 830, z = -1168, g = P(x, z);
      sm.c = 0x2e6b5a; sm.cyl(x, g, z, 2.4, 2.4, 0.5, 8, TAU / 16, true);
      sm.c = 0xf2e6c8; sm.cyl(x, g + 0.5, z, 2.3, 2.3, 2.3, 8, TAU / 16, true);
      sm.c = 0x2e6b5a; sm.cyl(x, g + 2.8, z, 3.3, 1.6, 0.9, 8, TAU / 16, true); sm.cyl(x, g + 3.7, z, 1.9, 0.2, 1.3, 8, TAU / 16, true);
      sm.c = 0xd9a441; sm.cyl(x, g + 5.0, z, 0.12, 0.05, 0.8, 5, 0, true);
      signMesh('INFO · TICKETS', 2.6, 0.55, x, g + 2.0, z + 2.32, 0, { bg: '#2e6b5a', fg: '#f6ead0' });
      signMesh('INFO · TICKETS', 2.6, 0.55, x, g + 2.0, z - 2.32, Math.PI, { bg: '#2e6b5a', fg: '#f6ead0' });
      col.addCircle(x, z, 2.5, { landmark: true });
    }
    // ferry gate #3: galvanized pipe frame + chain-link fence across the ferry pier, gulls on the top rail
    {
      const fx = 1206, z = -1191, gy = wy, half = 8, open = 2.6;
      sm.c = 0x9aa0a6;
      for (const x of [fx - half + 0.2, fx - open, fx + open, fx + half - 0.2]) sm.cyl(x, gy, z, 0.09, 0.09, 3.0, 6, 0, true);
      for (const x of [fx - open, fx + open]) sm.cyl(x, gy + 3.0, z, 0.09, 0.09, 1.6, 6, 0, true);
      sm.beam(fx - open, gy + 4.5, z, fx + open, gy + 4.5, z, 0.09);
      const mesh = new THREE.MeshStandardMaterial({ color: 0xb8bec4, transparent: true, opacity: 0.38, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4, depthWrite: false });
      for (const s of [-1, 1]) {
        const xa = fx + s * open, xb = fx + s * (half - 0.2), cx = (xa + xb) / 2, wd = Math.abs(xb - xa);
        sm.beam(xa, gy + 3.0, z, xb, gy + 3.0, z, 0.06); sm.beam(xa, gy + 0.1, z, xb, gy + 0.1, z, 0.05);
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(wd, 2.9), mesh); pl.position.set(cx, gy + 1.55, z); group.add(pl);
        addOBB(cx, z, wd / 2, 0.15, 0);
      }
      signMesh('BAY & GULL FLEET · GATE 3', 4.8, 0.9, fx, gy + 3.6, z + 0.05, 0, { bg: '#1f3a6a', fg: '#f6c36a' });
      for (const [gx, gz] of [[fx - 6.5, z], [fx - 3.8, z], [fx - 1.1, z], [fx + 1.7, z], [fx + 5.2, z]]) {
        const top = Math.abs(gx - fx) < open ? gy + 4.6 : gy + 3.08;
        sm.blob(gx, top + 0.12, gz, 0.16, 0.14, 0.28, hash2(gx | 0, 1, 2) * 3, 0xf4f4f0, 0xffffff, 0.02, gx | 0);
        sm.blob(gx, top + 0.3, gz + 0.16, 0.08, 0.08, 0.09, 0, 0xf4f4f0, 0xffffff, 0.02, 3);
        sm.c = 0x8a8e94; sm.box(gx, top + 0.16, gz - 0.02, 0.34, 0.06, 0.18, 0, true, false);
      }
      // docked ferry
      const by = 0.2, bz = -1276;
      sm.blob(fx, by + 0.7, bz, 4.2, 1.5, 12, 0, 0x1f3a6a, 0x2e5a9a, 0.04, 5);
      sm.c = 0xf4f0e8; sm.box(fx, by + 1.6, bz + 1, 7, 2.2, 14, 0, true, true); sm.box(fx, by + 3.8, bz + 2, 5.6, 1.8, 8, 0, true, true);
      sm.c = 0xf6c36a; sm.box(fx, by + 3.0, bz + 1, 7.05, 0.25, 14.05, 0, true, false);
      addOBB(fx, bz, 4.3, 12, 0);
    }
    // obstructions & ledges for skating / bike lines: bollards at the pier heads, planters, benches facing the bay
    const piers = [580, 680, 780, 886, 1106];
    for (const px of piers) for (const s of [-1, 1]) {
      const x = px + s * 7, z = -1179.5, g = P(x, z);
      sm.c = 0x2a2a30; sm.cyl(x, g, z, 0.28, 0.24, 0.85, 8, 0, true); sm.c = 0xf2b632; sm.cyl(x, g + 0.62, z, 0.25, 0.25, 0.1, 8, 0, false);
      col.addCircle(x, z, 0.32, { landmark: true });
    }
    const planter = (x, z, w2, d2) => {
      const g = P(x, z);
      sm.c = 0xb9b2a6; sm.box(x, g, z, w2, 0.6, d2, 0, true, true);
      sm.blob(x, g + 0.85, z, w2 * 0.42, 0.45, d2 * 0.42, 0, 0x3f7a3a, 0x5fa84a, 0.25, x | 0);
      addOBB(x, z, w2 / 2, d2 / 2, 0);
    };
    for (const [x, z, w2, d2] of [[800, -1158, 5, 1.6], [860, -1158, 5, 1.6], [944, -1160, 1.6, 5], [990, -1157, 5, 1.6], [618, -1166, 4, 1.6], [742, -1166, 4, 1.6], [1145, -1167, 4, 1.6], [1188, -1167, 4, 1.6]]) planter(x, z, w2, d2);
    const bench = (x, z) => {
      const g = P(x, z);
      sm.c = 0x6a4a2e; sm.box(x, g + 0.42, z, 2.2, 0.1, 0.55, 0, true, false); sm.box(x, g + 0.5, z + 0.25, 2.2, 0.45, 0.08, 0, true, false);
      sm.c = 0x2a2833; for (const s of [-0.9, 0.9]) sm.box(x + s, g, z, 0.1, 0.42, 0.45, 0, true, false);
      addOBB(x, z, 1.1, 0.3, 0);
    };
    for (let x = 542; x < 1250; x += 24) if (!piers.concat([1206]).some(px => Math.abs(px - x) < 11) && Math.abs(x - 965) > 6) bench(x, -1176);
  }
  // ================================================================ east edge: Central Freeway viaduct + dead-end stub barricades
  if (L.eastEdge) {
    const EE = L.eastEdge, F = EE.fwy, CONC = 0xb4ada2, RD = (x, z) => H(x, z) + R_LIFT;
    const cone = (x, z) => {
      const g = RD(x, z);
      sm.c = 0x222226; sm.box(x, g, z, 0.5, 0.05, 0.5, 0, true, false);
      sm.c = 0xf26a1b; sm.cyl(x, g + 0.05, z, 0.22, 0.04, 0.72, 8, 0, true);
      sm.c = 0xf4f4f0; sm.cyl(x, g + 0.36, z, 0.14, 0.11, 0.12, 8, 0, false);
    };
    const krail = (x, z0, z1) => { // jersey barrier run along z
      for (let z = z0; z < z1 - 0.1; z += 3.6) {
        const za = z, zb = Math.min(z + 3.5, z1), zc = (za + zb) / 2, g = RD(x, zc);
        sm.c = 0xcfcac1; sm.box(x, g, zc, 0.62, 0.32, zb - za, 0, true, false); sm.box(x, g + 0.32, zc, 0.3, 0.52, zb - za, 0, true, false);
        sm.c = 0xf26a1b; sm.box(x, g + 0.62, zc, 0.32, 0.1, (zb - za) * 0.5, 0, true, false);
      }
    };
    const post = (x, z, h, c = 0x8a8e94) => { sm.c = c; sm.cyl(x, H(x, z), z, 0.06, 0.06, h, 6, 0, true); };
    for (const s of EE.stubs) {
      const xb = s.x1 + 0.6, zc = s.z, half = (s.c1 - s.c0) / 2, W = -Math.PI / 2;
      // DEAD END diamond at the mouth, facing traffic on Polk
      { const x = EE.front + 1.2, z = s.r0 - 1.6; post(x, z, 2.6); signMesh('DEAD END', 1.2, 1.2, x - 0.08, H(x, z) + 2.9, z, W, { bg: '#f2c230', fg: '#1a1a1a' }); }
      for (let i = 0; i < 5; i++) cone(s.x1 - 2.5 - (i % 2) * 1.6, s.r0 + 1.5 + (s.r1 - s.r0 - 3) * i / 4);
      if (s.kind === 'jersey') {
        krail(xb, s.c0 - 0.5, s.c1 + 0.5);
        const x = s.x1 - 1.2, g = RD(x, zc);
        sm.c = 0xf4f0e8; for (const dz of [-1.1, 1.1]) sm.box(x, g, zc + dz, 0.12, 1.1, 0.12, 0, true, false);
        signMesh('ROAD CLOSED', 3, 1.1, x - 0.1, g + 1.6, zc, W, { bg: '#f4f0e8', fg: '#1a1a1a' });
      } else if (s.kind === 'berm') {
        krail(xb, s.c0 - 0.5, s.c1 + 0.5);
        for (let i = 0; i < 3; i++) { const x = xb + 5 + i * 6, g = H(x, zc); sm.blob(x, g + 0.6, zc + (i - 1) * 2, 4.6, 2.8 - i * 0.4, half + 1, 0.1 * i, 0x6b5238, 0x8c6c44, 0.25, (x | 0) + i); }
        signMesh('END OF ROADWAY', 2.6, 0.8, s.x1 - 0.9, RD(s.x1, zc) + 1.3, zc, W, { bg: '#f4f0e8', fg: '#1a1a1a' });
        post(s.x1 - 0.8, zc - 1, 1.2); post(s.x1 - 0.8, zc + 1, 1.2);
      } else if (s.kind === 'construction') {
        // orange-mesh fence on posts across the corridor, an excavator, pipe stack and a site toilet behind it
        for (let z = s.c0 - 0.5; z <= s.c1 + 0.5; z += 3) post(xb, z, 2.2, 0x9a9ea4);
        sm.c = 0xf26a1b; sm.box(xb, H(xb, zc) + 0.15, zc, 0.06, 1.7, s.c1 - s.c0 + 1, 0, true, false);
        signMesh('CONSTRUCTION · NO THRU TRAFFIC', 4.4, 0.9, xb - 0.1, H(xb, zc) + 1.1, zc, W, { bg: '#f26a1b', fg: '#1a1a1a' });
        { const x = xb + 9, z = zc - half * 0.35, g = H(x, z);
          sm.c = 0x2a2a2e; sm.box(x, g, z - 1.2, 3.8, 0.8, 0.8, 0, true, false); sm.box(x, g, z + 1.2, 3.8, 0.8, 0.8, 0, true, false);
          sm.c = 0xf2b632; sm.box(x, g + 0.8, z, 3.2, 1.4, 2.8, 0, true, false); sm.box(x + 0.5, g + 2.2, z - 0.6, 1.6, 1.5, 1.4, 0, true, false);
          sm.beam(x - 1, g + 2.0, z + 0.6, x - 4, g + 5.2, z + 0.6, 0.35); sm.beam(x - 4, g + 5.2, z + 0.6, x - 6.2, g + 1.6, z + 0.6, 0.3);
          sm.c = 0x3a3a3e; sm.box(x - 6.4, g + 0.6, z + 0.6, 1.2, 1.0, 1.4, 0, true, false); }
        sm.c = 0x7a7f86; for (let i = 0; i < 4; i++) { const x = xb + 4, z = zc + half * 0.4, g = H(x, z) + 0.5 + (i > 2 ? 0.85 : 0); sm.beam(x + (i % 3) * 0.95 - 1, g, z - 3, x + (i % 3) * 0.95 - 1, g, z + 3, 0.45); }
        { const x = xb + 3, z = zc - half + 2, g = H(x, z); sm.c = 0x2f6ab0; sm.box(x, g, z, 1.2, 2.3, 1.2, 0, true, false); }
      } else {
        // sawhorse barricades with striped boards, a lit arrow board, and K-rail behind
        for (let z = s.r0 + 1; z < s.r1 - 1; z += 2.6) {
          const x = s.x1 - 0.8, g = RD(x, z + 1);
          sm.c = 0x5a5a60; for (const dz of [0.1, 2.0]) sm.box(x, g, z + dz, 0.5, 1.0, 0.08, 0, true, false);
          for (const [dy, c] of [[0.95, 0xf26a1b], [0.62, 0xf4f0e8]]) { sm.c = c; sm.box(x, g + dy, z + 1.05, 0.06, 0.22, 2.3, 0, true, false); }
        }
        krail(xb + 0.4, s.c0 - 0.5, s.c1 + 0.5);
        const x = xb + 3, g = H(x, zc);
        sm.c = 0x2a2a2e; sm.box(x, g, zc, 1.4, 0.7, 2.2, 0, true, false); sm.box(x, g + 0.7, zc, 0.2, 1.4, 0.2, 0, true, false);
        sm.box(x - 0.1, g + 2.0, zc, 0.12, 1.3, 2.6, 0, true, false);
        fm.c = 0xffb02a; for (let i = -3; i <= 3; i++) fm.box(x - 0.2, g + 2.55 + (Math.abs(i) < 2 ? 0 : (Math.abs(i) - 1) * 0.12 * (i < 0 ? 1 : -1)), zc + i * 0.32, 0.05, 0.16, 0.16, 0, true, false);
      }
    }
    if (F) {
      const { x0, x1 } = F, xm = (x0 + x1) / 2, TH = 1.6;
      const parts = L.pierRects.filter(p => p.fwy);
      const Yat = z => { for (const p of parts) if (z >= p.z0 - 1e-6 && z <= p.z1 + 1e-6) return deckY(p, xm, z); return null; };
      for (const p of parts) {
        const Y = z => deckY(p, xm, z), ramp = p.fwy === 'ramp';
        sm.c = 0x4e4c54; dq(sm, [x0, Y(p.z0), p.z0], [x0, Y(p.z1), p.z1], [x1, Y(p.z1), p.z1], [x1, Y(p.z0), p.z0]);
        const steps = Math.max(1, Math.ceil((p.z1 - p.z0) / 8));
        for (let i = 0; i < steps; i++) {
          const za = p.z0 + (p.z1 - p.z0) * i / steps, zb = p.z0 + (p.z1 - p.z0) * (i + 1) / steps;
          for (const x of [x0, x1]) {
            const ba = ramp ? H(x, za) - 0.3 : Y(za) - TH, bb = ramp ? H(x, zb) - 0.3 : Y(zb) - TH;
            sm.c = CONC; dq(sm, [x, ba, za], [x, bb, zb], [x, Y(zb) - 0.02, zb], [x, Y(za) - 0.02, za]);
          }
          if (!ramp) { sm.c = 0x8a857c; dq(sm, [x0, Y(za) - TH, za], [x1, Y(za) - TH, za], [x1, Y(zb) - TH, zb], [x0, Y(zb) - TH, zb]); }
          // jersey barriers both edges
          for (const [xo, xi] of [[x0, x0 + 0.6], [x1, x1 - 0.6]]) {
            sm.c = 0xc9c4bb;
            dq(sm, [xi, Y(za), za], [xi, Y(zb), zb], [xi, Y(zb) + 0.85, zb], [xi, Y(za) + 0.85, za]);
            dq(sm, [xo, Y(za) + 0.85, za], [xo, Y(zb) + 0.85, zb], [xi, Y(zb) + 0.85, zb], [xi, Y(za) + 0.85, za]);
            dq(sm, [xo, Y(za) - 0.02, za], [xo, Y(zb) - 0.02, zb], [xo, Y(zb) + 0.85, zb], [xo, Y(za) + 0.85, za]);
          }
          // lane paint: edge lines, double-yellow median, dashed lane dividers
          const stripe = (x, w, c, za2, zb2) => { dm.c = c; dm.flat(x - w, Y(za2) + 0.03, za2, x + w, Y(za2) + 0.03, za2, x + w, Y(zb2) + 0.03, zb2, x - w, Y(zb2) + 0.03, zb2); };
          stripe(x0 + 1.5, 0.08, 0xf4f4f0, za, zb); stripe(x1 - 1.5, 0.08, 0xf4f4f0, za, zb);
          stripe(xm - 0.22, 0.07, 0xf2c230, za, zb); stripe(xm + 0.22, 0.07, 0xf2c230, za, zb);
          for (const x of [xm - 5.9, xm + 5.9]) stripe(x, 0.08, 0xf4f4f0, za, za + (zb - za) * 0.4);
        }
        if (ramp) { // retaining-wall end where the ramp meets the viaduct
          const zj = Math.abs(p.z1 - F.foot) < 1 ? p.z0 : p.z1, y = Y(zj);
          sm.c = CONC; dq(sm, [x0, H(x0, zj) - 0.3, zj], [x1, H(x1, zj) - 0.3, zj], [x1, y - TH + 0.02, zj], [x0, y - TH + 0.02, zj]);
        }
      }
      // column bents + light poles along the elevated part
      const [zS, zN] = F.deck;
      for (let z = zS - 6; z > zN; z -= 30) {
        const y = Yat(z) - TH;
        sm.c = 0xa39d92;
        for (const x of [x0 + 3.2, x1 - 3.2]) sm.cyl(x, H(x, z) - 0.3, z, 1.0, 0.9, y - H(x, z) + 0.3, 10, 0, false);
        sm.box(xm, y - 1.3, z, x1 - x0 - 1, 1.3, 2.2, 0, false, false);
      }
      for (let z = F.foot - 20; z > F.end + 20; z -= 60) {
        const y = Yat(z); if (y == null) continue;
        sm.c = 0x7a7f86; sm.cyl(xm, y, z, 0.18, 0.14, 9, 6, 0, true);
        sm.beam(xm, y + 8.8, z, xm - 2.6, y + 9.2, z, 0.12); sm.beam(xm, y + 8.8, z, xm + 2.6, y + 9.2, z, 0.12);
        fm.c = 0xffe2a0; fm.box(xm - 2.8, y + 8.95, z, 0.7, 0.18, 0.35, 0, false, true); fm.box(xm + 2.8, y + 8.95, z, 0.7, 0.18, 0.35, 0, false, true);
        sm.c = 0x2a2a30; sm.box(xm, y, z, 0.7, 0.85, 1.4, 0, true, false); col.addCircle(xm, z, 0.6, { landmark: true });
      }
      // ground under the viaduct: dark paving between the bents
      for (let z = zN; z < zS; z += 10) {
        const za = z, zb = Math.min(z + 10, zS); dm.c = 0x55535a;
        dm.flat(x0, H(x0, za) + 0.06, za, x1, H(x1, za) + 0.06, za, x1, H(x1, zb) + 0.06, zb, x0, H(x0, zb) + 0.06, zb);
      }
      // overhead gantries: freeway name heading north, last exit before the deck ends
      const gantry = (z, text, sub) => {
        const y = Yat(z); if (y == null) return;
        sm.c = 0x7a7f86; for (const x of [x0 + 0.9, x1 - 0.9]) { sm.box(x, y + 0.85, z, 0.4, 6.4, 0.4, 0, true, false); col.addCircle(x, z, 0.3, { landmark: true }); }
        sm.box(xm, y + 6.8, z, x1 - x0 - 1.4, 0.5, 0.5, 0, true, false);
        signMesh(text, 9, 1.8, xm + 5.5, y + 5.2, z + 0.32, 0, { bg: '#1e6b3a', fg: '#f6f6f0' });
        if (sub) signMesh(sub, 7, 1.6, xm - 5.5, y + 5.2, z + 0.32, 0, { bg: '#1e6b3a', fg: '#f6f6f0' });
      };
      gantry(F.deck[0] - 20, (F.name || 'CENTRAL FWY') + ' · NORTH', 'NO EXIT TO EAST');
      gantry(F.deck[1] + 60, 'BROADWAY · LAST EXIT', 'FREEWAY ENDS 1/4 MI');
      { const x = x0 - 2.4, z = F.foot - 3; post(x, z, 3.2); col.addCircle(x, z, 0.2, { landmark: true }); signMesh((F.name || 'CENTRAL FWY') + ' ↑', 3.4, 1.1, x, H(x, z) + 3.6, z, 0, { bg: '#1e6b3a', fg: '#f6f6f0' }); }
      lm.central_freeway = { x: xm, z: (F.foot + F.end) / 2, from: F.foot, to: F.end };
    }
  }
  lm.sharon_meadow = { x: cfg.landmarks.sharon_meadow.x, z: cfg.landmarks.sharon_meadow.z };

  {
    const pls = L.buildings.filter(b => b.style === 'painted_lady');
    lm.painted_ladies = pls.length ? { x: pls.reduce((s, b) => s + b.x, 0) / pls.length, z: pls.reduce((s, b) => s + b.z, 0) / pls.length } : { x: cfg.landmarks.painted_ladies.at[0], z: cfg.landmarks.painted_ladies.at[1] };
  }

  // ================================================================ University of the City: fountain, benches, corporate art, skate-able ledges + rails
  if (L.campus) {
    const C = L.campus, PR = C.props || {}, P = (x, z) => H(x, z) + S_LIFT;
    const GRANITE = 0xb7b1a8, BRONZE = 0x8a6a3a, STEEL = 0x9aa0a6;
    lm.university = { x: C.x, z: C.z };
    { // two-tier fountain on a granite basin (collider added in layout)
      const { x, z, r } = C.fountain, g = P(x, z);
      sm.c = GRANITE; sm.cyl(x, g, z, r, r, 0.62, 20, 0, true);
      sm.c = 0x5fa8c8; sm.cyl(x, g + 0.5, z, r - 0.35, r - 0.35, 0.08, 20, 0, true);
      sm.c = GRANITE; sm.cyl(x, g + 0.55, z, 0.55, 0.4, 1.4, 10, 0, true); sm.cyl(x, g + 1.9, z, 1.7, 0.6, 0.35, 14, 0, true);
      sm.c = 0x7cc0dc; sm.cyl(x, g + 2.2, z, 1.5, 1.5, 0.05, 14, 0, true);
      sm.c = GRANITE; sm.cyl(x, g + 2.2, z, 0.22, 0.14, 1.0, 8, 0, true);
      sm.c = 0xbfe4f2; sm.cyl(x, g + 3.2, z, 0.12, 0.3, 0.5, 8, 0, true);
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; sm.beam(x + Math.cos(a) * 0.3, g + 3.5, z + Math.sin(a) * 0.3, x + Math.cos(a) * 1.35, g + 2.25, z + Math.sin(a) * 1.35, 0.05); }
    }
    for (const [x, z, r] of PR.benches || []) {
      const g = P(x, z), s = Math.sin(r), c = Math.cos(r);
      sm.c = 0x6a4a2e; sm.box(x, g + 0.42, z, 1.8, 0.1, 0.55, r, true, false); sm.box(x - s * 0.25, g + 0.5, z - c * 0.25, 1.8, 0.45, 0.08, r, true, false);
      sm.c = 0x2a2833; for (const o of [-0.75, 0.75]) sm.box(x + c * o, g, z - s * o, 0.1, 0.42, 0.45, r, true, false);
    }
    const ring = (x, y, z, R0, ax, ay, az, bx, by, bz, rad, n = 20, span = TAU) => { // arc spanned by unit vectors a,b
      for (let k = 0; k < n; k++) {
        const a0 = k / n * span, a1 = (k + 1) / n * span, c0 = Math.cos(a0) * R0, s0 = Math.sin(a0) * R0, c1 = Math.cos(a1) * R0, s1 = Math.sin(a1) * R0;
        sm.beam(x + ax * c0 + bx * s0, y + ay * c0 + by * s0, z + az * c0 + bz * s0, x + ax * c1 + bx * s1, y + ay * c1 + by * s1, z + az * c1 + bz * s1, rad);
      }
    };
    for (const a of PR.art || []) {
      const [x, z] = a.at, g = P(x, z), rot = a.rot || 0;
      if (a.kind === 'armillary') { // bronze armillary sphere on a granite plinth (the photo's centrepiece)
        sm.c = GRANITE; sm.box(x, g, z, 2.4, 0.35, 2.4, 0, true, true); sm.box(x, g + 0.35, z, 1.6, 1.5, 1.6, 0, true, true); sm.box(x, g + 1.85, z, 1.9, 0.18, 1.9, 0, true, true);
        const cy = g + 3.6, R0 = 1.5, t = 0.41;
        sm.c = BRONZE; sm.cyl(x, g + 2.03, z, 0.3, 0.12, 0.3, 8, 0, true); sm.beam(x, g + 2.2, z, x, cy - R0, z, 0.07);
        ring(x, cy, z, R0, 1, 0, 0, 0, 0, 1, 0.07, 24);
        ring(x, cy, z, R0, 0, 1, 0, 0, 0, 1, 0.07, 24);
        ring(x, cy, z, R0 * 0.97, 1, 0, 0, 0, 1, 0, 0.06, 24);
        ring(x, cy, z, R0 * 0.94, Math.cos(t), Math.sin(t), 0, 0, 0, 1, 0.1, 24);
        sm.c = 0x5f7f6a; sm.beam(x - Math.sin(t) * 1.9, cy + Math.cos(t) * 1.9, z, x + Math.sin(t) * 1.9, cy - Math.cos(t) * 1.9, z, 0.05);
        sm.c = BRONZE; sm.cyl(x, cy - 0.18, z, 0.2, 0.2, 0.36, 10, 0, true);
        signMesh('ARMILLARY · GIFT OF THE CLASS OF 1998', 1.5, 0.3, x, g + 1.1, z + 0.81, 0, { bg: '#3a3630', fg: '#e8d8b0' });
      } else if (a.kind === 'arcs') { // red steel corporate sculpture: three nested arcs, sponsor plaque
        const ux = Math.cos(rot), uz = -Math.sin(rot);
        sm.c = 0x3a3a40; sm.box(x, g, z, 6.6, 0.25, 1.4, rot, true, false);
        [[2.9, 0.22, 0xc8322a], [2.2, 0.18, 0xd8452f], [1.5, 0.15, 0xe8602c]].forEach(([R0, rad, c], i) => {
          sm.c = c; const off = (i - 1) * 0.35, ox = x - Math.sin(rot) * off, oz = z - Math.cos(rot) * off;
          ring(ox, g + 0.25, oz, R0, ux, 0, uz, 0, 1, 0, rad, 12, Math.PI);
        });
        signMesh('"ASCENT" · A GIFT OF PACIFIC MERIDIAN BANK', 2.2, 0.36, x + Math.sin(rot) * 0.72, g + 0.6, z + Math.cos(rot) * 0.72, rot, { bg: '#1d1c22', fg: '#e8d8b0' });
      }
    }
    for (const [x0, z0, x1, z1, n] of PR.bollards || []) for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0.5, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, g = P(x, z);
      sm.c = 0x3a3a40; sm.cyl(x, g, z, 0.2, 0.17, 0.95, 8, 0, true); sm.c = STEEL; sm.cyl(x, g + 0.8, z, 0.18, 0.18, 0.06, 8, 0, false);
    }
    for (const [x, z, w, d, r] of PR.planters || []) { // waist-high concrete ledges with greenery: skate/bike obstacles
      const g = P(x, z) - 0.1;
      sm.c = 0xb9b2a6; sm.box(x, g, z, w, 0.65, d, r || 0, true, true);
      sm.c = 0x8f897e; sm.box(x, g + 0.65, z, w + 0.1, 0.06, d + 0.1, r || 0, true, false);
      sm.blob(x, g + 0.85, z, w * 0.44, 0.4, d * 0.4, r || 0, 0x3f7a3a, 0x5fa84a, 0.25, x | 0);
    }
    for (const [x0, z0, x1, z1] of PR.rails || []) { // galvanized handrails that follow the slope (grind rails)
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 2.5));
      sm.c = STEEL;
      for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; sm.cyl(x, P(x, z), z, 0.045, 0.045, 0.9, 6, 0, true); }
      for (let i = 0; i < n; i++) {
        const xa = x0 + (x1 - x0) * i / n, za = z0 + (z1 - z0) * i / n, xb = x0 + (x1 - x0) * (i + 1) / n, zb = z0 + (z1 - z0) * (i + 1) / n;
        sm.beam(xa, P(xa, za) + 0.9, za, xb, P(xb, zb) + 0.9, zb, 0.05);
      }
    }
    if (PR.sign) { // granite monument sign by the east entrance
      const [x, z] = PR.sign.at, r = PR.sign.rot || 0, g = P(x, z), s = Math.sin(r), c = Math.cos(r);
      sm.c = GRANITE; sm.box(x, g - 0.2, z, 5.2, 1.7, 0.7, r, true, true); sm.c = 0x8f897e; sm.box(x, g + 1.5, z, 5.4, 0.12, 0.8, r, true, false);
      for (const k of [1, -1]) signMesh(PR.sign.text || C.name.toUpperCase(), 4.6, 0.75, x + s * 0.36 * k, g + 0.85, z + c * 0.36 * k, k > 0 ? r : r + Math.PI, { bg: '#2e2a26', fg: '#f0e2c0' });
    }
    // globe lamps along the promenade
    for (const p of C.paved.slice(0, 1)) for (let x = p.x0 + 8; x < p.x1 - 4; x += 16) for (const z of [p.z0 + 0.6, p.z1 - 0.6]) {
      if (Math.abs(x - C.x) < 15) continue;
      const g = P(x, z); sm.c = 0x23232b; sm.cyl(x, g, z, 0.1, 0.07, 3.8, 6, 0, true); sm.c = 0xf4efe0; sm.cyl(x, g + 3.8, z, 0.28, 0.28, 0.45, 8, 0, true);
      col.addCircle(x, z, 0.18, { landmark: true });
    }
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
