// Low-poly tropical dinosaurs for the AR headset game. Each maker returns a THREE.Group (facing +z, feet on y=0) whose
// userData.animate(t, walk, roar) swings the legs, tail, neck, jaw and wings procedurally. Geometry is per-instance: call dispose(group) when done.
import * as THREE from 'three';
import { Builder, shade } from './util.js';

export const DINO_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, emissive: 0x0c3a48, emissiveIntensity: 0.55 });
const mesh = b => { const m = new THREE.Mesh(b.build(false), DINO_MAT); m.castShadow = true; return m; };
const holder = (x, y, z, b) => { const g = new THREE.Group(); g.position.set(x, y, z); if (b) g.add(mesh(b)); return g; };
const S = (x, y, z, a, b, c) => ({ p: [x, y, z], r: [a, b], c });
const IVORY = 0xfff2d2;

/** Leg hanging from its hip pivot (the group origin). */
function leg(x, y, z, len, w, c, foot) {
  const b = new Builder();
  b.sph([0, -len * 0.2, 0], [w * 1.05, len * 0.3, w * 1.05], c, 0, { w: 7, h: 5 });
  b.cyl([0, -len * 0.55, 0.02], w * 0.6, w * 0.42, len * 0.7, c, 0, { seg: 7 });
  b.sph([0, -len + w * 0.28, w * 0.75], [w * 0.7, w * 0.32, w * 1.2], foot, 0, { w: 7, h: 4 });
  for (const sx of [-0.4, 0, 0.4]) b.cone([sx * w, -len + w * 0.3, w * 1.85], w * 0.16, w * 0.45, IVORY, 0, { seg: 4, r: [Math.PI / 2, 0, 0] });
  return holder(x, y, z, b);
}
function eye(b, x, y, z, r) { b.sph([x, y, z], r, 0x14202a, 0, { w: 5, h: 4, ao: 0 }); b.sph([x + Math.sign(x) * r * 0.2, y + r * 0.25, z + r * 0.3], r * 0.4, 0xffffff, 0, { w: 4, h: 3, ao: 0 }); }
function tail(len, w, c, y = 0, tip) {
  const secs = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; secs.push(S(0, y - t * 0.2, -t * len, w * (1 - t * 0.92), w * 1.15 * (1 - t * 0.92), t > 0.7 && tip ? tip : c)); }
  secs.push(S(0, y - 0.22, -len * 1.04, 0, 0, tip || c));
  const b = new Builder(); b.loft(secs, 9, { axis: 'z', n: 2.2 });
  return b;
}

export function makeRex() {
  const g = new THREE.Group(), C = 0xff6b4a, belly = 0xffe0a6, stripe = 0xffc93c, hip = 2.4;
  const b = new Builder();
  b.loft([S(0, 2.5, -1.1, 0.25, 0.32, C), S(0, 2.55, -0.4, 0.62, 0.78, C), S(0, 2.6, 0.5, 0.66, 0.85, C), S(0, 2.85, 1.3, 0.45, 0.6, C), S(0, 3.25, 1.9, 0.3, 0.4, C), S(0, 3.4, 2.1, 0, 0, C)], 10, { axis: 'z', n: 2.2 });
  b.sph([0, 2.1, 0.3], [0.5, 0.4, 1.05], belly, 0, { w: 9, h: 6 });
  for (let i = 0; i < 6; i++) b.cone([0, 3.15 - Math.abs(i - 2) * 0.05 + (i < 3 ? 0 : 0.05) - i * 0.02, -0.5 + i * 0.35], 0.1, 0.3, stripe, 0, { seg: 4 });
  g.add(mesh(b));
  const head = holder(0, 3.35, 1.9, null), hb = new Builder();
  hb.sph([0, 0, 0.35], [0.36, 0.34, 0.62], C, 0, { w: 10, h: 7 }); hb.sph([0, -0.04, 0.85], [0.26, 0.22, 0.42], C, 0, { w: 8, h: 6 });
  for (const sx of [-1, 1]) { eye(hb, sx * 0.3, 0.12, 0.5, 0.07); hb.sph([sx * 0.28, 0.22, 0.55], [0.1, 0.05, 0.16], stripe, 0, { w: 5, h: 4 }); }
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) hb.cone([sx * 0.2, -0.2, 0.6 + i * 0.17], 0.035, 0.12, IVORY, 0, { seg: 4, r: [Math.PI, 0, 0] });
  head.add(mesh(hb));
  const jaw = holder(0, -0.14, 0.2, null), jb = new Builder();
  jb.sph([0, -0.04, 0.5], [0.22, 0.09, 0.5], shade(C, 0.9), 0, { w: 8, h: 5 });
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) jb.cone([sx * 0.16, 0.05, 0.4 + i * 0.16], 0.03, 0.1, IVORY, 0, { seg: 4 });
  jaw.add(mesh(jb)); head.add(jaw); g.add(head);
  const tl = holder(0, hip + 0.1, -1.0, tail(3.4, 0.3, C, 0, stripe)); g.add(tl);
  const legs = [leg(-0.55, hip, 0, 2.3, 0.34, C, 0xf0b050), leg(0.55, hip, 0, 2.3, 0.34, C, 0xf0b050)];
  legs.forEach(l => g.add(l));
  const arms = [-1, 1].map(sx => { const a = new Builder(); a.cyl([0, -0.25, 0.1], 0.07, 0.05, 0.55, C, 0, { seg: 5, r: [0.4, 0, 0] }); a.cone([0, -0.55, 0.28], 0.05, 0.2, IVORY, 0, { seg: 4, r: [Math.PI / 2, 0, 0] }); return holder(sx * 0.4, 2.55, 1.2, a); });
  arms.forEach(a => g.add(a));
  g.userData = { height: 3.9, size: 7, legs, tail: tl, head, jaw, arms, hip, name: 'Tyrannosaurus', swing: 0.5 };
  g.userData.animate = (t, walk, roar) => {
    const U = g.userData, s = Math.sin(t * 5.2) * 0.55 * walk;
    U.legs[0].rotation.x = s; U.legs[1].rotation.x = -s;
    g.position.y = Math.abs(Math.sin(t * 5.2)) * 0.07 * walk;
    U.tail.rotation.y = Math.sin(t * 1.6) * 0.28; U.tail.rotation.x = -0.05 + Math.sin(t * 2.6) * 0.04 * walk;
    U.head.rotation.x = -roar * 0.35 + Math.sin(t * 2.2) * 0.04; U.head.rotation.y = Math.sin(t * 0.7) * 0.25 * (1 - roar);
    U.jaw.rotation.x = roar * 0.75 + (Math.sin(t * 1.3) > 0.9 ? 0.15 : 0);
    U.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 3 + i) * 0.2; });
  };
  return g;
}

export function makeTrike() {
  const g = new THREE.Group(), C = 0x2fc4b8, belly = 0xfff0b8, frill = 0xff7ab0, hip = 1.25;
  const b = new Builder();
  b.loft([S(0, 1.5, -1.5, 0.2, 0.25, C), S(0, 1.6, -0.9, 0.62, 0.68, C), S(0, 1.62, 0.2, 0.78, 0.74, C), S(0, 1.55, 1.2, 0.6, 0.62, C), S(0, 1.5, 1.45, 0, 0, C)], 10, { axis: 'z', n: 2.2 });
  b.sph([0, 1.2, 0], [0.62, 0.35, 1.1], belly, 0, { w: 8, h: 5 });
  for (let i = 0; i < 5; i++) b.sph([0, 2.12 - Math.abs(i - 2) * 0.04, -0.7 + i * 0.4], [0.12, 0.12, 0.12], 0xffc93c, 0, { w: 5, h: 4 });
  g.add(mesh(b));
  const head = holder(0, 1.5, 1.35, null), hb = new Builder();
  hb.sph([0, 0, 0.35], [0.42, 0.38, 0.55], C, 0, { w: 9, h: 7 }); hb.sph([0, -0.1, 0.8], [0.22, 0.2, 0.3], 0xf0d9a0, 0, { w: 7, h: 5 });
  hb.sph([0, 0.35, -0.2], [0.95, 0.85, 0.1], frill, 0, { w: 10, h: 6, r: [-0.7, 0, 0] });
  for (let i = 0; i < 9; i++) { const a = (-0.5 + i / 8) * 2.6; hb.cone([Math.sin(a) * 0.88, 0.35 + Math.cos(a) * 0.76 * 0.9 - 0.05, -0.45 - Math.cos(a) * 0.15], 0.07, 0.2, 0xffc93c, 0, { seg: 4, r: [-0.5, 0, -a * 0.9] }); }
  for (const sx of [-1, 1]) { hb.cone([sx * 0.22, 0.32, 0.55], 0.07, 0.8, IVORY, 0, { seg: 6, r: [1.15, 0, 0] }); eye(hb, sx * 0.36, 0.12, 0.45, 0.06); }
  hb.cone([0, 0.12, 0.98], 0.07, 0.3, IVORY, 0, { seg: 6, r: [0.9, 0, 0] });
  head.add(mesh(hb)); g.add(head);
  const tl = holder(0, 1.55, -1.45, tail(1.3, 0.22, C)); g.add(tl);
  const legs = [leg(-0.55, hip, 0.85, 1.25, 0.27, C, 0xf0b050), leg(0.55, hip, 0.85, 1.25, 0.27, C, 0xf0b050), leg(-0.55, hip, -0.8, 1.25, 0.27, C, 0xf0b050), leg(0.55, hip, -0.8, 1.25, 0.27, C, 0xf0b050)];
  legs.forEach(l => g.add(l));
  g.userData = { height: 2.3, size: 4, legs, tail: tl, head, name: 'Triceratops' };
  g.userData.animate = (t, walk, roar) => {
    const U = g.userData, s = Math.sin(t * 4.2) * 0.45 * walk;
    U.legs[0].rotation.x = s; U.legs[3].rotation.x = s; U.legs[1].rotation.x = -s; U.legs[2].rotation.x = -s;
    g.position.y = Math.abs(Math.sin(t * 4.2)) * 0.04 * walk;
    U.tail.rotation.y = Math.sin(t * 1.3) * 0.25;
    U.head.rotation.x = 0.25 * Math.sin(t * 1.1) * 0.5 - roar * 0.4; U.head.rotation.y = Math.sin(t * 0.6) * 0.3;
  };
  return g;
}

export function makeBrachio() {
  const g = new THREE.Group(), C = 0xa8e04a, belly = 0xffe9a0, hip = 3.3;
  const b = new Builder();
  b.loft([S(0, 3.9, -2.4, 0.3, 0.4, C), S(0, 4.0, -1.5, 1.0, 1.2, C), S(0, 4.1, -0.2, 1.25, 1.4, C), S(0, 4.15, 1.2, 1.1, 1.3, C), S(0, 4.3, 2.0, 0.6, 0.8, C), S(0, 4.4, 2.3, 0, 0, C)], 12, { axis: 'z', n: 2.2 });
  b.sph([0, 3.2, -0.1], [1.0, 0.7, 1.7], belly, 0, { w: 9, h: 6 });
  for (let i = 0; i < 7; i++) b.sph([0, 5.5 - Math.abs(i - 3) * 0.08, -1.6 + i * 0.6], [0.16, 0.2, 0.16], 0xff8ab8, 0, { w: 5, h: 4 });
  g.add(mesh(b));
  const neck = holder(0, 4.4, 1.9, null), nb = new Builder(), secs = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; secs.push({ p: [0, t * 5.2, 0.15 * t * t * 2.2 + t * 0.6], r: [0.62 - 0.33 * t, 0.62 - 0.3 * t], c: i % 2 ? shade(C, 0.96) : C }); }
  nb.loft(secs, 9, { axis: 'y', n: 2.2 });
  const hx = 0.15 * 2.2 + 0.6;
  nb.sph([0, 5.5, hx + 0.12], [0.26, 0.24, 0.42], C, 0, { w: 8, h: 6 }); nb.sph([0, 5.4, hx + 0.5], [0.16, 0.14, 0.22], C, 0, { w: 6, h: 5 });
  for (const sx of [-1, 1]) eye(nb, sx * 0.2, 5.58, hx + 0.28, 0.05);
  neck.add(mesh(nb)); g.add(neck);
  const tl = holder(0, 4.0, -2.4, tail(4.6, 0.4, C, 0, 0xff8ab8)); g.add(tl);
  const legs = [leg(-0.8, hip, 1.5, 3.3, 0.5, C, 0xf5c860), leg(0.8, hip, 1.5, 3.3, 0.5, C, 0xf5c860), leg(-0.8, hip, -1.4, 3.3, 0.5, C, 0xf5c860), leg(0.8, hip, -1.4, 3.3, 0.5, C, 0xf5c860)];
  legs.forEach(l => g.add(l));
  g.userData = { height: 10, size: 13, legs, tail: tl, head: neck, name: 'Brachiosaurus' };
  g.userData.animate = (t, walk, roar) => {
    const U = g.userData, s = Math.sin(t * 2.4) * 0.3 * walk;
    U.legs[0].rotation.x = s; U.legs[3].rotation.x = s; U.legs[1].rotation.x = -s; U.legs[2].rotation.x = -s;
    g.position.y = Math.abs(Math.sin(t * 2.4)) * 0.05 * walk;
    U.tail.rotation.y = Math.sin(t * 0.9) * 0.22;
    U.head.rotation.x = -0.1 + Math.sin(t * 0.8) * 0.06 - roar * 0.25; U.head.rotation.y = Math.sin(t * 0.45) * 0.3; U.head.rotation.z = Math.sin(t * 0.6) * 0.03;
  };
  return g;
}

export function makeRaptor() {
  const g = new THREE.Group(), C = 0x9a5cff, belly = 0xffe9a0, crest = 0xff4fa8, hip = 0.62;
  const b = new Builder();
  b.loft([S(0, 0.72, -0.5, 0.08, 0.1, C), S(0, 0.74, -0.1, 0.2, 0.26, C), S(0, 0.76, 0.35, 0.17, 0.22, C), S(0, 0.95, 0.65, 0.1, 0.13, C), S(0, 1.08, 0.78, 0, 0, C)], 8, { axis: 'z', n: 2.2 });
  b.sph([0, 0.62, 0.05], [0.16, 0.12, 0.36], belly, 0, { w: 7, h: 5 });
  for (let i = 0; i < 5; i++) b.cone([0, 0.98 - i * 0.04, -0.2 + i * 0.12], 0.05, 0.2, crest, 0, { seg: 4, r: [-0.35, 0, 0] });
  g.add(mesh(b));
  const head = holder(0, 1.1, 0.78, null), hb = new Builder();
  hb.sph([0, 0, 0.14], [0.12, 0.11, 0.2], C, 0, { w: 7, h: 5 }); hb.sph([0, -0.02, 0.36], [0.07, 0.06, 0.17], C, 0, { w: 6, h: 4 });
  for (const sx of [-1, 1]) eye(hb, sx * 0.1, 0.04, 0.16, 0.035);
  hb.cone([0, 0.15, 0.04], 0.05, 0.25, crest, 0, { seg: 4, r: [-0.5, 0, 0] });
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) hb.cone([sx * 0.05, -0.07, 0.28 + i * 0.07], 0.012, 0.05, IVORY, 0, { seg: 3, r: [Math.PI, 0, 0] });
  head.add(mesh(hb)); g.add(head);
  const tl = holder(0, 0.74, -0.5, tail(1.5, 0.1, C, 0, crest)); g.add(tl);
  const legs = [leg(-0.17, hip, 0.1, 0.62, 0.1, C, 0xffc93c), leg(0.17, hip, 0.1, 0.62, 0.1, C, 0xffc93c)];
  legs.forEach(l => g.add(l));
  const arms = [-1, 1].map(sx => { const a = new Builder(); a.cyl([0, -0.1, 0.05], 0.025, 0.02, 0.25, C, 0, { seg: 4, r: [0.5, 0, 0] }); a.cone([0, -0.22, 0.15], 0.02, 0.09, IVORY, 0, { seg: 3, r: [Math.PI / 2, 0, 0] }); return holder(sx * 0.17, 0.85, 0.35, a); });
  arms.forEach(a => g.add(a));
  g.userData = { height: 1.2, size: 2, legs, tail: tl, head, arms, name: 'Velociraptor' };
  g.userData.animate = (t, walk, roar) => {
    const U = g.userData, s = Math.sin(t * 11) * 0.8 * walk;
    U.legs[0].rotation.x = s; U.legs[1].rotation.x = -s;
    g.position.y = Math.abs(Math.sin(t * 11)) * 0.06 * walk;
    U.tail.rotation.y = Math.sin(t * 3) * 0.2 * (0.4 + walk); U.head.position.z = 0.78 + Math.sin(t * 11) * 0.03 * walk;
    U.head.rotation.x = Math.sin(t * 2.3) * 0.1 - roar * 0.4; U.head.rotation.y = Math.sin(t * 1.7) * 0.4 * (1 - walk * 0.6);
    U.arms.forEach((a, i) => { a.rotation.x = Math.sin(t * 6 + i) * 0.3; });
  };
  return g;
}

export function makePtero() {
  const g = new THREE.Group(), C = 0xff9a5c, wing = 0xffd24a;
  const b = new Builder();
  b.loft([S(0, 0, -0.5, 0.1, 0.11, C), S(0, 0, -0.1, 0.2, 0.22, C), S(0, 0.02, 0.35, 0.14, 0.16, C), S(0, 0.06, 0.65, 0.07, 0.08, C), S(0, 0.08, 0.8, 0, 0, C)], 8, { axis: 'z', n: 2.2 });
  b.sph([0, 0.08, 1.0], [0.08, 0.08, 0.28], C, 0, { w: 6, h: 4 }); b.cone([0, 0.1, 1.45], 0.04, 0.5, 0xfff2d2, 0, { seg: 4, r: [Math.PI / 2, 0, 0] });
  b.cone([0, 0.2, 0.7], 0.07, 0.65, 0xff4fa8, 0, { seg: 4, r: [-1.9, 0, 0] });
  for (const sx of [-1, 1]) eye(b, sx * 0.07, 0.12, 1.02, 0.025);
  g.add(mesh(b));
  const wings = [-1, 1].map(sx => {
    const wb = new Builder();
    wb.loft([S(0.15, 0, 0.1, 0.45, 0.03, wing), S(1.0, 0.05, -0.1, 0.4, 0.025, wing), S(2.0, 0.1, -0.4, 0.28, 0.02, wing), S(3.0, 0.16, -0.9, 0.1, 0.015, C), S(3.15, 0.18, -1.0, 0, 0, C)].map(s => ({ p: s.p, r: s.r, c: s.c })), 6, { axis: 'x', n: 2 });
    const h = holder(sx * 0.1, 0.05, 0.1, wb); h.scale.x = sx; return h;
  });
  wings.forEach(w => g.add(w));
  g.userData = { height: 0.5, size: 6, wings, flyer: true, name: 'Pteranodon' };
  g.userData.animate = (t) => {
    const f = Math.sin(t * 5.5) * 0.6;
    g.userData.wings.forEach(w => { w.rotation.z = f; });
    g.position.y = Math.sin(t * 5.5) * 0.12;
  };
  return g;
}

export const DINOS = {
  rex: { make: makeRex, name: 'Tyrannosaurus', emoji: '🦖', speed: 3.4, hits: 14, weight: 1 },
  trike: { make: makeTrike, name: 'Triceratops', emoji: '🦕', speed: 2.0, hits: 11, weight: 1.2 },
  brachio: { make: makeBrachio, name: 'Brachiosaurus', emoji: '🌿', speed: 1.5, hits: 20, weight: 0.9 },
  raptor: { make: makeRaptor, name: 'Velociraptor', emoji: '🪶', speed: 5.2, hits: 8, weight: 1.3 },
  ptero: { make: makePtero, name: 'Pteranodon', emoji: '🦅', speed: 7, hits: 30, weight: 0.8 },
};

export function disposeDino(g) {
  g.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
}
