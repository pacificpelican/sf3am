// Quadrupeds: dogs (golden/poodle/dalmatian/pitbull), cat, coyote, raccoon, squirrel, horse, buffalo.
// One skinned mesh per animal (12 bones). Geometry is cached per variant.
import * as THREE from 'three';
import { Builder, MAT, skinnedMesh, mkRng, col, shade, mixCol, canvasTex, TAU } from './util.js';

const ROOT = 0, HEAD = 1, JAW = 2, TAIL = 3, FLU = 4, FLL = 5, FRU = 6, FRL = 7, BLU = 8, BLL = 9, BRU = 10, BRL = 11, NB = 12;

let spotMat = null;
function dalmatianMat() {
  if (spotMat) return spotMat;
  const r = mkRng(77);
  const tex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#17141a';
    for (let i = 0; i < 26; i++) {
      const x = r() * w, y = r() * h, rr = 9 + r() * 15, sx = 0.8 + r() * 0.5;
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { c.beginPath(); c.ellipse(x + ox, y + oy, rr * sx, rr, r() * 3, 0, TAU); c.fill(); }
    }
  }, true);
  spotMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, roughness: 0.8 });
  return spotMat;
}

const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _eu = new THREE.Euler();
function seg(b, a, c, r0, r1, color, bone, o = {}) {
  _d.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); const len = _d.length(); _d.divideScalar(len);
  _q.setFromUnitVectors(_up, _d); _eu.setFromQuaternion(_q);
  b.add(new THREE.CylinderGeometry(r1, r0, len, o.seg || 6, 1, true), { p: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], r: [_eu.x, _eu.y, _eu.z], c: color, bone, ao: o.ao });
}
// z-axis loft: rows [z, cy, halfW, halfH, color?, n?]
const zl = (b, rows, seg, o = {}) => b.loft(rows.map(r => ({ p: [r[6] || 0, r[1], r[0]], r: [r[2], r[3]], c: r[4], n: r[5] })), seg, { axis: 'z', ...o });
const yl = (b, pts, rs, cs, seg, bone, o = {}) => b.loft(pts.map((p, i) => ({ p, r: [rs[i], rs[i]], c: Array.isArray(cs) ? cs[i] : cs })), seg, { bone, ...o });

// Tube along an arbitrary path with rings perpendicular to the path (smooth bending limbs).
const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3(), _ref = new THREE.Vector3(1, 0, 0);
export function tube(pts, rs, cs, seg = 6) {
  const pos = [], col3 = [], uv = [], idx = [], n = pts.length;
  const ring = (i, scale) => {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
    _t.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
    _n.copy(_ref).addScaledVector(_t, -_ref.dot(_t)).normalize(); _bn.crossVectors(_t, _n);
    const cc = col(Array.isArray(cs) ? cs[i] : cs);
    for (let k = 0; k < seg; k++) {
      const ph = k / seg * TAU, ca = Math.cos(ph) * rs[i] * scale, sa = Math.sin(ph) * rs[i] * scale;
      pos.push(pts[i][0] + _n.x * ca + _bn.x * sa, pts[i][1] + _n.y * ca + _bn.y * sa, pts[i][2] + _n.z * ca + _bn.z * sa);
      col3.push(cc.r, cc.g, cc.b); uv.push(k / seg, i / n);
    }
  };
  for (let i = 0; i < n; i++) ring(i, 1);
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b2 = i * seg + (k + 1) % seg, c = (i + 1) * seg + k, d = (i + 1) * seg + (k + 1) % seg;
    idx.push(a, b2, c, b2, d, c);
  }
  // pole caps
  for (const [i, dir] of [[0, -1], [n - 1, 1]]) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
    _t.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
    const pi = pos.length / 3, cc = col(Array.isArray(cs) ? cs[i] : cs);
    pos.push(pts[i][0] + _t.x * dir * rs[i] * 0.6, pts[i][1] + _t.y * dir * rs[i] * 0.6, pts[i][2] + _t.z * dir * rs[i] * 0.6); col3.push(cc.r, cc.g, cc.b); uv.push(0.5, i / n);
    for (let k = 0; k < seg; k++) { const a1 = i * seg + k, a2 = i * seg + (k + 1) % seg; if (dir < 0) idx.push(pi, a2, a1); else idx.push(pi, a1, a2); }
  }
  let vol = 0; const cx = [0, 0, 0]; for (let i = 0; i < pos.length; i += 3) { cx[0] += pos[i]; cx[1] += pos[i + 1]; cx[2] += pos[i + 2]; } cx.forEach((v, i) => cx[i] = v * 3 / pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const A = idx[i] * 3, B = idx[i + 1] * 3, C = idx[i + 2] * 3;
    const ax = pos[A] - cx[0], ay = pos[A + 1] - cx[1], az = pos[A + 2] - cx[2], bx = pos[B] - cx[0], by = pos[B + 1] - cx[1], bz = pos[B + 2] - cx[2], cx2 = pos[C] - cx[0], cy = pos[C + 1] - cx[1], cz = pos[C + 2] - cx[2];
    vol += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx2) + az * (bx * cy - by * cx2);
  }
  if (vol < 0) for (let i = 0; i < idx.length; i += 3) { const x = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = x; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col3, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// legs: pts f / h (4 points, left side x>0), radii, colors
function legs(b, L) {
  for (const sd of [1, -1]) {
    const fU = sd > 0 ? FLU : FRU, fL = sd > 0 ? FLL : FRL, hU = sd > 0 ? BLU : BRU, hL = sd > 0 ? BLL : BRL;
    for (const [pts, rs, U, Lw, cc, paw] of [[L.f, L.fr, fU, fL, L.fc || L.col, L.fpaw], [L.h, L.hr, hU, hL, L.hc || L.col, L.hpaw]]) {
      const P = pts.map(p => [p[0] * sd, p[1], p[2]]);
      const mid = (a, c) => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
      const lc = Array.isArray(L.lc) ? L.lc : [cc, cc, L.pawc || cc];
      const path = [P[0], mid(P[0], P[1]), P[1], P[2], P[3]], rr = [rs[0], (rs[0] + rs[1]) / 2, rs[1], rs[2], rs[3]];
      const cols = [cc, cc, lc[0], lc[1], lc[2]];
      b.add(tube(path, rr, cols, L.seg || 6), { bone: U, blend: { a: U, b: Lw, axis: 1, from: P[1][1] + 0.04, to: P[1][1] - 0.04 }, tri: L.tri, uvs: L.uvs });
      const q = P[3], pr = paw || [rs[3] * 1.25, rs[3] * 0.85, rs[3] * 1.9];
      b.sph([q[0], pr[1] * 0.85, q[2] + pr[2] * 0.25], pr, L.pawc || cc, Lw, { w: 6, h: 4, ao: 0.1, tri: L.tri, uvs: L.uvs });
    }
  }
}
// ---------------------------------------------------------------- species definitions
const DOG = {
  bordercollie: { col: 0x211f25, light: 0xf6f2e9, dark: 0x15151a, lh: 0.53, len: 1, wd: .95, dp: .98, hd: 1, sn: 1.08, ear: 'prick', tail: 'plume', collie: true },
  golden: { col: 0xd7a24d, light: 0xeabf74, dark: 0xb9822f, lh: 0.52, len: 0.95, wd: 1.12, dp: 1.05, hd: 1.18, sn: 0.82, ear: 'flop', tail: 'plume', scale: 1, golden: true },
  poodle: { col: 0xe9dcc4, light: 0xf5ecd9, dark: 0xcdb99a, lh: 0.6, len: 0.92, wd: 0.9, dp: 0.95, hd: 0.95, sn: 1.2, ear: 'curly', tail: 'pom', scale: 1, poodle: true },
  dalmatian: { col: 0xffffff, light: 0xffffff, dark: 0xe8e8e8, lh: 0.58, len: 1, wd: 0.88, dp: 0.95, hd: 0.95, sn: 1.05, ear: 'drop', tail: 'whip', scale: 1, spots: true },
  pitbull: { col: 0xb98a5c, light: 0xf3ece0, dark: 0x6a4a30, lh: 0.4, len: 0.85, wd: 1.28, dp: 1.05, hd: 1.2, sn: 0.62, ear: 'rose', tail: 'thin', scale: 1, bull: true },
};
const COATS = { golden: 0xd7a24d, cream: 0xefd9a8, red: 0xa3592e, apricot: 0xd9a066, white: 0xf3efe6, black: 0x1e1b20, silver: 0xa4a4ad, brown: 0x5b3a26, brindle: 0x6b4a32, fawn: 0xc59a62, blue: 0x7b8294, grey: 0x8b8b92, tan: 0xc9a06a };

function dogSpec(opts = {}) {
  const br = DOG[opts.breed] ? opts.breed : 'golden', D = { ...DOG[br] };
  if (opts.coat != null) { const c = typeof opts.coat === 'string' ? (COATS[opts.coat] != null ? COATS[opts.coat] : D.col) : opts.coat; D.col = c; D.light = mixCol(c, 0xffffff, 0.35); D.dark = shade(c, 0.78); if (br === 'dalmatian') D.col = c; }
  if (D.collie) D.light = 0xf6f2e9;
  const lh = D.lh, len = D.len, wd = D.wd, dp = D.dp, by = lh;
  const hz = 0.36 * len + 0.02, hy = lh + 0.2 * dp * 0.7 + 0.1, hr = 0.088 * D.hd;
  const P = { root: [0, by, 0], head: [0, by + 0.05 * dp, 0.3 * len], jaw: [0, hy - 0.03, hz + 0.06], tail: [0, by + 0.03, -0.37 * len], fu: [0.09 * wd, by - 0.03, 0.22 * len], fl: [0.09 * wd, lh * 0.5, 0.2 * len], bu: [0.1 * wd, by - 0.04, -0.24 * len], bl: [0.1 * wd, lh * 0.55, -0.15 * len] };
  const tri = !!D.spots;
  const build = b => {
    const c = D.col, lt = D.light, dk = D.dark, T = { tri, uvs: 2.5 };
    // body
    const bh = 0.165 * dp + (D.bull ? 0.02 : 0), bw = 0.135 * wd;
    const waist = D.poodle ? 0.8 : 0.92;
    zl(b, [[-0.4 * len, by + 0.0, 0, 0, c], [-0.37 * len, by + 0.0, bw * 0.7, bh * 0.75, c], [-0.27 * len, by + 0.01, bw * 1.0, bh * 0.95, c], [-0.05 * len, by - 0.005, bw * waist, bh * 0.9 * waist, c], [0.13 * len, by + 0.02, bw * 1.12, bh * 1.12, lt], [0.27 * len, by + 0.03, bw * 1.0, bh * 1.08, lt], [0.35 * len, by + 0.05, bw * 0.7, bh * 0.8, c], [0.38 * len, by + 0.07, 0, 0, c]], 9, { n: 2.2, ...T });
    // neck
    b.loft([{ p: [0, by + 0.07, 0.26 * len], r: [0.095 * wd, 0.1 * dp], c }, { p: [0, by + 0.14, 0.33 * len], r: [0.08 * wd, 0.09], c }, { p: [0, hy - 0.03, hz - 0.04], r: [0.07 * D.hd, 0.075 * D.hd], c }], 8, { axis: 'z', blend: { a: ROOT, b: HEAD, axis: 2, from: 0.28 * len, to: 0.4 * len }, ...T });
    // head
    const sk = hr, sn = 0.085 * D.sn;
    if (D.collie) {
      b.sph([0, hy + .028, hz + sk * .82], [.024, .061, .031], lt, HEAD, { w: 6, h: 5 });
      b.sph([0, by + .045, .31 * len], [.12, .16, .1], lt, ROOT, { w: 7, h: 5 });
    }
    b.sph([0, hy, hz], [sk * 0.95 * (D.bull ? 1.15 : 1), sk, sk * 1.1], c, HEAD, { w: 8, h: 6, ao: 0.08, ...T });
    b.sph([0, hy - 0.03, hz + sk * 0.9 + sn * 0.35], [sk * (D.bull ? 0.72 : 0.55), sk * 0.5, sn * 1.2], D.poodle ? lt : c, HEAD, { w: 7, h: 5, ao: 0.08, ...T });
    b.sph([0, hy - 0.052, hz + sk * 0.9 + sn * 0.3], [sk * (D.bull ? 0.62 : 0.45), sk * 0.2, sn * 1.0], lt, JAW, { w: 6, h: 4, ao: 0.1 });
    b.sph([0, hy - 0.02, hz + sk * 0.9 + sn * 1.5], [0.022, 0.017, 0.018], 0x1b1519, HEAD, { w: 5, h: 4, ao: 0 });
    for (const sd of [1, -1]) {
      b.sph([sd * sk * 0.5, hy + sk * 0.3, hz + sk * 0.82], [0.011, 0.011, 0.008], 0x1a1210, HEAD, { w: 5, h: 4, ao: 0 });
      if (D.ear === 'flop') b.sph([sd * (sk * 0.95), hy + 0.0, hz - 0.01], [0.017, sk * 0.9, sk * 0.65], dk, HEAD, { w: 6, h: 5, r: [0, 0, sd * 0.3] });
      else if (D.ear === 'drop') b.sph([sd * (sk * 0.92), hy + 0.0, hz - 0.01], [0.013, sk * 0.75, sk * 0.5], 0xe6e6e6, HEAD, { w: 6, h: 5, r: [0, 0, sd * 0.25], ...T });
      else if (D.ear === 'prick') b.cone([sd * sk * .65, hy + sk, hz - .02], .037, .106, dk, HEAD, { seg: 5, r: [.17, 0, -sd * .18] });
      else if (D.ear === 'rose') b.sph([sd * (sk * 0.7), hy + sk * 0.75, hz - 0.02], [0.018, sk * 0.35, sk * 0.4], dk, HEAD, { w: 6, h: 4, r: [0, 0, sd * -0.5] });
      else if (D.ear === 'curly') { for (let k = 0; k < 3; k++) b.sph([sd * (sk * 1.05), hy - 0.02 - k * 0.04, hz - 0.02 + k * 0.004], 0.04 - k * 0.004, lt, HEAD, { w: 6, h: 4 }); }
    }
    if (D.poodle) { // topknot, muzzle clip, leg poms
      b.sph([0, hy + sk * 0.95, hz - 0.02], [sk * 0.95, sk * 0.65, sk * 1.0], lt, HEAD, { w: 8, h: 5 });
      for (const sd of [1, -1]) b.sph([sd * 0.07 * wd, by + 0.0, 0.18 * len], [0.075, 0.1, 0.1], lt, ROOT, { w: 6, h: 4 }); // chest ruff
    }
    // collar at neck base
    b.torus([0, by + 0.115, 0.3 * len + 0.01], 0.085 * wd + 0.0, 0.013, 0x7b3fd0, HEAD, { rs: 3, ts: 9, r: [0.5, 0, 0], ao: 0 });
    // legs
    const th = by - 0.02;
    const rf = 0.043 * Math.sqrt(wd), rh = 0.05 * Math.sqrt(wd);
    legs(b, {
      f: [[P.fu[0], by - 0.04, 0.2 * len], [0.088 * wd, lh * 0.45, 0.185 * len], [0.085 * wd, lh * 0.13, 0.2 * len], [0.085 * wd, 0.03, 0.215 * len]], fr: [rf * 1.45, rf * 1.05, rf * 0.8, rf * 0.85],
      h: [[P.bu[0], by - 0.04, -0.26 * len], [0.1 * wd, lh * 0.5, -0.17 * len], [0.088 * wd, lh * 0.25, -0.29 * len], [0.088 * wd, 0.03, -0.26 * len]], hr: [rh * 1.7, rh * 1.15, rh * 0.8, rh * 0.8],
      col: c, pawc: D.poodle ? lt : (D.bull ? lt : c), lc: [c, c, D.bull ? lt : c], seg: 6, tri, uvs: 2.5,
    });
    if (D.poodle) for (const sd of [1, -1]) { b.sph([sd * 0.085 * wd, lh * 0.1, 0.2 * len], [0.055, 0.045, 0.055], lt, FLL, { w: 6, h: 4 }); b.sph([sd * 0.088 * wd, lh * 0.1, -0.28 * len], [0.055, 0.045, 0.055], lt, BLL, { w: 6, h: 4 }); }
    // tail
    const tz = -0.37 * len;
    if (D.tail === 'plume') b.loft([{ p: [0, by + 0.04, tz], r: [0.03, 0.03], c }, { p: [0, by + 0.07, tz - 0.12], r: [0.045, 0.05], c: dk }, { p: [0, by + 0.07, tz - 0.25], r: [0.045, 0.055], c: lt }, { p: [0, by + 0.0, tz - 0.34], r: [0.015, 0.02], c: lt }, { p: [0, by - 0.02, tz - 0.36], r: [0, 0], c: lt }], 7, { axis: 'z', bone: TAIL });
    else if (D.tail === 'pom') { seg(b, [0, by + 0.05, tz], [0, by + 0.17, tz - 0.07], 0.025, 0.018, c, TAIL, { seg: 5 }); b.sph([0, by + 0.21, tz - 0.08], 0.06, lt, TAIL, { w: 7, h: 5 }); }
    else if (D.tail === 'whip') b.loft([{ p: [0, by + 0.04, tz], r: [0.03, 0.03], c }, { p: [0, by + 0.09, tz - 0.17], r: [0.022, 0.022], c }, { p: [0, by + 0.14, tz - 0.32], r: [0.012, 0.012], c }, { p: [0, by + 0.17, tz - 0.38], r: [0, 0], c }], 6, { axis: 'z', bone: TAIL, ...T });
    else b.loft([{ p: [0, by + 0.03, tz], r: [0.032, 0.03], c }, { p: [0, by + 0.04, tz - 0.12], r: [0.02, 0.02], c }, { p: [0, by - 0.0, tz - 0.22], r: [0.005, 0.005], c }, { p: [0, by - 0.01, tz - 0.23], r: [0, 0], c }], 6, { axis: 'z', bone: TAIL });
    if (D.bull) b.sph([0, by - 0.03, 0.27 * len], [0.085 * wd, 0.09, 0.08], lt, ROOT, { w: 7, h: 5, ao: 0.08 }); // white chest
    if (D.golden) { // feathered ruff, tail and leg fringe
      b.sph([0, by + 0.0, 0.3 * len], [0.11 * wd, 0.13, 0.1], lt, ROOT, { w: 7, h: 5 });
      for (const sd of [1, -1]) { b.sph([sd * 0.1 * wd, by - 0.2, 0.17 * len], [0.03, 0.09, 0.05], lt, FLU, { w: 5, h: 4 }); b.sph([sd * 0.11 * wd, by - 0.05, -0.28 * len], [0.05, 0.09, 0.09], lt, BLU, { w: 6, h: 4 }); }
    }
  };
  const anim = { walkA: 0.5, runA: 0.9, bend: 0.8, freq: 1.5, runT: 3.4, tailWag: 0.5, bob: 0.012, sitRX: -0.75, hh: 0.15 * dp, lieY: 0.165 * dp + 0.03, frontLen: lh };
  return { P, build, anim, mouth: [0, hy - 0.04, hz + 0.18], collar: [0, by + 0.12, 0.3 * len + 0.04], dims: { w: 0.35 * wd, l: 0.95 * len + 0.1, h: hy + 0.1 }, mat: D.spots ? dalmatianMat() : MAT.vc, canSit: true, key: 'dog' + br + D.col, rl: 0.42 * len };
}

function catSpec(opts = {}) {
  const coat = opts.coat != null ? opts.coat : 0xd98a3d, c = coat, lt = mixCol(c, 0xffffff, 0.45), dk = shade(c, 0.75);
  const by = 0.2, len = 1;
  const P = { root: [0, by, 0], head: [0, by + 0.05, 0.14], jaw: [0, by + 0.12, 0.22], tail: [0, by + 0.03, -0.2], fu: [0.045, by - 0.02, 0.1], fl: [0.045, 0.1, 0.1], bu: [0.05, by - 0.03, -0.1], bl: [0.05, 0.11, -0.06] };
  const build = b => {
    zl(b, [[-0.22, by, 0, 0, c], [-0.2, by, 0.04, 0.05, c], [-0.12, by + 0.005, 0.065, 0.075, c], [0.0, by, 0.058, 0.07, c], [0.1, by + 0.01, 0.065, 0.078, lt], [0.17, by + 0.03, 0.045, 0.06, c], [0.19, by + 0.04, 0, 0, c]], 8, { n: 2.2 });
    b.loft([{ p: [0, by + 0.05, 0.12], r: [0.05, 0.055], c }, { p: [0, by + 0.1, 0.17], r: [0.045, 0.05], c }, { p: [0, by + 0.14, 0.2], r: [0.045, 0.045], c }], 7, { axis: 'z', blend: { a: ROOT, b: HEAD, axis: 2, from: 0.12, to: 0.2 } });
    const hy = by + 0.15, hz = 0.24;
    b.sph([0, hy, hz], [0.055, 0.05, 0.05], c, HEAD, { w: 8, h: 6, ao: 0.08 });
    b.sph([0, hy - 0.015, hz + 0.045], [0.03, 0.022, 0.02], lt, HEAD, { w: 6, h: 4, ao: 0.08 });
    b.sph([0, hy - 0.027, hz + 0.058], [0.015, 0.012, 0.012], 0xe9a0a0, HEAD, { w: 4, h: 3, ao: 0 });
    b.sph([0, hy - 0.035, hz + 0.04], [0.02, 0.008, 0.02], lt, JAW, { w: 5, h: 3, ao: 0.1 });
    for (const sd of [1, -1]) {
      b.cone([sd * 0.035, hy + 0.05, hz - 0.01], 0.022, 0.05, c, HEAD, { seg: 4, r: [0, 0, sd * -0.2] });
      b.sph([sd * 0.026, hy + 0.01, hz + 0.036], [0.012, 0.012, 0.008], 0xb7d96a, HEAD, { w: 5, h: 4, ao: 0 });
      for (let k = 0; k < 2; k++) b.box([sd * 0.07, hy - 0.025 + k * 0.012, hz + 0.045], [0.06, 0.002, 0.002], 0xf2f2f2, HEAD, { r: [0, sd * -0.15, (k - 0.5) * 0.3], ao: 0 });
    }
    if (opts.stripes !== false && !opts.coat) for (let k = 0; k < 4; k++) b.box([0, by + 0.075, -0.13 + k * 0.08], [0.07, 0.004, 0.02], dk, ROOT, { r: [0, 0, 0], ao: 0 });
    legs(b, { f: [[0.045, by - 0.02, 0.1], [0.04, 0.1, 0.1], [0.04, 0.04, 0.105], [0.04, 0.018, 0.115]], fr: [0.026, 0.018, 0.014, 0.014], h: [[0.05, by - 0.03, -0.12], [0.05, 0.12, -0.08], [0.042, 0.055, -0.14], [0.04, 0.018, -0.12]], hr: [0.034, 0.024, 0.014, 0.014], col: c, pawc: lt, seg: 5, fpaw: [0.02, 0.014, 0.03], hpaw: [0.022, 0.014, 0.035] });
    b.loft([{ p: [0, by + 0.03, -0.2], r: [0.016, 0.016], c }, { p: [0, by + 0.06, -0.3], r: [0.014, 0.014], c }, { p: [0, by + 0.14, -0.35], r: [0.013, 0.013], c: dk }, { p: [0, by + 0.23, -0.34], r: [0.012, 0.012], c: dk }, { p: [0, by + 0.25, -0.335], r: [0, 0], c: dk }], 5, { axis: 'z', bone: TAIL });
  };
  return { P, build, anim: { walkA: 0.55, runA: 1.0, bend: 0.9, freq: 2.2, runT: 2.6, tailWag: 0.25, bob: 0.008, sitRX: -0.8, hh: 0.075, lieY: 0.085, frontLen: 0.2 }, mouth: [0, by + 0.11, 0.3], dims: { w: 0.15, l: 0.55, h: 0.38 }, mat: MAT.vc, canSit: true, key: 'cat' + c, rl: 0.2 };
}

function coyoteSpec() {
  const c = 0xb08a5e, lt = 0xe6d3b0, dk = 0x5a4a3c, by = 0.52;
  const P = { root: [0, by, 0], head: [0, by + 0.06, 0.28], jaw: [0, by + 0.22, 0.44], tail: [0, by + 0.0, -0.36], fu: [0.075, by - 0.02, 0.2], fl: [0.075, 0.3, 0.2], bu: [0.085, by - 0.03, -0.22], bl: [0.085, 0.33, -0.14] };
  const build = b => {
    zl(b, [[-0.38, by, 0, 0, c], [-0.35, by, 0.09, 0.12, c], [-0.24, by + 0.01, 0.11, 0.15, c], [-0.05, by - 0.01, 0.095, 0.135, mixCol(c, lt, 0.4)], [0.12, by + 0.03, 0.115, 0.165, c], [0.26, by + 0.05, 0.1, 0.155, dk], [0.34, by + 0.08, 0.07, 0.105, c], [0.37, by + 0.09, 0, 0, c]], 9, { n: 2.2 });
    b.loft([{ p: [0, by + 0.08, 0.24], r: [0.07, 0.1], c }, { p: [0, by + 0.17, 0.33], r: [0.06, 0.08], c: lt }, { p: [0, by + 0.23, 0.4], r: [0.055, 0.06], c }], 8, { axis: 'z', blend: { a: ROOT, b: HEAD, axis: 2, from: 0.26, to: 0.38 } });
    const hy = by + 0.27, hz = 0.46;
    b.sph([0, hy, hz], [0.062, 0.065, 0.075], c, HEAD, { w: 8, h: 6, ao: 0.08 });
    b.loft([{ p: [0, hy - 0.015, hz + 0.05], r: [0.04, 0.035], c }, { p: [0, hy - 0.03, hz + 0.13], r: [0.03, 0.026], c: lt }, { p: [0, hy - 0.035, hz + 0.19], r: [0.018, 0.016], c: lt }, { p: [0, hy - 0.035, hz + 0.2], r: [0, 0], c: dk }], 7, { axis: 'z', bone: HEAD });
    b.sph([0, hy - 0.05, hz + 0.11], [0.026, 0.012, 0.075], lt, JAW, { w: 6, h: 3, ao: 0.1 });
    b.sph([0, hy - 0.026, hz + 0.2], [0.02, 0.016, 0.016], 0x1b1519, HEAD, { w: 5, h: 4, ao: 0 });
    for (const sd of [1, -1]) {
      b.cone([sd * 0.045, hy + 0.1, hz - 0.03], 0.034, 0.12, c, HEAD, { seg: 5, r: [-0.1, 0, sd * -0.2] });
      b.cone([sd * 0.045, hy + 0.09, hz - 0.025], 0.02, 0.09, lt, HEAD, { seg: 4, r: [-0.1, 0, sd * -0.2], ao: 0 });
      b.sph([sd * 0.035, hy + 0.02, hz + 0.055], [0.011, 0.009, 0.008], 0xd9a82c, HEAD, { w: 5, h: 4, ao: 0 });
    }
    legs(b, { f: [[0.075, by - 0.03, 0.2], [0.07, 0.3, 0.19], [0.065, 0.1, 0.2], [0.065, 0.025, 0.215]], fr: [0.058, 0.042, 0.03, 0.032], h: [[0.085, by - 0.04, -0.24], [0.08, 0.33, -0.14], [0.07, 0.18, -0.27], [0.07, 0.025, -0.24]], hr: [0.07, 0.048, 0.028, 0.03], col: c, lc: [c, c, dk], pawc: dk, seg: 6 });
    b.loft([{ p: [0, by + 0.0, -0.36], r: [0.035, 0.04], c }, { p: [0, by - 0.05, -0.46], r: [0.06, 0.065], c }, { p: [0, by - 0.13, -0.56], r: [0.065, 0.07], c: mixCol(c, dk, 0.4) }, { p: [0, by - 0.22, -0.62], r: [0.03, 0.035], c: dk }, { p: [0, by - 0.25, -0.63], r: [0, 0], c: dk }], 7, { axis: 'z', bone: TAIL });
  };
  return { P, build, anim: { walkA: 0.55, runA: 0.95, bend: 0.8, freq: 1.4, runT: 3.5, tailWag: 0.12, bob: 0.015, sitRX: -0.7, hh: 0.13, lieY: 0.19, frontLen: 0.52 }, mouth: [0, by + 0.23, 0.68], dims: { w: 0.3, l: 1.15, h: 0.9 }, mat: MAT.vc, canSit: true, key: 'coyote', rl: 0.38 };
}

function raccoonSpec() {
  const c = 0x7f7b82, lt = 0xc9c5c8, dk = 0x2a262c, by = 0.2;
  const P = { root: [0, by, 0], head: [0, by + 0.07, 0.17], jaw: [0, by + 0.13, 0.28], tail: [0, by + 0.04, -0.25], fu: [0.075, by - 0.02, 0.11], fl: [0.075, 0.1, 0.11], bu: [0.085, by - 0.03, -0.12], bl: [0.085, 0.1, -0.08] };
  const build = b => {
    zl(b, [[-0.27, by, 0, 0, c], [-0.25, by, 0.08, 0.09, c], [-0.15, by + 0.01, 0.12, 0.125, c], [0.0, by + 0.01, 0.125, 0.13, mixCol(c, lt, 0.25)], [0.14, by + 0.02, 0.1, 0.115, c], [0.22, by + 0.04, 0.065, 0.08, c], [0.24, by + 0.05, 0, 0, c]], 9, { n: 2.2 });
    const hy = by + 0.13, hz = 0.27;
    b.sph([0, hy, hz - 0.02], [0.08, 0.07, 0.07], c, HEAD, { w: 8, h: 6, ao: 0.08 });
    b.sph([0, hy - 0.025, hz + 0.065], [0.04, 0.032, 0.05], lt, HEAD, { w: 7, h: 5, ao: 0.08 });
    b.sph([0, hy - 0.05, hz + 0.06], [0.032, 0.014, 0.045], lt, JAW, { w: 6, h: 3, ao: 0.1 });
    b.sph([0, hy - 0.022, hz + 0.115], [0.014, 0.012, 0.012], 0x1b1519, HEAD, { w: 4, h: 3, ao: 0 });
    b.box([0, hy + 0.012, hz + 0.035], [0.17, 0.034, 0.05], dk, HEAD, { ao: 0 }); // mask
    for (const sd of [1, -1]) {
      b.sph([sd * 0.035, hy + 0.008, hz + 0.058], [0.036, 0.022, 0.016], dk, HEAD, { w: 6, h: 4, ao: 0 });
      b.sph([sd * 0.034, hy + 0.012, hz + 0.065], [0.008, 0.008, 0.006], 0xffffff, HEAD, { w: 4, h: 3, ao: 0 });
      b.sph([sd * 0.05, hy + 0.065, hz - 0.045], [0.026, 0.026, 0.012], lt, HEAD, { w: 5, h: 4 });
    }
    legs(b, { f: [[0.075, by - 0.03, 0.12], [0.075, 0.1, 0.12], [0.07, 0.04, 0.13], [0.07, 0.02, 0.145]], fr: [0.04, 0.03, 0.022, 0.02], h: [[0.085, by - 0.03, -0.14], [0.085, 0.1, -0.1], [0.075, 0.045, -0.16], [0.075, 0.02, -0.14]], hr: [0.048, 0.034, 0.022, 0.02], col: c, pawc: dk, seg: 5, fpaw: [0.032, 0.02, 0.05], hpaw: [0.034, 0.02, 0.055] });
    const rows = [[0, 0.03], [-0.1, 0.045], [-0.2, 0.0], [-0.3, -0.06]];
    const sec = []; rows.forEach((r, i) => { sec.push({ p: [0, by + 0.03 + r[1] * 0.2, -0.25 + r[0] * 1.0], r: [0.05, 0.05], c: i % 2 ? dk : lt }); });
    const ringc = [lt, dk, lt, dk, lt, dk, dk];
    const tp = []; for (let i = 0; i < 7; i++) tp.push({ p: [0, by + 0.04 - i * 0.012, -0.25 - i * 0.065], r: [0.048 - i * 0.002, 0.052 - i * 0.002], c: ringc[i] }); tp.push({ p: [0, by + 0.0, -0.72], r: [0, 0], c: dk });
    b.loft(tp, 7, { axis: 'z', bone: TAIL });
  };
  return { P, build, anim: { walkA: 0.45, runA: 0.85, bend: 0.8, freq: 2.0, runT: 2.5, tailWag: 0.1, bob: 0.01, sitRX: -0.6, hh: 0.12, lieY: 0.15, frontLen: 0.2 }, mouth: [0, by + 0.1, 0.4], dims: { w: 0.3, l: 0.9, h: 0.38 }, mat: MAT.vc, canSit: true, key: 'raccoon', rl: 0.22 };
}

function squirrelSpec() {
  const c = 0x8c7a66, lt = 0xe8e2d4, dk = 0x5f5042, by = 0.1;
  const P = { root: [0, by, 0], head: [0, by + 0.04, 0.09], jaw: [0, by + 0.08, 0.15], tail: [0, by + 0.0, -0.1], fu: [0.04, by - 0.01, 0.06], fl: [0.04, 0.05, 0.06], bu: [0.05, by - 0.02, -0.06], bl: [0.05, 0.05, -0.04] };
  const build = b => {
    zl(b, [[-0.12, by, 0, 0, c], [-0.1, by, 0.04, 0.05, c], [-0.05, by + 0.005, 0.06, 0.07, c], [0.03, by + 0.01, 0.05, 0.065, lt], [0.09, by + 0.025, 0.04, 0.05, c], [0.11, by + 0.03, 0, 0, c]], 8, { n: 2.2 });
    const hy = by + 0.075, hz = 0.14;
    b.sph([0, hy, hz], [0.04, 0.038, 0.04], c, HEAD, { w: 7, h: 5, ao: 0.08 });
    b.sph([0, hy - 0.012, hz + 0.035], [0.02, 0.016, 0.022], lt, HEAD, { w: 5, h: 4 });
    b.sph([0, hy - 0.025, hz + 0.03], [0.014, 0.007, 0.02], lt, JAW, { w: 4, h: 3, ao: 0.1 });
    b.sph([0, hy - 0.006, hz + 0.057], 0.007, 0x1b1519, HEAD, { w: 4, h: 3, ao: 0 });
    for (const sd of [1, -1]) {
      b.sph([sd * 0.027, hy + 0.012, hz + 0.022], [0.009, 0.01, 0.007], 0x140e0c, HEAD, { w: 4, h: 3, ao: 0 });
      b.cone([sd * 0.026, hy + 0.042, hz - 0.008], 0.014, 0.032, dk, HEAD, { seg: 4 });
    }
    legs(b, { f: [[0.04, by - 0.01, 0.07], [0.04, 0.05, 0.07], [0.035, 0.02, 0.08], [0.035, 0.01, 0.09]], fr: [0.016, 0.012, 0.008, 0.008], h: [[0.05, by - 0.02, -0.07], [0.05, 0.05, -0.04], [0.04, 0.025, -0.09], [0.04, 0.01, -0.07]], hr: [0.024, 0.016, 0.01, 0.01], col: c, pawc: dk, seg: 5, fpaw: [0.012, 0.008, 0.02], hpaw: [0.014, 0.008, 0.03] });
    const tp = [[-0.12, 0.0, 0.016], [-0.2, 0.04, 0.03], [-0.26, 0.12, 0.05], [-0.26, 0.22, 0.055], [-0.2, 0.3, 0.045], [-0.12, 0.34, 0.02]];
    b.loft(tp.map((q, i) => ({ p: [0, by + q[1], q[0]], r: [q[2], q[2] * 1.1], c: i > 3 ? lt : (i > 1 ? c : dk) })).concat([{ p: [0, by + 0.35, -0.08], r: [0, 0], c: lt }]), 7, { axis: 'z', bone: TAIL });
  };
  return { P, build, anim: { walkA: 0.55, runA: 1.0, bend: 0.8, freq: 2.8, runT: 2.0, tailWag: 0.2, bob: 0.01, sitRX: -0.9, hh: 0.06, lieY: 0.075, frontLen: 0.1, hop: 1 }, mouth: [0, by + 0.07, 0.2], dims: { w: 0.12, l: 0.4, h: 0.3 }, mat: MAT.vc, canSit: true, key: 'squirrel', rl: 0.1 };
}

const HORSE_COATS = {
  bay: [0x7b4a2a, 0x1d1613, 0x1d1613], chestnut: [0xa5572b, 0x7c3d1c, 0x7c3d1c], grey: [0xb9b9c0, 0x8f8f98, 0xd9d9de], black: [0x201c20, 0x0f0d10, 0x0f0d10], palomino: [0xd9a64c, 0xf2e6c0, 0xf2e6c0],
};
function horseSpec(opts = {}) {
  const [c, mane, tail] = HORSE_COATS[opts.coat] || HORSE_COATS.bay;
  const lg = opts.coat === 'bay' || !opts.coat ? 0x1d1613 : c;
  const lt = mixCol(c, 0xffffff, 0.3);
  const by = 1.22;
  const P = { root: [0, by, 0], head: [0, by + 0.28, 0.62], jaw: [0, by + 0.64, 1.05], tail: [0, by + 0.12, -0.72], fu: [0.17, by - 0.1, 0.5], fl: [0.17, 0.72, 0.48], bu: [0.19, by - 0.1, -0.5], bl: [0.19, 0.72, -0.42] };
  const build = b => {
    zl(b, [[-0.78, by + 0.12, 0, 0, c], [-0.74, by + 0.1, 0.17, 0.24, c], [-0.55, by + 0.1, 0.25, 0.3, c], [-0.2, by + 0.03, 0.23, 0.28, c], [0.2, by + 0.05, 0.22, 0.3, c], [0.55, by + 0.1, 0.22, 0.31, c], [0.7, by + 0.18, 0.17, 0.25, c], [0.76, by + 0.25, 0, 0, c]], 11, { n: 2.2 });
    // neck
    b.loft([{ p: [0, by + 0.2, 0.55], r: [0.19, 0.24], c }, { p: [0, by + 0.44, 0.72], r: [0.15, 0.2], c }, { p: [0, by + 0.66, 0.88], r: [0.11, 0.15], c }, { p: [0, by + 0.78, 0.98], r: [0.1, 0.11], c }], 9, { axis: 'z', blend: { a: ROOT, b: HEAD, axis: 2, from: 0.62, to: 0.86 } });
    const hz = 1.1, hy = by + 0.74;
    // head: long wedge from poll to muzzle, tilted down
    b.loft([{ p: [0, hy + 0.07, hz - 0.08], r: [0.085, 0.1], c }, { p: [0, hy - 0.0, hz + 0.08], r: [0.082, 0.1], c }, { p: [0, hy - 0.15, hz + 0.26], r: [0.065, 0.075], c }, { p: [0, hy - 0.26, hz + 0.37], r: [0.07, 0.07], c: lt }, { p: [0, hy - 0.32, hz + 0.4], r: [0, 0], c: 0x3b3035 }], 9, { axis: 'z', bone: HEAD, n: 2.3 });
    b.sph([0, hy - 0.3, hz + 0.36], [0.06, 0.045, 0.06], lt, JAW, { w: 7, h: 4, ao: 0.1 });
    b.sph([0, hy - 0.265, hz + 0.4], [0.05, 0.04, 0.03], 0x3b3035, HEAD, { w: 6, h: 4, ao: 0 });
    for (const sd of [1, -1]) {
      b.sph([sd * 0.088, hy + 0.01, hz + 0.0], [0.015, 0.03, 0.04], 0x15100f, HEAD, { w: 5, h: 4, ao: 0 });
      b.cone([sd * 0.06, hy + 0.2, hz - 0.12], 0.032, 0.14, c, HEAD, { seg: 5, r: [0.15, 0, sd * -0.15] });
    }
    // mane
    const mp = []; for (let i = 0; i < 7; i++) { const t = i / 6; mp.push({ p: [0.0, by + 0.74 - t * 0.55 + 0.08, 0.63 + t * 0.35 * 0 + (1 - t) * 0.42 - 0.35 + 0.35 * t * 0 ], r: [0.04, 0.04] }); }
    b.loft([{ p: [0, by + 0.98, 1.0], r: [0.04, 0.06], c: mane }, { p: [0, by + 0.92, 0.9], r: [0.05, 0.1], c: mane }, { p: [0, by + 0.76, 0.76], r: [0.055, 0.12], c: mane }, { p: [0, by + 0.55, 0.62], r: [0.055, 0.12], c: mane }, { p: [0, by + 0.4, 0.52], r: [0.04, 0.08], c: mane }, { p: [0, by + 0.36, 0.5], r: [0, 0], c: mane }], 6, { axis: 'z', bone: HEAD, blend: { a: ROOT, b: HEAD, axis: 2, from: 0.6, to: 0.9 }, o: 0 });
    b.sph([0, hy + 0.09, hz - 0.08], [0.03, 0.05, 0.06], mane, HEAD, { w: 5, h: 4 }); // forelock
    // legs
    legs(b, { f: [[0.17, by - 0.1, 0.5], [0.15, 0.62, 0.5], [0.13, 0.28, 0.52], [0.125, 0.07, 0.53]], fr: [0.11, 0.065, 0.04, 0.05], h: [[0.19, by - 0.1, -0.5], [0.17, 0.66, -0.42], [0.12, 0.38, -0.56], [0.12, 0.07, -0.5]], hr: [0.13, 0.08, 0.045, 0.05], col: c, lc: [lg, lg, lg], pawc: 0x2a2226, seg: 7, fpaw: [0.062, 0.045, 0.07], hpaw: [0.062, 0.045, 0.07] });
    // tail
    b.loft([{ p: [0, by + 0.2, -0.76], r: [0.05, 0.05], c: tail }, { p: [0, by + 0.04, -0.9], r: [0.07, 0.09], c: tail }, { p: [0, by - 0.25, -0.98], r: [0.07, 0.1], c: tail }, { p: [0, by - 0.55, -0.96], r: [0.04, 0.06], c: tail }, { p: [0, by - 0.68, -0.94], r: [0, 0], c: tail }], 7, { axis: 'z', bone: TAIL });
    // saddle + blanket
    if (opts.saddle !== false) {
      b.box([0, by + 0.31, -0.08], [0.4, 0.03, 0.55], 0x7b3fd0, ROOT, { ao: 0 });
      b.sph([0, by + 0.35, -0.12], [0.2, 0.06, 0.3], 0x6b4026, ROOT, { w: 8, h: 4, ao: 0.1 });
      b.sph([0, by + 0.4, 0.12], [0.07, 0.07, 0.07], 0x6b4026, ROOT, { w: 5, h: 4 });
      b.sph([0, by + 0.4, -0.38], [0.15, 0.07, 0.07], 0x6b4026, ROOT, { w: 6, h: 4 });
    }
  };
  return { P, build, anim: { walkA: 0.42, runA: 0.8, bend: 0.9, freq: 1.0, runT: 4.8, tailWag: 0.06, bob: 0.02, sitRX: 0, hh: 0.3, lieY: 0.4, frontLen: 1.2, lie: true, neckEat: 1.2 }, mouth: [0, by + 0.45, 1.5], saddle: { x: 0, y: by + 0.45, z: -0.12 }, dims: { w: 0.7, l: 2.3, h: 1.9 }, mat: MAT.vc, key: 'horse' + (opts.coat || 'bay') + (opts.saddle === false ? 'n' : 's'), rl: 0.9 };
}

function buffaloSpec() {
  const c = 0x4a3426, dk = 0x2a1d16, lt = 0x6a4c36, by = 1.05;
  const P = { root: [0, by, 0], head: [0, by - 0.05, 0.78], jaw: [0, by - 0.4, 1.2], tail: [0, by + 0.05, -0.9], fu: [0.24, by - 0.2, 0.6], fl: [0.24, 0.55, 0.6], bu: [0.26, by - 0.2, -0.65], bl: [0.26, 0.55, -0.55] };
  const build = b => {
    zl(b, [[-0.95, by - 0.05, 0, 0, c], [-0.9, by - 0.05, 0.25, 0.3, c], [-0.6, by + 0.0, 0.36, 0.42, c], [-0.1, by + 0.05, 0.38, 0.45, c], [0.35, by + 0.15, 0.4, 0.55, lt], [0.65, by + 0.22, 0.38, 0.55, dk], [0.88, by + 0.12, 0.28, 0.4, dk], [0.95, by + 0.05, 0, 0, dk]], 11, { n: 2.2 });
    // hump
    b.sph([0, by + 0.45, 0.42], [0.3, 0.35, 0.38], lt, ROOT, { w: 9, h: 6 });
    // shaggy mane / beard
    b.sph([0, by - 0.05, 0.9], [0.3, 0.38, 0.3], dk, HEAD, { w: 9, h: 6 });
    b.sph([0, by - 0.45, 1.0], [0.1, 0.22, 0.1], dk, HEAD, { w: 6, h: 4 });
    const hz = 1.12, hy = by - 0.18;
    b.sph([0, hy, hz], [0.2, 0.26, 0.22], dk, HEAD, { w: 9, h: 6 });
    b.sph([0, hy - 0.15, hz + 0.18], [0.14, 0.15, 0.17], c, HEAD, { w: 8, h: 5 });
    b.sph([0, hy - 0.22, hz + 0.28], [0.1, 0.07, 0.09], 0x2b2024, JAW, { w: 6, h: 4 });
    b.sph([0, hy - 0.17, hz + 0.34], [0.09, 0.05, 0.03], 0x2b2024, HEAD, { w: 6, h: 4, ao: 0 });
    for (const sd of [1, -1]) {
      b.sph([sd * 0.18, hy + 0.04, hz + 0.08], [0.02, 0.025, 0.02], 0x120c08, HEAD, { w: 5, h: 4, ao: 0 });
      b.loft([{ p: [sd * 0.2, hy + 0.12, hz - 0.02], r: [0.04, 0.04], c: 0xd8cdb5 }, { p: [sd * 0.3, hy + 0.14, hz - 0.02], r: [0.03, 0.03], c: 0xd8cdb5 }, { p: [sd * 0.34, hy + 0.26, hz - 0.01], r: [0.014, 0.014], c: 0x2a2226 }, { p: [sd * 0.33, hy + 0.3, hz - 0.01], r: [0, 0], c: 0x2a2226 }], 6, { axis: 'x', bone: HEAD, o: 0 });
      b.sph([sd * 0.22, hy + 0.0, hz - 0.1], [0.04, 0.03, 0.07], c, HEAD, { w: 5, h: 4 });
    }
    legs(b, { f: [[0.24, by - 0.2, 0.62], [0.22, 0.6, 0.6], [0.19, 0.28, 0.62], [0.18, 0.07, 0.63]], fr: [0.15, 0.1, 0.07, 0.085], h: [[0.26, by - 0.2, -0.62], [0.24, 0.62, -0.55], [0.18, 0.34, -0.62], [0.18, 0.07, -0.6]], hr: [0.15, 0.1, 0.07, 0.085], col: c, fc: dk, lc: [lt, c, lt], pawc: 0x2a2226, seg: 7, fpaw: [0.09, 0.065, 0.1], hpaw: [0.09, 0.065, 0.1] });
    b.loft([{ p: [0, by + 0.05, -0.92], r: [0.045, 0.045], c }, { p: [0, by - 0.15, -1.0], r: [0.04, 0.04], c }, { p: [0, by - 0.45, -1.02], r: [0.035, 0.035], c }, { p: [0, by - 0.6, -1.02], r: [0.08, 0.08], c: dk }, { p: [0, by - 0.72, -1.02], r: [0, 0], c: dk }], 6, { axis: 'z', bone: TAIL });
  };
  return { P, build, anim: { walkA: 0.36, runA: 0.7, bend: 0.8, freq: 0.9, runT: 4.0, tailWag: 0.05, bob: 0.02, sitRX: 0, hh: 0.4, lieY: 0.52, frontLen: 1.05, lie: true, neckEat: 0.9 }, mouth: [0, by - 0.4, 1.5], dims: { w: 0.9, l: 2.4, h: 1.9 }, mat: MAT.vc, key: 'buffalo', rl: 1.0 };
}

// ---------------------------------------------------------------- rigging + animation
const geoCache = new Map();
function specFor(kind, opts) {
  switch (kind) {
    case 'dog': return dogSpec(opts);
    case 'cat': return catSpec(opts);
    case 'coyote': return coyoteSpec(opts);
    case 'raccoon': return raccoonSpec(opts);
    case 'squirrel': return squirrelSpec(opts);
    case 'horse': return horseSpec(opts);
    case 'buffalo': return buffaloSpec(opts);
  }
  return null;
}

function bonesDefs(P) {
  return [
    { n: 'root', par: -1, p: P.root }, { n: 'head', par: 0, p: P.head }, { n: 'jaw', par: 1, p: P.jaw }, { n: 'tail', par: 0, p: P.tail },
    { n: 'flu', par: 0, p: P.fu }, { n: 'fll', par: 4, p: P.fl }, { n: 'fru', par: 0, p: [-P.fu[0], P.fu[1], P.fu[2]] }, { n: 'frl', par: 6, p: [-P.fl[0], P.fl[1], P.fl[2]] },
    { n: 'blu', par: 0, p: P.bu }, { n: 'bll', par: 8, p: P.bl }, { n: 'bru', par: 0, p: [-P.bu[0], P.bu[1], P.bu[2]] }, { n: 'brl', par: 10, p: [-P.bl[0], P.bl[1], P.bl[2]] },
  ];
}

const WALK_OFF = [0.25, 0.75, 0, 0.5], GALLOP_OFF = [0, 0.12, 0.5, 0.58]; // FL FR BL BR (cycles)
const LEGS4 = [FLU, FRU, BLU, BRU];
const ANIM_POSES = { idle: 1, walk: 1, run: 1, trot: 1, gallop: 1, sit: 1, sleep: 1, eat: 1, fly: 1 };

export function makeQuad(kind, opts = {}) {
  const S = specFor(kind, opts);
  let c = geoCache.get(S.key);
  if (!c) { const b = new Builder(); S.build(b); c = b.build(true); geoCache.set(S.key, c); }
  const g = new THREE.Group(); g.name = kind;
  const { mesh, bones } = skinnedMesh(c, S.mat, bonesDefs(S.P));
  g.add(mesh);
  const A = S.anim, P = S.P, by = P.root[1];
  const mouth = new THREE.Group(); mouth.position.set(S.mouth[0] - P.head[0], S.mouth[1] - P.head[1], S.mouth[2] - P.head[2]); bones[HEAD].add(mouth);
  const u = g.userData;
  u.head = bones[HEAD]; u.mouth = mouth; u.mesh = mesh; u.dims = S.dims; u.kind = kind; u.tris = c.userData.tris;
  if (S.collar) { const col = new THREE.Group(); col.position.set(S.collar[0] - P.head[0], S.collar[1] - P.head[1], S.collar[2] - P.head[2]); bones[HEAD].add(col); u.collar = col; }
  if (S.saddle) u.saddle = S.saddle;
  const R = new Float32Array(NB * 3), cur = new Float32Array(NB * 3);
  const st = { t: Math.random() * 20, ph: 0, pose: 'idle', y: by, z: 0, rx: 0, ry: 0, cy: by, cz: 0, crx: 0, cry: 0 };
  const sp0 = Math.sin(A.sitRX);
  // root position for sitting so the rump rests on the ground
  const dyQ = -A.hh * 0.9, dzQ = P.tail[2] + 0.04;
  const sitRX = A.sitRX, cs = Math.cos(sitRX), sn = Math.sin(sitRX);
  const sitY = 0.03 - (dyQ * cs - dzQ * sn), sitZ = dzQ - (dyQ * sn + dzQ * cs);
  u.setPose = n => { if (!ANIM_POSES[n]) n = 'idle'; st.pose = n; u.pose = n; };
  u.pose = 'idle';
  const rot = (i, x, y, z) => { R[i * 3] = x; R[i * 3 + 1] = y; R[i * 3 + 2] = z; };
  u.animate = (dt, speed = 0) => {
    if (dt > 0.1) dt = 0.1;
    st.t += dt; const t = st.t;
    let pose = st.pose;
    if (pose === 'idle' || pose === 'walk' || pose === 'run' || pose === 'trot' || pose === 'gallop') pose = speed > A.runT ? 'run' : (speed > 0.25 ? 'walk' : 'idle');
    const fr = pose === 'run' ? Math.min(2.2, 1.1 + 0.1 * speed) * A.freq * 1.5 : Math.min(2.4, 0.35 + 0.55 * speed) * A.freq;
    if (pose === 'walk' || pose === 'run') st.ph += dt * fr * TAU;
    R.fill(0); let ty = by, tz = 0, trx = 0, tryy = 0;
    const ph = st.ph;
    const wag = Math.sin(t * 7) * A.tailWag;
    switch (pose) {
      case 'idle': {
        const br = Math.sin(t * 1.8);
        rot(HEAD, Math.sin(t * 0.5) * 0.06, Math.sin(t * 0.33) * 0.35, Math.sin(t * 0.4) * 0.03);
        rot(TAIL, 0.1 + Math.sin(t * 0.9) * 0.05, Math.sin(t * 1.3) * A.tailWag * 0.6, 0);
        ty = by + br * 0.004; rot(JAW, 0, 0, 0);
        break;
      }
      case 'walk': case 'run': {
        const run = pose === 'run', off = run ? GALLOP_OFF : WALK_OFF, k = run ? A.runA : A.walkA;
        const legs4 = LEGS4;
        for (let i = 0; i < 4; i++) {
          const p = (ph / TAU + off[i]) * TAU, s = Math.sin(p), cc = Math.cos(p), front = i < 2;
          const a = k * (front ? 1 : 0.9);
          if (A.hop) { rot(legs4[i], -s * a * 0.8, 0, 0); rot(legs4[i] + 1, Math.max(0, cc) * A.bend * a, 0, 0); } else {
            rot(legs4[i], -s * a, 0, 0); rot(legs4[i] + 1, Math.max(0, cc) * A.bend * a * 1.3 + 0.05, 0, 0);
          }
        }
        if (run) {
          trx = Math.sin(ph + 0.6) * 0.14; ty = by + Math.abs(Math.sin(ph + 0.2)) * A.bob * 5 * (A.hh < 0.1 ? 0.6 : 1);
          rot(HEAD, -trx * 0.9 - 0.05, 0, 0); rot(TAIL, 0.3, wag * 0.3, 0);
        } else {
          ty = by + Math.cos(ph * 2) * A.bob; tryy = Math.sin(ph) * 0.03; rot(ROOT, 0, 0, Math.sin(ph) * 0.02);
          rot(HEAD, Math.sin(ph * 2) * 0.04, -tryy * 2, 0); rot(TAIL, 0.1, wag * 0.5, 0);
        }
        break;
      }
      case 'sit': {
        if (!S.canSit) {
          ty = A.lieY; rot(HEAD, -0.1, Math.sin(t * 0.4) * 0.3, 0);
          rot(FLU, -1.35, 0, 0); rot(FLL, 2.3, 0, 0); rot(FRU, -1.35, 0, 0); rot(FRL, 2.3, 0, 0);
          rot(BLU, -1.1, 0, 0); rot(BLL, 2.1, 0, 0); rot(BRU, -1.1, 0, 0); rot(BRL, 2.1, 0, 0);
          rot(TAIL, 0.1, Math.sin(t * 0.9) * 0.1, 0);
          break;
        }
        trx = sitRX; ty = sitY; tz = sitZ;
        const dh = sitRX; // keep forelegs vertical
        rot(FLU, -dh * 0.95, 0, 0); rot(FRU, -dh * 0.95, 0, 0); rot(FLL, 0, 0, 0); rot(FRL, 0, 0, 0);
        rot(BLU, -1.5 - sitRX * 0.3, 0.0, 0.12); rot(BRU, -1.5 - sitRX * 0.3, 0.0, -0.12); rot(BLL, 2.5, 0, 0); rot(BRL, 2.5, 0, 0);
        rot(HEAD, -sitRX * 0.9 + Math.sin(t * 0.5) * 0.05, Math.sin(t * 0.33) * 0.35, 0);
        rot(TAIL, -sitRX * 0.7, wag * 0.5, 0);
        break;
      }
      case 'sleep': {
        ty = A.lieY; tz = 0;
        rot(FLU, -1.4, 0, 0.2); rot(FLL, 2.5, 0, 0); rot(FRU, -1.4, 0, -0.2); rot(FRL, 2.5, 0, 0);
        rot(BLU, -1.1, 0, 0.5); rot(BLL, 2.3, 0, 0); rot(BRU, -1.1, 0, -0.5); rot(BRL, 2.3, 0, 0);
        rot(HEAD, A.lie ? 0.5 : 0.55, 0.9, 0.0); rot(TAIL, 0.1, 0.8, 0);
        ty += Math.sin(t * 1.4) * 0.006;
        break;
      }
      case 'eat': {
        rot(HEAD, (A.neckEat || 0.9) + Math.sin(t * 5) * 0.04, 0, 0); rot(JAW, Math.max(0, Math.sin(t * 9)) * 0.3, 0, 0);
        rot(TAIL, 0.1, wag * 0.4, 0); ty = by + Math.sin(t * 5) * 0.003;
        rot(FLU, -0.1, 0, 0); rot(FRU, -0.1, 0, 0);
        break;
      }
      case 'fly': { // non-flyers: treat as a leap
        trx = -0.2; ty = by + 0.05; rot(FLU, -1.1, 0, 0); rot(FRU, -1.1, 0, 0); rot(BLU, 0.9, 0, 0); rot(BRU, 0.9, 0, 0); rot(BLL, 0.6, 0, 0); rot(BRL, 0.6, 0, 0); rot(TAIL, 0.4, 0, 0);
        break;
      }
    }
    const kk = 1 - Math.exp(-12 * dt);
    for (let i = 0; i < NB; i++) {
      const o = i * 3;
      cur[o] += (R[o] - cur[o]) * kk; cur[o + 1] += (R[o + 1] - cur[o + 1]) * kk; cur[o + 2] += (R[o + 2] - cur[o + 2]) * kk;
      if (i) bones[i].rotation.set(cur[o], cur[o + 1], cur[o + 2]);
    }
    st.cy += (ty - st.cy) * kk; st.cz += (tz - st.cz) * kk; st.crx += (trx - st.crx) * kk; st.cry += (tryy - st.cry) * kk;
    bones[0].position.set(0, st.cy, st.cz);
    bones[0].rotation.set(st.crx + cur[0], st.cry + cur[1], cur[2]);
  };
  for (let i = 0; i < 20; i++) u.animate(0.05, 0);
  return g;
}
