// People: makePerson / makeHero. One skinned mesh per person (merged, vertex coloured), 12 bones, allocation-free animate().
import * as THREE from 'three';
import { Builder, S, MAT, skinnedMesh, mkRng, col, shade, mixCol, TAU } from './util.js';

const SKINS = [0xf2cfae, 0xe8b996, 0xd9a47c, 0xc08457, 0x9a6642, 0x75482d, 0x553420, 0xf6dcc2];
const HAIRS = [0x1b1411, 0x2e1d14, 0x4a2f1d, 0x7a4a26, 0xa9743a, 0xd4ae6a, 0x8d3b24, 0x2a2a33, 0xbdbdc4, 0x3b2a52];
const TOPS = [0x6b3fa0, 0xff8a2a, 0x2f7f86, 0xb9a3e3, 0x3e5c9a, 0xe9d8a6, 0x7d9b3a, 0xe2762b, 0x4b3a6b, 0x8fb3d9, 0xf0b44c, 0x2c2c3a];
const BOTTOMS = [0x2c2c3a, 0x3b4a6b, 0x4a3d33, 0x55506b, 0x6d7a8c, 0x241e2e, 0x7a6a56, 0x35523f];
const SHOES = [0x1e1a22, 0x3b2a22, 0xf0f0f0, 0x5b2a86, 0x2b3a55];

// bone indices
const HIPS = 0, CHEST = 1, HEAD = 2, HAIR = 3, ALU = 4, ALL = 5, ARU = 6, ARL = 7, LLU = 8, LLL = 9, RLU = 10, RLL = 11, NB = 12;

// outfit presets (colors are defaults; opts override)
const OUT = {
  suit: { top: 0x2c2c3a, bottom: 0x2c2c3a, shirt: 0xf4f0ea, sleeves: 'long', legs: 'long', tie: true, collar: true },
  casual: { sleeves: 'short', legs: 'long' },
  hoodie: { sleeves: 'long', legs: 'long', hood: true },
  coat: { sleeves: 'long', legs: 'long', coat: true },
  dress: { sleeves: 'short', legs: 'skirt', dress: true },
  uniform: { top: 0x8fb3d9, bottom: 0x2b3a55, sleeves: 'short', legs: 'long', collar: true, belt: true },
  tourist: { top: 0xff8a2a, bottom: 0xd9c9a3, sleeves: 'short', legs: 'shorts', hat: 'cap', acc: ['bag'], hawaii: true },
  hipster: { top: 0x7d9b3a, bottom: 0x35373f, sleeves: 'long', legs: 'long', acc: ['glasses'], hat: 'beanie', plaid: true },
  punk: { top: 0x1c1822, bottom: 0x241e2e, sleeves: 'long', legs: 'long', studs: true, mohawk: true },
  chef: { top: 0xf5f2ea, bottom: 0x3a3a46, sleeves: 'long', legs: 'long', chef: true },
  cop: { top: 0x24345a, bottom: 0x1d2742, sleeves: 'short', legs: 'long', hat: 'copcap', belt: true, badge: true, collar: true },
  dj: { top: 0x1c1822, bottom: 0x2c2c3a, sleeves: 'short', legs: 'long', acc: ['headphones'], jacket: 0x7b3fd0 },
  // full-body wolf suit with the costume head carried in the left hand (accessory 'wolfhead')
  mascot: { top: 0x8a8d96, bottom: 0x8a8d96, shoes: 0x4a4c54, sleeves: 'long', legs: 'long', mascot: true, acc: ['wolfhead'] },
};

const geoCache = new Map();
const _e = new THREE.Euler();

function resolve(o) {
  const R = mkRng(o.seed);
  const female = o.female != null ? !!o.female : R() < 0.5;
  const outfit = o.outfit || (female ? R.pick(['casual', 'casual', 'hoodie', 'coat', 'dress', 'suit', 'hipster']) : R.pick(['casual', 'casual', 'hoodie', 'coat', 'suit', 'hipster', 'tourist']));
  const P = OUT[outfit] || OUT.casual;
  const a = { female, outfit, P };
  a.skin = o.skin != null ? o.skin : R.pick(SKINS);
  a.hairStyle = o.hairStyle || (female ? R.pick(['bob', 'long', 'long', 'bun', 'curly', 'ponytail', 'short']) : R.pick(['short', 'short', 'short', 'curly', 'bald', 'ponytail']));
  a.hair = o.hair != null ? o.hair : R.pick(HAIRS);
  a.top = o.top != null ? o.top : (P.top != null ? P.top : R.pick(TOPS));
  a.bottom = o.bottom != null ? o.bottom : (P.bottom != null ? P.bottom : R.pick(BOTTOMS));
  a.shoes = o.shoes != null ? o.shoes : (P.shoes != null ? P.shoes : R.pick(SHOES));
  a.hat = o.hat !== undefined ? o.hat : (P.hat || (P.chef ? 'chef' : null));
  a.acc = (o.accessories || P.acc || []).slice();
  if (P.hat && o.hat === undefined) a.hat = P.hat;
  a.hairLen = o.hairLen || 1;
  a.accent = o.accent != null ? o.accent : 0xff8a2a;
  a.lip = female ? mixCol(a.skin, 0xb04a5a, 0.55).getHex() : mixCol(a.skin, 0x6a3a30, 0.35).getHex();
  return a;
}

function buildGeo(a) {
  const f = a.female, P = a.P, b = new Builder();
  const hipY = f ? 0.8 : 0.86, kneeY = hipY * 0.5, HY = hipY + 0.7, neckY = hipY + 0.58;
  const skin = a.skin, skinD = shade(skin, 0.86);
  const topC = P.jacket != null ? P.jacket : a.top, shirtC = P.shirt != null ? P.shirt : a.top;
  const longSl = P.sleeves === 'long';
  const legCol = P.legs === 'skirt' ? skin : (P.legs === 'shorts' ? a.bottom : a.bottom);
  const skirt = P.legs === 'skirt';
  const lowerCol = P.dress ? a.top : a.bottom;

  // ---- torso (pelvis + chest blended at the waist)
  const fw = f ? 1 : 1.12; // width factor
  const sec = (dy, A, B, c, zo = 0) => ({ p: [0, hipY + dy, zo], r: [A * (dy > 0.3 ? fw : 1 + (fw - 1) * 0.5), B], c, n: 2.3 });
  const lc = lowerCol, tc = P.coat ? a.top : topC;
  const waistC = (P.dress || P.coat) ? tc : lc;
  const torso = [
    { p: [0, hipY - 0.17, 0], r: [0, 0], c: lc },
    sec(-0.13, 0.095, 0.085, lc), sec(-0.05, f ? 0.155 : 0.15, 0.105, lc), sec(0.04, f ? 0.172 : 0.165, 0.115, lc),
    sec(0.13, f ? 0.138 : 0.15, 0.095, waistC), sec(0.14, f ? 0.138 : 0.15, 0.095, tc),
    sec(0.27, f ? 0.138 : 0.16, 0.105, tc, 0.005), sec(0.37, f ? 0.148 : 0.172, 0.112, tc, 0.01),
    sec(0.46, f ? 0.158 : 0.185, 0.098, tc), sec(0.53, f ? 0.15 : 0.18, 0.082, tc),
    { p: [0, hipY + 0.565, 0], r: [0.06, 0.055], c: skin, n: 2 }, { p: [0, hipY + 0.58, 0], r: [0, 0], c: skin },
  ];
  b.loft(torso, 10, { blend: { a: HIPS, b: CHEST, axis: 1, from: hipY + 0.06, to: hipY + 0.2 } });
  // neck
  b.cyl([0, neckY + 0.015, 0], 0.042, 0.05, 0.1, skin, CHEST, { seg: 8, open: true });

  // ---- shirt detail
  if (P.collar || P.tie || a.top !== P.shirt && P.shirt != null) {
    // V of shirt under jacket
    b.sph([0, hipY + 0.45, 0.083], [0.05, 0.1, 0.03], shirtC, CHEST, { w: 8, h: 6 });
  }
  if (P.tie) b.box([0, hipY + 0.38, 0.115], [0.034, 0.22, 0.014], a.accent, CHEST, { ao: 0 });
  if (P.collar) { b.box([-0.04, hipY + 0.55, 0.06], [0.05, 0.02, 0.04], shirtC, CHEST, { r: [0, 0, 0.4] }); b.box([0.04, hipY + 0.55, 0.06], [0.05, 0.02, 0.04], shirtC, CHEST, { r: [0, 0, -0.4] }); }
  if (P.belt) b.cyl([0, hipY + 0.12, 0], 0.152 * (f ? 1 : 1.05), 0.152 * (f ? 1 : 1.05), 0.035, 0x1b1b20, CHEST, { seg: 12, s: [1, 1, 0.72] });
  if (P.badge) b.sph([0.08, hipY + 0.42, 0.095], [0.022, 0.026, 0.01], 0xe8c25a, CHEST, { w: 6, h: 4 });
  if (P.studs) for (let i = 0; i < 4; i++) b.sph([(i < 2 ? -1 : 1) * 0.17, hipY + 0.52 + (i % 2) * 0.01, 0.01 - (i % 2) * 0.02], 0.014, 0xd9d9e6, i < 2 ? ARU : ALU, { w: 5, h: 4 });
  if (P.hawaii) { for (let i = 0; i < 5; i++) b.sph([Math.sin(i * 2.4) * 0.09, hipY + 0.22 + i * 0.07, 0.1], 0.02, i % 2 ? 0xffe27a : 0x3dbfa0, CHEST, { w: 5, h: 4 }); }
  if (P.plaid) { for (let i = 0; i < 3; i++) b.box([0, hipY + 0.2 + i * 0.12, 0.101], [0.27, 0.014, 0.006], shade(a.top, 0.7), CHEST, { ao: 0 }); }
  if (P.mascot) {
    const belly = 0xdcd6c8;
    b.sph([0, hipY + 0.27, 0.088], [0.115, 0.2, 0.04], belly, CHEST, { w: 8, h: 6 });
    b.torus([0, neckY - 0.005, 0], 0.075, 0.034, shade(a.top, 1.12), CHEST, { rs: 6, ts: 10, r: [Math.PI / 2, 0, 0] });
    b.loft([
      { p: [0, hipY - 0.02, -0.11], r: [0.05, 0.05], c: a.top }, { p: [0, hipY - 0.16, -0.22], r: [0.075, 0.07], c: a.top },
      { p: [0, hipY - 0.34, -0.3], r: [0.07, 0.065], c: a.top }, { p: [0, hipY - 0.48, -0.32], r: [0.045, 0.045], c: belly }, { p: [0, hipY - 0.54, -0.31], r: [0, 0], c: belly },
    ], 7, { bone: HIPS });
  }

  // coat / skirt over the hips
  if (P.coat) {
    const hem = kneeY + 0.1, cc = a.top;
    b.loft([
      { p: [0, hipY + 0.5, 0], r: [0.168 * fw, 0.108], c: cc, n: 2.2 }, { p: [0, hipY + 0.3, 0], r: [0.158, 0.118], c: cc, n: 2.2 }, { p: [0, hipY + 0.12, 0], r: [0.17, 0.125], c: cc, n: 2.2 },
      { p: [0, (hipY + hem) * 0.5 - 0.02, 0], r: [0.215, 0.158], c: cc, n: 2.2 }, { p: [0, hem, 0], r: [0.235, 0.17], c: shade(cc, 0.9), n: 2.2 },
    ], 12, { blend: { a: HIPS, b: CHEST, axis: 1, from: hipY + 0.06, to: hipY + 0.2 } });
    // lapels / opening
    b.sph([0, hipY + 0.3, 0.12], [0.02, 0.26, 0.03], shade(cc, 0.65), HIPS, { w: 5, h: 5 });
    b.cyl([0, hipY + 0.57, 0], 0.07, 0.085, 0.07, shade(cc, 0.9), CHEST, { seg: 10, open: true });
  }
  if (skirt) {
    const hem = P.dress ? kneeY + 0.12 : kneeY + 0.2, c = lc;
    b.loft([{ p: [0, hipY + 0.12, 0], r: [0.142, 0.1], c }, { p: [0, hipY - 0.02, 0], r: [0.19, 0.14], c }, { p: [0, (hipY + hem) * 0.5, 0], r: [0.235, 0.18], c }, { p: [0, hem, 0], r: [0.265, 0.205], c: shade(c, 0.9) }], 12, { bone: HIPS });
  }
  if (P.hood) {
    b.sph([0, neckY + 0.04, -0.075], [0.115, 0.075, 0.08], a.top, CHEST, { w: 9, h: 6 });
    b.sph([0, hipY + 0.13, 0.115], [0.1, 0.045, 0.04], shade(a.top, 0.85), HIPS, { w: 7, h: 5 });
  }

  // ---- legs
  const hw = f ? 0.085 : 0.092;
  const shortsEnd = kneeY + 0.12;
  for (let s = -1; s <= 1; s += 2) {
    const U = s > 0 ? LLU : RLU, L = s > 0 ? LLL : RLL, x = s * hw;
    const flare = P.legs === 'long' && !f && P.top === 0x24345a ? 0 : 0;
    const uc = P.legs === 'shorts' ? a.bottom : legCol;
    const wide = f && a.outfit === 'suit' ? 0.012 : 0;
    // upper leg
    const LG = 1.14, up = [{ p: [x, hipY - 0.03, 0], r: [0.1 * LG, 0.098 * LG], c: uc }, { p: [x, (hipY + kneeY) * 0.5, 0.004], r: [(0.083 + wide) * LG, (0.083 + wide) * LG], c: uc }, { p: [x, kneeY + 0.02, 0.008], r: [(0.064 + wide) * LG, (0.066 + wide) * LG], c: uc }, { p: [x, kneeY - 0.03, 0.005], r: [(0.062 + wide) * LG, (0.062 + wide) * LG], c: uc }];
    if (P.legs === 'shorts') { up[2].c = a.bottom; up[3].c = skin; }
    b.loft(up, 7, { bone: U });
    const ankle = 0.075;
    const lw = [{ p: [x, kneeY - 0.03, 0.005], r: [(0.062 + wide) * LG, (0.062 + wide) * LG], c: P.legs === 'shorts' ? skin : legCol }, { p: [x, kneeY * 0.5 + 0.06, -0.012], r: [(0.058 + wide) * LG, (0.06 + wide) * LG], c: P.legs === 'shorts' ? skin : legCol }, { p: [x, ankle + 0.04, -0.01], r: [(0.043 + wide) * LG, (0.045 + wide) * LG], c: P.legs === 'shorts' ? skin : legCol }, { p: [x, ankle - 0.01, -0.005], r: [0.045, 0.045], c: a.shoes }];
    b.loft(lw, 7, { bone: L });
    b.sph([x, 0.043, 0.05], [0.058, 0.047, 0.125], a.shoes, L, { w: 8, h: 5, ao: 0.1 });
    b.sph([x, 0.015, 0.04], [0.054, 0.015, 0.11], shade(a.shoes, 0.45), L, { w: 8, h: 3, ao: 0 });
  }

  // ---- arms
  const shX = (f ? 0.158 : 0.19) + 0.012, shY = hipY + 0.49;
  for (let s = -1; s <= 1; s += 2) {
    const U = s > 0 ? ALU : ARU, L = s > 0 ? ALL : ARL, x = s * shX;
    const jacketLong = longSl || P.jacket != null;
    const sleeveC = P.coat ? a.top : (P.hood ? a.top : (P.jacket != null ? P.jacket : (P.sleeves === 'long' ? a.top : skin)));
    const upC = (longSl || P.jacket != null) ? (P.coat ? a.top : topC) : (P.sleeves === 'short' ? (a.outfit === 'dress' ? skin : a.top) : skin);
    const loC = longSl || P.jacket != null ? (P.coat ? a.top : topC) : skin;
    const el = shY - 0.285, wr = shY - 0.55;
    const r0 = f ? 0.05 : 0.058;
    const shortC = P.sleeves === 'short' && !P.jacket ? (a.outfit === 'dress' ? skin : a.top) : upC;
    b.loft([{ p: [x, shY + 0.045, 0], r: [0, 0], c: shortC }, { p: [x, shY + 0.03, 0], r: [r0 * 0.9, r0 * 0.9], c: shortC }, { p: [x, shY - 0.04, 0], r: [r0 * 1.02, r0 * 1.02], c: shortC }, { p: [x + s * 0.004, el + 0.05, 0], r: [r0 * 0.86, r0 * 0.86], c: shortC }, { p: [x + s * 0.006, el, 0], r: [r0 * 0.78, r0 * 0.78], c: upC === skin ? skin : upC }], 7, { bone: U });
    const cuff = P.sleeves === 'long' || P.jacket != null ? (P.shirt != null ? P.shirt : loC) : skin;
    const hand = P.mascot ? shade(a.top, 0.6) : skin;
    b.loft([{ p: [x + s * 0.006, el, 0], r: [r0 * 0.78, r0 * 0.78], c: loC }, { p: [x + s * 0.008, el - 0.1, 0.006], r: [r0 * 0.72, r0 * 0.72], c: loC }, { p: [x + s * 0.01, wr + 0.03, 0.012], r: [r0 * 0.6, r0 * 0.6], c: loC }, { p: [x + s * 0.01, wr + 0.012, 0.012], r: [r0 * 0.56, r0 * 0.56], c: cuff }, { p: [x + s * 0.01, wr, 0.014], r: [0.04, 0.028], c: hand, n: 2 }, { p: [x + s * 0.01, wr - 0.05, 0.02], r: [0.048, 0.025], c: hand, n: 2 }, { p: [x + s * 0.01, wr - 0.085, 0.024], r: [0, 0], c: hand }], 7, { bone: L });
  }

  // ---- head
  b.sph([0, HY - 0.004, 0.002], [0.088, 0.112, 0.098], skin, HEAD, { w: 10, h: 8, ao: 0.05 });
  b.sph([-0.09, HY - 0.005, 0], [0.016, 0.028, 0.02], skinD, HEAD, { w: 5, h: 4 });
  b.sph([0.09, HY - 0.005, 0], [0.016, 0.028, 0.02], skinD, HEAD, { w: 5, h: 4 });
  b.sph([0, HY - 0.018, 0.1], [0.017, 0.02, 0.018], shade(skin, 0.95), HEAD, { w: 6, h: 4 }); // nose
  b.sph([-0.034, HY + 0.012, 0.087], [0.011, 0.014, 0.008], 0x1a1412, HEAD, { w: 5, h: 4, ao: 0 });
  b.sph([0.034, HY + 0.012, 0.087], [0.011, 0.014, 0.008], 0x1a1412, HEAD, { w: 5, h: 4, ao: 0 });
  b.sph([0, HY - 0.052, 0.088], [0.022, 0.007, 0.012], a.lip, HEAD, { w: 6, h: 4, ao: 0 });
  const brow = shade(a.hair, a.hairStyle === 'bald' ? 0.9 : 1);
  b.box([-0.034, HY + 0.04, 0.086], [0.033, 0.007, 0.01], brow, HEAD, { r: [0, 0.2, f ? 0.1 : 0.0], ao: 0 });
  b.box([0.034, HY + 0.04, 0.086], [0.033, 0.007, 0.01], brow, HEAD, { r: [0, -0.2, f ? -0.1 : 0.0], ao: 0 });

  hair(b, a, HY);
  hat(b, a, HY);
  accessories(b, a, HY, hipY, shY, skin);
  const HS = 1.14, py = neckY + 0.02;
  for (let v = 0; v < b.n; v++) {
    const bn = b.si[v * 4];
    if (b.sw[v * 4] === 1 && (bn === HEAD || bn === HAIR)) { b.pos[v * 3] *= HS; b.pos[v * 3 + 1] = py + (b.pos[v * 3 + 1] - py) * HS; b.pos[v * 3 + 2] *= HS; }
  }
  const HYs = py + (HY - py) * HS;
  return { geo: b.build(true), hipY, kneeY, HY: HYs, neckY, shY, top: py + (HY + 0.115 - py) * HS };
}

function hair(b, a, HY) {
  const h = a.hair, st = a.hairStyle, f = a.female;
  if (st === 'bald') return;
  const cap = (sx, sy, sz, oy, oz) => b.sph([0, HY + oy, oz], [sx, sy, sz], h, HEAD, { w: 9, h: 7, ao: 0.05 });
  if (st === 'short') { cap(0.098, 0.108, 0.108, 0.012, -0.022); }
  else if (st === 'curly') {
    cap(0.098, 0.105, 0.106, 0.012, -0.025);
    for (let i = 0; i < 11; i++) { const th = i / 11 * TAU, rr = 0.088; b.sph([Math.cos(th) * rr, HY + 0.045 + Math.sin(i * 1.7) * 0.02, Math.sin(th) * rr * 0.95 - 0.03], 0.05, h, HEAD, { w: 6, h: 4, ao: 0.05 }); }
    for (let i = 0; i < 5; i++) b.sph([Math.cos(i * 1.26) * 0.05, HY + 0.1, Math.sin(i * 1.26) * 0.05 - 0.02], 0.052, h, HEAD, { w: 6, h: 4 });
  } else {
    cap(0.1, 0.112, 0.11, 0.012, -0.025);
    if (st === 'bob') {
      const L = a.hairLen;
      // keep the lower volume behind the jaw so it doesn't read as a beard under the chin
      b.sph([0, HY - 0.045 * L, -0.07], [0.112, 0.085 + 0.05 * (L - 1), 0.092], h, HEAD, { w: 10, h: 7 });
      b.sph([-0.092, HY - 0.04, -0.01], [0.03, 0.06 * L, 0.045], h, HEAD, { w: 5, h: 5 });
      b.sph([0.092, HY - 0.04, -0.01], [0.03, 0.06 * L, 0.045], h, HEAD, { w: 5, h: 5 });
      if (L > 1.2) b.loft([{ p: [0, HY - 0.06, -0.07], r: [0.1, 0.05], c: h }, { p: [0, HY - 0.16, -0.065], r: [0.105, 0.05], c: h }, { p: [0, HY - 0.22, -0.06], r: [0.095, 0.04], c: h }, { p: [0, HY - 0.25, -0.055], r: [0, 0], c: h }], 9, { bone: HAIR });
    } else if (st === 'long') {
      b.loft([{ p: [0, HY - 0.0, -0.075], r: [0.104, 0.06], c: h }, { p: [0, HY - 0.12, -0.085], r: [0.11, 0.06], c: h }, { p: [0, HY - 0.26, -0.085], r: [0.115, 0.055], c: h }, { p: [0, HY - 0.39, -0.075], r: [0.1, 0.045], c: h }, { p: [0, HY - 0.43, -0.07], r: [0, 0], c: h }], 10, { bone: HAIR });
      b.sph([-0.092, HY - 0.07, 0.0], [0.028, 0.11, 0.06], h, HEAD, { w: 5, h: 5 });
      b.sph([0.092, HY - 0.07, 0.0], [0.028, 0.11, 0.06], h, HEAD, { w: 5, h: 5 });
    } else if (st === 'bun') {
      b.sph([0, HY + 0.12, -0.05], 0.05, h, HEAD, { w: 8, h: 6 });
      b.torus([0, HY + 0.075, -0.05], 0.045, 0.012, shade(h, 0.8), HEAD, { rs: 4, ts: 8, r: [Math.PI / 2, 0, 0] });
    } else if (st === 'ponytail') {
      b.sph([0, HY + 0.03, -0.1], 0.03, shade(h, 0.8), HEAD, { w: 5, h: 4 });
      b.loft([{ p: [0, HY + 0.02, -0.1], r: [0.03, 0.03], c: h }, { p: [0, HY - 0.06, -0.14], r: [0.04, 0.04], c: h }, { p: [0, HY - 0.18, -0.15], r: [0.035, 0.035], c: h }, { p: [0, HY - 0.29, -0.14], r: [0.012, 0.012], c: h }, { p: [0, HY - 0.3, -0.14], r: [0, 0], c: h }], 7, { bone: HAIR });
    }
  }
  if (a.P.mohawk) {
    for (let i = 0; i < 6; i++) b.cone([0, HY + 0.12 - i * 0.012, 0.07 - i * 0.04], 0.028, 0.09, 0xff8a2a, HEAD, { seg: 5, r: [-0.2 + i * 0.1, 0, 0] });
  }
}

function hat(b, a, HY) {
  const t = a.hat, hc = a.accent;
  if (!t) return;
  const topY = HY + 0.1;
  if (t === 'beanie') {
    b.sph([0, HY + 0.035, -0.008], [0.106, 0.092, 0.112], a.P.top === 0x1c1822 ? 0x2c2c3a : 0xff8a2a, HEAD, { w: 11, h: 7 });
    b.torus([0, HY + 0.028, -0.005], 0.1, 0.017, shade(0xff8a2a, 0.8), HEAD, { rs: 4, ts: 12, r: [Math.PI / 2, 0, 0], s: [1, 1.1, 1] });
    b.sph([0, HY + 0.13, -0.008], 0.025, 0xffd9a0, HEAD, { w: 5, h: 4 });
  } else if (t === 'cap') {
    const c = a.P.hawaii ? 0xf5f2ea : 0x3e5c9a;
    b.sph([0, HY + 0.03, -0.012], [0.104, 0.092, 0.112], c, HEAD, { w: 11, h: 7 });
    b.sph([0, HY + 0.012, 0.1], [0.085, 0.01, 0.075], shade(c, 0.8), HEAD, { w: 8, h: 3, ao: 0 });
  } else if (t === 'fedora') {
    b.cyl([0, HY + 0.07, -0.005], 0.082, 0.1, 0.085, 0x3b2a22, HEAD, { seg: 12 });
    b.cyl([0, HY + 0.034, -0.005], 0.17, 0.17, 0.012, 0x3b2a22, HEAD, { seg: 14 });
    b.cyl([0, HY + 0.05, -0.005], 0.101, 0.103, 0.022, hc, HEAD, { seg: 12 });
  } else if (t === 'hardhat') {
    b.sph([0, HY + 0.04, -0.005], [0.112, 0.095, 0.12], 0xf0b44c, HEAD, { w: 11, h: 7 });
    b.sph([0, HY + 0.024, 0.09], [0.1, 0.012, 0.075], 0xf0b44c, HEAD, { w: 8, h: 3, ao: 0 });
    b.box([0, HY + 0.13, -0.005], [0.02, 0.02, 0.17], shade(0xf0b44c, 0.85), HEAD, { ao: 0 });
  } else if (t === 'copcap') {
    b.cyl([0, HY + 0.07, -0.005], 0.1, 0.108, 0.07, 0x1d2742, HEAD, { seg: 12 });
    b.cyl([0, HY + 0.1, -0.005], 0.12, 0.1, 0.02, 0x1d2742, HEAD, { seg: 12 });
    b.sph([0, HY + 0.03, 0.098], [0.09, 0.008, 0.06], 0x0f0f14, HEAD, { w: 8, h: 3, ao: 0 });
    b.sph([0, HY + 0.075, 0.106], 0.014, 0xe8c25a, HEAD, { w: 5, h: 4, ao: 0 });
  } else if (t === 'chef') {
    b.cyl([0, HY + 0.075, -0.005], 0.1, 0.105, 0.06, 0xf5f2ea, HEAD, { seg: 12 });
    b.sph([0, HY + 0.155, -0.005], [0.14, 0.085, 0.14], 0xf5f2ea, HEAD, { w: 10, h: 6 });
  }
}

function accessories(b, a, HY, hipY, shY, skin) {
  for (const ac of a.acc) {
    if (ac === 'glasses') {
      const c = 0x1c1822;
      b.torus([-0.036, HY + 0.012, 0.094], 0.021, 0.0035, c, HEAD, { rs: 3, ts: 10, ao: 0 });
      b.torus([0.036, HY + 0.012, 0.094], 0.021, 0.0035, c, HEAD, { rs: 3, ts: 10, ao: 0 });
      b.box([0, HY + 0.018, 0.097], [0.018, 0.004, 0.004], c, HEAD, { ao: 0 });
      b.box([-0.09, HY + 0.015, 0.045], [0.004, 0.004, 0.1], c, HEAD, { ao: 0 });
      b.box([0.09, HY + 0.015, 0.045], [0.004, 0.004, 0.1], c, HEAD, { ao: 0 });
    } else if (ac === 'headphones') {
      b.torus([0, HY + 0.01, 0], 0.1, 0.01, 0x1c1822, HEAD, { rs: 4, ts: 12, arc: Math.PI, r: [0, 0, 0], ao: 0.05 });
      b.cyl([-0.1, HY - 0.005, 0], 0.036, 0.036, 0.03, 0x1c1822, HEAD, { seg: 8, r: [0, 0, Math.PI / 2] });
      b.cyl([0.1, HY - 0.005, 0], 0.036, 0.036, 0.03, 0x1c1822, HEAD, { seg: 8, r: [0, 0, Math.PI / 2] });
      b.sph([-0.116, HY - 0.005, 0], [0.008, 0.026, 0.026], 0xff8a2a, HEAD, { w: 5, h: 4, ao: 0 });
      b.sph([0.116, HY - 0.005, 0], [0.008, 0.026, 0.026], 0xff8a2a, HEAD, { w: 5, h: 4, ao: 0 });
    } else if (ac === 'scarf') {
      const c = a.accent;
      b.torus([0, shY + 0.065, 0.005], 0.07, 0.03, c, CHEST, { rs: 6, ts: 10, r: [Math.PI / 2, 0, 0], s: [1, 1.05, 1] });
      b.box([0.045, shY - 0.06, 0.1], [0.07, 0.22, 0.025], c, CHEST, { r: [0, 0, 0.08] });
      b.box([0.045, shY - 0.17, 0.103], [0.07, 0.025, 0.026], shade(c, 0.75), CHEST, { r: [0, 0, 0.08] });
    } else if (ac === 'backpack') {
      const c = a.accent, dk = shade(c, 0.72);
      b.box([0, shY - 0.18, -0.17], [0.25, 0.32, 0.12], c, CHEST);
      b.box([0, shY - 0.03, -0.17], [0.255, 0.05, 0.13], dk, CHEST, { ao: 0 });
      b.box([0, shY - 0.27, -0.235], [0.17, 0.11, 0.03], dk, CHEST);
      for (const s of [-1, 1]) {
        b.box([s * 0.075, shY + 0.02, -0.02], [0.034, 0.02, 0.22], dk, CHEST, { ao: 0 });
        b.box([s * 0.075, shY - 0.12, 0.108], [0.034, 0.26, 0.014], dk, CHEST, { ao: 0 });
      }
    } else if (ac === 'bag') {
      const c = a.P.hawaii ? 0x2f7f86 : (a.female ? a.accent : 0x5a4636);
      // strap runs from the shoulder opposite the bag down across the chest to the bag, hugging the torso
      const strap = [];
      for (let i = 0; i <= 7; i++) {
        const t = i / 7, x = -0.115 + 0.285 * t;
        strap.push({ p: [x, hipY + 0.54 - 0.5 * t, 0.012 + 0.11 * Math.sqrt(Math.max(0.15, 1 - (x / 0.168) ** 2))], r: [0.022, 0.007], c: shade(c, 0.7), n: 3 });
      }
      b.loft(strap, 6, { bone: CHEST });
      b.sph([0.19, hipY - 0.03, 0.02], [0.065, 0.075, 0.1], c, HIPS, { w: 8, h: 6 });
      b.box([0.19, hipY + 0.012, 0.075], [0.07, 0.03, 0.03], shade(c, 0.75), HIPS, { ao: 0 });
    } else if (ac === 'wolfhead') {
      // the costume's head, held by one ear in the left hand
      const fur = a.P.mascot ? a.top : 0x8a8d96, lt = 0xdcd6c8, x = (a.female ? 0.158 : 0.19) + 0.13, y = shY - 0.6, z = 0.03;
      b.sph([x, y, z], [0.14, 0.13, 0.15], fur, ALL, { w: 10, h: 8 });
      b.sph([x, y - 0.035, z + 0.13], [0.065, 0.055, 0.1], lt, ALL, { w: 8, h: 6 });
      b.sph([x, y - 0.01, z + 0.23], [0.026, 0.022, 0.02], 0x1a1412, ALL, { w: 6, h: 4, ao: 0 });
      for (const s of [-1, 1]) {
        b.cone([x + s * 0.075, y + 0.14, z - 0.01], 0.045, 0.1, fur, ALL, { seg: 5, r: [0, 0, -s * 0.25] });
        b.sph([x + s * 0.05, y + 0.045, z + 0.125], [0.026, 0.022, 0.012], 0xf6f2e6, ALL, { w: 6, h: 4, ao: 0 });
        b.sph([x + s * 0.05, y + 0.045, z + 0.135], [0.012, 0.013, 0.008], 0x1a1412, ALL, { w: 5, h: 4, ao: 0 });
      }
    }
  }
}

// ------------------------------------------------------------------ pose / animate
const POSES = { stand: 1, walk: 1, sit: 1, ride: 1, cycle: 1, drive: 1, skateboard: 1, sleep: 1, dance: 1, wave: 1, talk: 1, drum: 1, kite: 1, bench: 1, stretch: 1 };

function makeState(bones, hipY) {
  return { bones, hipY, t: Math.random() * 10, ph: 0, pose: 'stand', amp: 0, R: new Float32Array(NB * 3), cur: new Float32Array(NB * 3), ry: 0, rx: 0, rootY: hipY, rootZ: 0, curY: hipY, curZ: 0, curRX: 0, curRY: 0, seed: 0, armK: 1 };
}

function targets(st, speed, a) {
  const R = st.R, t = st.t, ph = st.ph;
  R.fill(0);
  st.rx = 0; st.ry = 0; st.rootZ = 0; st.rootY = st.hipY;
  const sit = st.pose === 'sit' || st.pose === 'drive' || st.pose === 'ride' || st.pose === 'cycle' || st.pose === 'drum';
  if (st.pose === 'skateboard') {
    R[LLU * 3] = -0.18; R[RLU * 3] = 0.16; R[LLL * 3] = 0.34; R[RLL * 3] = 0.16;
    R[LLU * 3 + 1] = -0.22; R[RLU * 3 + 1] = 0.22;
    R[ALU * 3] = -0.2; R[ARU * 3] = -0.2; R[ALL * 3] = -0.35; R[ARL * 3] = -0.35;
    R[ALU * 3 + 2] = 0.35; R[ARU * 3 + 2] = -0.35;
    R[CHEST * 3] = 0.08; R[HEAD * 3] = -0.05;
    R[HIPS * 3 + 2] = 0.1; st.rootY = st.hipY - 0.03;
    return;
  }
  let pose = st.pose;
  if ((pose === 'stand' || pose === 'walk') && speed > 0.45) pose = 'walk'; else if (pose === 'walk') pose = 'stand';
  // relaxed arms baseline
  R[ALU * 3 + 2] = 0.07; R[ARU * 3 + 2] = -0.07; R[ALL * 3] = -0.18; R[ARL * 3] = -0.18;
  switch (pose) {
    case 'stand': {
      const br = Math.sin(t * 1.7);
      R[CHEST * 3] = br * 0.012; R[HEAD * 3] = Math.sin(t * 0.6) * 0.03; R[HEAD * 3 + 1] = Math.sin(t * 0.37) * 0.12;
      R[HIPS * 3 + 2] = Math.sin(t * 0.45) * 0.018; R[ALU * 3 + 2] += br * 0.01; R[ARU * 3 + 2] -= br * 0.01;
      R[HAIR * 3] = Math.sin(t * 0.9) * 0.03;
      break;
    }
    case 'walk': {
      const run = speed > 5.2, k = Math.min(1, speed / 3.4), A = (run ? 0.85 : 0.5) * (a.skirtLike ? 0.6 : 1) * (0.55 + 0.45 * k) * (run ? 1 : Math.min(1, speed / 1.4));
      const s = Math.sin(ph), c = Math.cos(ph), s2 = -s, c2 = -c;
      R[LLU * 3] = -s * A; R[RLU * 3] = -s2 * A;
      R[LLL * 3] = Math.max(0, c) * A * (run ? 1.7 : 1.15) + 0.04; R[RLL * 3] = Math.max(0, c2) * A * (run ? 1.7 : 1.15) + 0.04;
      const aa = A * (run ? 1.1 : 0.85);
      R[ALU * 3] = s * aa; R[ARU * 3] = s2 * aa;
      const bend = run ? 1.25 : 0.25 + 0.2 * k;
      R[ALL * 3] = -bend - Math.max(0, -s) * 0.15; R[ARL * 3] = -bend - Math.max(0, -s2) * 0.15;
      R[CHEST * 3 + 1] = s * 0.14 * k; R[HIPS * 3 + 1] = -s * 0.1 * k;
      R[CHEST * 3] = run ? 0.28 : 0.04 * k; R[HEAD * 3] = run ? -0.15 : 0; R[HEAD * 3 + 1] = -s * 0.06;
      R[HIPS * 3 + 2] = c * 0.03 * k; R[CHEST * 3 + 2] = -c * 0.02 * k;
      R[HAIR * 3] = -0.1 - Math.abs(c) * 0.1 * k; R[HAIR * 3 + 2] = s * 0.15 * k;
      st.rootY = st.hipY + Math.cos(ph * 2) * (run ? 0.045 : 0.014) * k - (run ? 0.03 : 0);
      break;
    }
    case 'sit': case 'drive': case 'ride': case 'cycle': case 'drum': {
      const drive = pose === 'drive', ride = pose === 'ride', cycle = pose === 'cycle';
      if (ride) {
        R[LLU * 3] = -0.55; R[RLU * 3] = -0.55; R[LLU * 3 + 2] = 0.5; R[RLU * 3 + 2] = -0.5; R[LLL * 3] = 0.85; R[RLL * 3] = 0.85;
        R[LLU * 3 + 1] = -0.2; R[RLU * 3 + 1] = 0.2;
        const gl = Math.min(1, speed / 8), bump = Math.sin(ph * 2);
        R[ALU * 3] = -0.8; R[ARU * 3] = -0.8; R[ALL * 3] = -0.8; R[ARL * 3] = -0.8; R[ALU * 3 + 2] = 0.12; R[ARU * 3 + 2] = -0.12;
        R[CHEST * 3] = 0.08 + 0.3 * gl; R[HEAD * 3] = -0.06 - 0.2 * gl; R[HAIR * 3] = -0.1 - gl * 0.4 + bump * 0.1 * gl;
        st.rootY = 0.13 + bump * 0.035 * gl; st.rootZ = 0;
      } else {
        R[LLU * 3] = -1.52; R[RLU * 3] = -1.52; R[LLL * 3] = 1.45; R[RLL * 3] = 1.45;
        R[LLU * 3 + 2] = 0.04; R[RLU * 3 + 2] = -0.04;
        if (cycle) {
          R[ALU * 3] = -0.95; R[ARU * 3] = -0.95; R[ALL * 3] = -0.3; R[ARL * 3] = -0.3; R[ALU * 3 + 2] = 0.1; R[ARU * 3 + 2] = -0.1;
          R[CHEST * 3] = 0.35; R[HEAD * 3] = -0.25;
        } else if (drive) {
          R[ALU * 3] = -0.95; R[ARU * 3] = -0.95; R[ALL * 3] = -0.75; R[ARL * 3] = -0.75; R[ALU * 3 + 2] = 0.1; R[ARU * 3 + 2] = -0.1;
          R[CHEST * 3] = -0.03; R[HEAD * 3 + 1] = Math.sin(t * 0.3) * 0.08 * Math.min(1, speed / 3);
        } else {
          R[ALU * 3] = -0.4; R[ARU * 3] = -0.4; R[ALL * 3] = -1.0; R[ARL * 3] = -1.0; R[ALU * 3 + 2] = 0.12; R[ARU * 3 + 2] = -0.12;
          R[HEAD * 3] = Math.sin(t * 0.6) * 0.03; R[HEAD * 3 + 1] = Math.sin(t * 0.37) * 0.15; R[CHEST * 3] = Math.sin(t * 1.7) * 0.01;
          if (pose === 'drum') { // hands alternate on the drum; a slow groove in the shoulders and a nodding head
            const hit = Math.sin(t * 11), hit2 = Math.sin(t * 11 + 2.1 + Math.sin(t * 0.7));
            R[ALU * 3] = -0.75; R[ARU * 3] = -0.75; R[ALL * 3] = -0.95 - Math.max(0, hit) * 0.55; R[ARL * 3] = -0.95 - Math.max(0, hit2) * 0.55;
            R[HEAD * 3] = 0.1 + Math.abs(Math.sin(t * 5.5)) * 0.08; R[HEAD * 3 + 1] = Math.sin(t * 0.5) * 0.25;
            R[CHEST * 3 + 2] = Math.sin(t * 2.75) * 0.04; R[CHEST * 3] = 0.08;
          }
        }
        st.rootY = cycle ? 0.03 : 0.13; R[HAIR * 3] = 0.02;
      }
      break;
    }
    case 'sleep': {
      st.rx = -Math.PI / 2; st.rootY = 0.15; st.rootZ = 0.05;
      R[ALU * 3 + 2] = 0.12; R[ARU * 3 + 2] = -0.12; R[ALL * 3] = -0.25; R[ARL * 3] = -0.25; R[HEAD * 3 + 1] = 0.35; R[HEAD * 3] = -0.1; R[CHEST * 3] = Math.sin(t * 1.1) * 0.02;
      R[LLU * 3 + 2] = 0.05; R[RLU * 3 + 2] = -0.05; R[LLL * 3] = 0.1; R[RLL * 3] = 0.1;
      break;
    }
    case 'dance': {
      const s = Math.sin(t * 7.5), s2 = Math.sin(t * 3.75), c = Math.cos(t * 7.5);
      st.rootY = st.hipY - 0.04 + Math.abs(s) * 0.05; st.ry = s2 * 0.45;
      R[HIPS * 3 + 2] = s2 * 0.1; R[CHEST * 3 + 2] = -s2 * 0.1; R[CHEST * 3 + 1] = -s2 * 0.3; R[HEAD * 3 + 2] = s2 * 0.12; R[HEAD * 3] = Math.abs(s) * 0.1;
      R[LLU * 3] = -0.35 - Math.max(0, s) * 0.35; R[RLU * 3] = -0.35 - Math.max(0, -s) * 0.35; R[LLL * 3] = 0.7 + Math.max(0, s) * 0.5; R[RLL * 3] = 0.7 + Math.max(0, -s) * 0.5;
      R[ALU * 3 + 2] = 2.2 + s * 0.35; R[ARU * 3 + 2] = -2.2 + c * 0.35; R[ALL * 3 + 2] = 0.3 * s; R[ARL * 3 + 2] = -0.3 * c; R[ALL * 3] = -0.4; R[ARL * 3] = -0.4;
      R[HAIR * 3] = s * 0.2; R[HAIR * 3 + 2] = s2 * 0.3;
      break;
    }
    case 'wave': {
      R[ARU * 3 + 2] = -2.6; R[ARU * 3] = -0.2; R[ARL * 3 + 2] = -0.35 + Math.sin(t * 9) * 0.55; R[ARL * 3] = -0.4;
      R[HEAD * 3 + 2] = -0.1; R[CHEST * 3 + 2] = 0.04; R[HEAD * 3 + 1] = -0.1;
      R[HIPS * 3 + 2] = Math.sin(t * 0.45) * 0.018;
      break;
    }
    case 'kite': { // both hands up on the line, gazing up at the kite, small tugs now and then
      const tug = Math.max(0, Math.sin(t * 1.3)) ** 4 * 0.25;
      R[ARU * 3] = -1.45 + tug; R[ARL * 3] = -0.35; R[ARU * 3 + 2] = -0.12;
      R[ALU * 3] = -1.05 + tug * 0.6; R[ALL * 3] = -0.7; R[ALU * 3 + 2] = 0.22;
      R[HEAD * 3] = -0.42 + Math.sin(t * 0.7) * 0.05; R[HEAD * 3 + 1] = Math.sin(t * 0.4) * 0.12; R[CHEST * 3] = -0.06;
      R[HIPS * 3 + 2] = Math.sin(t * 0.45) * 0.02; R[HAIR * 3] = Math.sin(t * 1.9) * 0.08;
      break;
    }
    case 'bench': { // on the back on a gym bench, pressing: forearms stay vertical while the elbows open and close
      st.rx = -Math.PI / 2; st.rootY = 0.58; st.rootZ = 0;
      const p = 0.5 - 0.5 * Math.cos(t * 2.4), a = 0.15 + p * 1.3, ps = 1.15 - p * 0.9;
      const sa = Math.sin(a), ca = Math.cos(a), sp = Math.sin(ps), cp = Math.cos(ps);
      const chi = Math.asin(-sa * sp), phi = Math.atan2(-ca, sa * cp);
      R[ALU * 3] = -a; R[ARU * 3] = -a; R[ALU * 3 + 2] = ps; R[ARU * 3 + 2] = -ps;
      R[ALL * 3] = phi; R[ARL * 3] = phi; R[ALL * 3 + 2] = chi; R[ARL * 3 + 2] = -chi;
      R[LLU * 3] = 0.35; R[RLU * 3] = 0.35; R[LLU * 3 + 2] = 0.3; R[RLU * 3 + 2] = -0.3; R[LLL * 3] = 1.35; R[RLL * 3] = 1.35;
      R[CHEST * 3] = -p * 0.04; R[HEAD * 3] = 0.08;
      break;
    }
    case 'stretch': { // arms overhead leaning side to side, now and then folding forward toward the toes
      const side = Math.sin(t * 1.1), fold = Math.max(0, Math.sin(t * 0.35)) ** 2, up = 1 - fold;
      R[ALU * 3 + 2] = 0.07 + up * 2.75; R[ARU * 3 + 2] = -0.07 - up * 2.75; R[ALU * 3] = -fold * 1.2; R[ARU * 3] = -fold * 1.2;
      R[ALL * 3] = -0.1; R[ARL * 3] = -0.1;
      R[CHEST * 3 + 2] = side * 0.32 * up; R[HIPS * 3 + 2] = side * 0.08 * up; R[HEAD * 3 + 2] = side * 0.15 * up;
      R[HIPS * 3] = fold * 0.55; R[CHEST * 3] = fold * 0.75; R[HEAD * 3] = fold * 0.25;
      R[LLU * 3] = -fold * 0.55; R[RLU * 3] = -fold * 0.55;
      st.rootY = st.hipY - fold * 0.03; R[HAIR * 3] = fold * 0.4;
      break;
    }
    case 'talk': {
      R[ARU * 3] = -0.55 + Math.sin(t * 2.3) * 0.25; R[ARL * 3] = -1.25 + Math.sin(t * 3.1) * 0.35; R[ARU * 3 + 2] = -0.35 + Math.sin(t * 1.7) * 0.15; R[ARU * 3 + 1] = Math.sin(t * 2.0) * 0.2;
      R[ALU * 3] = -0.25 + Math.sin(t * 1.9 + 1) * 0.12; R[ALL * 3] = -0.9 + Math.sin(t * 2.6) * 0.2;
      R[HEAD * 3] = Math.sin(t * 2.7) * 0.07; R[HEAD * 3 + 1] = Math.sin(t * 0.8) * 0.18; R[CHEST * 3 + 1] = Math.sin(t * 0.8) * 0.06;
      R[HIPS * 3 + 2] = Math.sin(t * 0.45) * 0.02; R[HAIR * 3] = Math.sin(t * 2.7) * 0.05;
      break;
    }
  }
  return sit;
}

function setupPerson(g, a, geo, info, opts) {
  const { hipY, kneeY, HY, neckY, shY } = info;
  const defs = [
    { n: 'hips', par: -1, p: [0, hipY, 0] },
    { n: 'chest', par: 0, p: [0, hipY + 0.16, 0] },
    { n: 'head', par: 1, p: [0, neckY, 0] },
    { n: 'hair', par: 2, p: [0, HY + 0.02, -0.09] },
    { n: 'armLu', par: 1, p: [(a.female ? 0.17 : 0.2), shY, 0] }, { n: 'armLl', par: 4, p: [(a.female ? 0.176 : 0.206), shY - 0.285, 0] },
    { n: 'armRu', par: 1, p: [-(a.female ? 0.17 : 0.2), shY, 0] }, { n: 'armRl', par: 6, p: [-(a.female ? 0.176 : 0.206), shY - 0.285, 0] },
    { n: 'legLu', par: 0, p: [a.female ? 0.085 : 0.092, hipY - 0.03, 0] }, { n: 'legLl', par: 8, p: [a.female ? 0.085 : 0.092, kneeY - 0.03, 0.005] },
    { n: 'legRu', par: 0, p: [-(a.female ? 0.085 : 0.092), hipY - 0.03, 0] }, { n: 'legRl', par: 10, p: [-(a.female ? 0.085 : 0.092), kneeY - 0.03, 0.005] },
  ];
  const { mesh, bones } = skinnedMesh(geo, MAT.vc, defs);
  const body = new THREE.Group();
  const hs = (opts.height || 1) * (a.female ? 1 : 1.03), bs = opts.build || 1;
  body.scale.set(bs, hs, bs);
  body.add(mesh);
  g.add(body);
  const handR = new THREE.Group(); handR.position.set(0.012, -0.285 - 0.075, 0.03); handR.name = 'handR';
  bones[ARL].add(handR);
  const handL = new THREE.Group(); handL.position.set(-0.012, -0.285 - 0.075, 0.03); bones[ALL].add(handL);
  const st = makeState(bones, hipY); st.skirtLike = a.P.legs === 'skirt' || !!a.P.coat; a.skirtLike = st.skirtLike;
  for (let i = 0; i < NB; i++) { st.cur[i * 3] = 0; }
  const u = g.userData;
  u.handR = handR; u.handL = handL; u.head = bones[HEAD]; u.body = body; u.mesh = mesh; u.faceY = info.HY - neckY;
  u.height = info.top * hs; u.female = a.female;
  u.dims = { w: 0.55 * bs, l: 0.35 * bs, h: u.height };
  u.pose = 'stand';
  u.setPose = name => { if (!POSES[name]) name = 'stand'; st.pose = name; u.pose = name; };
  u.setColor = hex => { /* outfit colour is baked into the shared geometry */ };
  u.tris = geo.userData.tris;
  const root = bones[HIPS];
  const k0 = 1;
  u.animate = (dt, speed = 0, extra) => {
    if (dt > 0.1) dt = 0.1;
    st.t += dt;
    const sp = speed || 0;
    const cadence = Math.min(3.2, 0.5 + 0.34 * sp); // cycles / s
    if (sp > 0.45 || st.pose === 'ride') st.ph += dt * (st.pose === 'ride' ? Math.min(2.4, 0.4 + 0.22 * sp) : cadence) * TAU;
    targets(st, sp, a);
    const kk = 1 - Math.exp(-14 * dt), R = st.R, cur = st.cur;
    for (let i = 0; i < NB; i++) {
      const o = i * 3, bn = bones[i];
      cur[o] += (R[o] - cur[o]) * kk; cur[o + 1] += (R[o + 1] - cur[o + 1]) * kk; cur[o + 2] += (R[o + 2] - cur[o + 2]) * kk;
      bn.rotation.set(cur[o], cur[o + 1], cur[o + 2]);
    }
    st.curY += (st.rootY - st.curY) * kk; st.curZ += (st.rootZ - st.curZ) * kk; st.curRX += (st.rx - st.curRX) * kk; st.curRY += (st.ry - st.curRY) * kk;
    root.position.set(0, st.curY, st.curZ);
    root.rotation.set(st.curRX + cur[0], st.curRY + cur[1], cur[2]);
  };
  u.animate(0.016, 0);
  for (let i = 0; i < 20; i++) u.animate(0.05, 0);
  return g;
}

export function makePerson(opts = {}) {
  const a = resolve(opts);
  const key = JSON.stringify([a.female, a.outfit, a.skin, a.hairStyle, a.hair, a.top, a.bottom, a.shoes, a.hat, a.acc, a.hairLen, a.accent]);
  let c = geoCache.get(key);
  if (!c) {
    c = buildGeo(a);
    if (geoCache.size > 60) geoCache.delete(geoCache.keys().next().value);
    geoCache.set(key, c);
  }
  const g = new THREE.Group(); g.name = 'person';
  return setupPerson(g, a, c.geo, c, opts);
}

export function makeHero() {
  const g = makePerson({
    female: true, skin: 0xe2b08a, hair: 0x3a2418, hairStyle: 'bob', hairLen: 1.5, outfit: 'suit', top: 0x6b3fa0, bottom: 0x2e2a3a, shoes: 0x1e1a22, accent: 0xff8a2a,
    accessories: ['scarf', 'bag'], seed: 7,
  });
  g.name = 'hero';
  return g;
}
