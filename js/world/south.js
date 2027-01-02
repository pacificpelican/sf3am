import { hash2 } from './util.js';
import { SURF } from './collide.js';

export function buildSouthEdge(cfg, terrain, { colliders, raster, plazas, placeFree, eastEdge, buildings: city = [] }) {
  const E = cfg.southEdge;
  if (!E) return null;
  const segments = [], buildings = [];
  const add = (x0, z0, x1, z1, kind, height) => {
    segments.push({ x0, z0, x1, z1, kind, height });
    const vertical = x0 === x1, len = Math.hypot(x1 - x0, z1 - z0);
    colliders.addOBB((x0 + x1) / 2, (z0 + z1) / 2, vertical ? 1.2 : len / 2 + 1.2, vertical ? len / 2 + 1.2 : 1.2, 0, { landmark: true, southEdge: kind });
    if (kind === 'rock') colliders.addOBB((x0 + x1) / 2, (z0 + z1) / 2 + 3, vertical ? 9 : len / 2 + 9, vertical ? len / 2 + 9 : 9, 0, { landmark: true, southEdge: kind });
  };
  for (let i = 0; i < E.sections.length; i++) {
    const s = E.sections[i], prev = E.sections[i - 1];
    if (prev && prev.z !== s.z) add(s.from, prev.z, s.from, s.z, s.kind === 'tower' ? 'wall' : s.kind, s.kind === 'tower' ? 18 : s.height);
    if (s.kind === 'tower') {
      const cuts = E.ends.filter(e => e.at[0] > s.from && e.at[0] < s.to).map(e => [e.at[0] - e.width / 2 - 4, e.at[0] + e.width / 2 + 4, e]);
      let x = s.from;
      const towers = (a, b, z) => {
        const n = Math.max(1, Math.round((b - a) / 95));
        for (let j = 0; j < n; j++) {
          const w = (b - a) / n, cx = a + (j + 0.5) * w;
          const open = z === s.z, clear = open && s.setbacks?.find(c => cx > c.from && cx < c.to);
          const front = clear ? clear.front : open ? z - 155 + hash2(cx | 0, z, 92) * 55 : z, depth = s.z + 94 - front;
          const building = placeFree('tower', cx, front + depth / 2, w + 0.4, depth, Math.PI, { force: true, floors: 18 + Math.floor(hash2(cx | 0, z, 91) * 13) });
          building.southEdge = true; buildings.push(building);
        }
      };
      for (const [a, b, e] of [...cuts, [s.to, s.to]]) {
        if (a > x) towers(x, a, s.z);
        if (e) {
          add(a, e.at[1], a, s.z + 25, 'wall', 14);
          add(b, e.at[1], b, s.z + 25, 'wall', 14);
          towers(a, b, s.z + 24);
        }
        x = b;
      }
    } else add(s.from, s.z, s.to, s.z, s.kind, s.height);
    // wall sections also seal the gaps between the last row of buildings, flush with their facades
    if (s.kind === 'wall') {
      const row = city.filter(b => !b.southEdge && b.row === 'N' && b.x + b.w / 2 > s.from && b.x - b.w / 2 < s.to && b.z + b.d / 2 > s.z - 20 && b.z + b.d / 2 <= s.z)
        .map(b => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, front: b.z - b.d / 2 })).sort((a, b) => a.x0 - b.x0);
      for (let j = 1; j < row.length; j++) {
        const a = row[j - 1], b = row[j], gap = b.x0 - a.x1;
        if (gap > 0.6 && gap < 45) add(a.x1 - 0.2, Math.max(a.front, b.front) + 1.5, b.x0 + 0.2, Math.max(a.front, b.front) + 1.5, 'wall', Math.max(9, s.height - 3));
      }
    }
  }
  // Close the turn into Polk's existing tower wall.
  const last = E.sections[E.sections.length - 1], front = eastEdge?.front ?? last.to, turnZ = cfg.bounds.maxZ;
  const corner = placeFree('tower', front + 35, (turnZ + last.z) / 2, last.z - turnZ + 4, 70, -Math.PI / 2, { force: true, floors: 26 });
  corner.southEdge = true; buildings.push(corner);
  for (const s of E.buildings) {
    const b = placeFree(s.style, s.at[0], s.at[1], s.w, s.d, s.rot ?? Math.PI, { ...s, force: true });
    b.southEdge = true; buildings.push(b);
  }
  for (const p of E.paved) {
    plazas.push({ x0: p[0], z0: p[1], x1: p[2], z1: p[3], col: 0x99958c, closed: true });
    raster.fillRect(...p, SURF.plaza);
  }
  for (const e of E.ends) {
    add(e.at[0] - e.width / 2 - 4, e.at[1], e.at[0] + e.width / 2 + 4, e.at[1], e.kind, e.kind === 'rock' ? 12 : 2.4);
  }
  return { ...E, segments, buildings };
}

export function drawSouthEdge(E, terrain, sm, sign) {
  if (!E) return;
  const H = (x, z) => terrain.heightAt(x, z);
  for (const s of E.segments) {
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), n = Math.ceil(len / (s.kind === 'rock' ? 12 : 4));
    const dx = (s.x1 - s.x0) / n, dz = (s.z1 - s.z0) / n, rot = Math.atan2(-dz, dx);
    for (let i = 0; i < n; i++) {
      const x = s.x0 + (i + 0.5) * dx, z = s.z0 + (i + 0.5) * dz, y = H(x, z);
      if (s.kind === 'rock') {
        const r = hash2(x | 0, z | 0, 93);
        sm.blob(x, y + s.height * 0.28, z + 3, 9, s.height * (0.65 + r * 0.25), 9, r * 0.3, 0x777c80, 0xb6b5ae, 0.14, i + (x | 0));
      } else if (s.kind === 'hill') {
        const r = hash2(x | 0, z | 0, 94);
        sm.blob(x, y + 2, z + 3 + r * 4, 4.5 + r * 2, 5 + r * 7, 5 + r * 3, r * 1.5, 0x686c61, 0x999b84, 0.25, i + (x | 0));
      } else if (s.kind === 'woods' || s.kind === 'construction') {
        sm.c = s.kind === 'woods' ? 0x5a6458 : 0xf07829;
        sm.box(x, y - 0.2, z, Math.hypot(dx, dz) + 0.2, 2.5, 0.12, rot, true, false);
        sm.c = 0x777e79;
        sm.box(x - dx / 2, H(x - dx / 2, z - dz / 2) - 0.3, z - dz / 2, 0.14, 3.1, 0.14, 0, true, false);
        for (const h of [0.4, 2.4]) sm.beam(x - dx / 2, y + h, z - dz / 2, x + dx / 2, y + h, z + dz / 2, 0.08);
      } else {
        sm.c = s.kind === 'seawall' ? 0x7e8888 : s.kind === 'jersey' ? 0xc3beb3 : 0x827970;
        const bottom = s.kind === 'seawall' ? -7 : y - 1.5;
        sm.box(x, bottom, z, Math.hypot(dx, dz) + 0.2, y + s.height - bottom, 2.4, rot, true, false);
        sm.c = s.kind === 'jersey' ? 0xe97929 : 0xa9a49a;
        sm.box(x, y + s.height, z, Math.hypot(dx, dz) + 0.3, 0.3, 2.8, rot, true, false);
      }
    }
  }
  for (const e of E.ends) {
    const [x, z] = e.at;
    const signZ = z - (e.kind === 'rock' ? 8 : 2);
    sign(e.kind === 'rock' ? 'ROCKFALL - ROAD CLOSED' : e.kind === 'hill' ? 'STEEP SLOPE - NO ACCESS' : 'ROAD CLOSED', 4.5, 1, x, H(x, signZ) + 2.6, signZ, Math.PI, { bg: '#dbb44c', fg: '#242626' });
    if (e.kind === 'construction') {
      for (let i = 0; i < 5; i++) {
        const cx = x - e.width / 2 + 2 + i * (e.width - 4) / 4, cy = H(cx, z - 4);
        sm.c = 0x29292b; sm.box(cx, cy, z - 4, 0.7, 0.08, 0.7, 0, true, false);
        sm.c = 0xf07829; sm.cyl(cx, cy + 0.08, z - 4, 0.3, 0.04, 0.9, 8, 0, true);
      }
      sm.c = 0x887253; sm.blob(x + 4, H(x + 4, z + 7) + 1, z + 7, 6, 3.5, 5, 0, 0x665340, 0x9b805c, 0.2, x | 0);
      sm.c = 0xd2a02e; sm.box(x - 5, H(x - 5, z + 6), z + 6, 3, 2, 4, 0, true, false);
      sm.c = 0x35393a; sm.box(x - 5, H(x - 5, z + 6) + 2, z + 6, 2, 1.5, 2, 0, true, false);
    }
  }
}
