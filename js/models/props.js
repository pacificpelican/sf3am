// Props: held items (bubble cannon, phone, tent), trees and interior furniture.
// Static geometry is merged per object (one mesh per material) and cached at module level.
import * as THREE from 'three';
import { Builder, S, MAT, mkRng, canvasTex, TAU } from './util.js';

const PURPLE = 0x6a3aa0, DEEP = 0x2e1a4a, PLUM = 0x4a2870, ORANGE = 0xf08a2c, AMBER = 0xffb347, LIME = 0x9bd04a, CREAM = 0xf1e3c8,
  WOOD = 0x9a6a42, DWOOD = 0x5e3d2a, STEEL = 0xb8bcc8, DARK = 0x24202c, LAV = 0xb9a3d8;

const GLOW = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa240, emissiveIntensity: 0.9, roughness: 0.6 });
const GLOWBLUE = new THREE.MeshStandardMaterial({ color: 0x20183a, emissive: 0x5a6cff, emissiveIntensity: 0.8, roughness: 0.4 });
const NEON = new THREE.MeshStandardMaterial({ color: 0xff9a3c, emissive: 0xff7a1c, emissiveIntensity: 1.1, roughness: 0.5 });

const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; };
const asRng = r => {
  if (typeof r === 'function') return Object.assign(() => r(), { range: (a, b) => a + (b - a) * r(), pick: x => x[Math.floor(r() * x.length) % x.length] });
  if (r && typeof r.next === 'function') return Object.assign(() => r.next(), { range: (a, b) => a + (b - a) * r.next(), pick: x => x[Math.floor(r.next() * x.length) % x.length] });
  return mkRng(r);
};
const cache = new Map();
const cached = (key, fn) => { let v = cache.get(key); if (!v) { v = fn(); cache.set(key, v); } return v; };

// rounded box via a superelliptic loft (curvy slabs, cushions, cabinets)
function pill(b, p, s, c, n = 4, o = {}) {
  const [w, h, d] = s, e = Math.min(0.12 * h, 0.06);
  const y0 = p[1] - h / 2, y1 = p[1] + h / 2, x = p[0], z = p[2];
  b.loft([S(x, y0, z, 0, 0, c), S(x, y0 + e * 0.2, z, w * 0.42, d * 0.42, c, n), S(x, y0 + e, z, w * 0.5, d * 0.5, c, n),
    S(x, y1 - e, z, w * 0.5, d * 0.5, c, n), S(x, y1 - e * 0.2, z, w * 0.42, d * 0.42, c, n), S(x, y1, z, 0, 0, c)], o.seg || 14, { axis: 'y', ...o });
}
const hash3 = (x, y, z, k) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k * 4.17) * 43758.5453; return v - Math.floor(v); };

// lumpy flat-shaded foliage blob
function blob(b, p, r, c, k, o = {}) {
  const g = new THREE.SphereGeometry(1, o.w || 7, o.h || 5);
  const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), f = 1 + (hash3(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50), k) - 0.5) * (o.jit || 0.4);
    pa.setXYZ(i, x * f, y * f, z * f);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals(); g.dispose();
  b.add(ng, { p, s: typeof r === 'number' ? r : r, c, ao: o.ao == null ? 0.3 : o.ao });
}

// bent trunk through points with radii
function trunk(b, pts, radii, c, seg = 7) {
  const secs = pts.map((p, i) => S(p[0], p[1], p[2], radii[i], radii[i], c, 2));
  secs.push(S(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[pts.length - 1][2], 0, 0, c));
  b.loft(secs, seg, { axis: 'y' });
}

// curved leaf/frond strip along +Z, fixed vertex colors
function strip(len, wid, rise, droop, c0, c1, segs = 6) {
  const pos = [], col = [], idx = [], a = new THREE.Color(c0), bb = new THREE.Color(c1);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, w = wid * 0.5 * Math.sin(Math.PI * Math.pow(t, 0.7) * 0.97 + 0.08) * (1 - t * 0.2), y = len * (rise * t - droop * t * t), z = len * t;
    const cc = a.clone().lerp(bb, t);
    pos.push(-w, y - w * 0.18, z, w, y - w * 0.18, z, 0, y + w * 0.06, z);
    for (let k = 0; k < 3; k++) col.push(cc.r, cc.g, cc.b);
    if (i < segs) { const o = i * 3; idx.push(o, o + 3, o + 2, o + 2, o + 3, o + 5, o + 1, o + 2, o + 4, o + 2, o + 5, o + 4); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- bubble cannon
const cannonParts = () => cached('cannon', () => {
  const b = new Builder(), g = new Builder();
  // origin at the grip, barrel along +Z (nozzle at z=+0.34)
  b.loft([S(0, 0.07, -0.24, 0, 0, PURPLE), S(0, 0.07, -0.23, 0.05, 0.05, PURPLE, 2), S(0, 0.075, -0.1, 0.075, 0.08, PURPLE, 2), S(0, 0.08, 0.08, 0.07, 0.075, PLUM, 2),
    S(0, 0.08, 0.2, 0.06, 0.062, PURPLE, 2), S(0, 0.08, 0.26, 0.052, 0.054, PURPLE, 2)], 14, { axis: 'z' });
  b.loft([S(0, 0.08, 0.25, 0.058, 0.06, ORANGE, 2), S(0, 0.08, 0.3, 0.085, 0.085, ORANGE, 2), S(0, 0.08, 0.34, 0.11, 0.11, AMBER, 2), S(0, 0.08, 0.345, 0.095, 0.095, DARK, 2)], 16, { axis: 'z' });
  b.torus([0, 0.08, 0.343], 0.1, 0.008, 0xfff1d0, 0, { rs: 4, ts: 18 });
  // grip
  b.cyl([0, -0.04, -0.04], 0.027, 0.032, 0.17, ORANGE, 0, { r: [0.18, 0, 0], seg: 10 });
  b.sph([0, -0.125, -0.055], [0.036, 0.02, 0.036], 0xc8661a, 0);
  b.box([0, 0.0, 0.03], [0.014, 0.05, 0.02], DARK, 0);
  // bubble reservoir on top
  b.sph([0, 0.17, -0.06], [0.075, 0.07, 0.11], 0xffc27a, 0, { w: 12, h: 8 });
  b.cyl([0, 0.138, -0.06], 0.03, 0.03, 0.03, PLUM, 0);
  b.torus([0, 0.085, -0.17], 0.045, 0.01, ORANGE, 0, { r: [Math.PI / 2, 0, 0] });
  // fan / vent on the back
  b.cyl([0, 0.07, -0.265], 0.045, 0.05, 0.03, ORANGE, 0, { r: [Math.PI / 2, 0, 0] });
  g.sph([0, 0.17, -0.06], [0.07, 0.065, 0.105], 0xcfa6ff, 0, { w: 10, h: 7, ao: 0 });
  return { geo: b.build(false), tank: g.build(false) };
});
const TANKMAT = new THREE.MeshStandardMaterial({ color: 0xc9a2ff, emissive: 0x6a3aa0, emissiveIntensity: 0.5, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 });

export function makeBubbleCannon() {
  const { geo, tank } = cannonParts(), g = new THREE.Group();
  g.add(mk(geo, MAT.vcShiny)); const t = mk(tank, TANKMAT); t.castShadow = false; g.add(t);
  const muzzle = new THREE.Group(); muzzle.position.set(0, 0.08, 0.35); g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.dims = { w: 0.22, l: 0.62, h: 0.3 };
  return g;
}

// ---------------------------------------------------------------- phone
let phoneScreenMat = null;
export function makePhoneProp() {
  const body = cached('phone', () => {
    const b = new Builder(), c = 0x35224f;
    b.loft([S(0, 0, -0.0042, 0, 0, c), S(0, 0, -0.004, 0.034, 0.0725, c, 5), S(0, 0, 0.004, 0.035, 0.074, c, 5), S(0, 0, 0.0042, 0, 0, c)], 20, { axis: 'z', n: 5 });
    b.cyl([-0.015, 0.058, -0.0062], 0.011, 0.011, 0.004, DARK, 0, { r: [Math.PI / 2, 0, 0], seg: 10 });
    b.cyl([-0.015, 0.058, -0.0072], 0.006, 0.006, 0.002, 0x7a8cc8, 0, { r: [Math.PI / 2, 0, 0], seg: 8, ao: 0 });
    b.cyl([0.0, 0.0, -0.0049], 0.009, 0.009, 0.001, ORANGE, 0, { r: [Math.PI / 2, 0, 0], seg: 10, ao: 0 });
    return b.build(false);
  });
  if (!phoneScreenMat) {
    const tex = canvasTex(64, 128, (x, w, h) => {
      const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3a1a66'); gr.addColorStop(0.55, '#b4497a'); gr.addColorStop(1, '#ff9a3c');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,255,255,.9)'; x.font = 'bold 18px sans-serif'; x.textAlign = 'center'; x.fillText('3:07', w / 2, 30);
      x.fillStyle = 'rgba(255,255,255,.25)'; for (let i = 0; i < 4; i++) x.fillRect(8 + i * 14, 96, 10, 10);
    });
    phoneScreenMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.3 });
  }
  const g = new THREE.Group();
  g.add(mk(body, MAT.vcShiny));
  const sc = new THREE.Mesh(cached('phoneScr', () => new THREE.PlaneGeometry(0.064, 0.14)), phoneScreenMat); sc.position.z = 0.0044; g.add(sc);
  g.userData.screen = sc;
  g.userData.dims = { w: 0.07, l: 0.009, h: 0.15 };
  return g;
}

// ---------------------------------------------------------------- tent
export function makeTent(color = ORANGE) {
  const geos = cached('tent', () => {
    const fly = new Builder(), dark = new Builder(), poles = new Builder();
    // two-person dome 2.2 x 2.5 x 1.25 with a front vestibule toward +Z
    const dome = new THREE.SphereGeometry(1, 20, 9, 0, TAU, 0, Math.PI / 2);
    fly.add(dome, { p: [0, 0, -0.1], s: [1.1, 1.2, 1.15], ao: 0.1 });
    fly.add(new THREE.SphereGeometry(1, 16, 7, 0, TAU, 0, Math.PI / 2), { p: [0, 0, 0.95], s: [0.78, 0.78, 0.72], c: 0xffe6c0, ao: 0.1 });
    fly.cyl([0, 0.02, 0], 1.2, 1.2, 0.04, 0x3b2a4a, 0, { seg: 20, s: [1, 1, 1.16], p: [0, 0.02, -0.1], ao: 0 });
    // door opening
    dark.add(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, Math.PI / 2), { p: [0, 0, 1.55], s: [0.5, 0.58, 0.12], c: 0x1b1226, ao: 0 });
    // pole arcs and guy lines
    poles.torus([0, 0, -0.1], 1, 0.015, STEEL, 0, { arc: Math.PI, rs: 4, ts: 20, s: [1.11, 1.21, 1], ao: 0 });
    poles.torus([0, 0, -0.1], 1, 0.015, STEEL, 0, { arc: Math.PI, r: [0, Math.PI / 2, 0], rs: 4, ts: 20, s: [1.17, 1.21, 1], ao: 0 });
    for (const sx of [-1, 1]) poles.cyl([sx * 1.55, 0.18, 0.95], 0.006, 0.006, 0.9, 0xd8d0c0, 0, { r: [0, 0, sx * 0.9], seg: 4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) poles.cyl([sx * 1.3, 0.06, sz * 1.0 + 0.0], 0.012, 0.012, 0.18, LIME, 0, { r: [0.4 * sz, 0, -0.5 * sx], seg: 5 });
    return { fly: fly.build(false), dark: dark.build(false), poles: poles.build(false) };
  });
  const g = new THREE.Group(), c = new THREE.Color(color);
  const m = (cache.get('tentMat' + c.getHex()) || (cache.set('tentMat' + c.getHex(), new THREE.MeshStandardMaterial({ color: c, vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })), cache.get('tentMat' + c.getHex())));
  g.add(mk(geos.fly, m)); g.children[0].receiveShadow = false; g.add(mk(geos.dark, MAT.vcDouble)); g.add(mk(geos.poles, MAT.vcShiny));
  g.userData.dims = { w: 2.4, l: 2.9, h: 1.3 };
  return g;
}

// ---------------------------------------------------------------- trees
const TREES = {
  cypress(b, r) {
    const h = r.range(9, 13), lean = r.range(-0.6, 0.6);
    trunk(b, [[0, 0, 0], [lean * 0.2, 1.4, 0], [lean * 0.5, 3.2, 0]], [0.38, 0.28, 0.2], 0x4a3528);
    const greens = [0x2c4a3a, 0x335640, 0x3b5c3a, 0x28403a];
    for (let i = 0; i < 9; i++) {
      const t = i / 8, y = 2.6 + t * (h - 3.2), rad = (1 - Math.pow(t, 1.7)) * 2.1 + 0.5;
      const a = r() * TAU, off = r.range(0, 0.5) * (1 - t);
      blob(b, [lean * (0.5 + t) + Math.cos(a) * off, y, Math.sin(a) * off], [rad * r.range(0.9, 1.2), r.range(1.0, 1.5), rad * r.range(0.9, 1.2)], r.pick(greens), i * 7 + 1);
    }
    blob(b, [lean * 1.4, h, 0], [0.8, 1.3, 0.8], 0x3b5c3a, 99);
    return { w: 4.6, l: 4.6, h: h + 1.3 };
  },
  eucalyptus(b, r) {
    const h = r.range(11, 15), lean = r.range(-1.2, 1.2), pale = r.pick([0xd8cdb4, 0xcfc0a4, 0xc6b9a0]);
    const pts = [[0, 0, 0], [lean * 0.15, h * 0.2, 0.1], [lean * 0.4, h * 0.45, -0.1], [lean * 0.7, h * 0.7, 0.2], [lean, h * 0.9, 0]];
    trunk(b, pts, [0.38, 0.3, 0.23, 0.16, 0.09], pale);
    b.cyl([0, 0.5, 0], 0.4, 0.42, 1.0, 0x8a7458, 0, { seg: 7 });
    const greens = [0x7e9d70, 0x6f9468, 0x8aa87a, 0x93ad7c];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + r(), y = h * (0.62 + r() * 0.28), rr = 1.0 + r() * 0.9, tx = lean * (y / (h * 0.9));
      const px = tx + Math.cos(a) * rr, pz = Math.sin(a) * rr, py = y + 0.9;
      trunk(b, [[tx, y - 0.6, 0], [(tx + px) / 2, y + 0.1, pz / 2], [px, py - 0.2, pz]], [0.1, 0.07, 0.05], pale, 5);
      blob(b, [px, py, pz], [r.range(1.3, 1.9), r.range(0.8, 1.1), r.range(1.3, 1.9)], r.pick(greens), i + 3);
      blob(b, [px * 0.9 + tx * 0.1, py - 0.8, pz * 0.9], [0.9, 1.0, 0.9], r.pick(greens), i + 30, { jit: 0.6 });
    }
    blob(b, [lean, h + 0.4, 0], [2.0, 1.1, 2.0], 0x8aa87a, 77);
    return { w: 6.5, l: 6.5, h: h + 1.5 };
  },
  palm(b, r) {
    const h = r.range(7.5, 10.5), bend = r.range(0.6, 1.6), ang = r() * TAU, bx = Math.cos(ang) * bend, bz = Math.sin(ang) * bend;
    const pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([bx * t * t, h * t, bz * t * t]); }
    trunk(b, pts, [0.3, 0.26, 0.24, 0.22, 0.21, 0.2, 0.19], 0xa07c58, 8);
    for (let i = 1; i < 6; i++) { const q = pts[i]; b.torus([q[0], q[1], q[2]], 0.23 - i * 0.008, 0.035, 0x7e5e42, 0, { r: [Math.PI / 2, 0, 0], rs: 4, ts: 9, ao: 0.05 }); }
    const top = pts[6], n = 10;
    for (let i = 0; i < n; i++) {
      const yaw = (i / n) * TAU + r() * 0.3, len = r.range(2.8, 3.8), long = i % 2;
      const g = strip(len, 1.5, 0.5 + long * 0.2, 0.9 + (1 - long) * 0.4 + r() * 0.2, 0x3f7a2c, 0x9bd04a);
      b.add(g, { p: [top[0], top[1] + 0.1, top[2]], r: [0, yaw, 0], ao: 0.12 });
    }
    for (let i = 0; i < 3; i++) b.add(strip(1.8, 0.5, 1.3, 0.5, 0x4f8a30, 0xb4dc58, 4), { p: [top[0], top[1] + 0.2, top[2]], r: [0, i * 2.1 + 0.4, 0] });
    for (let i = 0; i < 4; i++) { const a = i * 1.6; b.sph([top[0] + Math.cos(a) * 0.22, top[1] - 0.25, top[2] + Math.sin(a) * 0.22], 0.14, 0x8a5a2a, 0, { w: 6, h: 4 }); }
    return { w: 7.5, l: 7.5, h: h + 1.4 };
  },
  oak(b, r) {
    const h = r.range(7, 9.5);
    trunk(b, [[0, 0, 0], [0.1, 1.2, 0], [0, 2.6, 0.1], [0.2, 3.6, 0]], [0.7, 0.5, 0.42, 0.34], 0x6a4a34, 9);
    const greens = [0x6e9a35, 0x80ad3c, 0x8cb844, 0x5f8a30];
    const arms = 5;
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * TAU + r() * 0.5, d = r.range(1.6, 2.6);
      b.cyl([Math.cos(a) * d * 0.5, 3.8 + d * 0.3, Math.sin(a) * d * 0.5], 0.16, 0.26, d * 1.3, 0x6a4a34, 0, { r: [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], seg: 6 });
      blob(b, [Math.cos(a) * d * 1.3, h - 1.9 + r() * 1.2, Math.sin(a) * d * 1.3], r.range(2.0, 2.9), r.pick(greens), i + 1);
    }
    blob(b, [0, h - 0.2, 0], [3.2, 2.2, 3.2], 0x8cb844, 55);
    blob(b, [0.5, h - 2.4, -0.4], [2.6, 1.4, 2.6], 0x5f8a30, 56);
    return { w: 8.5, l: 8.5, h: h + 2 };
  },
  pine(b, r) {
    const h = r.range(9, 13), tiers = 6;
    trunk(b, [[0, 0, 0], [0.05, h * 0.5, 0], [0, h * 0.9, 0]], [0.32, 0.22, 0.1], 0x5a3d2a);
    const gs = [0x2d5a3a, 0x356b3f, 0x28503a, 0x3c7544];
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), y = 1.4 + t * (h - 3.2), rad = 2.6 * (1 - t * 0.8) + 0.3;
      b.cone([0, y + rad * 0.9, 0], rad, rad * 2.1, r.pick(gs), 0, { seg: 8, ao: 0.3, r: [0, r() * 3, 0] });
    }
    b.cone([0, h - 0.2, 0], 0.4, 1.4, 0x3c7544, 0, { seg: 6 });
    return { w: 5.4, l: 5.4, h: h + 0.5 };
  },
  street(b, r) {
    const h = r.range(4.8, 6), lean = r.range(-0.25, 0.25);
    trunk(b, [[0, 0, 0], [lean * 0.5, 1.2, 0], [lean, 2.6, 0]], [0.14, 0.11, 0.09], 0x6a4e3a, 6);
    const greens = [0xa6d84a, 0x8cc63f, 0xb4e05a, 0x7cb83a];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + r(), d = r.range(0.7, 1.2), y = h - 1.3 + (i % 3) * 0.45;
      blob(b, [lean + Math.cos(a) * d, y, Math.sin(a) * d], r.range(1.0, 1.45), r.pick(greens), i + 2);
    }
    blob(b, [lean, h + 0.4, 0], [1.5, 1.1, 1.5], 0xb4e05a, 40);
    b.cyl([0, 0.03, 0], 0.55, 0.6, 0.06, 0x3a3340, 0, { seg: 10 });
    return { w: 3.8, l: 3.8, h: h + 1.5 };
  },
};

export function makeTree(kind = 'street', rng) {
  const fn = TREES[kind];
  if (!fn) throw new Error('makeTree: unknown kind ' + kind);
  const r = asRng(rng), b = new Builder();
  const dims = fn(b, r);
  const g = new THREE.Group();
  const geo = b.build(false);
  const m = mk(geo, MAT.vcDouble); m.receiveShadow = false;
  g.add(m);
  g.userData.dims = dims; g.userData.kind = kind;
  return g;
}

// ---------------------------------------------------------------- furniture
const F = {};
// each entry returns {b: Builder (MAT.vc), glow?: Builder, neon?: Builder, screen?: Builder, dims, extra?}
F.bed = () => {
  const b = new Builder();
  b.box([0, 0.2, 0], [1.5, 0.22, 2.05], DWOOD, 0);
  for (const x of [-0.72, 0.72]) for (const z of [-0.98, 0.98]) b.cyl([x, 0.05, z], 0.05, 0.04, 0.1, DWOOD, 0, { seg: 6 });
  pill(b, [0, 0.45, 0.05], [1.44, 0.26, 1.9], CREAM, 4);
  pill(b, [0, 0.61, 0.35], [1.46, 0.1, 1.3], PURPLE, 4);
  b.box([0, 0.55, -1.03], [1.6, 0.95, 0.09], PLUM, 0);
  b.sph([-0.35, 0.8, -0.1], [0.3, 0.07, 0.2], 0xffe9c8, 0, { w: 10 });
  b.sph([0.35, 0.8, -0.1], [0.3, 0.07, 0.2], 0xffe9c8, 0, { w: 10 });
  b.sph([0, 0.69, 0.75], [0.62, 0.05, 0.3], ORANGE, 0, { w: 10 });
  return { b, dims: { w: 1.6, l: 2.1, h: 1.05 } };
};
F.sofa = () => {
  const b = new Builder();
  pill(b, [0, 0.22, 0], [2.0, 0.26, 0.9], DEEP, 4);
  pill(b, [0, 0.55, -0.35], [2.0, 0.6, 0.22], PURPLE, 3);
  for (const x of [-1, 1]) pill(b, [x * 0.92, 0.42, 0.02], [0.2, 0.5, 0.88], PURPLE, 3);
  pill(b, [-0.46, 0.43, 0.1], [0.88, 0.18, 0.62], 0x7d4cb8, 3.5);
  pill(b, [0.46, 0.43, 0.1], [0.88, 0.18, 0.62], 0x7d4cb8, 3.5);
  b.sph([-0.7, 0.62, -0.05], [0.2, 0.18, 0.1], ORANGE, 0, { w: 8 });
  b.sph([0.72, 0.6, -0.04], [0.19, 0.17, 0.1], LIME, 0, { w: 8 });
  for (const x of [-0.9, 0.9]) for (const z of [-0.32, 0.32]) b.cyl([x, 0.05, z], 0.04, 0.03, 0.1, DWOOD, 0, { seg: 6 });
  return { b, dims: { w: 2.1, l: 0.95, h: 0.9 } };
};
F.table = () => {
  const b = new Builder();
  b.cyl([0, 0.73, 0], 0.5, 0.5, 0.05, WOOD, 0, { seg: 20, s: [1.45, 1, 1] });
  b.cyl([0, 0.7, 0], 0.5, 0.5, 0.03, DWOOD, 0, { seg: 20, s: [1.3, 1, 0.9] });
  for (const x of [-0.5, 0.5]) for (const z of [-0.2, 0.2]) b.cyl([x, 0.35, z], 0.035, 0.05, 0.7, DWOOD, 0, { seg: 6 });
  b.cyl([0, 0.8, 0], 0.07, 0.09, 0.1, LAV, 0, { seg: 8 });
  b.sph([0, 0.92, 0], 0.07, ORANGE, 0, { w: 6, h: 5 });
  return { b, dims: { w: 1.5, l: 0.95, h: 0.95 } };
};
F.chair = () => {
  const b = new Builder();
  pill(b, [0, 0.45, 0], [0.46, 0.08, 0.46], PURPLE, 3);
  for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) b.cyl([x, 0.21, z], 0.025, 0.02, 0.42, DWOOD, 0, { seg: 6 });
  for (const x of [-0.19, 0.19]) b.cyl([x, 0.7, -0.21], 0.02, 0.02, 0.5, DWOOD, 0, { seg: 6 });
  pill(b, [0, 0.74, -0.22], [0.44, 0.24, 0.05], PURPLE, 3);
  return { b, dims: { w: 0.5, l: 0.5, h: 0.95 } };
};
F.counter = () => {
  const b = new Builder();
  pill(b, [0, 0.45, 0], [2.0, 0.9, 0.62], PLUM, 8, { seg: 16 });
  b.box([0, 0.95, 0.02], [2.1, 0.07, 0.74], 0xe9dcc0, 0);
  b.box([0, 0.45, 0.31], [1.9, 0.6, 0.02], ORANGE, 0, { ao: 0 });
  b.box([0.5, 1.0, 0.0], [0.3, 0.04, 0.24], DARK, 0);
  b.cyl([-0.6, 1.07, 0], 0.07, 0.08, 0.14, LIME, 0, { seg: 8 });
  b.sph([0.6, 1.08, 0.1], [0.1, 0.07, 0.1], AMBER, 0, { w: 8 });
  return { b, dims: { w: 2.1, l: 0.75, h: 1.1 } };
};
F.shelf = () => {
  const b = new Builder();
  for (const x of [-0.58, 0.58]) b.box([x, 0.9, 0], [0.04, 1.8, 0.34], WOOD, 0);
  for (let i = 0; i < 5; i++) b.box([0, 0.06 + i * 0.43, 0], [1.2, 0.04, 0.34], WOOD, 0);
  b.box([0, 0.9, -0.16], [1.18, 1.76, 0.02], DWOOD, 0);
  const cs = [PURPLE, ORANGE, LIME, CREAM, LAV];
  for (let i = 0; i < 4; i++) {
    const y = 0.08 + i * 0.43;
    b.cyl([-0.3, y + 0.14, 0], 0.07, 0.08, 0.26, cs[i % 5], 0, { seg: 8 });
    b.sph([0.1, y + 0.1, 0.02], 0.1, cs[(i + 2) % 5], 0, { w: 8 });
    b.box([0.4, y + 0.13, 0], [0.18, 0.22, 0.14], cs[(i + 3) % 5], 0);
  }
  return { b, dims: { w: 1.25, l: 0.36, h: 1.85 } };
};
// gym: a flat bench with a rack at the head end (local -z); the barbell is a separate piece so it can be lifted
F.benchpress = () => {
  const b = new Builder(), PAD = 0x2a2a3a, FR = 0x3a3a48;
  b.box([0, 0.43, -0.17], [0.3, 0.1, 1.26], PAD, 0);
  b.box([0, 0.35, -0.17], [0.08, 0.06, 1.12], FR, 0);
  for (const z of [0.36, -0.68]) { b.box([0, 0.19, z], [0.06, 0.32, 0.06], FR, 0); b.box([0, 0.025, z], [0.46, 0.05, 0.08], FR, 0); }
  for (const x of [-0.55, 0.55]) {
    b.box([x, 0.55, -0.79], [0.06, 1.1, 0.06], STEEL, 0);
    b.box([x, 0.02, -0.79], [0.08, 0.04, 0.5], FR, 0);
    b.box([x, 0.985, -0.74], [0.06, 0.03, 0.08], FR, 0);
    b.box([x, 1.02, -0.695], [0.06, 0.08, 0.015], FR, 0);
  }
  b.box([0, 0.025, -0.79], [1.16, 0.05, 0.07], FR, 0);
  return { b, dims: { w: 1.2, l: 1.4, h: 1.1 } };
};
/** Origin at the middle of the bar, bar along x. */
F.barbell = () => {
  const b = new Builder(), R = [0, 0, Math.PI / 2];
  b.cyl([0, 0, 0], 0.014, 0.014, 1.9, STEEL, 0, { r: R, seg: 8 });
  for (const s of [-1, 1]) {
    b.cyl([s * 0.79, 0, 0], 0.026, 0.026, 0.32, STEEL, 0, { r: R, seg: 8 });
    b.cyl([s * 0.67, 0, 0], 0.22, 0.22, 0.05, 0x24242e, 0, { r: R, seg: 18 });
    b.cyl([s * 0.72, 0, 0], 0.16, 0.16, 0.04, ORANGE, 0, { r: R, seg: 16 });
    b.cyl([s * 0.76, 0, 0], 0.04, 0.04, 0.03, PURPLE, 0, { r: R, seg: 10 });
  }
  return { b, dims: { w: 1.9, l: 0.44, h: 0.44 } };
};
/** Two-tier dumbbell rack, back against local -z. */
F.dumbbellrack = () => {
  const b = new Builder(), FR = 0x3a3a48, RX = [Math.PI / 2, 0, 0];
  for (const x of [-0.86, 0.86]) { b.box([x, 0.33, 0], [0.06, 0.66, 0.42], FR, 0); }
  b.box([0, 0.32, 0.05], [1.7, 0.04, 0.3], FR, 0);
  b.box([0, 0.62, -0.08], [1.7, 0.04, 0.26], FR, 0);
  for (let t = 0; t < 2; t++) {
    const y = t ? 0.64 : 0.34, z = t ? -0.08 : 0.05;
    for (let i = 0; i < 5; i++) {
      const r = 0.045 + i * 0.008 + (1 - t) * 0.012, x = -0.68 + i * 0.34, c = i % 2 ? ORANGE : PURPLE;
      b.cyl([x, y + r, z], 0.014, 0.014, 0.26, STEEL, 0, { r: RX, seg: 6 });
      for (const s of [-1, 1]) b.cyl([x, y + r, z + s * 0.1], r, r, 0.06, c, 0, { r: RX, seg: 12 });
    }
  }
  return { b, dims: { w: 1.78, l: 0.42, h: 0.8 } };
};
F.bookshelf = () => {
  const b = new Builder(), cs = [PURPLE, ORANGE, LIME, CREAM, LAV, 0x2f7a8a, 0xd8a030, PLUM];
  for (const x of [-0.5, 0.5]) b.box([x, 1.0, 0], [0.04, 2.0, 0.34], DWOOD, 0);
  for (let i = 0; i < 6; i++) b.box([0, 0.03 + i * 0.39, 0], [1.0, 0.04, 0.34], DWOOD, 0);
  b.box([0, 1.0, -0.16], [1.0, 2.0, 0.02], 0x3e281c, 0);
  let n = 0;
  for (let i = 0; i < 5; i++) {
    let x = -0.45; const y = 0.05 + i * 0.39;
    while (x < 0.42) {
      const w = 0.04 + ((n * 37) % 5) * 0.012, h = 0.24 + ((n * 53) % 7) * 0.016;
      if ((n % 11) === 7) { x += 0.12; n++; continue; }
      b.box([x + w / 2, y + h / 2, 0.0], [w, h, 0.24], cs[n % cs.length], 0, { r: [0, 0, (n % 13 === 0) ? 0.18 : 0] });
      x += w + 0.004; n++;
    }
  }
  return { b, dims: { w: 1.05, l: 0.36, h: 2.05 } };
};
F.barstool = () => {
  const b = new Builder();
  b.cyl([0, 0.72, 0], 0.17, 0.16, 0.07, ORANGE, 0, { seg: 14 });
  b.sph([0, 0.76, 0], [0.16, 0.03, 0.16], 0xffa24a, 0, { w: 12, h: 4, ao: 0.05 });
  b.cyl([0, 0.38, 0], 0.025, 0.025, 0.7, STEEL, 0, { seg: 8, ao: 0 });
  b.torus([0, 0.28, 0], 0.15, 0.01, STEEL, 0, { r: [Math.PI / 2, 0, 0], ts: 14, ao: 0 });
  b.cyl([0, 0.015, 0], 0.2, 0.22, 0.03, DARK, 0, { seg: 14 });
  return { b, dims: { w: 0.4, l: 0.4, h: 0.8 } };
};
F.piano = () => {
  const b = new Builder();
  pill(b, [0, 0.58, -0.05], [1.5, 1.0, 0.5], 0x211432, 6);
  b.box([0, 0.77, 0.27], [1.46, 0.06, 0.34], 0x2c1b44, 0);
  b.box([0, 0.81, 0.3], [1.36, 0.03, 0.26], 0xf6efdd, 0, { ao: 0 });
  for (let i = 0; i < 13; i++) b.box([-0.54 + i * 0.09, 0.835, 0.25], [0.03, 0.02, 0.15], DARK, 0, { ao: 0 });
  b.box([0, 1.05, 0.0], [1.34, 0.28, 0.02], 0x3a2658, 0, { ao: 0 });
  for (const x of [-0.7, 0.7]) b.box([x, 0.4, 0.2], [0.07, 0.8, 0.5], 0x211432, 0);
  for (const x of [-0.7, 0.7]) b.cyl([x, 0.06, 0.2], 0.04, 0.04, 0.12, 0x8a7a40, 0, { seg: 6 });
  b.cyl([0, 0.42, 0.45], 0.025, 0.025, 0.2, 0xc8a040, 0, { seg: 6, r: [0, 0, Math.PI / 2], s: 1, ao: 0 });
  // bench
  pill(b, [0, 0.47, 0.8], [0.7, 0.1, 0.34], PLUM, 4);
  for (const x of [-0.28, 0.28]) b.cyl([x, 0.22, 0.8], 0.025, 0.025, 0.44, DWOOD, 0, { seg: 6 });
  return { b, dims: { w: 1.6, l: 1.1, h: 1.3 } };
};
F.dj_booth = () => {
  const b = new Builder(), neon = new Builder();
  pill(b, [0, 0.5, 0], [2.4, 1.0, 0.8], 0x1f1230, 8, { seg: 16 });
  b.box([0, 1.03, 0.02], [2.5, 0.07, 0.9], 0x2e1a4a, 0);
  neon.box([0, 0.52, 0.405], [2.2, 0.06, 0.02], 0, 0, { ao: 0 });
  neon.box([0, 0.9, 0.405], [2.2, 0.03, 0.02], 0, 0, { ao: 0 });
  for (const x of [-0.7, 0.7]) {
    b.cyl([x, 1.08, 0.05], 0.22, 0.22, 0.04, 0x15101e, 0, { seg: 20 });
    b.cyl([x, 1.1, 0.05], 0.18, 0.18, 0.01, 0x3a2658, 0, { seg: 20, ao: 0 });
    b.cyl([x, 1.115, 0.05], 0.05, 0.05, 0.012, ORANGE, 0, { seg: 12, ao: 0 });
    b.cyl([x + 0.24, 1.09, 0.15], 0.012, 0.012, 0.18, STEEL, 0, { r: [0.9, 0, 0], seg: 5, ao: 0 });
  }
  b.box([0, 1.1, 0.05], [0.46, 0.08, 0.5], 0x2a2a3a, 0);
  for (let i = 0; i < 4; i++) b.box([-0.15 + i * 0.1, 1.15, 0.14], [0.02, 0.02, 0.1], STEEL, 0, { ao: 0 });
  for (const x of [-0.06, 0.06]) b.cyl([x, 1.15, -0.05], 0.03, 0.03, 0.02, ORANGE, 0, { seg: 8, ao: 0 });
  // headphones on the desk
  b.torus([0.95, 1.16, -0.2], 0.1, 0.015, DARK, 0, { arc: Math.PI, rs: 4, ts: 10 });
  for (const x of [0.85, 1.05]) b.cyl([x, 1.1, -0.2], 0.05, 0.05, 0.04, LIME, 0, { seg: 8, r: [0, 0, Math.PI / 2] });
  return { b, neon, dims: { w: 2.5, l: 0.9, h: 1.3 } };
};
F.card_table = () => {
  const b = new Builder();
  b.cyl([0, 0.76, 0], 0.62, 0.62, 0.05, 0x1f6a4a, 0, { seg: 24 });
  b.torus([0, 0.78, 0], 0.62, 0.05, DWOOD, 0, { r: [Math.PI / 2, 0, 0], rs: 5, ts: 24 });
  b.cyl([0, 0.38, 0], 0.07, 0.1, 0.72, DWOOD, 0, { seg: 8 });
  b.cyl([0, 0.02, 0], 0.32, 0.34, 0.04, DWOOD, 0, { seg: 12 });
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5; b.box([Math.cos(a) * 0.3, 0.8, Math.sin(a) * 0.3], [0.06, 0.004, 0.09], CREAM, 0, { r: [0, a, 0], ao: 0 }); }
  const chips = [ORANGE, PURPLE, LIME, 0xf6efdd];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3 + i; k++) b.cyl([Math.cos(i * 1.6) * 0.15 - 0.05 + i * 0.03, 0.8 + k * 0.012, Math.sin(i * 1.6) * 0.15], 0.022, 0.022, 0.011, chips[i], 0, { seg: 8, ao: 0 });
  b.cyl([0.28, 0.8, -0.2], 0.04, 0.04, 0.08, DEEP, 0, { seg: 8 });
  return { b, dims: { w: 1.3, l: 1.3, h: 0.85 } };
};
F.perch = () => {
  const b = new Builder();
  b.cyl([0, 0.02, 0], 0.22, 0.25, 0.04, DWOOD, 0, { seg: 14 });
  b.cyl([0, 0.5, 0], 0.025, 0.035, 0.96, WOOD, 0, { seg: 7 });
  b.cyl([0, 0.98, 0], 0.018, 0.018, 0.5, 0xb08050, 0, { seg: 6, r: [0, 0, Math.PI / 2] });
  b.cyl([0, 0.98, 0], 0.032, 0.032, 0.06, ORANGE, 0, { seg: 6, r: [0, 0, Math.PI / 2], p: [-0.22, 0.98, 0] });
  b.cyl([0.2, 0.7, 0], 0.012, 0.012, 0.4, 0xb08050, 0, { seg: 5, r: [0, 0, 0.9], p: [0.14, 0.7, 0] });
  b.cyl([-0.12, 0.62, 0.04], 0.06, 0.045, 0.06, LIME, 0, { seg: 8 });
  b.cyl([0.12, 0.62, -0.04], 0.06, 0.045, 0.06, PURPLE, 0, { seg: 8 });
  b.torus([0, 1.02, 0], 0.022, 0.006, STEEL, 0, { r: [Math.PI / 2, 0, 0], ts: 8, ao: 0 });
  return { b, dims: { w: 0.5, l: 0.5, h: 1.1 }, extra: { perch: { x: 0, y: 1.0, z: 0 } } };
};
// ---- park scene props (Sharon Meadow drum circle); origin = ground under the prop, +Z = the front
F.log_seat = () => {
  const b = new Builder();
  b.cyl([0, 0.17, 0], 0.22, 0.24, 0.34, 0x8a5a36, 0, { seg: 10 });
  b.cyl([0, 0.341, 0], 0.2, 0.2, 0.01, 0xd8b078, 0, { seg: 10, ao: 0 });
  b.torus([0, 0.343, 0], 0.11, 0.006, 0x8a5a36, 0, { r: [Math.PI / 2, 0, 0], ts: 10, ao: 0 });
  return { b, dims: { w: 0.5, l: 0.5, h: 0.35 } };
};
F.bongos = () => {
  const b = new Builder();
  for (const [sx, r] of [[-0.075, 0.062], [0.075, 0.072]]) {
    b.cyl([sx, 0.11, 0], r, r * 0.78, 0.22, 0xc9803a, 0, { seg: 12 });
    b.cyl([sx, 0.222, 0], r * 1.02, r * 1.02, 0.012, 0xf1e3c8, 0, { seg: 12, ao: 0 });
    b.torus([sx, 0.214, 0], r, 0.008, STEEL, 0, { r: [Math.PI / 2, 0, 0], ts: 12, ao: 0 });
  }
  b.box([0, 0.13, 0], [0.09, 0.03, 0.035], DWOOD, 0);
  return { b, dims: { w: 0.3, l: 0.16, h: 0.24 } };
};
F.djembe = () => {
  const b = new Builder();
  b.cyl([0, 0.4, 0], 0.17, 0.08, 0.3, 0xa0643a, 0, { seg: 12 });
  b.cyl([0, 0.17, 0], 0.08, 0.12, 0.34, 0x8a5230, 0, { seg: 12 });
  b.cyl([0, 0.555, 0], 0.17, 0.17, 0.012, 0xf1e3c8, 0, { seg: 14, ao: 0 });
  b.torus([0, 0.545, 0], 0.17, 0.01, 0x3a2a1c, 0, { r: [Math.PI / 2, 0, 0], ts: 14, ao: 0 });
  b.cyl([0, 0.3, 0], 0.115, 0.115, 0.03, 0x3a2a1c, 0, { seg: 12, ao: 0 });
  return { b, dims: { w: 0.36, l: 0.36, h: 0.56 } };
};
F.blanket = () => {
  const b = new Builder(), cs = [0xd8507a, 0xf08a2c, 0xffd05a, 0x6fc3a0, 0x5a8ad8, 0x8a5ac8];
  b.box([0, 0.012, 0], [1.2, 0.024, 2.1], 0xf1e3c8, 0, { ao: 0 });
  for (let i = 0; i < 6; i++) b.box([-0.5 + i * 0.2, 0.026, 0], [0.16, 0.006, 2.0], cs[i], 0, { ao: 0 });
  for (let i = 0; i < 4; i++) b.box([0, 0.03, -0.75 + i * 0.5], [1.1, 0.006, 0.07], cs[(i + 2) % 6], 0, { ao: 0 });
  return { b, dims: { w: 1.2, l: 2.1, h: 0.03 } };
};
F.round_rug = () => {
  const b = new Builder(), cs = [0x8a5ac8, 0xd8507a, 0xf08a2c, 0xffd05a, 0x6fc3a0, 0x5a8ad8];
  for (let i = 0; i < 6; i++) b.cyl([0, 0.008 + i * 0.003, 0], 1.7 - i * 0.26, 1.7 - i * 0.26, 0.01, cs[i], 0, { seg: 24, ao: 0 });
  return { b, dims: { w: 3.4, l: 3.4, h: 0.03 } };
};
F.cooler = () => {
  const b = new Builder();
  b.box([0, 0.15, 0], [0.62, 0.3, 0.38], 0x2f7fa6, 0);
  b.box([0, 0.32, 0], [0.64, 0.05, 0.4], 0xf1ece0, 0);
  b.box([0, 0.355, 0], [0.18, 0.025, 0.05], 0x8a8a94, 0, { ao: 0 });
  return { b, dims: { w: 0.64, l: 0.4, h: 0.36 } };
};
F.bake_sign = () => {
  const b = new Builder();
  b.cyl([0, 0.4, 0], 0.012, 0.012, 0.8, WOOD, 0, { seg: 5, ao: 0 });
  b.box([0, 0.72, 0], [0.5, 0.3, 0.012], 0xe9d6a6, 0, { ao: 0 });
  return { b, dims: { w: 0.5, l: 0.05, h: 0.9 }, label: { text: ["Goldie's", 'Baked Goods'], pos: [0, 0.72, 0.008], size: [0.46, 0.27] } };
};
F.dog_crate = () => {
  const b = new Builder(), w = 0.9, d = 0.6, h = 0.65;
  b.box([0, 0.03, 0], [w, 0.06, d], 0x2a2433, 0);
  b.box([0, h + 0.02, 0], [w, 0.03, d], 0x3a3345, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl([sx * (w / 2 - 0.01), h / 2 + 0.03, sz * (d / 2 - 0.01)], 0.012, 0.012, h, STEEL, 0, { seg: 5 });
  for (let i = 0; i <= 9; i++) { b.cyl([-w / 2 + 0.01 + i * ((w - 0.02) / 9), h / 2 + 0.03, d / 2 - 0.01], 0.006, 0.006, h, STEEL, 0, { seg: 4, ao: 0 }); b.cyl([-w / 2 + 0.01 + i * ((w - 0.02) / 9), h / 2 + 0.03, -d / 2 + 0.01], 0.006, 0.006, h, STEEL, 0, { seg: 4, ao: 0 }); }
  for (let i = 0; i <= 5; i++) for (const sx of [-1, 1]) b.cyl([sx * (w / 2 - 0.01), h / 2 + 0.03, -d / 2 + 0.01 + i * ((d - 0.02) / 5)], 0.006, 0.006, h, STEEL, 0, { seg: 4, ao: 0 });
  for (const y of [0.2, 0.42]) b.box([0, y, d / 2 - 0.01], [w, 0.012, 0.012], STEEL, 0, { ao: 0 });
  b.box([0.2, 0.45, d / 2 - 0.005], [0.12, 0.1, 0.02], ORANGE, 0, { ao: 0 });
  pill(b, [-0.05, 0.1, -0.02], [0.7, 0.07, 0.45], PURPLE, 3);
  b.sph([0.2, 0.15, 0.0], [0.1, 0.07, 0.1], 0xd8a060, 0, { w: 8 });
  return { b, dims: { w: 0.9, l: 0.62, h: 0.7 } };
};
F.rug = () => {
  const b = new Builder(), cs = [PLUM, ORANGE, CREAM, PURPLE, AMBER];
  for (let i = 0; i < 5; i++) b.cyl([0, 0.008 + i * 0.003, 0], 1, 1, 0.01, cs[i], 0, { seg: 28, s: [1.0 - i * 0.17, 1, 0.7 - i * 0.12], ao: 0 });
  return { b, dims: { w: 2.0, l: 1.4, h: 0.03 } };
};
F.lamp = () => {
  const b = new Builder(), glow = new Builder();
  b.cyl([0, 0.02, 0], 0.17, 0.19, 0.04, DARK, 0, { seg: 14 });
  b.cyl([0, 0.8, 0], 0.014, 0.018, 1.5, WOOD, 0, { seg: 6 });
  b.sph([0, 1.2, 0], 0.035, AMBER, 0, { w: 6, h: 4 });
  b.cyl([0, 1.52, 0], 0.13, 0.22, 0.3, ORANGE, 0, { seg: 14, open: true, ao: 0 });
  glow.sph([0, 1.48, 0], [0.13, 0.15, 0.13], 0xfff0c8, 0, { w: 10, h: 6, ao: 0 });
  return { b, glow, dims: { w: 0.45, l: 0.45, h: 1.7 } };
};
F.fridge = () => {
  const b = new Builder();
  pill(b, [0, 0.85, 0], [0.7, 1.7, 0.7], 0xe7e0c8, 7, { seg: 16 });
  b.box([0, 1.25, 0.355], [0.66, 0.012, 0.01], 0x8a8470, 0, { ao: 0 });
  for (const y of [1.0, 1.5]) b.cyl([0.27, y, 0.4], 0.014, 0.014, 0.3, LIME, 0, { seg: 6 });
  b.box([0, 0.04, 0.0], [0.66, 0.06, 0.6], DARK, 0);
  b.cyl([-0.2, 1.62, 0.37], 0.03, 0.03, 0.012, ORANGE, 0, { r: [Math.PI / 2, 0, 0], seg: 8, ao: 0 });
  return { b, dims: { w: 0.72, l: 0.72, h: 1.7 } };
};
F.plant = () => {
  const b = new Builder(), r = mkRng(7);
  b.cyl([0, 0.17, 0], 0.17, 0.12, 0.34, ORANGE, 0, { seg: 12 });
  b.torus([0, 0.34, 0], 0.17, 0.015, 0xd0701c, 0, { r: [Math.PI / 2, 0, 0], ts: 12, ao: 0 });
  b.cyl([0, 0.33, 0], 0.15, 0.15, 0.02, 0x4a3326, 0, { seg: 10, ao: 0 });
  const cs = [0x4f9a36, 0x7cc03e, 0xa6d84a, 0x5ba83a];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU, up = 0.3 + (i % 3) * 0.2;
    b.add(strip(0.7 + (i % 3) * 0.15, 0.3, 0.9, 0.5, 0x3f7a2c, cs[i % 4], 4), { p: [0, 0.34, 0], r: [-0.9 + up * 0.6, a, 0], order: 'YXZ', ao: 0.1 });
  }
  return { b, dims: { w: 0.8, l: 0.8, h: 1.1 }, dbl: true };
};
F.tv = () => {
  const b = new Builder(), screen = new Builder();
  b.box([0, 0.2, 0], [1.1, 0.4, 0.4], DWOOD, 0);
  b.box([0, 0.05, 0], [1.0, 0.1, 0.3], 0x3e281c, 0);
  b.cyl([0, 0.44, 0], 0.03, 0.03, 0.06, DARK, 0, { seg: 6 });
  b.cyl([0, 0.46, 0], 0.2, 0.22, 0.02, DARK, 0, { seg: 10 });
  b.box([0, 0.78, 0], [1.0, 0.6, 0.05], DARK, 0);
  screen.box([0, 0.78, 0.028], [0.94, 0.54, 0.004], 0, 0, { ao: 0 });
  return { b, screen, dims: { w: 1.1, l: 0.4, h: 1.1 } };
};
let posterN = 0;
F.poster = () => {
  const b = new Builder();
  b.box([0, 0.45, 0], [0.62, 0.92, 0.015], DWOOD, 0);
  return { b, dims: { w: 0.62, l: 0.02, h: 0.92 }, poster: true };
};
const posterTex = i => cached('poster' + i, () => canvasTex(128, 192, (x, w, h) => {
  const gr = x.createLinearGradient(0, 0, 0, h);
  if (i === 0) { gr.addColorStop(0, '#2e1a6a'); gr.addColorStop(0.55, '#d8507a'); gr.addColorStop(1, '#ff9a3c'); } else if (i === 1) { gr.addColorStop(0, '#f1e3c8'); gr.addColorStop(1, '#e9cf9c'); } else { gr.addColorStop(0, '#7fb6d8'); gr.addColorStop(1, '#d8e8c0'); }
  x.fillStyle = gr; x.fillRect(0, 0, w, h);
  if (i === 0) {
    x.fillStyle = '#ffd9a0'; x.beginPath(); x.arc(w * 0.62, h * 0.52, 20, 0, TAU); x.fill();
    x.fillStyle = '#4a2870'; x.beginPath(); x.moveTo(0, h * 0.7); x.quadraticCurveTo(w * 0.35, h * 0.55, w * 0.7, h * 0.72); x.lineTo(w, h * 0.66); x.lineTo(w, h); x.lineTo(0, h); x.fill();
    x.fillStyle = '#1e1230'; x.fillRect(w * 0.18, h * 0.58, 5, h * 0.3); x.beginPath(); x.ellipse(w * 0.2, h * 0.58, 14, 28, 0, 0, TAU); x.fill();
  } else if (i === 1) {
    const cs = ['#6a3aa0', '#f08a2c', '#9bd04a', '#2e1a4a'];
    for (let k = 0; k < 7; k++) { x.fillStyle = cs[k % 4]; x.beginPath(); x.arc(24 + (k * 37) % 90, 30 + (k * 53) % 120, 14 + (k * 7) % 14, 0, TAU); x.fill(); }
  } else {
    x.fillStyle = '#8cc63f'; for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(20 + k * 22, h * 0.6, 16, 34 + (k % 2) * 14, 0, 0, TAU); x.fill(); }
    x.fillStyle = '#6a3aa0'; x.fillRect(0, h * 0.82, w, h * 0.18);
  }
  x.fillStyle = 'rgba(255,255,255,.85)'; x.font = 'bold 13px sans-serif'; x.textAlign = 'center'; x.fillText('SF  3AM', w / 2, h - 10);
}));
const posterMats = [0, 1, 2].map(i => null);

export function makeFurniture(kind) {
  const fn = F[kind];
  if (!fn) throw new Error('makeFurniture: unknown kind ' + kind);
  const e = cached('furn_' + kind, () => {
    const o = fn(), out = { dims: o.dims, extra: o.extra, poster: o.poster, label: o.label };
    out.geo = o.b.build(false); out.dbl = !!o.dbl;
    if (o.glow) out.glow = o.glow.build(false);
    if (o.neon) out.neon = o.neon.build(false);
    if (o.screen) out.screen = o.screen.build(false);
    return out;
  });
  const g = new THREE.Group();
  g.add(mk(e.geo, e.dbl ? MAT.vcDouble : MAT.vc));
  if (e.glow) { const m = mk(e.glow, GLOW); m.castShadow = false; g.add(m); }
  if (e.neon) { const m = mk(e.neon, NEON); m.castShadow = false; g.add(m); }
  if (e.screen) { const m = mk(e.screen, GLOWBLUE); m.castShadow = false; g.add(m); }
  if (e.poster) {
    const i = posterN++ % 3;
    const mat = posterMats[i] || (posterMats[i] = new THREE.MeshStandardMaterial({ map: posterTex(i), roughness: 0.7 }));
    const p = new THREE.Mesh(cached('posterPlane', () => new THREE.PlaneGeometry(0.54, 0.84)), mat); p.position.set(0, 0.45, 0.009); g.add(p);
  }
  if (e.label) {
    const L = e.label, mat = cached('label_' + kind, () => new THREE.MeshStandardMaterial({ roughness: 0.8, map: canvasTex(256, 150, (x, w, h) => {
      x.fillStyle = '#e9d6a6'; x.fillRect(0, 0, w, h); x.fillStyle = '#3a2a1c'; x.textAlign = 'center'; x.textBaseline = 'middle';
      L.text.forEach((ln, i) => { x.font = `bold ${i ? 34 : 40}px sans-serif`; x.fillText(ln, w / 2, h * (0.32 + i * 0.38)); });
    }) }));
    const p = new THREE.Mesh(cached('labelPlane_' + kind, () => new THREE.PlaneGeometry(L.size[0], L.size[1])), mat); p.position.set(...L.pos); g.add(p);
  }
  g.userData.dims = { ...e.dims };
  if (e.extra) Object.assign(g.userData, JSON.parse(JSON.stringify(e.extra)));
  g.userData.kind = kind;
  return g;
}
