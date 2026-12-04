// Props merged per 200 m cell: trees, street lamps (+ light pools), signal poles, park benches.
import * as THREE from 'three';
import { MeshBuilder, mixHex, hash2 } from './util.js';
import { CELL, CELL_X0, CELL_Z0, NCX, NCZ, TREE } from './layout.js';
import { GB, S_LIFT } from './ground.js';

const cellOf = (x, z) => { const i = Math.floor((x - CELL_X0) / CELL), j = Math.floor((z - CELL_Z0) / CELL); return i < 0 || j < 0 || i >= NCX || j >= NCZ ? -1 : j * NCX + i; };
const LEAF_TOP = [0xb9ee5c, 0x9fe04a, 0xa6e866, 0x8fd84a, 0xc7f26a], LEAF_BOT = [0x4f9a3a, 0x3f8a3a, 0x58a53e, 0x468f3c, 0x62ac3f];
const TRUNK = 0x6b4a34;

function addTree(mb, t, terrain) {
  const y = terrain.heightAt(t.x, t.z) - 0.15, s = t.s, v = t.v, rot = v * 6.28, k = t.k, vi = Math.floor(v * 5) % 5, sd = Math.floor(v * 1000);
  mb.tile = 0;
  switch (k) {
    case TREE.cypress: {
      mb.c = 0x4a3a2a; mb.cyl(t.x, y, t.z, 0.25 * s, 0.2 * s, 1.6 * s, 5, 0, false);
      mb.blob(t.x, y + 4.2 * s, t.z, 1.7 * s, 4.0 * s, 1.7 * s, rot, 0x16392c, 0x356c46, 0.14, sd);
      mb.blob(t.x, y + 7.2 * s, t.z, 1.1 * s, 2.4 * s, 1.1 * s, rot, 0x1d4a37, 0x3f7a50, 0.14, sd + 1);
      break;
    }
    case TREE.euc: {
      mb.c = 0x8a7a68; mb.cyl(t.x, y, t.z, 0.3 * s, 0.14 * s, 8 * s, 5, 0, false);
      const gx = [0x5f8a62, 0x6f9a70, 0x7aa87a];
      mb.blob(t.x + 0.4 * s, y + 8.2 * s, t.z, 2.1 * s, 1.5 * s, 2.0 * s, rot, 0x4f7a58, gx[vi % 3], 0.25, sd);
      mb.blob(t.x - 1.0 * s, y + 6.4 * s, t.z + 0.6 * s, 1.5 * s, 1.2 * s, 1.5 * s, rot, 0x4f7a58, gx[(vi + 1) % 3], 0.25, sd + 2);
      break;
    }
    case TREE.pine: {
      mb.c = 0x5a4030; mb.cyl(t.x, y, t.z, 0.25 * s, 0.18 * s, 1.5 * s, 5, 0, false);
      for (let i = 0; i < 3; i++) { mb.c = mixHex(0x1e5a3a, 0x3a8a52, i / 3 + v * 0.2); mb.cyl(t.x, y + (1.2 + i * 1.7) * s, t.z, (2.4 - i * 0.65) * s, 0.12 * s, 2.5 * s, 7, rot, false); }
      break;
    }
    case TREE.palm: {
      mb.c = 0x9a7d5a; mb.cyl(t.x, y, t.z, 0.28 * s, 0.17 * s, 6.5 * s, 6, 0, true);
      mb.c = 0x4fb04a;
      for (let i = 0; i < 6; i++) { const a = rot + i * 1.047, dx = Math.cos(a), dz = Math.sin(a); mb.beam(t.x, y + 6.5 * s, t.z, t.x + dx * 3.2 * s, y + 5.4 * s, t.z + dz * 3.2 * s, 0.35); }
      break;
    }
    case TREE.cherry: {
      mb.c = 0x5a4034; mb.cyl(t.x, y, t.z, 0.2 * s, 0.14 * s, 2.0 * s, 5, 0, false);
      const pc = [0xf7c0d6, 0xf3a9c8, 0xfbd2e2];
      mb.blob(t.x, y + 3.2 * s, t.z, 2.2 * s, 1.5 * s, 2.2 * s, rot, 0xd8809f, pc[vi % 3], 0.2, sd);
      mb.blob(t.x + 1.1 * s, y + 2.8 * s, t.z - 0.6 * s, 1.4 * s, 1.1 * s, 1.4 * s, rot, 0xd8809f, pc[(vi + 1) % 3], 0.2, sd + 1);
      break;
    }
    case TREE.oak: {
      mb.c = TRUNK; mb.cyl(t.x, y, t.z, 0.4 * s, 0.28 * s, 2.4 * s, 6, 0, false);
      mb.blob(t.x, y + 4.4 * s, t.z, 3.3 * s, 2.3 * s, 3.3 * s, rot, 0x3f8a3a, LEAF_TOP[vi], 0.2, sd);
      mb.blob(t.x + 1.6 * s, y + 3.6 * s, t.z + 0.8 * s, 2.0 * s, 1.5 * s, 2.0 * s, rot, 0x3f8a3a, LEAF_TOP[(vi + 2) % 5], 0.2, sd + 1);
      break;
    }
    default: { // round street tree
      mb.c = TRUNK; mb.cyl(t.x, y, t.z, 0.2 * s, 0.14 * s, 2.5 * s, 5, 0, false);
      mb.blob(t.x, y + 4.0 * s, t.z, 2.1 * s, 1.8 * s, 2.1 * s, rot, LEAF_BOT[vi], LEAF_TOP[vi], 0.22, sd);
      mb.blob(t.x + 0.9 * s, y + 3.2 * s, t.z + 0.5 * s, 1.4 * s, 1.2 * s, 1.4 * s, rot, LEAF_BOT[(vi + 1) % 5], LEAF_TOP[(vi + 3) % 5], 0.22, sd + 1);
    }
  }
}

export function buildProps(L, terrain, cfg) {
  const out = []; for (let i = 0; i < NCX * NCZ; i++) out.push(null);
  const get = (i) => out[i] || (out[i] = { mb: new MeshBuilder(false, 1024), lamps: new MeshBuilder(false, 256), glow: new GB() });
  const white = new THREE.Color(1, 1, 1);
  const SW = cfg.sidewalk;

  for (let ci = 0; ci < NCX * NCZ; ci++) {
    const c = L.cells[ci];
    if (!c.trees.length && !c.lamps.length && !c.signals.length) continue;
    const o = get(ci), mb = o.mb;
    for (const t of c.trees) addTree(mb, t, terrain);
    for (const lp of c.lamps) {
      const y = terrain.heightAt(lp.x, lp.z) + S_LIFT, wharf = lp.style === 'wharf';
      mb.tile = 0; mb.c = wharf ? 0x1f4a35 : 0x2a2833; mb.cyl(lp.x, y, lp.z, wharf ? 0.14 : 0.11, 0.07, 5.4, wharf ? 8 : 5, 0, false);
      if (wharf) {
        mb.cyl(lp.x, y, lp.z, 0.24, 0.16, 0.7, 8, 0, true);
        mb.beam(lp.x, y + 4.1, lp.z, lp.x + 0.75, y + 4.1, lp.z, 0.04); mb.beam(lp.x, y + 2.7, lp.z, lp.x + 0.75, y + 2.7, lp.z, 0.04);
        mb.c = lp.banner ? 0xb8321f : 0x23406a; mb.box(lp.x + 0.42, y + 2.75, lp.z, 0.62, 1.3, 0.03, 0, true, false);
        mb.c = 0xf6c36a; mb.box(lp.x + 0.42, y + 3.35, lp.z, 0.62, 0.12, 0.035, 0, false, false);
        mb.c = 0x1f4a35;
      }
      const hx = lp.x + lp.dx * 1.2, hz = lp.z + lp.dz * 1.2;
      mb.beam(lp.x, y + 5.3, lp.z, hx, y + 5.5, hz, 0.1);
      o.lamps.c = 0xffd9a0; o.lamps.box(hx, y + 5.38, hz, 0.5, 0.14, 0.5, 0, false, true);
      const gy = terrain.heightAt(hx, hz) + S_LIFT + 0.04, r = 5.5;
      const g = o.glow, base = g.k;
      g.v(hx - r, gy, hz - r, 0, 1, 0, 0, 0, white); g.v(hx + r, gy, hz - r, 0, 1, 0, 1, 0, white); g.v(hx + r, gy, hz + r, 0, 1, 0, 1, 1, white); g.v(hx - r, gy, hz + r, 0, 1, 0, 0, 1, white);
      g.tri(base, base + 2, base + 1); g.tri(base, base + 3, base + 2);
    }
    for (const n of c.signals) {
      const wA = L.roads.wA[n.gi], wS = L.roads.wS[n.gj];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const px = n.x + sx * (wA / 2 + 1.0), pz = n.z + sz * (wS / 2 + 1.0), y = terrain.heightAt(px, pz) + S_LIFT;
        mb.tile = 0; mb.c = 0x33323c; mb.cyl(px, y, pz, 0.12, 0.09, 5.6, 6, 0, true);
        mb.c = 0x1d1c24;
        mb.box(px, y + 3.55, pz, 0.44, 1.1, 0.44, 0, true, false);
      }
    }
  }

  // park benches + lamps in small parks
  for (const p of L.parks) {
    if (p.kind !== 'small' || !p.blk || p.plaza || p.blk.park.campus) continue; // the campus draws its own (landmarks.js)
    const blk = p.blk, ci = cellOf(blk.cx, blk.cz); if (ci < 0) continue;
    const o = get(ci), mb = o.mb;
    const bench = (x, z, rot) => {
      const y = terrain.heightAt(x, z);
      mb.tile = 0; mb.c = 0x7a5a3a; mb.box(x, y + 0.42, z, 1.7, 0.1, 0.5, rot, true, false); mb.box(x, y + 0.5, z, 1.7, 0.45, 0.08, rot, true, false);
      mb.c = 0x2a2833; for (const s of [-0.7, 0.7]) mb.box(x + Math.cos(rot) * s, y, z - Math.sin(rot) * s, 0.1, 0.42, 0.4, rot, true, false);
    };
    const cx = blk.cx, cz = blk.cz;
    bench(cx - 4.2, cz + 3.2, 0); bench(cx + 4.2, cz - 3.2, Math.PI); bench(cx + 3.2, cz + 4.2, Math.PI / 2); bench(cx - 3.2, cz - 4.2, -Math.PI / 2);
    // fountain / gazebo at the center
    const y = terrain.heightAt(cx, cz);
    mb.c = 0xd8d0c4; mb.cyl(cx, y, cz, 1.6, 1.4, 0.5, 10, 0, true); mb.c = 0x6fb8d8; mb.cyl(cx, y + 0.45, cz, 1.3, 1.3, 0.05, 10, 0, true);
    mb.c = 0xd8d0c4; mb.cyl(cx, y + 0.5, cz, 0.18, 0.12, 1.2, 6, 0, true);
  }
  return out.map(o => o && { solid: o.mb.n ? o.mb.toGeometry() : null, lamps: o.lamps.n ? o.lamps.toGeometry() : null, glow: o.glow.k ? o.glow.geo() : null });
}

// Instanced signal bulbs: 8 heads x 3 bulbs per signalised intersection.
export function buildSignalBulbs(L, terrain) {
  const nodes = L.signalNodes, count = nodes.length * 24;
  const geo = new THREE.PlaneGeometry(0.2, 0.2);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color(0x222222);
  nodes.forEach((n, k) => {
    const wA = L.roads.wA[n.gi], wS = L.roads.wS[n.gj];
    let c = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const px = n.x + sx * (wA / 2 + 1.0), pz = n.z + sz * (wS / 2 + 1.0), y = terrain.heightAt(px, pz) + S_LIFT + 4.1;
      for (let a = 0; a < 2; a++) {
        const fx = a === 0 ? 0 : -sx, fz = a === 0 ? -sz : 0, off = 0.235;
        q.setFromAxisAngle(up, Math.atan2(fx, fz));
        for (let b = 0; b < 3; b++) {
          p.set(px + fx * off, y + (1 - b) * 0.3, pz + fz * off); m.compose(p, q, s);
          mesh.setMatrixAt(k * 24 + (c * 2 + a) * 3 + b, m); mesh.setColorAt(k * 24 + (c * 2 + a) * 3 + b, col);
        }
      }
      c++;
    }
  });
  mesh.frustumCulled = false; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  return mesh;
}
