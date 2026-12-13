// Ground meshes: terrain cells, road asphalt, sidewalks/curbs/plazas, painted markings, crosswalks, water.
import * as THREE from 'three';
import { fbm, sstep, lerp, clamp } from './util.js';
import { CELL, CELL_X0, CELL_Z0, NCX, NCZ } from './layout.js';
import { SURF } from './collide.js';

export const R_LIFT = 0.12, S_LIFT = 0.22;

export class GB {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.k = 0; }
  v(x, y, z, nx, ny, nz, u, v, col) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(col.r, col.g, col.b); return this.k++; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  triUp(a, b, c) { const p = this.p, uz = p[b * 3 + 2] - p[a * 3 + 2], ux = p[b * 3] - p[a * 3], vz = p[c * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3]; if (uz * vx - ux * vz >= 0) this.i.push(a, b, c); else this.i.push(a, c, b); }
  get empty() { return this.k === 0; }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.k > 65000 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
const hexc = (h) => new THREE.Color(h);

export function buildGround(cfg, terrain, L) {
  const B = cfg.bounds, SW = cfg.sidewalk, R = L.raster, roads = L.roads;
  const cellsT = new Array(NCX * NCZ).fill(null), cellsR = new Array(NCX * NCZ).fill(null), cellsW = new Array(NCX * NCZ).fill(null), cellsP = new Array(NCX * NCZ).fill(null);
  const gbOf = (arr, i) => arr[i] || (arr[i] = new GB());
  const cellOf = (x, z) => { const i = Math.floor((x - CELL_X0) / CELL), j = Math.floor((z - CELL_Z0) / CELL); return i < 0 || j < 0 || i >= NCX || j >= NCZ ? -1 : j * NCX + i; };

  // ---------------------------------------------------------------- terrain
  const SKIRT_H = 6.4;
  const hs = (x, z) => {
    let h = terrain.heightAt(x, z);
    const south = L.southEdge?.limitZ ?? B.maxZ;
    const t = Math.max(sstep(B.maxX + 60, B.maxX + 380, x), sstep(south + 60, south + 190, z));
    return t > 0 ? lerp(h, SKIRT_H, t) : h;
  };
  const cGrass1 = hexc(0x86c74c), cGrass2 = hexc(0x62ad43), cPark1 = hexc(0x7ad23f), cPark2 = hexc(0x55b03a), cPre1 = hexc(0x5e9a3c), cPre2 = hexc(0x437d36);
  const cDry = hexc(0xc6b45f), cSand = hexc(0xdcc590), cDirt = hexc(0x6b6a5a), cPave = hexc(0x6e6a72), cRock = hexc(0x8a8a70);
  const tmp = new THREE.Color();
  const colorAt = (x, z, h, out) => {
    const s = R.get(x, z), n = fbm(x * 0.012, z * 0.012, 3, 71), n2 = fbm(x * 0.05, z * 0.05, 2, 12);
    const inPresidio = x < -775 && z < -330, inGG = x < -690 && z > 440 && z < 880;
    if (s === SURF.road || s === SURF.sidewalk || s === SURF.plaza) return out.copy(cPave);
    if (terrain.sandHeightAt(x, z) > 0) return out.copy(cSand).lerp(cDry, n2 * 0.25);
    if (s === SURF.park) {
      if (inPresidio) out.lerpColors(cPre1, cPre2, n); else out.lerpColors(cPark1, cPark2, n);
    } else out.lerpColors(cGrass1, cGrass2, n * 0.8 + n2 * 0.3);
    if (inPresidio && s === SURF.grass) out.lerpColors(cPre1, cPre2, n);
    if (h > 36) out.lerp(cDry, clamp((h - 36) / 40, 0, 0.55) * (0.6 + n * 0.5));
    if (h < 1.7) out.lerp(cSand, clamp((1.7 - h) / 1.2, 0, 1));
    if (inGG && n2 > 0.62) out.lerp(cDry, 0.25);
    for (const s of L.southEdge?.sections || []) {
      if (s.kind === 'hill' && x >= s.from && x <= s.to && z > s.z + 5 && z < s.z + 30) out.lerp(cRock, 0.65 + n2 * 0.25);
    }
    return out;
  };
  const e = 1.5;
  for (let cj = 0; cj < NCZ; cj++) for (let ci = 0; ci < NCX; ci++) {
    const x0 = CELL_X0 + ci * CELL, z0 = CELL_Z0 + cj * CELL, N = 32, st = CELL / N;
    // height grid with a 1-sample border so normals come from central differences without extra samples
    const W2 = N + 3, hv = new Float32Array(W2 * W2); let hmax = -99;
    for (let j = -1; j <= N + 1; j++) for (let i = -1; i <= N + 1; i++) { const h = hs(x0 + i * st, z0 + j * st); hv[(j + 1) * W2 + i + 1] = h; if (h > hmax && i >= 0 && j >= 0 && i <= N && j <= N) hmax = h; }
    if (hmax < -0.9) continue;
    const gb = new GB();
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + i * st, z = z0 + j * st, k = (j + 1) * W2 + i + 1, h = hv[k];
      const hx = (hv[k + 1] - hv[k - 1]) * (e / st), hz = (hv[k + W2] - hv[k - W2]) * (e / st);
      const nl = Math.hypot(hx, 2 * e, hz);
      colorAt(x, z, h, tmp);
      gb.v(x, h, z, -hx / nl, 2 * e / nl, -hz / nl, x / 9, z / 9, tmp);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 2, d = a + N + 1;
      gb.tri(a, d, c); gb.tri(a, c, b);
    }
    cellsT[cj * NCX + ci] = gb;
  }

  // ---------------------------------------------------------------- roads
  const ribbon = (gb, ax, az, dx, dz, t0, t1, o0, o1, lift, col, uvs = 6, step = 5.5, surf = null, across = 1) => {
    // lateral offsets o0..o1 (positive = left normal n=(-dz,dx)), distance t0..t1 along the edge from a
    if (t1 - t0 < 0.05) return null;
    const nx = -dz, nz = dx;
    let ts;
    if (surf) {
      // align lengthwise vertices with the road asphalt's rows and quad diagonals so paint never dips under the road mesh
      const dt = surf.len / surf.rows;
      const s0 = clamp((o0 + surf.hw) / (2 * surf.hw), 0, 1), s1 = clamp((o1 + surf.hw) / (2 * surf.hw), 0, 1);
      const r0 = Math.max(0, Math.floor(t0 / dt)), r1 = Math.min(surf.rows - 1, Math.floor(t1 / dt));
      ts = [t0];
      const pushT = t => { if (t > ts[ts.length - 1] + 0.02 && t < t1 - 0.02) ts.push(t); };
      for (let r = r0; r <= r1; r++) {
        const tr = r * dt;
        pushT(tr);
        if ((s1 - s0) * dt < 0.25) pushT(tr + (s0 + s1) * 0.5 * dt);
        else { pushT(tr + s0 * dt); pushT(tr + s1 * dt); }
      }
      ts.push(t1);
    } else {
      const rows = Math.max(1, Math.ceil((t1 - t0) / step));
      ts = [];
      for (let r = 0; r <= rows; r++) ts.push(t0 + (t1 - t0) * (r / rows));
    }
    const rows = ts.length - 1, idx = [], ys = surf ? null : [];
    for (let r = 0; r <= rows; r++) {
      const t = ts[r], px = ax + dx * t, pz = az + dz * t;
      const row = [];
      for (let c = 0; c <= across; c++) {
        const o = o0 + (o1 - o0) * c / across, x = px + nx * o, z = pz + nz * o;
        const y = (surf ? surf.yAt(t, o) : terrain.heightAt(x, z)) + lift;
        row.push([x, y, z]);
        if (ys) ys.push(y);
      }
      // normal from cross slope + along slope (approx via next row sampled lazily)
      idx.push(row);
    }
    for (let r = 0; r <= rows; r++) {
      const q = idx[r], qn = idx[Math.min(rows, r + 1)], qp = idx[Math.max(0, r - 1)];
      for (let c = 0; c <= across; c++) {
        const l = q[Math.max(0, c - 1)], qx = q[Math.min(across, c + 1)];
        const wx = qx[0] - l[0], wy = qx[1] - l[1], wz = qx[2] - l[2];
        const tx = qn[c][0] - qp[c][0], ty = qn[c][1] - qp[c][1], tz = qn[c][2] - qp[c][2];
        let ux = wy * tz - wz * ty, uy = wz * tx - wx * tz, uz = wx * ty - wy * tx; const ul = Math.hypot(ux, uy, uz) || 1;
        const sign = uy < 0 ? -1 : 1;
        q[c].push(sign * ux / ul, sign * uy / ul, sign * uz / ul);
      }
    }
    const base = gb.k;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= across; c++) {
        const q = idx[r][c];
        gb.v(q[0], q[1], q[2], q[3], q[4], q[5], q[0] / uvs, q[2] / uvs, col);
      }
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < across; c++) {
      const a = base + r * (across + 1) + c, b = a + 1, c2 = base + (r + 1) * (across + 1) + c + 1, d = c2 - 1;
      gb.triUp(a, b, c2); gb.triUp(a, c2, d);
    }
    if (!ys) return null;
    const len = t1 - t0, hw = o1;
    return {
      len, hw, rows,
      yAt(t, o) {
        const u = clamp(t / len, 0, 1) * rows;
        const r = Math.min(rows - 1, Math.floor(u)), f = u - r;
        const v = clamp((o + hw) / (2 * hw), 0, 1) * across;
        const c = Math.min(across - 1, Math.floor(v)), s = v - c;
        const at = (rr, cc) => ys[rr * (across + 1) + cc];
        const a = at(r, c), b = at(r, c + 1), c2 = at(r + 1, c + 1), d = at(r + 1, c);
        return s >= f ? a + s * (b - a) + f * (c2 - b) : a + f * (d - a) + s * (c2 - d);
      },
    };
  };
  const trimAt = (n, e2, other) => {
    const cnt = roads.adj.get(n.id).length;
    if (cnt < 3) return 0;
    if (e2.axis && n.gi != null && !n.mid) return (e2.axis === 'ns' ? roads.wS[n.gj] : roads.wA[n.gi]) / 2 + 4.6;
    return e2.width / 2 + 3;
  };
  const yellow = hexc(0xf2b632), white = hexc(0xeeeae0), green = hexc(0x2ea35a);
  for (const e2 of roads.edges) {
    const A = roads.nodes[e2.a], Bn = roads.nodes[e2.b];
    const ci = cellOf((A.x + Bn.x) / 2, (A.z + Bn.z) / 2); if (ci < 0) continue;
    const hw = e2.width / 2, gbR = gbOf(cellsR, ci), gbP = gbOf(cellsP, ci);
    // Dense rows and columns keep asphalt above curved terrain rather than bridging across hills.
    const roadSurf = ribbon(gbR, A.x, A.z, e2.dx, e2.dz, 0, e2.len, -hw, hw, R_LIFT, WHITE, 8, 2, null, 8);
    // special joints: fan disc to hide bend wedges
    // markings
    if (e2.type === 'alley' || !roadSurf) continue;
    const tA = trimAt(A, e2), tB = e2.len - trimAt(Bn, e2), L0 = Math.max(tA, 1), L1 = Math.min(tB, e2.len - 1);
    if (L1 - L0 < 4) continue;
    const L2 = 0.035;
    if (e2.type === 'avenue' || e2.type === 'blvd' || e2.type === 'market') {
      ribbon(gbP, A.x, A.z, e2.dx, e2.dz, L0, L1, -0.28, -0.1, L2, yellow, 8, 6, roadSurf); ribbon(gbP, A.x, A.z, e2.dx, e2.dz, L0, L1, 0.1, 0.28, L2, yellow, 8, 6, roadSurf);
    } else {
      for (let t = L0; t < L1 - 2.5; t += 7) ribbon(gbP, A.x, A.z, e2.dx, e2.dz, t, Math.min(t + 3.2, L1), -0.1, 0.1, L2, white, 8, 4, roadSurf);
    }
    if (e2.type !== 'alley') { // edge lines
      ribbon(gbP, A.x, A.z, e2.dx, e2.dz, L0, L1, hw - 0.45, hw - 0.3, L2, white, 8, 6, roadSurf); ribbon(gbP, A.x, A.z, e2.dx, e2.dz, L0, L1, -hw + 0.3, -hw + 0.45, L2, white, 8, 6, roadSurf);
    }
    if (e2.bike) {
      for (const s of [-1, 1]) {
        const o0 = s > 0 ? hw - 2.5 : -hw + 0.55, o1 = s > 0 ? hw - 0.55 : -hw + 2.5;
        ribbon(gbP, A.x, A.z, e2.dx, e2.dz, L0, L1, o0, o1, L2 + 0.012, green, 8, 5, roadSurf);
        const mid = (o0 + o1) / 2;
        for (let t = L0 + 8; t < L1 - 6; t += 24) ribbon(gbP, A.x, A.z, e2.dx, e2.dz, t, t + 1.6, mid - 0.18, mid + 0.18, L2 + 0.025, white, 8, 4, roadSurf);
      }
    }
  }
  // joints for bends on special roads
  for (const n of roads.nodes) {
    if (!n.special) continue;
    const ci = cellOf(n.x, n.z); if (ci < 0) continue;
    let w = 6; for (const eid of roads.adj.get(n.id)) w = Math.max(w, roads.edges[eid].width / 2);
    const gb = gbOf(cellsR, ci), y = terrain.heightAt(n.x, n.z) + R_LIFT, c0 = gb.v(n.x, y, n.z, 0, 1, 0, n.x / 8, n.z / 8, WHITE);
    const seg = 14, ids = [];
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, x = n.x + Math.cos(a) * w, z = n.z + Math.sin(a) * w; ids.push(gb.v(x, terrain.heightAt(x, z) + R_LIFT, z, 0, 1, 0, x / 8, z / 8, WHITE)); }
    for (let k = 0; k < seg; k++) gb.triUp(c0, ids[k], ids[k + 1]);
  }
  // crosswalks
  for (const c of L.crosswalks) {
    const ci = cellOf(c.x, c.z); if (ci < 0) continue;
    const gb = gbOf(cellsP, ci);
    const ax = c.a.x, az = c.a.z, bx = c.b.x, bz = c.b.z, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
    const nx = -uz, nz = ux, hwd = c.w / 2;
    const roadLo = 1.9; // stripes only on the road itself
    const t0 = roadLo, t1 = len - roadLo;
    for (let t = t0; t < t1 - 0.4; t += 1.25) {
      const px = ax + ux * t, pz = az + uz * t, qx = ax + ux * (t + 0.65), qz = az + uz * (t + 0.65);
      const P = [[px - nx * hwd, pz - nz * hwd], [qx - nx * hwd, qz - nz * hwd], [qx + nx * hwd, qz + nz * hwd], [px + nx * hwd, pz + nz * hwd]];
      const base = gb.k;
      for (const [x, z] of P) gb.v(x, terrain.heightAt(x, z) + R_LIFT + 0.03, z, 0, 1, 0, 0, 0, white);
      gb.triUp(base, base + 1, base + 2); gb.triUp(base, base + 2, base + 3);
    }
  }

  // ---------------------------------------------------------------- sidewalks + curbs + plazas
  const concrete = hexc(0xffffff), plazaC = hexc(0xf0d8b0);
  const curbC = hexc(0xb9b4ae);
  const walkStrip = (x0, z0, x1, z1, curbSide, col, lift = S_LIFT) => {
    // axis-aligned strip: long axis along x if (x1-x0)>=(z1-z0); curbSide: '-z','+z','-x','+x' or null
    const ci = cellOf((x0 + x1) / 2, (z0 + z1) / 2); if (ci < 0) return;
    const gb = gbOf(cellsW, ci), alongX = (x1 - x0) >= (z1 - z0);
    const len = alongX ? x1 - x0 : z1 - z0, rows = Math.max(1, Math.ceil(len / 6));
    const wcount = Math.max(1, Math.ceil((alongX ? z1 - z0 : x1 - x0) / 7));
    const idx = [];
    for (let r = 0; r <= rows; r++) for (let w = 0; w <= wcount; w++) {
      const x = alongX ? x0 + (x1 - x0) * r / rows : x0 + (x1 - x0) * w / wcount, z = alongX ? z0 + (z1 - z0) * w / wcount : z0 + (z1 - z0) * r / rows;
      const y = terrain.heightAt(x, z) + lift;
      idx.push(gb.v(x, y, z, 0, 1, 0, x / 4, z / 4, col));
    }
    const W = wcount + 1;
    for (let r = 0; r < rows; r++) for (let w = 0; w < wcount; w++) {
      const a = idx[r * W + w], b = idx[r * W + w + 1], c = idx[(r + 1) * W + w + 1], d = idx[(r + 1) * W + w];
      gb.triUp(a, b, c); gb.triUp(a, c, d);
    }
    if (curbSide) {
      const cn = curbSide === '-z' ? [0, 0, -1] : curbSide === '+z' ? [0, 0, 1] : curbSide === '-x' ? [-1, 0, 0] : [1, 0, 0];
      const along = curbSide[1] === 'z';
      const n2 = Math.max(1, Math.ceil(len / 6)), pts = [];
      for (let r = 0; r <= n2; r++) {
        const t = r / n2; let x, z;
        if (along) { x = x0 + (x1 - x0) * t; z = curbSide === '-z' ? z0 : z1; } else { z = z0 + (z1 - z0) * t; x = curbSide === '-x' ? x0 : x1; }
        const h = terrain.heightAt(x, z);
        pts.push([gb.v(x, h + S_LIFT, z, cn[0], 0, cn[2], x / 4, z / 4, curbC), gb.v(x, h + R_LIFT - 0.04, z, cn[0], 0, cn[2], x / 4, z / 4, curbC)]);
      }
      const flip = (curbSide === '+z' || curbSide === '-x');
      for (let r = 0; r < n2; r++) { const [a, b] = pts[r], [c, d] = pts[r + 1]; if (flip) { gb.tri(a, b, d); gb.tri(a, d, c); } else { gb.tri(a, d, b); gb.tri(a, c, d); } }
    }
  };
  for (const blk of L.blocks) {
    if (blk.virtual && !blk.park) {
      if (blk.j === -1) walkStrip(blk.x0 - SW, blk.z1, blk.x1 + SW, blk.z1 + SW, '+z', concrete);
      else walkStrip(blk.x0 - SW, blk.z0 - SW, blk.x1 + SW, blk.z0, '-z', concrete);
      continue;
    }
    if (blk.virtual) { walkStrip(blk.x0 - SW, blk.z1, blk.x1 + SW, blk.z1 + SW, '+z', concrete); continue; }
    if (blk.plaza) {
      walkStrip(blk.x0 - SW, blk.z0 - SW, blk.x1 + SW, blk.z0, '-z', concrete); walkStrip(blk.x0 - SW, blk.z1, blk.x1 + SW, blk.z1 + SW, '+z', concrete);
      walkStrip(blk.x0 - SW, blk.z0, blk.x0, blk.z1, '-x', concrete); walkStrip(blk.x1, blk.z0, blk.x1 + SW, blk.z1, '+x', concrete);
      // plaza paving in tiles to follow terrain
      for (let x = blk.x0; x < blk.x1; x += 30) for (let z = blk.z0; z < blk.z1; z += 30) walkStrip(x, z, Math.min(x + 30, blk.x1), Math.min(z + 30, blk.z1), null, plazaC);
      continue;
    }
    walkStrip(blk.x0 - SW, blk.z0 - SW, blk.x1 + SW, blk.z0, '-z', concrete); walkStrip(blk.x0 - SW, blk.z1, blk.x1 + SW, blk.z1 + SW, '+z', concrete);
    walkStrip(blk.x0 - SW, blk.z0, blk.x0, blk.z1, '-x', concrete); walkStrip(blk.x1, blk.z0, blk.x1 + SW, blk.z1, '+x', concrete);
  }
  // free-standing paved areas (e.g. the Fisherman's Wharf promenade, east-edge stubs/sidewalks), tiled to follow terrain
  for (const p of L.plazas || []) {
    const c = hexc(p.col ?? 0xf0d8b0), lift = p.road ? R_LIFT : S_LIFT;
    if (p.curb) { // long narrow strip with a curb: chunk along its length so each piece lands in a nearby render cell
      const alongX = (p.x1 - p.x0) >= (p.z1 - p.z0), len = alongX ? p.x1 - p.x0 : p.z1 - p.z0, n = Math.max(1, Math.ceil(len / 150));
      for (let i = 0; i < n; i++) {
        const a = i / n, b = (i + 1) / n;
        if (alongX) walkStrip(p.x0 + len * a, p.z0, p.x0 + len * b, p.z1, p.curb, c, lift);
        else walkStrip(p.x0, p.z0 + len * a, p.x1, p.z0 + len * b, p.curb, c, lift);
      }
      continue;
    }
    for (let x = p.x0; x < p.x1; x += 30) for (let z = p.z0; z < p.z1; z += 30) walkStrip(x, z, Math.min(x + 30, p.x1), Math.min(z + 30, p.z1), null, c, lift);
  }

  // park paths: crossing gravel paths + central circle
  const pathC = hexc(0xe6d3a4);
  for (const blk of L.blocks) {
    if (!blk.park || blk.virtual || blk.plaza || blk.park.campus) continue;
    const cx = blk.cx, cz = blk.cz;
    if (blk.x1 - blk.x0 > 30) walkStrip(blk.x0 + 2, cz - 1.3, blk.x1 - 2, cz + 1.3, null, pathC, 0.05);
    if (blk.z1 - blk.z0 > 30) walkStrip(cx - 1.3, blk.z0 + 2, cx + 1.3, blk.z1 - 2, null, pathC, 0.05);
    walkStrip(cx - 5, cz - 5, cx + 5, cz + 5, null, pathC, 0.06);
  }

  // ---------------------------------------------------------------- water
  const lakeGeos = terrain.lakes.map(l => {
    const gb = new GB(), c0 = gb.v(l.x, l.level, l.z, 0, 1, 0, 0.5, 0.5, WHITE), ids = [], seg = 28;
    for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; ids.push(gb.v(l.x + Math.cos(a) * l.rx * 1.03, l.level, l.z + Math.sin(a) * l.rz * 1.03, 0, 1, 0, 0.5 + Math.cos(a) * l.rx / 24, 0.5 + Math.sin(a) * l.rz / 24, WHITE)); }
    for (let k = 0; k < seg; k++) gb.triUp(c0, ids[k], ids[k + 1]);
    return gb.geo();
  });

  const out = { cells: [] };
  for (let k = 0; k < NCX * NCZ; k++) out.cells.push({ terrain: cellsT[k] && cellsT[k].geo(), road: cellsR[k] && cellsR[k].geo(), walk: cellsW[k] && cellsW[k].geo(), paint: cellsP[k] && cellsP[k].geo() });
  out.lakeGeos = lakeGeos;
  out.skirtH = SKIRT_H;
  return out;
}
