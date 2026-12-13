// Vehicles: cars, taxis, robotaxi, pickup, truck, bus, streetcar, bike, scooter, cart, racer, hotrod.
// Per vehicle: opaque paint mesh (vertex coloured, cached per colour), transparent glass, lamp meshes (per-instance
// emissive materials), and one merged mesh per axle (spun via userData.wheels, steered via userData.steerWheels).
import * as THREE from 'three';
import { Builder, mkRng, col, shade, mixCol, canvasTex, TAU } from './util.js';

const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.32 });
const GLASS = new THREE.MeshStandardMaterial({ color: 0x24323f, roughness: 0.08, metalness: 0.7, transparent: true, opacity: 0.58, depthWrite: false });
const WHEEL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25 });
const DEF = { sedan: 0x7b3fd0, hatch: 0xff8a2a, suv: 0x2f5f6b, van: 0xd8d2c4, taxi: 0xf2b705, robotaxi: 0xf3f5f8, pickup: 0x8a2a24, truck: 0xe6e0d2, bus: 0xf0eaf8, streetcar: 0xe9e0bb, bike: 0x2f9a58, scooter: 0xb9a3e3, cart: 0xf0e6d0, racer: 0x6b3fa0, hotrod: 0xff7a1c, skateboard: 0x6b3fa0 };
const DEF2 = { taxi: 0x1c1822, robotaxi: 0x7fd3ff, truck: 0xff8a2a, bus: 0x6b3fa0, streetcar: 0x2f6d4f, racer: 0xff8a2a, hotrod: 0x7b3fd0, cart: 0x2f7f86, scooter: 0x2c2c3a, van: 0x6b3fa0, sedan: 0xf5f0e6, hatch: 0x1c1822, suv: 0xd9d9de };
const TRIM = 0x1b1a20, CHROME = 0xd5d8e2, SEAT = 0x2a2630;

// ---------------------------------------------------------------- helpers
const rows = (b, R, seg, o = {}) => b.loft(R.map(r => ({ p: [0, (r[1] + r[2]) / 2, r[0]], r: [r[3], (r[2] - r[1]) / 2], c: r[4], n: r[5] })), seg, { axis: 'z', n: o.n || 2.6, ...o });

function axleGeo(r, w, track, o = {}) {
  const b = new Builder();
  for (const sd of [1, -1]) {
    const x = sd * track;
    b.cyl([x, 0, 0], r, r, w, o.tire || 0x1d1c22, 0, { seg: o.seg || 12, r: [0, 0, Math.PI / 2], ao: 0.05 });
    b.cyl([x + sd * w * 0.02, 0, 0], r * 0.62, r * 0.62, w * 1.0, o.rim || CHROME, 0, { seg: o.seg || 12, r: [0, 0, Math.PI / 2], ao: 0 });
    const out = x + sd * w * 0.51;
    b.box([out, 0, 0], [0.025, r * 1.1, r * 0.17], o.spoke || 0x6a6d78, 0, { ao: 0 });
    b.box([out, 0, 0], [0.025, r * 0.17, r * 1.1], o.spoke || 0x6a6d78, 0, { ao: 0 });
    b.cyl([out, 0, 0], r * 0.16, r * 0.16, 0.03, o.hub || 0x2c2c34, 0, { seg: 6, r: [0, 0, Math.PI / 2], ao: 0 });
  }
  if (o.axle) b.cyl([0, 0, 0], r * 0.1, r * 0.1, track * 2, 0x33333b, 0, { seg: 5, r: [0, 0, Math.PI / 2], ao: 0 });
  return b.build(false);
}

const wheelGeoCache = new Map();
function axle(r, w, track, o = {}) {
  const k = [r, w, track, o.tire, o.rim, o.seg, o.axle].join('|');
  let g = wheelGeoCache.get(k); if (!g) { g = axleGeo(r, w, track, o); wheelGeoCache.set(k, g); }
  return g;
}

const plateTex = {};
function plateMat(text) {
  if (!plateTex[text]) plateTex[text] = new THREE.MeshStandardMaterial({
    roughness: 0.5, map: canvasTex(128, 64, (c, w, h) => {
      c.fillStyle = '#f4f1e6'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3b2a6b'; c.lineWidth = 4; c.strokeRect(3, 3, w - 6, h - 6);
      c.fillStyle = '#3b2a6b'; c.font = 'bold 30px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 + 2);
    })
  });
  return plateTex[text];
}
const plateGeo = new THREE.PlaneGeometry(0.5, 0.25);

function lampMat(color, em) { return new THREE.MeshStandardMaterial({ color, emissive: em, emissiveIntensity: 0.12, roughness: 0.3, metalness: 0.2 }); }

// Assemble a vehicle group from build parts.
// P: {paint, glass, head, tail, accent} Builder-built geometries; axles:[{geo, z, y, steer, r}]
function assemble(kind, P, o) {
  const g = new THREE.Group(); g.name = kind;
  const u = g.userData;
  const add = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; g.add(m); return m; };
  u.paintMesh = add(P.paint, PAINT);
  if (P.glass) { const m = add(P.glass, GLASS, false); m.renderOrder = 2; u.glassMesh = m; }
  u.headlights = []; u.taillights = [];
  if (P.head) { const mt = lampMat(0xfff1cf, 0xffe9b0); add(P.head, mt, false); u.headlights.push(mt); }
  if (P.tail) { const mt = lampMat(0xff7a3a, 0xff5a20); add(P.tail, mt, false); u.taillights.push(mt); }
  if (P.accent) { const mt = lampMat(0x9fe0ff, 0x7fd3ff); mt.emissiveIntensity = 0.6; add(P.accent, mt, false); u.accentMat = mt; }
  u.wheels = []; u.steerWheels = [];
  for (const a of P.axles || []) {
    const spin = new THREE.Group(); const m = new THREE.Mesh(a.geo, WHEEL); m.castShadow = true; spin.add(m);
    if (a.steer) { const piv = new THREE.Group(); piv.position.set(0, a.y, a.z); piv.add(spin); g.add(piv); u.steerWheels.push(piv); } else { spin.position.set(0, a.y, a.z); g.add(spin); }
    u.wheels.push(spin);
  }
  u.wheelR = o.wheelR; u.kind = kind;
  u.setLights = on => {
    for (const m of u.headlights) { m.emissiveIntensity = on ? 3.2 : 0.12; }
    for (const m of u.taillights) { m.emissiveIntensity = on ? 2.2 : 0.12; }
    if (u.accentMat) u.accentMat.emissiveIntensity = on ? 2.2 : 0.6;
  };
  u.lightsOn = false;
  u.animate = (dt, speed = 0) => {
    const d = speed * dt / (o.wheelR || 0.35);
    for (let i = 0; i < u.wheels.length; i++) u.wheels[i].rotation.x += d;
    if (u.lidar) u.lidar.rotation.y += dt * 5;
    if (u.onAnimate) u.onAnimate(dt, speed);
  };
  if (o.plate) {
    const pm = new THREE.Mesh(plateGeo, plateMat(o.plate)); pm.position.set(0, o.plateY || 0.6, o.plateZ || -2.31); pm.rotation.y = Math.PI; g.add(pm);
    const pf = new THREE.Mesh(plateGeo, plateMat(o.plate)); pf.position.set(0, (o.plateY || 0.6) - 0.1, -(o.plateZ || -2.31) + 0.0); g.add(pf);
  }
  return g;
}

function box(b, x, y, z, sx, sy, sz, c, o = {}) { return b.box([x, y, z], [sx, sy, sz], c, 0, o); }

// lamp builders (positions are symmetrical: pass [x,y,z] for x>0)
function lampPair(b, p, r, sy = 1, sz = 0.6) { for (const sd of [1, -1]) b.sph([p[0] * sd, p[1], p[2]], [r, r * sy, r * sz], 0xffffff, 0, { w: 6, h: 4, ao: 0 }); }

// seats: back + cushion in dark
function seatBlock(b, x, y, z, w = 0.46) { box(b, x, y + 0.07, z, w, 0.14, 0.5, SEAT, { ao: 0.05 }); box(b, x, y + 0.42, z - 0.22, w, 0.62, 0.12, SEAT, { ao: 0.05 }); }

// ---------------------------------------------------------------- cars
const CARS = {
  sedan: {
    L: 4.6, W: 1.85, H: 1.5, wr: 0.33, ww: 0.24, axF: 1.45, axR: -1.3, track: 0.8,
    low: [[-2.3, .5, .85, .66], [-2.2, .36, .98, .82], [-1.9, .3, 1.02, .9], [-0.6, .28, .98, .92], [0.9, .28, .93, .92], [1.7, .3, .84, .9], [2.15, .34, .72, .84], [2.3, .42, .62, .7]],
    cab: [[-1.3, .98, 1.0, .55], [-1.12, .98, 1.34, .76], [-0.75, .98, 1.49, .8], [0.4, .98, 1.5, .8], [0.85, .96, 1.3, .78], [1.05, .95, 1.03, .72]],
    roof: [[-0.95, 1.43, 1.48, .55], [-0.7, 1.44, 1.52, .78], [0.35, 1.45, 1.53, .78], [0.62, 1.42, 1.49, .64]],
    head: [0.62, 0.78, 2.22], tail: [0.66, 0.9, -2.2], pillars: [0.7, -0.22, -1.0], seatY: 0.5, seats: [[0.42, 0.1], [-0.42, 0.1], [0.42, -0.85], [-0.42, -0.85]], bumper: [2.3, -2.28],
  },
  hatch: {
    L: 3.9, W: 1.8, H: 1.6, wr: 0.31, ww: 0.22, axF: 1.2, axR: -1.15, track: 0.78,
    low: [[-1.95, .5, .9, .7], [-1.85, .36, 1.05, .82], [-1.5, .3, 1.08, .9], [-0.5, .28, 1.0, .9], [0.7, .28, .93, .9], [1.4, .3, .84, .88], [1.8, .34, .72, .82], [1.95, .42, .62, .7]],
    cab: [[-1.75, .98, 1.2, .68], [-1.6, .98, 1.55, .78], [-1.0, .98, 1.62, .8], [0.3, .98, 1.62, .8], [0.75, .96, 1.32, .78], [0.95, .95, 1.03, .7]],
    roof: [[-1.5, 1.52, 1.57, .68], [-1.0, 1.55, 1.65, .78], [0.3, 1.55, 1.65, .78], [0.55, 1.52, 1.6, .66]],
    head: [0.6, 0.78, 1.88], tail: [0.62, 0.95, -1.88], pillars: [0.6, -0.25, -1.6], seatY: 0.5, seats: [[0.42, 0.0], [-0.42, 0.0], [0.42, -0.8], [-0.42, -0.8]], bumper: [1.97, -1.97],
  },
  suv: {
    L: 4.8, W: 1.95, H: 1.85, wr: 0.39, ww: 0.28, axF: 1.5, axR: -1.4, track: 0.86,
    low: [[-2.4, .6, 1.15, .8], [-2.3, .46, 1.24, .92], [-2.0, .42, 1.28, .97], [0.9, .42, 1.22, .97], [1.8, .44, 1.06, .94], [2.25, .48, .88, .88], [2.4, .55, .78, .74]],
    cab: [[-2.1, 1.22, 1.5, .82], [-1.95, 1.22, 1.78, .9], [-1.6, 1.22, 1.86, .92], [0.5, 1.22, 1.86, .92], [1.0, 1.12, 1.52, .9], [1.2, 1.06, 1.22, .8]],
    roof: [[-2.0, 1.8, 1.86, .82], [-1.6, 1.82, 1.9, .92], [0.5, 1.82, 1.9, .92], [0.85, 1.76, 1.84, .82]],
    head: [0.7, 0.9, 2.36], tail: [0.76, 1.0, -2.38], pillars: [0.8, -0.35, -1.7], seatY: 0.62, seats: [[0.45, 0.15], [-0.45, 0.15], [0.45, -0.85], [-0.45, -0.85]], bumper: [2.42, -2.42],
  },
};

function buildCar(kind, base, P, P2, opts) {
  const C = CARS[base], b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder();
  const seg = 12, trim = TRIM;
  rows(b, C.low.map((r, i) => [r[0], r[1], r[2], r[3], i < 1 || i > C.low.length - 2 ? trim : (r[1] < 0.31 ? P : P)]), seg, { n: 3 });
  // sill / lower trim stripe
  rows(b, C.low.slice(1, -1).map(r => [r[0], r[1] - 0.02, r[1] + 0.13, r[3] + 0.012, trim]), seg, { n: 3 });
  const lerpRows = (R, z, k) => { for (let i = 0; i < R.length - 1; i++) if (z <= R[i + 1][0]) { const t = (z - R[i][0]) / (R[i + 1][0] - R[i][0]); return R[i][k] + (R[i + 1][k] - R[i][k]) * Math.max(0, Math.min(1, t)); } return R[R.length - 1][k]; };
  rows(b, C.roof.map(r => [r[0], r[1] - 0.04, r[2] + 0.02, r[3] + 0.03, P]), 10, { n: 3.2 });
  rows(gl, C.cab.map(r => [r[0], r[1], r[2], r[3]]), 10, { n: 4 });
  for (const sd of [1, -1]) for (const z of C.pillars) {
    const wz = lerpRows(C.cab, z, 3), top = lerpRows(C.cab, z, 2), y0 = lerpRows(C.cab, z, 1);
    box(b, sd * (wz * 0.985), (y0 + top - 0.05) / 2, z, 0.05, top - 0.05 - y0, 0.09, P, { ao: 0.05 });
  }  const [fz, rz] = C.bumper;
  box(b, 0, 0.42, fz - 0.04, C.W * 0.88, 0.17, 0.14, trim); box(b, 0, 0.42, rz + 0.04, C.W * 0.88, 0.17, 0.14, trim);
  box(b, 0, C.low[2][1] + 0.35 + 0.08, fz - 0.07, 0.8, 0.14, 0.05, 0x2a2a32, { ao: 0 }); // grille
  for (const sd of [1, -1]) { box(b, sd * (C.W * 0.5 + 0.0), C.low[3][2] + 0.1, 0.5, 0.2, 0.08, 0.1, P); }
  seatBlock(b, 0.42, C.seatY, C.seats[0][1] - 0.1); seatBlock(b, -0.42, C.seatY, C.seats[0][1] - 0.1); seatBlock(b, 0, C.seatY, C.seats[2][1] - 0.1, 0.9);
  box(b, 0, C.seatY + 0.45, C.seats[0][1] + 0.78, 1.2, 0.2, 0.3, SEAT); // dash
  b.torus([0.42, C.seatY + 0.55, C.seats[0][1] + 0.5], 0.17, 0.02, 0x1b1a20, 0, { rs: 4, ts: 10, r: [1.1, 0, 0], ao: 0 });
  if (kind === 'taxi') {
    box(b, 0, C.H + 0.12, 0.1, 0.62, 0.16, 0.26, 0xf4efe0, { ao: 0 });
    box(b, 0, C.H + 0.12, 0.1, 0.5, 0.08, 0.28, P2, { ao: 0 });
    for (const sd of [1, -1]) box(b, sd * (C.W * 0.5 + 0.015), 0.76, 0, 0.02, 0.1, C.L * 0.72, P2, { ao: 0 });
  }
  if (kind === 'sedan' || kind === 'hatch') for (const sd of [1, -1]) box(b, sd * (C.W * 0.5 + 0.015), 0.62, 0, 0.02, 0.07, C.L * 0.78, P2, { ao: 0 });
  if (kind === 'suv') for (const sd of [1, -1]) box(b, sd * 0.78, C.H + 0.03, -0.55, 0.04, 0.04, 2.2, P2, { ao: 0 });
  lampPair(hd, C.head, 0.15, 0.6, 0.35);
  for (const sd of [1, -1]) { box(tl, sd * C.tail[0], C.tail[1], C.tail[2], 0.3, 0.1, 0.05, 0xffffff, { ao: 0 }); }
  const axg = axle(C.wr, C.ww, C.track, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: axg, z: C.axF, y: C.wr, steer: true }, { geo: axg, z: C.axR, y: C.wr }], C };
}

// robotaxi: smooth pod with glass roof, sensor dome and light-blue strip
function buildRobo(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), ac = new Builder();
  const w = P, seg = 14, L = 4.3;
  rows(b, [[-2.15, .45, .82, .6, P], [-2.05, .34, .98, .8, P], [-1.5, .3, 1.08, .92, P], [-0.2, .28, 1.12, .95, P], [1.2, .3, 1.0, .92, P], [1.8, .34, .8, .86, P], [2.1, .4, .62, .7, P], [2.2, .46, .54, .56, TRIM]], seg, { n: 2.8 });
  rows(gl, [[-1.5, 1.0, 1.1, .6], [-1.3, 1.0, 1.42, .78], [-0.7, 1.0, 1.52, .84], [0.5, 1.0, 1.5, .84], [1.15, .98, 1.18, .8], [1.35, .96, 1.0, .7]], 12, { n: 2.4 });
  rows(b, [[-1.25, 1.46, 1.5, .62, P], [-0.7, 1.5, 1.56, .8, P], [0.5, 1.5, 1.55, .8, P], [0.9, 1.4, 1.46, .66, P]], 10, { n: 2.6 });
  for (const sd of [1, -1]) {
    box(ac, sd * 0.955, 0.7, 0.1, 0.03, 0.07, 3.0, 0xffffff, { ao: 0 }); // light-blue strip
    box(b, sd * 0.95, 0.7, 0.1, 0.02, 0.1, 3.1, P2, { ao: 0 });
    box(ac, sd * 0.35, 0.78, 2.22, 0.45, 0.04, 0.03, 0xffffff, { ao: 0 });
  }
  box(ac, 0, 0.6, -2.16, 1.2, 0.04, 0.03, 0xffffff, { ao: 0 });
  box(b, 0, 0.4, 2.2, 1.65, 0.17, 0.12, TRIM); box(b, 0, 0.4, -2.18, 1.65, 0.17, 0.12, TRIM);
  // sensor dome (static base here; lidar spinner is a separate mesh)
  b.cyl([0, 1.6, 0.25], 0.26, 0.3, 0.1, 0x2c2c34, 0, { seg: 12 });
  b.sph([0, 1.65, 0.25], [0.2, 0.15, 0.2], 0x151519, 0, { w: 10, h: 5 });
  for (const sd of [1, -1]) { b.sph([sd * 0.78, 1.0, 1.05], [0.07, 0.07, 0.07], 0x151519, 0, { w: 6, h: 4 }); b.sph([sd * 0.6, 0.55, 2.22], [0.08, 0.08, 0.05], 0x151519, 0, { w: 6, h: 4 }); }
  seatBlock(b, 0.42, 0.5, 0.0); seatBlock(b, -0.42, 0.5, 0.0); seatBlock(b, 0, 0.5, -0.95, 0.9);
  lampPair(hd, [0.66, 0.8, 2.1], 0.13, 0.5, 0.4);
  for (const sd of [1, -1]) box(tl, sd * 0.6, 0.85, -2.16, 0.5, 0.06, 0.04, 0xffffff, { ao: 0 });
  const axg = axle(0.33, 0.24, 0.8, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), accent: ac.build(false), axles: [{ geo: axg, z: 1.4, y: 0.33, steer: true }, { geo: axg, z: -1.35, y: 0.33 }] };
}

const lidarGeo = (() => { const b = new Builder(); b.cyl([0, 0, 0], 0.17, 0.17, 0.14, 0x3a3a44, 0, { seg: 10 }); b.box([0, 0.0, 0.14], [0.12, 0.05, 0.02], 0x7fd3ff, 0, { ao: 0 }); return b.build(false); })();

// ---------------------------------------------------------------- boxy vehicles
function buildVan(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), seg = 12, trim = TRIM;
  rows(b, [[-2.6, .45, 1.4, .8, P], [-2.5, .36, 1.9, .94, P], [-2.1, .34, 2.1, 1.0, P], [1.0, .34, 2.1, 1.0, P], [1.9, .34, 1.8, .96, P], [2.4, .38, 1.25, .88, P], [2.6, .45, .9, .74, trim]], seg, { n: 3.4 });
  rows(b, [[-2.4, .34, .55, .98, trim], [2.3, .34, .55, .9, trim]], 10, { n: 3 });
  for (const sd of [1, -1]) {
    box(gl, sd * 1.0, 1.6, 0.7, 0.04, 0.72, 1.3, 0xffffff); box(gl, sd * 1.0, 1.55, -0.85, 0.04, 0.6, 1.0, 0xffffff);
    box(b, sd * 1.0, 0.95, 0.1, 0.03, 0.06, 4.4, P2, { ao: 0 });
  }
  box(gl, 0, 1.48, 2.0, 1.55, 0.78, 0.04, 0xffffff, { r: [-0.6, 0, 0] });
  box(b, 0, 0.45, 2.55, 1.7, 0.2, 0.12, trim); box(b, 0, 0.45, -2.58, 1.9, 0.2, 0.12, trim);
  box(b, 0, 0.9, 2.45, 0.9, 0.16, 0.05, 0x2a2a32, { ao: 0 });
  seatBlock(b, 0.5, 0.62, 0.9); seatBlock(b, -0.5, 0.62, 0.9); seatBlock(b, 0.5, 0.62, -0.3); seatBlock(b, -0.5, 0.62, -0.3);
  lampPair(hd, [0.7, 0.85, 2.5], 0.14, 0.6, 0.4);
  for (const sd of [1, -1]) box(tl, sd * 0.85, 0.95, -2.58, 0.2, 0.34, 0.05, 0xffffff, { ao: 0 });
  const axg = axle(0.36, 0.26, 0.86, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: axg, z: 1.65, y: 0.36, steer: true }, { geo: axg, z: -1.55, y: 0.36 }] };
}

// full-size crew-cab pickup: tall hood, four-door cab, open bed with tailgate
function buildPickup(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), trim = TRIM;
  // hood + cab lower body
  rows(b, [[-1.25, .55, 1.25, 1.0, P], [2.45, .55, 1.25, 1.0, P], [2.8, .55, 1.2, .97, P], [2.95, .58, 1.1, .92, trim]], 12, { n: 3.6 });
  // cab glass + roof
  rows(gl, [[-1.22, 1.25, 1.9, .93], [0.25, 1.25, 1.9, .93], [0.6, 1.25, 1.62, .91], [0.85, 1.25, 1.3, .9]], 10, { n: 4 });
  rows(b, [[-1.24, 1.86, 1.96, .95, P], [0.28, 1.86, 1.96, .95, P], [0.42, 1.82, 1.9, .92, P]], 10, { n: 4 });
  for (const sd of [1, -1]) for (const z of [0.55, -0.35, -1.2]) box(b, sd * 0.92, 1.58, z, 0.06, 0.66, 0.1, P, { ao: 0.05 });
  // bed: floor, sides, front wall, tailgate
  box(b, 0, 0.72, -2.1, 1.96, 0.34, 1.7, P, { ao: 0.08 });
  box(b, 0, 0.9, -2.1, 1.8, 0.04, 1.66, 0x2a2a30, { ao: 0.1 }); // bed liner
  for (const sd of [1, -1]) { box(b, sd * 0.96, 1.1, -2.1, 0.08, 0.5, 1.72, P, { ao: 0.05 }); box(b, sd * 0.96, 1.37, -2.1, 0.11, 0.04, 1.72, trim, { ao: 0 }); }
  box(b, 0, 1.1, -1.27, 1.9, 0.5, 0.06, P);
  box(b, 0, 1.0, -2.94, 1.9, 0.7, 0.07, P);
  box(b, 0, 0.5, 0, 1.7, 0.18, 5.6, trim, { ao: 0.1 }); // frame
  // chrome bumpers, big grille, step bars
  box(b, 0, 0.6, 2.98, 2.0, 0.24, 0.16, CHROME); box(b, 0, 0.55, -3.0, 2.0, 0.2, 0.14, CHROME);
  box(b, 0, 0.92, 2.96, 1.3, 0.42, 0.05, 0x2a2a32, { ao: 0 });
  for (const y of [0.82, 1.02]) box(b, 0, y, 2.985, 1.3, 0.04, 0.02, CHROME, { ao: 0 });
  for (const sd of [1, -1]) box(b, sd * 1.04, 0.5, -0.3, 0.16, 0.05, 1.7, trim, { ao: 0 });
  for (const sd of [1, -1]) box(b, sd * 1.02, 1.42, 0.62, 0.14, 0.12, 0.08, trim, { ao: 0 }); // mirrors
  seatBlock(b, 0.45, 0.75, -0.05); seatBlock(b, -0.45, 0.75, -0.05); seatBlock(b, 0, 0.75, -0.95, 0.95);
  box(b, 0, 1.2, 0.72, 1.6, 0.2, 0.3, SEAT); // dash
  b.torus([0.45, 1.3, 0.45], 0.18, 0.02, 0x1b1a20, 0, { rs: 4, ts: 10, r: [1.1, 0, 0], ao: 0 });
  lampPair(hd, [0.8, 1.02, 2.94], 0.16, 0.7, 0.4);
  for (const sd of [1, -1]) box(tl, sd * 0.93, 1.05, -2.99, 0.1, 0.38, 0.04, 0xffffff, { ao: 0 });
  const axg = axle(0.42, 0.3, 0.9, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: axg, z: 1.95, y: 0.42, steer: true }, { geo: axg, z: -2.05, y: 0.42 }] };
}

function buildTruck(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), trim = TRIM;
  // cab
  rows(b, [[1.0, .55, 1.6, .95, P2], [1.15, .5, 2.15, 1.05, P2], [2.2, .5, 2.2, 1.05, P2], [3.1, .5, 1.5, 1.0, P2], [3.4, .55, 1.0, .9, trim]], 12, { n: 3 });
  // cargo box
  box(b, 0, 2.05, -1.45, 2.36, 2.1, 5.6, P, { ao: 0.08 });
  for (const sd of [1, -1]) { box(b, sd * 1.19, 1.4, -1.45, 0.03, 0.22, 5.4, P2, { ao: 0 }); box(b, sd * 1.19, 2.3, -1.45, 0.03, 0.12, 5.4, P2, { ao: 0 }); }
  box(b, 0, 0.62, 0, 2.2, 0.22, 7.2, trim, { ao: 0.1 }); // chassis
  box(b, 0, 0.6, 3.38, 2.0, 0.22, 0.14, trim); box(b, 0, 0.6, -4.3, 2.2, 0.2, 0.14, trim);
  for (const sd of [1, -1]) { box(gl, sd * 1.06, 1.95, 2.0, 0.04, 0.7, 1.15, 0xffffff); }
  box(gl, 0, 1.9, 3.12, 1.7, 0.72, 0.04, 0xffffff, { r: [-0.18, 0, 0] });
  box(b, 0, 1.1, 3.4, 0.9, 0.2, 0.05, 0x2a2a32, { ao: 0 });
  seatBlock(b, 0.45, 1.0, 1.6); seatBlock(b, -0.45, 1.0, 1.6);
  lampPair(hd, [0.8, 0.95, 3.4], 0.16, 0.7, 0.4);
  for (const sd of [1, -1]) box(tl, sd * 0.95, 0.95, -4.32, 0.25, 0.2, 0.05, 0xffffff, { ao: 0 });
  const af = axle(0.46, 0.3, 1.0, { axle: true }), ar = axle(0.46, 0.36, 0.98, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: af, z: 2.3, y: 0.46, steer: true }, { geo: ar, z: -2.6, y: 0.46 }, { geo: ar, z: -3.6, y: 0.46 }] };
}

function buildBus(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), trim = TRIM, L = 5.5;
  rows(b, [[-5.5, .6, 2.9, 1.02, P], [-5.4, .5, 3.15, 1.2, P], [-5.0, .5, 3.2, 1.25, P], [4.8, .5, 3.2, 1.25, P], [5.3, .5, 3.0, 1.2, P], [5.5, .6, 2.5, 1.0, P]], 12, { n: 5 });
  box(b, 0, 1.05, 0, 2.52, 0.28, 10.2, P2, { ao: 0 }); // purple lower band
  for (const sd of [1, -1]) { box(b, sd * 1.255, 2.66, -0.1, 0.02, 0.2, 10.0, P2, { ao: 0 }); box(b, sd * 1.255, 0.7, 0, 0.02, 0.28, 10.4, trim, { ao: 0 }); }
  box(b, 0, 3.22, -0.3, 1.6, 0.18, 3.0, 0xc8c8d4); // roof unit
  for (const sd of [1, -1]) for (let i = 0; i < 6; i++) box(gl, sd * 1.255, 1.95, -4.1 + i * 1.55, 0.04, 0.95, 1.3, 0xffffff);
  box(gl, 0, 2.15, 5.5, 2.2, 1.2, 0.05, 0xffffff, { r: [-0.1, 0, 0] });
  box(b, 0, 2.95, 5.52, 1.5, 0.22, 0.05, 0xff8a2a, { ao: 0 }); // destination sign
  box(b, 0, 0.55, 5.5, 2.4, 0.3, 0.14, trim); box(b, 0, 0.55, -5.5, 2.4, 0.3, 0.14, trim);
  seatBlock(b, 0.7, 1.0, 4.5, 0.6);
  for (let i = 0; i < 4; i++) { seatBlock(b, 0.8, 1.0, 2.0 - i * 1.5, 0.5); seatBlock(b, -0.8, 1.0, 2.0 - i * 1.5, 0.5); }
  lampPair(hd, [0.85, 0.95, 5.45], 0.17, 0.7, 0.4);
  for (const sd of [1, -1]) box(tl, sd * 1.0, 1.0, -5.5, 0.25, 0.22, 0.05, 0xffffff, { ao: 0 });
  const af = axle(0.5, 0.32, 1.05, { axle: true }), ar = axle(0.5, 0.4, 1.0, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: af, z: 3.6, y: 0.5, steer: true }, { geo: ar, z: -3.2, y: 0.5 }] };
}

// ---------------------------------------------------------------- streetcar (vintage F-line)
function buildStreetcar(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), cream = P, green = P2, trim = 0x2a2a30, wood = 0x9a6a3a;
  const half = 4.9, platEnd = 7.0;
  // saloon body: stacked rounded slabs for the livery
  rows(b, [[-half, .72, 1.2, 1.25, green], [-half + 0.1, .62, 1.3, 1.3, green], [half - 0.1, .62, 1.3, 1.3, green], [half, .72, 1.2, 1.25, green]], 10, { n: 6 }); // skirt
  rows(b, [[-half, 1.2, 1.7, 1.27, cream], [-half + 0.1, 1.2, 1.7, 1.33, cream], [half - 0.1, 1.2, 1.7, 1.33, cream], [half, 1.2, 1.7, 1.27, cream]], 10, { n: 6 });
  rows(b, [[-half, 1.7, 2.65, 1.25, green], [-half + 0.1, 1.7, 2.65, 1.3, green], [half - 0.1, 1.7, 2.65, 1.3, green], [half, 1.7, 2.65, 1.25, green]], 10, { n: 6 }); // window band
  rows(b, [[-half, 2.65, 2.95, 1.2, cream], [-half + 0.1, 2.65, 3.05, 1.26, cream], [half - 0.1, 2.65, 3.05, 1.26, cream], [half, 2.65, 2.95, 1.2, cream]], 10, { n: 4 });
  rows(b, [[-platEnd - 0.1, 3.0, 3.2, 1.0, green], [-half - 0.4, 3.0, 3.5, 1.25, green], [-3.5, 3.0, 3.62, 1.3, green], [3.5, 3.0, 3.62, 1.3, green], [half + 0.4, 3.0, 3.5, 1.25, green], [platEnd + 0.1, 3.0, 3.2, 1.0, green]], 12, { n: 2.4 }); // arched roof extends over platforms
  rows(b, [[-3, 3.5, 3.58, 0.7, 0x23362c], [3, 3.5, 3.58, 0.7, 0x23362c]], 8, { n: 3 });
  // side windows (glass) in rounded panes
  for (const sd of [1, -1]) {
    for (let i = 0; i < 7; i++) box(gl, sd * 1.3, 2.18, -4.2 + i * 1.4, 0.05, 0.62, 1.05, 0xffffff);
    for (let i = 0; i < 7; i++) box(b, sd * 1.32, 1.86, -4.2 + i * 1.4, 0.02, 0.05, 1.12, 0x2c2c34, { ao: 0 });
    box(b, sd * 1.33, 1.46, 0, 0.02, 0.1, 9.6, green, { ao: 0 }); // stripe
    for (let i = 0; i < 6; i++) box(gl, sd * 1.255, 2.9 - 0.0, -3.5 + i * 1.4, 0.03, 0.12, 0.8, 0x1c2228, { ao: 0 }); // clerestory ribbon
  }
  // open platforms: floor, rails, posts
  for (const e of [1, -1]) {
    const z0 = e * (half + 1.05);
    box(b, 0, 0.82, z0, 2.4, 0.12, 2.1, 0x3a3a40);
    box(b, 0, 0.88, z0, 2.2, 0.04, 1.9, wood);
    for (const sd of [1, -1]) {
      for (const dz of [-0.95, 0.95]) b.cyl([sd * 1.1, 1.8, z0 + dz], 0.045, 0.045, 1.9, 0x2c2c34, 0, { seg: 6 });
      box(b, sd * 1.1, 1.4, z0, 0.04, 0.05, 1.9, 0x2c2c34, { ao: 0 }); box(b, sd * 1.1, 1.05, z0, 0.04, 0.05, 1.9, 0x2c2c34, { ao: 0 });
    }
    box(b, 0, 1.7, z0 + e * 1.02, 2.3, 1.7, 0.08, green); // dash panel
    box(b, 0, 2.75, z0 + e * 1.04, 1.4, 0.36, 0.06, 0x1b1b20, { ao: 0 }); // destination sign
    box(b, 0, 2.75, z0 + e * 1.075, 1.2, 0.2, 0.01, 0xf2e8b0, { ao: 0 });
    b.sph([0, 1.55, z0 + e * 1.12], [0.17, 0.17, 0.1], 0xffffff, 0, { w: 6, h: 4, ao: 0 });
    box(b, 0, 0.95, z0 + e * 1.12, 1.6, 0.18, 0.1, trim); // bumper
    b.cyl([0.0, 1.15, z0 + e * 0.75], 0.04, 0.04, 1.2, 0x30303a, 0, { seg: 5 }); // controller
  }
  // underframe + trucks
  box(b, 0, 0.7, 0, 2.2, 0.2, 14, 0x232329, { ao: 0.1 });
  // seats
  for (const sd of [1, -1]) for (let i = 0; i < 5; i++) { box(b, sd * 0.8, 1.15, -3.6 + i * 1.8, 0.5, 0.1, 0.55, wood); box(b, sd * 0.8, 1.5, -3.85 + i * 1.8, 0.5, 0.55, 0.08, wood); }
  seatBlock(b, 0, 1.0, half + 1.2);
  // trolley pole
  b.add(new THREE.CylinderGeometry(0.03, 0.045, 5.2, 6), { p: [0, 4.55, -2.9], r: [-0.45, 0, 0], c: 0x2c2c34, ao: 0 });
  b.cyl([0, 3.75, -1.0], 0.16, 0.2, 0.3, 0x2c2c34, 0, { seg: 8 });
  b.sph([0, 6.2, -5.25], 0.07, 0xcfcfd8, 0, { w: 6, h: 4, ao: 0 });
  box(b, 0, 3.7, 0.0, 0.5, 0.05, 0.4, trim);
  lampPair(hd, [0, 1.55, half + 2.2], 0.17, 1, 0.3);
  hd.sph([0, 1.55, -half - 2.2], [0.17, 0.17, 0.05], 0xffffff, 0, { w: 6, h: 4, ao: 0 });
  box(tl, 0.5, 1.3, -half - 2.21, 0.12, 0.12, 0.04, 0xffffff, { ao: 0 }); box(tl, -0.5, 1.3, -half - 2.21, 0.12, 0.12, 0.04, 0xffffff, { ao: 0 });
  const ax = axle(0.42, 0.14, 0.72, { axle: true, tire: 0x3a3a44, rim: 0x55555e, seg: 12, spoke: 0x2a2a30 });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: ax, z: 4.3, y: 0.42 }, { geo: ax, z: 3.0, y: 0.42 }, { geo: ax, z: -3.0, y: 0.42 }, { geo: ax, z: -4.3, y: 0.42 }] };
}

// ---------------------------------------------------------------- bike / scooter / cart / racer / hotrod
const tireGeo = (r, t, spokes = 8, seg = 14) => {
  const b = new Builder();
  b.torus([0, 0, 0], r, t, 0x1d1c22, 0, { rs: 5, ts: seg, r: [0, Math.PI / 2, 0], ao: 0.05 });
  b.torus([0, 0, 0], r * 0.9, 0.006, CHROME, 0, { rs: 3, ts: seg, r: [0, Math.PI / 2, 0], ao: 0 });
  for (let i = 0; i < 3; i++) b.box([0, 0, 0], [0.012, r * 1.8, 0.012], 0xb8bbc6, 0, { r: [i * Math.PI / 3, 0, 0], ao: 0 });
  b.cyl([0, 0, 0], 0.03, 0.03, 0.06, 0x5a5d68, 0, { seg: 6, r: [0, 0, Math.PI / 2], ao: 0 });
  return b.build(false);
};
const bikeWheel = tireGeo(0.34, 0.03), scootWheel = (() => { const b = new Builder(); b.cyl([0, 0, 0], 0.21, 0.21, 0.1, 0x1d1c22, 0, { seg: 12, r: [0, 0, Math.PI / 2] }); b.cyl([0, 0, 0], 0.12, 0.12, 0.11, CHROME, 0, { seg: 8, r: [0, 0, Math.PI / 2], ao: 0 }); b.box([0.06, 0, 0], [0.01, 0.2, 0.03], 0x6a6d78, 0, { ao: 0 }); return b.build(false); })();

function assembleTwoWheel(kind, P, o) {
  const g = new THREE.Group(); g.name = kind; const u = g.userData;
  const mkm = (geo, mat, sh = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = sh; return m; };
  g.add(mkm(P.frame, PAINT));
  const steer = new THREE.Group(); steer.position.set(0, P.forkY, P.forkZ); steer.add(mkm(P.fork, PAINT));
  const fw = new THREE.Group(); fw.add(mkm(P.wheelGeo, WHEEL)); fw.position.set(0, P.wr - P.forkY, P.frontZ - P.forkZ); steer.add(fw);
  const rw = new THREE.Group(); rw.add(mkm(P.wheelGeo, WHEEL)); rw.position.set(0, P.wr, P.rearZ);
  g.add(steer); g.add(rw);
  const hm = lampMat(0xfff1cf, 0xffe9b0), tm = lampMat(0xff7a3a, 0xff5a20);
  const hl = new THREE.Mesh(P.lampGeo, hm); hl.position.set(0, P.lampY, P.lampZ - P.forkZ); steer.add(hl);
  const tlm = new THREE.Mesh(P.tailGeo, tm); tlm.position.set(0, P.tailY, P.tailZ); g.add(tlm);
  u.headlights = [hm]; u.taillights = [tm]; u.wheels = [fw, rw]; u.steerWheels = [steer]; u.wheelR = P.wr; u.kind = kind;
  u.setLights = on => { hm.emissiveIntensity = on ? 3.2 : 0.12; tm.emissiveIntensity = on ? 2.2 : 0.12; };
  u.animate = (dt, speed = 0) => { const d = speed * dt / P.wr; fw.rotation.x += d; rw.rotation.x += d; };
  return g;
}

function buildBike(P, P2) {
  const f = new Builder(), fk = new Builder();
  const wr = 0.34, fz = 0.55, rz = -0.55, tube = (a, c, r, col) => { _tube(f, a, c, r, col); };
  const bb = [0, 0.3, 0.0], seatT = [0, 0.82, -0.28], head = [0, 0.74, 0.34], rearHub = [0, wr, rz];
  tube(bb, seatT, 0.022, P); tube(bb, head, 0.026, P); tube(seatT, head, 0.022, P);
  tube(bb, rearHub, 0.016, P2); tube(seatT, rearHub, 0.016, P2);
  f.cyl([0, 0.86, -0.3], 0.012, 0.012, 0.12, 0x2c2c34, 0, { seg: 5 });
  f.sph([0, 0.92, -0.3], [0.07, 0.03, 0.14], 0x2c2c34, 0, { w: 7, h: 4 });
  f.cyl([0, 0.3, 0], 0.07, 0.07, 0.04, 0x55555e, 0, { seg: 8, r: [0, 0, Math.PI / 2] });
  for (const sd of [1, -1]) box(f, sd * 0.16, 0.3 - sd * 0.1, 0, 0.07, 0.02, 0.1, 0x2c2c34, { ao: 0 });
  // fork + handlebar are in steering frame: origin at head tube
  const hy = 0.74, hz = 0.34;
  _tube(fk, [0, 0.0, 0], [0, 0.18, 0], 0.02, P2);
  _tube(fk, [0, 0.0, 0], [0, -(hy - wr) + 0.02, fz - hz], 0.016, 0x8a8d98);
  fk.cyl([0, 0.2, 0], 0.012, 0.012, 0.1, 0x2c2c34, 0, { seg: 5 });
  fk.cyl([0, 0.26, 0], 0.012, 0.012, 0.56, 0x2c2c34, 0, { seg: 5, r: [0, 0, Math.PI / 2] });
  for (const sd of [1, -1]) fk.cyl([sd * 0.28, 0.26, 0], 0.02, 0.02, 0.1, 0x1b1a20, 0, { seg: 6, r: [0, 0, Math.PI / 2] });
  const lamp = new Builder(); lamp.sph([0, 0, 0], [0.05, 0.05, 0.04], 0xffffff, 0, { w: 6, h: 4, ao: 0 });
  const tail = new Builder(); tail.sph([0, 0, 0], [0.04, 0.03, 0.02], 0xffffff, 0, { w: 5, h: 4, ao: 0 });
  return { frame: f.build(false), fork: fk.build(false), wheelGeo: bikeWheel, wr, forkY: hy, forkZ: hz, frontZ: fz, rearZ: rz, lampGeo: lamp.build(false), lampY: 0.3, lampZ: hz + 0.08, tailGeo: tail.build(false), tailY: 0.82, tailZ: -0.62 };
}
const _qq = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _dd = new THREE.Vector3(), _ee = new THREE.Euler();
function _tube(b, a, c, r, color) {
  _dd.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); const len = _dd.length(); _dd.divideScalar(len || 1);
  _qq.setFromUnitVectors(_up, _dd); _ee.setFromQuaternion(_qq);
  b.add(new THREE.CylinderGeometry(r, r, len, 6, 1, false), { p: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], r: [_ee.x, _ee.y, _ee.z], c: color, ao: 0.05 });
}

function buildScooter(P, P2) {
  const f = new Builder(), fk = new Builder(), wr = 0.21;
  rows(f, [[-0.62, .28, .55, .13, P], [-0.5, .26, .66, .21, P], [-0.2, .24, .72, .22, P], [0.0, .22, .55, .2, P], [0.1, .2, .3, .17, P]], 10, { n: 2.4 }); // rear body
  rows(f, [[0.15, .22, .26, .26, P2], [0.3, .22, .34, .26, P2], [0.5, .24, .9, .22, P], [0.62, .5, 1.0, .12, P]], 10, { n: 2.6 }); // floor + leg shield
  f.sph([0, 0.78, -0.22], [0.16, 0.06, 0.26], 0x2a2630, 0, { w: 8, h: 4 });
  box(f, 0, 0.27, 0.0, 0.5, 0.04, 0.5, 0x2c2c34, { ao: 0 });
  f.sph([0, 0.36, -0.7], [0.1, 0.07, 0.08], 0xff7a3a, 0, { w: 5, h: 4, ao: 0 });
  box(f, 0, 0.66, -0.55, 0.14, 0.04, 0.2, 0x8a8d98, { ao: 0 });
  // fork pivot at head tube (z .6)
  const hz = 0.6, hy = 0.88;
  _tube(fk, [0, 0, 0], [0, 0.22, 0.0], 0.03, P);
  _tube(fk, [0, 0, 0], [0, -(hy - wr) + 0.02, 0.06], 0.02, 0x8a8d98);
  fk.cyl([0, 0.24, 0], 0.012, 0.012, 0.66, 0x2c2c34, 0, { seg: 5, r: [0, 0, Math.PI / 2] });
  fk.sph([0, 0.18, 0.1], [0.14, 0.12, 0.1], P2, 0, { w: 8, h: 5 }); // headset cowl
  for (const sd of [1, -1]) fk.sph([sd * 0.33, 0.24, 0], 0.04, 0x1b1a20, 0, { w: 5, h: 4 });
  rows(fk, [[0.0, -(hy - wr) + 0.22, -(hy - wr) + 0.42, .08, P], [0.12, -(hy - wr) + 0.2, -(hy - wr) + 0.5, .11, P], [0.28, -(hy - wr) + 0.22, -(hy - wr) + 0.45, .09, P]], 8, { n: 2.4 }); // front fender
  const lamp = new Builder(); lamp.sph([0, 0, 0], [0.07, 0.07, 0.05], 0xffffff, 0, { w: 6, h: 4, ao: 0 });
  const tail = new Builder(); tail.sph([0, 0, 0], [0.07, 0.03, 0.02], 0xffffff, 0, { w: 5, h: 4, ao: 0 });
  return { frame: f.build(false), fork: fk.build(false), wheelGeo: scootWheel, wr, forkY: hy, forkZ: hz, frontZ: 0.66, rearZ: -0.45, lampGeo: lamp.build(false), lampY: 0.18, lampZ: hz + 0.14, tailGeo: tail.build(false), tailY: 0.46, tailZ: -0.74 };
}

function buildCart(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder();
  rows(b, [[-1.2, .32, .6, .5, P], [-1.1, .22, .78, .6, P], [-0.3, .22, .8, .62, P], [0.8, .22, .62, .6, P], [1.2, .26, .48, .5, P]], 10, { n: 3 });
  box(b, 0, 0.68, -0.55, 1.2, 0.1, 1.0, 0x2a2630); box(b, 0, 0.55, 0.45, 1.2, 0.1, 0.7, 0x2a2630);
  for (const sd of [1, -1]) { box(b, sd * 0.28, 0.98, -0.97, 0.45, 0.5, 0.1, 0x2a2630); box(b, sd * 0.3, 0.9, 0.0, 0.45, 0.45, 0.1, 0x2a2630); b.cyl([sd * 0.62, 1.1, 0.75], 0.025, 0.025, 1.75, 0x2c2c34, 0, { seg: 5, o: 0 }); b.cyl([sd * 0.62, 1.1, -1.0], 0.025, 0.025, 1.75, 0x2c2c34, 0, { seg: 5 }); b.cyl([sd * 0.62, 1.1, -1.0], 0.025, 0.025, 0.1, 0x2c2c34, 0, { seg: 5 }); }
  rows(b, [[-1.2, 1.95, 2.0, .64, P2], [-0.9, 1.97, 2.05, .66, P2], [0.9, 1.97, 2.05, .66, P2], [1.2, 1.93, 1.99, .6, P2]], 10, { n: 3 });
  box(b, 0, 0.85, 0.75, 1.1, 0.05, 0.05, 0x2c2c34); box(gl, 0, 1.35, 0.9, 1.2, 0.8, 0.04, 0xffffff, { r: [0.3, 0, 0] });
  b.torus([0.3, 0.85, 0.65], 0.15, 0.02, 0x1b1a20, 0, { rs: 4, ts: 10, r: [1.0, 0, 0], ao: 0 });
  box(b, 0, 0.3, 1.2, 1.0, 0.15, 0.1, 0x2c2c34); box(b, 0, 0.3, -1.2, 1.0, 0.15, 0.1, 0x2c2c34);
  lampPair(hd, [0.38, 0.5, 1.22], 0.1, 0.8, 0.4);
  for (const sd of [1, -1]) box(tl, sd * 0.45, 0.6, -1.2, 0.18, 0.1, 0.04, 0xffffff, { ao: 0 });
  const ax = axle(0.26, 0.17, 0.52, { axle: true });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: ax, z: 0.85, y: 0.26, steer: true }, { geo: ax, z: -0.8, y: 0.26 }] };
}

function buildRacer(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), trim = TRIM;
  rows(b, [[-2.1, .2, .55, .55, P], [-1.95, .14, .7, .85, P], [-1.0, .12, .72, 1.0, P], [0.2, .12, .62, 1.0, P], [1.3, .12, .46, .95, P], [1.95, .12, .34, .7, P], [2.15, .14, .28, .4, P2]], 12, { n: 2.8 });
  rows(gl, [[-1.1, .66, .72, .4], [-0.8, .66, .98, .56], [-0.1, .66, 1.1, .6], [0.5, .64, .96, .54], [0.85, .6, .7, .44]], 10, { n: 2.2 });
  box(b, 0, 0.7, 0.0, 0.08, 0.5, 0.0, P2, { ao: 0 });
  for (const sd of [1, -1]) { box(b, sd * 0.35, 0.74, 0.15, 0.14, 0.012, 3.1, P2, { ao: 0 }); box(b, sd * 0.97, 0.45, 0.0, 0.02, 0.05, 2.6, P2, { ao: 0 }); }
  // wing
  box(b, 0, 0.96, -2.05, 2.1, 0.05, 0.4, P2, { ao: 0 });
  for (const sd of [1, -1]) { box(b, sd * 0.4, 0.78, -2.0, 0.05, 0.38, 0.25, trim, { ao: 0 }); box(b, sd * 1.06, 0.98, -2.05, 0.04, 0.28, 0.5, trim, { ao: 0 }); }
  box(b, 0, 0.12, 2.25, 1.55, 0.07, 0.35, trim); box(b, 0, 0.12, -2.2, 1.4, 0.09, 0.2, trim);
  seatBlock(b, 0, 0.35, -0.2, 0.45);
  b.torus([0, 0.62, 0.45], 0.14, 0.02, 0x1b1a20, 0, { rs: 4, ts: 10, r: [1.0, 0, 0], ao: 0 });
  for (const sd of [1, -1]) { hd.box([sd * 0.55, 0.3, 2.08], [0.45, 0.05, 0.1], 0xffffff, 0, { ao: 0, r: [0, sd * -0.15, 0] }); tl.box([sd * 0.4, 0.5, -2.1], [0.4, 0.06, 0.05], 0xffffff, 0, { ao: 0 }); }
  const af = axle(0.34, 0.3, 0.98, { axle: true, rim: 0xff8a2a }), ar = axle(0.36, 0.36, 0.98, { axle: true, rim: 0xff8a2a });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: af, z: 1.35, y: 0.34, steer: true }, { geo: ar, z: -1.3, y: 0.36 }] };
}

function buildHotrod(P, P2) {
  const b = new Builder(), gl = new Builder(), hd = new Builder(), tl = new Builder(), trim = TRIM;
  // tall narrow cab + long open nose
  rows(b, [[-1.9, .55, 1.0, .5, P], [-1.8, .5, 1.25, .7, P], [-1.0, .45, 1.4, .8, P], [0.1, .45, 1.35, .8, P], [0.3, .5, .85, .78, P]], 12, { n: 3 });
  rows(b, [[0.3, .55, 1.05, .52, P], [0.8, .55, 1.08, .56, P], [1.4, .55, 1.05, .54, P], [1.9, .6, .98, .45, P]], 10, { n: 3 }); // hood sides (long thin)
  rows(gl, [[-0.9, 1.35, 1.45, .6], [-0.7, 1.35, 1.78, .72], [-0.3, 1.35, 1.82, .72], [0.2, 1.3, 1.6, .7], [0.32, 1.25, 1.36, .66]], 10, { n: 2.4 });
  rows(b, [[-0.95, 1.78, 1.84, .62, P], [-0.3, 1.82, 1.9, .74, P], [0.2, 1.62, 1.68, .7, P]], 8, { n: 2.6 });
  // exposed engine + blower
  b.cyl([0, 1.25, 1.15], 0.28, 0.28, 0.5, 0x6a6d78, 0, { seg: 10, r: [0, 0, 0] });
  b.cyl([0, 1.45, 1.15], 0.2, 0.2, 0.3, CHROME, 0, { seg: 10 });
  b.box([0, 1.68, 1.15], [0.3, 0.08, 0.3], 0x2c2c34, 0, { ao: 0 });
  for (const sd of [1, -1]) for (let i = 0; i < 4; i++) b.cyl([sd * 0.3, 0.96, 0.5 + i * 0.32], 0.035, 0.035, 0.2, CHROME, 0, { seg: 5, r: [0, 0, Math.PI / 2 * sd * 0.0] });
  for (const sd of [1, -1]) b.add(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), { p: [sd * 0.55, 0.62, -0.4], r: [Math.PI / 2, 0, 0], c: CHROME, ao: 0 });
  // grille + front axle bar
  box(b, 0, 0.98, 2.0, 0.7, 0.8, 0.05, CHROME, { ao: 0 });
  box(b, 0, 0.45, 1.5, 1.8, 0.08, 0.1, trim);
  // flames (paint2)
  for (const sd of [1, -1]) for (let i = 0; i < 4; i++) b.cone([sd * 0.58, 0.85 + (i % 2) * 0.1, 0.9 - i * 0.28], 0.07 + (i % 2) * 0.02, 0.5, P2, 0, { seg: 4, r: [0, 0, sd * -Math.PI / 2], ao: 0 });
  box(b, 0, 0.45, -1.4, 1.5, 0.18, 0.12, trim);
  seatBlock(b, 0.3, 0.7, -0.25, 0.45); seatBlock(b, -0.3, 0.7, -0.25, 0.45);
  b.torus([0.3, 1.18, 0.0], 0.15, 0.02, 0x1b1a20, 0, { rs: 4, ts: 10, r: [1.0, 0, 0], ao: 0 });
  for (const sd of [1, -1]) { hd.sph([sd * 0.55, 1.15, 1.95], [0.13, 0.13, 0.07], 0xffffff, 0, { w: 6, h: 4, ao: 0 }); box(tl, sd * 0.5, 0.95, -1.85, 0.14, 0.14, 0.05, 0xffffff, { ao: 0 }); }
  // fenders over big rear wheels
  for (const sd of [1, -1]) rows(b, [[-1.75, 0.95, 1.05, .22, P], [-1.35, 0.95, 1.25, .26, P], [-0.9, 0.95, 1.1, .22, P]].map(r => [r[0], r[1], r[2], r[3], r[4]]), 8, { n: 2.2, at: [sd * 0.92, 0, 0] });
  const af = axle(0.32, 0.18, 0.78, { axle: true, rim: CHROME }), ar = axle(0.5, 0.42, 0.9, { axle: true, rim: CHROME });
  return { paint: b.build(false), glass: gl.build(false), head: hd.build(false), tail: tl.build(false), axles: [{ geo: af, z: 1.55, y: 0.32, steer: true }, { geo: ar, z: -1.35, y: 0.5 }] };
}

// ---------------------------------------------------------------- public
const SPEC = {
  sedan: { w: 1.85, l: 4.6, h: 1.5, wr: 0.33, seats: [[0.42, 0.5, 0.1], [-0.42, 0.5, 0.1], [0.42, 0.5, -0.85], [-0.42, 0.5, -0.85]], plateY: 0.62, plateZ: -2.3 },
  taxi: { w: 1.85, l: 4.6, h: 1.65, wr: 0.33, seats: [[0.42, 0.5, 0.1], [-0.42, 0.5, 0.1], [0.42, 0.5, -0.85], [-0.42, 0.5, -0.85]], plateY: 0.62, plateZ: -2.3 },
  hatch: { w: 1.8, l: 3.9, h: 1.65, wr: 0.31, seats: [[0.42, 0.5, 0.0], [-0.42, 0.5, 0.0], [0.42, 0.5, -0.8], [-0.42, 0.5, -0.8]], plateY: 0.7, plateZ: -1.96 },
  suv: { w: 1.95, l: 4.8, h: 1.9, wr: 0.39, seats: [[0.45, 0.62, 0.15], [-0.45, 0.62, 0.15], [0.45, 0.62, -0.85], [-0.45, 0.62, -0.85]], plateY: 0.8, plateZ: -2.41 },
  robotaxi: { w: 1.95, l: 4.4, h: 1.7, wr: 0.33, seats: [[0.42, 0.5, 0.0], [-0.42, 0.5, 0.0], [0.4, 0.5, -0.95], [-0.4, 0.5, -0.95]], plateY: 0.62, plateZ: -2.2 },
  van: { w: 2.0, l: 5.2, h: 2.15, wr: 0.36, seats: [[0.5, 0.62, 0.9], [-0.5, 0.62, 0.9], [0.5, 0.62, -0.3], [-0.5, 0.62, -0.3]], plateY: 0.8, plateZ: -2.61 },
  pickup: { w: 2.1, l: 6.0, h: 1.96, wr: 0.42, seats: [[0.45, 0.75, -0.05], [-0.45, 0.75, -0.05], [0.45, 0.75, -0.95], [-0.45, 0.75, -0.95]], plateY: 0.8, plateZ: -3.0 },
  truck: { w: 2.4, l: 8.0, h: 3.2, wr: 0.46, seats: [[0.45, 1.0, 1.6], [-0.45, 1.0, 1.6]], plateY: 0.9, plateZ: -4.33 },
  bus: { w: 2.55, l: 11, h: 3.3, wr: 0.5, seats: [[0.7, 1.0, 4.5], [0.8, 1.0, 2.0], [-0.8, 1.0, 2.0], [0.8, 1.0, 0.5], [-0.8, 1.0, 0.5], [0.8, 1.0, -1.0], [-0.8, 1.0, -1.0], [0.8, 1.0, -2.5], [-0.8, 1.0, -2.5]], plateY: 1.2, plateZ: -5.52 },
  streetcar: { w: 2.7, l: 14.4, h: 3.7, wr: 0.42, seats: [[0, 0.95, 6.1], [0.8, 1.15, -3.6], [-0.8, 1.15, -3.6], [0.8, 1.15, -1.8], [-0.8, 1.15, -1.8], [0.8, 1.15, 0], [-0.8, 1.15, 0], [0.8, 1.15, 1.8], [-0.8, 1.15, 1.8], [0.8, 1.15, 3.6], [-0.8, 1.15, 3.6]], wireY: 6.3 },
  bike: { w: 0.6, l: 1.8, h: 1.1, wr: 0.34, seats: [[0, 0.94, -0.28]] },
  skateboard: { w: 0.32, l: 0.86, h: 0.24, wr: 0.055, seats: [[0, 0.2, -0.02]] },
  scooter: { w: 0.7, l: 1.8, h: 1.2, wr: 0.21, seats: [[0, 0.8, -0.2], [0, 0.8, -0.58]] },
  cart: { w: 1.25, l: 2.4, h: 2.0, wr: 0.26, seats: [[0.3, 0.72, -0.5], [-0.3, 0.72, -0.5], [0.3, 0.6, 0.45], [-0.3, 0.6, 0.45]], plateY: 0.45, plateZ: -1.22 },
  racer: { w: 2.1, l: 4.3, h: 1.1, wr: 0.34, seats: [[0, 0.38, -0.2]], plateY: 0.35, plateZ: -2.22 },
  hotrod: { w: 1.9, l: 4.2, h: 1.95, wr: 0.45, seats: [[0.3, 0.7, -0.25], [-0.3, 0.7, -0.25]], plateY: 0.7, plateZ: -1.92 },
};
SPEC.cart.seats[0][0] = 0.3;

const geoCache = new Map();
function cachedParts(kind, P, P2, builder) {
  const key = kind + '|' + P + '|' + P2;
  let c = geoCache.get(key); if (!c) { c = builder(P, P2); geoCache.set(key, c); if (geoCache.size > 80) geoCache.delete(geoCache.keys().next().value); }
  return c;
}

export function makeVehicle(kind, opts = {}) {
  if (kind === 'skateboard') return buildSkateboard(opts);
  const S = SPEC[kind];
  if (!S) throw new Error('makeVehicle: unknown kind ' + kind);
  const state = { color: opts.color != null ? opts.color : DEF[kind], p2: opts.paint2 != null ? opts.paint2 : DEF2[kind] };
  const pick = (P, P2) => {
    switch (kind) {
      case 'sedan': return cachedParts('sedan', P, P2, (a, b) => buildCar('sedan', 'sedan', a, b));
      case 'taxi': return cachedParts('taxi', P, P2, (a, b) => buildCar('taxi', 'sedan', a, b));
      case 'hatch': return cachedParts('hatch', P, P2, (a, b) => buildCar('hatch', 'hatch', a, b));
      case 'suv': return cachedParts('suv', P, P2, (a, b) => buildCar('suv', 'suv', a, b));
      case 'robotaxi': return cachedParts('robotaxi', P, P2, buildRobo);
      case 'van': return cachedParts('van', P, P2, buildVan);
      case 'pickup': return cachedParts('pickup', P, P2, buildPickup);
      case 'truck': return cachedParts('truck', P, P2, buildTruck);
      case 'bus': return cachedParts('bus', P, P2, buildBus);
      case 'streetcar': return cachedParts('streetcar', P, P2, buildStreetcar);
      case 'cart': return cachedParts('cart', P, P2, buildCart);
      case 'racer': return cachedParts('racer', P, P2, buildRacer);
      case 'hotrod': return cachedParts('hotrod', P, P2, buildHotrod);
      case 'bike': return cachedParts('bike', P, P2, buildBike);
      case 'scooter': return cachedParts('scooter', P, P2, buildScooter);
    }
  };
  const parts = pick(state.color, state.p2);
  const plate = opts.plate !== undefined ? opts.plate : null;
  const g = (kind === 'bike' || kind === 'scooter') ? assembleTwoWheel(kind, parts, {}) : assemble(kind, parts, { wheelR: S.wr, plate, plateY: S.plateY, plateZ: S.plateZ });
  const u = g.userData;
  u.dims = { w: S.w, l: S.l, h: S.h };
  u.seats = S.seats.map(s => ({ x: s[0], y: s[1], z: s[2] }));
  if (S.wireY) u.wireY = S.wireY;
  if (kind === 'robotaxi') { const lm = new THREE.Mesh(lidarGeo, WHEEL); lm.position.set(0, 1.82, 0.25); lm.castShadow = false; g.add(lm); u.lidar = lm; }
  u.setColor = hex => {
    state.color = hex; const np = pick(hex, state.p2);
    if (u.paintMesh) u.paintMesh.geometry = np.paint; else g.children[0].geometry = np.frame;
  };
  u.setLights(false);
  u.setPlate = txt => { /* plates are created at construction (opts.plate) */ };
  return g;
}

function buildSkateboard(opts = {}) {
  const g = new THREE.Group(); g.name = 'skateboard';
  const color = opts.color != null ? opts.color : DEF.skateboard;
  const deckMat = new THREE.MeshStandardMaterial({ color, roughness: 0.58, metalness: 0.08 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x25212b, roughness: 0.95 });
  const truckMat = new THREE.MeshStandardMaterial({ color: 0xb8bec8, roughness: 0.32, metalness: 0.75 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf0a83a, roughness: 0.75 });
  const shape = new THREE.Shape();
  shape.moveTo(-0.13, -0.42); shape.lineTo(-0.16, -0.33); shape.lineTo(-0.16, 0.33); shape.lineTo(-0.13, 0.42);
  shape.lineTo(0.13, 0.42); shape.lineTo(0.16, 0.33); shape.lineTo(0.16, -0.33); shape.lineTo(0.13, -0.42); shape.closePath();
  const deck = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.018, bevelThickness: 0.012 }), deckMat);
  deck.rotation.x = Math.PI / 2; deck.position.y = 0.12; deck.castShadow = true; g.add(deck);
  const grip = new THREE.Mesh(new THREE.ShapeGeometry(shape), gripMat);
  grip.rotation.x = Math.PI / 2; grip.position.set(0, 0.169, 0); g.add(grip);
  const u = g.userData; u.wheels = []; u.steerWheels = [];
  for (const z of [-0.29, 0.29]) {
    const truck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.31, 8), truckMat);
    truck.rotation.z = Math.PI / 2; truck.position.set(0, 0.085, z); truck.castShadow = true; g.add(truck);
    const axle = new THREE.Group(); axle.position.set(0, 0.07, z); g.add(axle);
    for (const x of [-0.17, 0.17]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.045, 10), wheelMat);
      wheel.rotation.z = Math.PI / 2; wheel.position.x = x; wheel.castShadow = true; axle.add(wheel);
    }
    u.wheels.push(axle);
  }
  u.kind = 'skateboard'; u.dims = { w: 0.34, l: 0.86, h: 0.24 };
  u.seats = [{ x: 0, y: 0.2, z: -0.03 }];
  u.animate = (dt, speed = 0) => { for (const axle of u.wheels) axle.rotation.x += speed * dt / 0.055; };
  u.setLights = () => {};
  return g;
}
