// Birds (pigeon, seagull, pelican, green-cheek conure) and the sea lion. Skinned, single mesh each.
import * as THREE from 'three';
import { Builder, MAT, skinnedMesh, col, shade, mixCol, TAU } from './util.js';
import { tube } from './quad.js';

const ROOT = 0, NECK = 1, HEAD = 2, WL = 3, WR = 4, TAIL = 5, LGL = 6, LGR = 7, JAW = 8, NB = 9;

const BIRD = {
  pigeon: {
    len: 0.3, bw: 0.062, bh: 0.068, leg: 0.085, headR: 0.034, neck: [0.07, 0.075], tilt: -0.1, runT: 1.8, flyT: 99, fr: 3.4,
    body: 0x8e919d, belly: 0xa9acb8, wing: 0x7a7d8b, bar: 0x2d2d36, neckC: 0x4e8a78, head: 0x858894, legC: 0xcc6272, eye: 0xe9872a, beak: 0x3d383c, beakLen: 0.024, beakR: 0.011, span: 0.25, chord: 0.1, tail: [0.13, 0.06], tailC: 0x6d707d,
  },
  seagull: {
    len: 0.5, bw: 0.092, bh: 0.1, leg: 0.13, headR: 0.046, neck: [0.1, 0.09], tilt: -0.15, runT: 2.2, flyT: 99, fr: 2.4,
    body: 0xf3f3f6, belly: 0xffffff, wing: 0xa7aeb8, tip: 0x1d1d22, neckC: 0xf5f5f8, head: 0xfafafb, legC: 0xf0a03a, eye: 0x2a2220, beak: 0xf2c53c, beakSpot: 0xe2602a, beakLen: 0.07, beakR: 0.016, span: 0.62, chord: 0.15, tail: [0.15, 0.09], tailC: 0xf6f6f8,
  },
  pelican: {
    len: 0.95, bw: 0.2, bh: 0.185, leg: 0.17, headR: 0.07, neck: [0.45, 0.28], tilt: -0.1, runT: 2.0, flyT: 99, fr: 1.6,
    body: 0x7b6d60, belly: 0x9a8c7c, wing: 0x75685d, tip: 0x241f22, neckC: 0xece3cc, head: 0xf4e8b8, legC: 0x5f5f66, eye: 0x2a2220, beak: 0xc2ad8c, pouch: 0xe3a957, beakLen: 0.4, beakR: 0.042, span: 2.1, chord: 0.38, tail: [0.24, 0.14], tailC: 0x4c4138, pouchy: true,
  },
  goose: {
    len: 0.68, bw: 0.135, bh: 0.13, leg: 0.14, headR: 0.048, neck: [0.16, 0.22], tilt: -0.08, runT: 2.1, flyT: 99, fr: 2.2,
    body: 0x7c6a58, belly: 0xd8d0c2, wing: 0x6b5a4a, tip: 0x1e1d20, neckC: 0x18181d, head: 0x18181d, cheek: 0xf4f2ec, legC: 0x26262a, eye: 0x121010, beak: 0x1d1d22, beakLen: 0.068, beakR: 0.017, span: 1.25, chord: 0.22, tail: [0.16, 0.1], tailC: 0x1b1a1f,
  },
  conure: {
    len: 0.2, bw: 0.04, bh: 0.046, leg: 0.03, headR: 0.03, neck: [0.025, 0.03], tilt: -0.75, runT: 1.0, flyT: 99, fr: 5,
    body: 0x6fb53a, belly: 0xa9cc4c, wing: 0x62ab35, tip: 0x2f6fb4, neckC: 0x8c9a58, head: 0x5a5247, cheek: 0x9b8f7a, legC: 0x8a7a70, eye: 0x1a1210, beak: 0xdccaa8, beakLen: 0.022, beakR: 0.013, span: 0.17, chord: 0.06, tail: [0.13, 0.03], tailC: 0x7a2630, hook: true,
  },
};

function birdBuild(B, b) {
  const by = B.leg + B.bh * 0.95, Lh = B.len / 2, bw = B.bw, bh = B.bh, c = B.body;
  const rows = [[-Lh, by + bh * 0.2, 0, 0, c], [-Lh * 0.88, by + bh * 0.22, bw * 0.4, bh * 0.4, c], [-Lh * 0.5, by + bh * 0.1, bw * 0.88, bh * 0.88, c], [0, by, bw, bh, c], [Lh * 0.5, by + bh * 0.12, bw * 0.95, bh * 0.98, B.belly], [Lh * 0.85, by + bh * 0.32, bw * 0.62, bh * 0.7, B.neckC], [Lh * 1.02, by + bh * 0.5, 0, 0, B.neckC]];
  b.loft(rows.map(r => ({ p: [0, r[1], r[0]], r: [r[2], r[3]], c: r[4] })), 9, { axis: 'z', n: 2.2 });
  b.sph([0, by - bh * 0.28, Lh * 0.1], [bw * 0.82, bh * 0.78, Lh * 0.72], B.belly, ROOT, { w: 8, h: 5 });
  // neck + head
  const nb = [0, by + bh * 0.45, Lh * 0.78], nl = B.neck[0], nh = B.neck[1];
  const hz = nb[2] + nl * 0.55 + B.headR * 0.4, hy = nb[1] + nh + B.headR * 0.6;
  const pel = !!B.pouchy;
  const np = pel ? [nb, [0, nb[1] + nh * 0.25, nb[2] - nl * 0.3], [0, nb[1] + nh * 0.6, nb[2] - nl * 0.2], [0, hy - B.headR * 0.4, hz - B.headR * 0.8]] : [nb, [0, nb[1] + nh * 0.5, nb[2] + nl * 0.35], [0, hy - B.headR * 0.5, hz - B.headR * 0.4]];
  const nr = pel ? [bw * 0.5, B.headR * 0.8, B.headR * 0.7, B.headR * 0.65] : [bw * 0.55, B.headR * 0.95, B.headR * 0.85];
  b.add(tube(np, nr, B.neckC, 7), { bone: NECK, blend: { a: ROOT, b: NECK, axis: 1, from: nb[1] - 0.001, to: nb[1] + nh * 0.35 } });
  b.sph([0, hy, hz], [B.headR, B.headR * 1.02, B.headR * 1.1], B.head, HEAD, { w: 8, h: 6, ao: 0.08 });
  if (B.cheek) for (const sd of [1, -1]) b.sph([sd * B.headR * 0.55, hy - B.headR * 0.25, hz + B.headR * 0.35], [B.headR * 0.5, B.headR * 0.5, B.headR * 0.5], B.cheek, HEAD, { w: 6, h: 4 });
  if (B.cheek) b.sph([0, hy + B.headR * 0.2, hz - B.headR * 0.1], [B.headR * 0.95, B.headR * 0.7, B.headR * 1.0], B.head, HEAD, { w: 7, h: 4 });
  for (const sd of [1, -1]) b.sph([sd * B.headR * 0.86, hy + B.headR * 0.15, hz + B.headR * 0.45], B.headR * 0.17, B.eye, HEAD, { w: 5, h: 4, ao: 0 });
  // beak
  const bz = hz + B.headR * 0.85, bl = B.beakLen, br = B.beakR;
  if (pel) {
    b.loft([{ p: [0, hy - B.headR * 0.1, bz - 0.01], r: [br * 1.1, br * 0.8], c: B.beak }, { p: [0, hy - B.headR * 0.15, bz + bl * 0.5], r: [br * 0.8, br * 0.5], c: B.beak }, { p: [0, hy - B.headR * 0.2, bz + bl * 0.95], r: [br * 0.3, br * 0.3], c: B.beak }, { p: [0, hy - B.headR * 0.45, bz + bl * 1.02], r: [0.012, 0.016], c: 0x6a5a40 }, { p: [0, hy - B.headR * 0.5, bz + bl * 1.02], r: [0, 0], c: 0x6a5a40 }], 6, { axis: 'z', bone: HEAD });
    b.loft([{ p: [0, hy - B.headR * 0.55, bz - 0.01], r: [br * 1.0, br * 0.3], c: B.beak }, { p: [0, hy - B.headR * 1.0, bz + bl * 0.4], r: [br * 0.9, br * 1.0], c: B.pouch }, { p: [0, hy - B.headR * 0.9, bz + bl * 0.75], r: [br * 0.55, br * 0.55], c: B.pouch }, { p: [0, hy - B.headR * 0.55, bz + bl * 0.98], r: [br * 0.12, br * 0.1], c: B.beak }, { p: [0, hy - B.headR * 0.55, bz + bl * 1.0], r: [0, 0], c: B.beak }], 6, { axis: 'z', bone: JAW });
  } else {
    b.cone([0, hy - B.headR * 0.12, bz + bl * 0.45], br, bl, B.beak, HEAD, { seg: 6, r: [Math.PI / 2, 0, 0], ao: 0.05 });
    if (B.beakSpot) b.sph([0, hy - B.headR * 0.3, bz + bl * 0.9], [br * 0.3, br * 0.3, br * 0.3], B.beakSpot, HEAD, { w: 4, h: 3, ao: 0 });
    if (B.hook) b.sph([0, hy - B.headR * 0.12, bz + bl * 0.1], [br * 0.9, br * 1.0, bl * 0.7], B.beak, HEAD, { w: 6, h: 4 });
    b.sph([0, hy - B.headR * 0.38, bz + bl * 0.15], [br * 0.8, br * 0.45, bl * 0.55], shade(B.beak, 0.8), JAW, { w: 5, h: 3, ao: 0.05 });
  }
  // legs
  for (const sd of [1, -1]) {
    const lx = sd * bw * 0.4, U = sd > 0 ? LGL : LGR, lr = Math.max(0.006, B.bh * 0.09);
    b.add(tube([[lx, by - bh * 0.35, 0], [lx, B.leg * 0.55, 0.004], [lx, 0.012, 0.01]], [lr * 1.6, lr, lr], B.legC, 5), { bone: U });
    b.sph([lx, 0.008, 0.03 + B.bh * 0.12], [lr * 2.6, 0.007, B.bh * 0.55], B.legC, U, { w: 5, h: 3, ao: 0.05 });
  }
  // tail
  b.sph([0, by + bh * 0.15, -Lh - B.tail[0] * 0.38], [B.tail[1], 0.01 + bh * 0.05, B.tail[0] * 0.55], B.tailC, TAIL, { w: 7, h: 4, r: [-0.12, 0, 0] });
  // wings (spread rest pose; folded by rotation)
  for (const sd of [1, -1]) {
    const x0 = sd * bw * 0.8, sp = B.span / 2, ch = B.chord / 2, y = by + bh * 0.32, zc = Lh * 0.08;
    const S = (t, a, bb, cc, dz) => ({ p: [x0 + sd * sp * t, y - t * bh * 0.2, zc - dz * ch], r: [a, bb], c: cc });
    const wc = B.wing, tipc = B.tip || shade(B.wing, 0.6);
    const rowsW = [S(0, ch * 0.55, bh * 0.25, wc, 0), S(0.25, ch * 0.9, bh * 0.14, wc, 0.2), S(0.6, ch * 0.75, bh * 0.09, B.bar ? B.wing : wc, 0.5), S(0.9, ch * 0.45, bh * 0.05, tipc, 0.9), S(1.0, 0, 0, tipc, 1.1)];
    b.loft(rowsW, 7, { axis: 'x', bone: sd > 0 ? WL : WR });
    if (B.bar) b.box([x0 + sd * sp * 0.32, y + 0.002 - 0.01, zc - ch * 0.05], [sp * 0.5, 0.004, 0.012], B.bar, sd > 0 ? WL : WR, { ao: 0 });
  }
  return { by, Lh, hy, hz, x0: bw * 0.8, wy: by + bh * 0.32, wz: Lh * 0.08, nb, legx: bw * 0.4, legy: by - bh * 0.35 };
}

const geoCache = new Map();
const BPOSES = { idle: 1, walk: 1, run: 1, sit: 1, sleep: 1, fly: 1, eat: 1 };

export function makeBird(kind) {
  const B = BIRD[kind];
  let c = geoCache.get(kind);
  if (!c) { const b = new Builder(), info = birdBuild(B, b); c = { geo: b.build(true), info }; geoCache.set(kind, c); }
  const I = c.info, by = I.by;
  const defs = [
    { n: 'root', par: -1, p: [0, by, 0] }, { n: 'neck', par: 0, p: I.nb }, { n: 'head', par: 1, p: [0, I.hy - B.headR * 0.6, I.hz - B.headR * 0.5] }, { n: 'wl', par: 0, p: [I.x0, I.wy, I.wz] }, { n: 'wr', par: 0, p: [-I.x0, I.wy, I.wz] },
    { n: 'tail', par: 0, p: [0, by + B.bh * 0.15, -I.Lh * 0.9] }, { n: 'lgl', par: 0, p: [I.legx, I.legy, 0] }, { n: 'lgr', par: 0, p: [-I.legx, I.legy, 0] }, { n: 'jaw', par: 2, p: [0, I.hy - B.headR * 0.3, I.hz + B.headR * 0.5] },
  ];
  const g = new THREE.Group(); g.name = kind;
  const { mesh, bones } = skinnedMesh(c.geo, MAT.vc, defs, 1.6);
  bones[WL].rotation.order = 'YXZ'; bones[WR].rotation.order = 'YXZ';
  g.add(mesh);
  const u = g.userData;
  const mouth = new THREE.Group(); mouth.position.set(0, -B.headR * 0.2, B.headR * 0.5 + B.beakLen); bones[HEAD].add(mouth);
  u.head = bones[HEAD]; u.mouth = mouth; u.kind = kind; u.mesh = mesh; u.tris = c.geo.userData.tris;
  u.dims = { w: Math.max(B.span * 0.4, B.bw * 2), l: B.len + B.tail[0] * 0.5 + B.beakLen, h: I.hy + B.headR };
  u.wingSpan = B.span; u.pose = 'idle';
  const R = new Float32Array(NB * 3), cur = new Float32Array(NB * 3);
  const st = { t: Math.random() * 30, ph: 0, y: by, cy: by, z: 0, cz: 0, rx: B.tilt, crx: B.tilt, rz: 0, crz: 0, pose: 'idle', nextPeck: 1 + Math.random() * 3 };
  cur[WL * 3 + 1] = 1.3; cur[WR * 3 + 1] = -1.3; cur[WL * 3] = 1.5; cur[WR * 3] = -1.5;
  const rot = (i, x, y, z) => { R[i * 3] = x; R[i * 3 + 1] = y; R[i * 3 + 2] = z; };
  const fold = () => { rot(WL, 1.5, 1.3, -0.05); rot(WR, -1.5, -1.3, 0.05); };
  u.setPose = n => { if (!BPOSES[n]) n = 'idle'; st.pose = n; u.pose = n; };
  u.animate = (dt, speed = 0) => {
    if (dt > 0.1) dt = 0.1;
    st.t += dt; const t = st.t;
    let pose = st.pose;
    if (pose === 'idle' || pose === 'walk' || pose === 'run') pose = speed > B.runT ? 'run' : (speed > 0.15 ? 'walk' : 'idle');
    if (pose === 'walk' || pose === 'run') st.ph += dt * Math.min(5, (0.8 + speed * B.fr * 0.9)) * TAU * (pose === 'run' ? 1.3 : 1);
    else if (pose === 'fly') st.ph += dt * (B.fr * 2.2 + 2) * TAU * (B.span > 1 ? 0.35 : 0.9);
    const ph = st.ph;
    R.fill(0); fold();
    let ty = by, trx = B.tilt, trz = 0, tz = 0;
    switch (pose) {
      case 'idle': {
        rot(NECK, Math.sin(t * 1.3) * 0.08 + 0.1, Math.sin(t * 0.6) * 0.5 + Math.sin(t * 1.9) * 0.15, 0);
        rot(HEAD, Math.sin(t * 2.1) * 0.08, 0, 0);
        const peck = t > st.nextPeck;
        if (peck) { const k = (t - st.nextPeck) / 0.5; if (k < 1) { rot(NECK, (B.span > 1 ? 0.3 : 0.7) * Math.sin(k * Math.PI), 0, 0); } else st.nextPeck = t + 1.5 + Math.random() * 4; }
        rot(TAIL, Math.sin(t * 0.8) * 0.05, Math.sin(t * 0.5) * 0.15, 0); ty += Math.sin(t * 2.0) * 0.002;
        break;
      }
      case 'walk': case 'run': {
        const run = pose === 'run', A = run ? 0.8 : 0.55;
        rot(LGL, Math.sin(ph) * A, 0, 0); rot(LGR, -Math.sin(ph) * A, 0, 0);
        rot(NECK, Math.sin(ph) * 0.3 + 0.05, 0, 0); rot(HEAD, -Math.sin(ph) * 0.25, 0, 0);
        ty = by + Math.abs(Math.cos(ph)) * 0.01 * (B.leg / 0.1 + 0.5); trz = Math.sin(ph) * 0.04; trx = B.tilt + (run ? -0.1 : 0);
        rot(TAIL, Math.cos(ph * 2) * 0.1, 0, 0);
        if (run && B.span > 0.4) { rot(WL, 1.1, 1.0, 0.2 * Math.sin(ph * 2)); rot(WR, -1.1, -1.0, -0.2 * Math.sin(ph * 2)); }
        break;
      }
      case 'fly': {
        const f = Math.sin(ph), f2 = Math.sin(ph - 0.7);
        rot(WL, 0, 0.35 + 0.0, 0.85 * f); rot(WR, 0, -0.35, -0.85 * f);
        rot(LGL, -1.3, 0, 0); rot(LGR, -1.3, 0, 0); rot(NECK, -0.15, 0, 0); rot(TAIL, 0.1 + f2 * 0.1, 0, 0);
        trx = B.tilt * 0.3 - 0.12; ty = by + 0.012 + f * 0.015 * (B.span > 1 ? 3 : 1); tz = 0;
        break;
      }
      case 'sit': {
        ty = by - B.leg * 0.75; rot(LGL, -1.3, 0, 0); rot(LGR, -1.3, 0, 0);
        rot(NECK, Math.sin(t * 1.3) * 0.06 + 0.3, Math.sin(t * 0.5) * 0.4, 0); rot(HEAD, 0, 0, 0); rot(TAIL, 0.1, 0, 0); trx = B.tilt * 0.8;
        break;
      }
      case 'sleep': {
        ty = by - B.leg * 0.75; rot(LGL, -1.3, 0, 0); rot(LGR, -1.3, 0, 0);
        rot(NECK, 1.0, 0.3, 0); rot(HEAD, 0.6, 2.3, 0); trx = B.tilt * 0.5; ty += Math.sin(t * 1.5) * 0.002;
        break;
      }
      case 'eat': {
        const pk = Math.max(0, Math.sin(t * 6));
        rot(NECK, 0.8 + pk * 0.3, 0, 0); rot(HEAD, 0.3 + pk * 0.2, 0, 0); rot(JAW, pk * 0.3, 0, 0); trx = B.tilt + 0.15;
        break;
      }
    }
    const kk = 1 - Math.exp(-14 * dt);
    for (let i = 0; i < NB; i++) {
      const o = i * 3; cur[o] += (R[o] - cur[o]) * kk; cur[o + 1] += (R[o + 1] - cur[o + 1]) * kk; cur[o + 2] += (R[o + 2] - cur[o + 2]) * kk;
      if (i) bones[i].rotation.set(cur[o], cur[o + 1], cur[o + 2]);
    }
    st.cy += (ty - st.cy) * kk; st.crx += (trx - st.crx) * kk; st.crz += (trz - st.crz) * kk;
    bones[0].position.set(0, st.cy, 0); bones[0].rotation.set(st.crx, 0, st.crz);
  };
  for (let i = 0; i < 20; i++) u.animate(0.05, 0);
  return g;
}

// ---------------------------------------------------------------- sea lion
const SL_ROOT = 0, SL_HEAD = 1, SL_JAW = 2, SL_FL = 3, SL_FR = 4, SL_TAIL = 5, SL_NB = 6;
let slGeo = null;
function sealionBuild(b) {
  const c = 0x5c4331, lt = 0x8c6b4a, dk = 0x3d2c20, by = 0.34;
  const rows = [[-0.88, by - 0.08, 0, 0, c], [-0.8, by - 0.07, 0.06, 0.07, c], [-0.55, by - 0.04, 0.15, 0.17, c], [-0.15, by, 0.23, 0.26, c], [0.25, by + 0.04, 0.24, 0.27, lt], [0.55, by + 0.09, 0.18, 0.22, lt], [0.7, by + 0.13, 0, 0, c]];
  b.loft(rows.map(r => ({ p: [0, r[1], r[0]], r: [r[2], r[3]], c: r[4] })), 11, { axis: 'z', n: 2.2 });
  // neck + head
  b.loft([{ p: [0, by + 0.08, 0.4], r: [0.17, 0.2], c: lt }, { p: [0, by + 0.25, 0.58], r: [0.125, 0.15], c }, { p: [0, by + 0.42, 0.7], r: [0.105, 0.115], c }, { p: [0, by + 0.52, 0.76], r: [0.1, 0.1], c }], 8, { axis: 'z', blend: { a: SL_ROOT, b: SL_HEAD, axis: 2, from: 0.38, to: 0.6 } });
  const hy = by + 0.56, hz = 0.82;
  b.sph([0, hy, hz], [0.115, 0.12, 0.135], c, SL_HEAD, { w: 8, h: 6, ao: 0.08 });
  b.loft([{ p: [0, hy - 0.03, hz + 0.08], r: [0.08, 0.07], c }, { p: [0, hy - 0.05, hz + 0.19], r: [0.063, 0.052], c: lt }, { p: [0, hy - 0.055, hz + 0.27], r: [0.04, 0.036], c: lt }, { p: [0, hy - 0.055, hz + 0.285], r: [0, 0], c: dk }], 8, { axis: 'z', bone: SL_HEAD });
  b.sph([0, hy - 0.092, hz + 0.15], [0.042, 0.018, 0.12], lt, SL_JAW, { w: 6, h: 3, ao: 0.1 });
  b.sph([0, hy - 0.04, hz + 0.285], [0.03, 0.024, 0.02], 0x120e0c, SL_HEAD, { w: 5, h: 4, ao: 0 });
  for (const sd of [1, -1]) {
    b.sph([sd * 0.065, hy + 0.03, hz + 0.09], [0.02, 0.024, 0.016], 0x0d0807, SL_HEAD, { w: 5, h: 4, ao: 0 });
    b.sph([sd * 0.115, hy + 0.0, hz - 0.04], [0.014, 0.034, 0.024], dk, SL_HEAD, { w: 4, h: 4 });
    for (let k = 0; k < 3; k++) b.box([sd * 0.08, hy - 0.05 - k * 0.006, hz + 0.22], [0.14, 0.0015, 0.0015], 0xe8e0d0, SL_HEAD, { r: [0, sd * (-0.2 - k * 0.15), 0], ao: 0 });
  }
  // flippers
  for (const sd of [1, -1]) {
    const bn = sd > 0 ? SL_FL : SL_FR;
    b.loft([{ p: [sd * 0.24, by - 0.1, 0.34], r: [0.06, 0.03], c: dk }, { p: [sd * 0.4, by - 0.19, 0.28], r: [0.075, 0.018], c: dk }, { p: [sd * 0.55, by - 0.25, 0.2], r: [0.05, 0.012], c: dk }, { p: [sd * 0.62, by - 0.27, 0.14], r: [0, 0], c: dk }], 6, { axis: 'x', bone: bn });
  }
  // rear flippers (together)
  for (const sd of [1, -1]) b.loft([{ p: [sd * 0.03, by - 0.1, -0.78], r: [0.04, 0.03], c }, { p: [sd * 0.12, by - 0.12, -0.98], r: [0.075, 0.016], c: dk }, { p: [sd * 0.2, by - 0.12, -1.12], r: [0.06, 0.01], c: dk }, { p: [sd * 0.22, by - 0.12, -1.16], r: [0, 0], c: dk }], 6, { axis: 'z', bone: SL_TAIL });
  return { by, hy, hz };
}

export function makeSealion() {
  if (!slGeo) { const b = new Builder(); const info = sealionBuild(b); slGeo = { geo: b.build(true), info }; }
  const { geo, info } = slGeo, by = info.by;
  const defs = [{ n: 'root', par: -1, p: [0, by, 0] }, { n: 'head', par: 0, p: [0, by + 0.3, 0.6] }, { n: 'jaw', par: 1, p: [0, info.hy - 0.07, info.hz + 0.05] }, { n: 'fl', par: 0, p: [0.24, by - 0.1, 0.34] }, { n: 'fr', par: 0, p: [-0.24, by - 0.1, 0.34] }, { n: 'tail', par: 0, p: [0, by - 0.1, -0.8] }];
  const g = new THREE.Group(); g.name = 'sealion';
  const { mesh, bones } = skinnedMesh(geo, MAT.vc, defs, 1.4);
  g.add(mesh);
  const u = g.userData, mouth = new THREE.Group(); mouth.position.set(0, -0.04, 0.25); bones[SL_HEAD].add(mouth);
  u.head = bones[SL_HEAD]; u.mouth = mouth; u.mesh = mesh; u.dims = { w: 1.3, l: 2.1, h: 1.0 }; u.kind = 'sealion'; u.tris = geo.userData.tris; u.pose = 'idle';
  const R = new Float32Array(SL_NB * 3), cur = new Float32Array(SL_NB * 3);
  const st = { t: Math.random() * 30, ph: 0, pose: 'idle', cy: by, crx: -0.3, crz: 0 };
  const rot = (i, x, y, z) => { R[i * 3] = x; R[i * 3 + 1] = y; R[i * 3 + 2] = z; };
  u.setPose = n => { if (!BPOSES[n]) n = 'idle'; st.pose = n; u.pose = n; };
  u.animate = (dt, speed = 0) => {
    if (dt > 0.1) dt = 0.1;
    st.t += dt; const t = st.t;
    let pose = st.pose;
    if (pose === 'idle' || pose === 'walk' || pose === 'run') pose = speed > 2.6 ? 'run' : (speed > 0.12 ? 'walk' : 'idle');
    if (pose === 'walk' || pose === 'run') st.ph += dt * (1.2 + speed * 0.7) * TAU * (pose === 'run' ? 0.9 : 1);
    const ph = st.ph;
    R.fill(0);
    let ty = by, trx = -0.35, trz = 0;
    switch (pose) {
      case 'idle': {
        rot(SL_HEAD, 0.1 + Math.sin(t * 0.8) * 0.06, Math.sin(t * 0.45) * 0.5, Math.sin(t * 0.6) * 0.05);
        rot(SL_FL, 0.1, 0, 0.25 + Math.sin(t * 0.7) * 0.05); rot(SL_FR, 0.1, 0, -0.25 - Math.sin(t * 0.7) * 0.05); rot(SL_TAIL, 0, Math.sin(t * 0.4) * 0.1, 0);
        ty = by + Math.sin(t * 1.6) * 0.008; break;
      }
      case 'walk': case 'run': {
        const run = pose === 'run';
        trx = run ? -0.25 : -0.4; trz = Math.sin(ph) * 0.07; ty = by + Math.abs(Math.sin(ph)) * 0.02 + 0.02;
        rot(SL_FL, Math.sin(ph) * 0.6 + 0.3, 0, 0.5 + Math.max(0, Math.cos(ph)) * 0.5); rot(SL_FR, -Math.sin(ph) * 0.6 + 0.3, 0, -0.5 - Math.max(0, -Math.cos(ph)) * 0.5);
        rot(SL_HEAD, 0.1 - Math.abs(Math.sin(ph)) * 0.1, Math.sin(ph) * 0.2, 0); rot(SL_TAIL, 0, Math.sin(ph) * 0.35, 0);
        break;
      }
      case 'sit': {
        trx = -0.75; ty = by + 0.1; rot(SL_HEAD, 0.3 + Math.sin(t * 0.9) * 0.05, Math.sin(t * 0.4) * 0.4, 0); rot(SL_FL, 0.4, 0, 0.5); rot(SL_FR, 0.4, 0, -0.5); break;
      }
      case 'sleep': {
        trx = 0.0; ty = by - 0.1; rot(SL_HEAD, 0.5, 0.7, 0.2); rot(SL_FL, 0, 0, 0.9); rot(SL_FR, 0, 0, -0.9); ty += Math.sin(t * 1.2) * 0.008; break;
      }
      case 'eat': { trx = -0.15; rot(SL_HEAD, 0.8 + Math.sin(t * 4) * 0.1, 0, 0); rot(SL_JAW, Math.max(0, Math.sin(t * 8)) * 0.25, 0, 0); rot(SL_FL, 0.2, 0, 0.4); rot(SL_FR, 0.2, 0, -0.4); break; }
      case 'fly': { trx = -0.2; ty = by + 0.05; rot(SL_FL, 0, 0, 0.8); rot(SL_FR, 0, 0, -0.8); break; }
    }
    const kk = 1 - Math.exp(-10 * dt);
    for (let i = 0; i < SL_NB; i++) {
      const o = i * 3; cur[o] += (R[o] - cur[o]) * kk; cur[o + 1] += (R[o + 1] - cur[o + 1]) * kk; cur[o + 2] += (R[o + 2] - cur[o + 2]) * kk;
      if (i) bones[i].rotation.set(cur[o], cur[o + 1], cur[o + 2]);
    }
    st.cy += (ty - st.cy) * kk; st.crx += (trx - st.crx) * kk; st.crz += (trz - st.crz) * kk;
    bones[0].position.set(0, st.cy, 0); bones[0].rotation.set(st.crx, 0, st.crz);
  };
  for (let i = 0; i < 20; i++) u.animate(0.05, 0);
  return g;
}
