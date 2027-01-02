// Southspan Conference Center: one big expo hall ("Tomorrow, Probably") above Franklin St. Booths for Bloopy Labs (with two retired
// black-and-white robots), its rivals, SF3AM, Alta Redwood, the Seattle Gallery and a few others; Overpass Coffee; a stretch of
// stored office furniture; and a corner of boxes with a ladder. Content: data/conference.json. Exterior: js/world/conference.js.
import * as THREE from 'three';
import { G, rng, money, el } from '../core.js';
import { say, toast, openModal } from '../ui.js';
import { SPACE_NEEDLE, SASQUATCH, inspect } from '../gallery.js';
import { scaffold, person, patrons, hotspot, box, sphere, cyl, cone, glowBox, glowSphere, crate } from './kit.js';
import { textSign, bakeStatic } from './room.js';
import { canvasPlane, drawLenny, makeRobot, speechBubble, robotTalk } from './startup.js';

const P2 = Math.PI / 2, W = 48, D = 32, H = 7, HW = W / 2, HD = D / 2;
const STEEL = 0x1b1d21, EDGE = 0x3a3e45;
const pick = a => a[Math.floor(rng.next() * a.length) % a.length];
const data = () => G.data.conference || {};

const dynamic = g => { g.userData.dynamic = true; return g; };

function board(text, w, h, o = {}) {
  const px = o.px || 512, t = new THREE.CanvasTexture(textSign(text, { px, py: Math.round(px * h / w), ...o })); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false })); m.geometry.userData.own = true;
  return m;
}

/** Thin steel member between two points. */
function strut(ax, ay, az, bx, by, bz, t, color = STEEL) {
  const a = new THREE.Vector3(ax, ay, az), d = new THREE.Vector3(bx, by, bz).sub(a), m = box(0, 0, 0, t, d.length(), t, color, { rough: 0.5 });
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

/** The roof's space frame brought indoors: chords, posts and W diagonals along a wall. */
function lattice(g, ax, az, bx, bz, n, y0, y1) {
  const P = t => [ax + (bx - ax) * t, az + (bz - az) * t], s = (p, ya, q, yb, t) => g.add(strut(p[0], ya, p[1], q[0], yb, q[1], t));
  s(P(0), y0, P(1), y0, 0.16); s(P(0), y1, P(1), y1, 0.2);
  for (let i = 0; i < n; i++) {
    const l = P(i / n), m = P((i + 0.5) / n), r = P((i + 1) / n);
    s(l, 0, l, y1, 0.13); s(l, y0, m, y1, 0.11); s(m, y1, r, y0, 0.11);
  }
  s(P(1), 0, P(1), y1, 0.13);
}

/** A booth: carpet, back panel with its name, and a counter. z is the back edge; visitors stand on the +z side. */
function booth(S, o) {
  const { room } = S, g = room.group, zb = o.z, d = o.d || 5;
  g.add(box(o.x, 0.012, zb + d / 2, o.w, 0.024, d, o.carpet, { rough: 1 }));
  g.add(box(o.x, 1.3, zb + 0.1, o.w, 2.6, 0.16, o.color, { rough: 0.7 }), box(o.x, 2.64, zb + 0.1, o.w + 0.1, 0.08, 0.24, STEEL));
  for (const s of [-1, 1]) g.add(box(o.x + s * (o.w / 2 - 0.04), 1.3, zb + 0.55, 0.08, 2.6, 0.9, STEEL));
  room.collider(o.x, zb + 0.1, o.w, 0.3); for (const s of [-1, 1]) room.collider(o.x + s * (o.w / 2 - 0.04), zb + 0.55, 0.12, 0.9);
  const sw = Math.min(o.w - 0.8, o.sw || 5), sign = board(o.title, sw, 0.62, { fg: o.fg || '#ffffff' });
  sign.position.set(o.x + (o.sx || 0), 2.22, zb + 0.2); g.add(sign);
  if (o.desk) {
    const [dx, dz, dw] = o.desk;
    g.add(box(dx, 0.5, dz, dw, 1.0, 0.6, o.color, { rough: 0.6 }), box(dx, 1.03, dz, dw + 0.12, 0.06, 0.72, 0xe9e6de, { rough: 0.4 }));
    room.collider(dx, dz, dw + 0.1, 0.72);
  }
  return g;
}

function staff(S, id, x, z, o = {}) {
  const d = data().staff?.[id];
  return d && person(S, { ...d, x, z, rot: 0, r: 2.8, greet: () => pick(d.greet), ...o });
}

const picture = (S, work, x, y, z, w, h, textures) => {
  const g = S.room.group, mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); plane.geometry.userData.own = true; plane.visible = false; plane.name = 'expo_' + work.id;
  g.add(box(x, y, z, w + 0.16, h + 0.16, 0.06, 0x08090a), box(x, y, z + 0.035, w + 0.04, h + 0.04, 0.02, 0xe4e0d6));
  plane.position.set(x, y, z + 0.055); g.add(plane);
  new THREE.TextureLoader().load(work.image, t => {
    if (textures.disposed) { t.dispose(); return; }
    t.colorSpace = THREE.SRGBColorSpace; textures.list.push(t, mat);
    const a = t.image.width / t.image.height, pw = Math.min(w, h * a); plane.scale.set(pw, pw / a, 1);
    mat.map = t; mat.needsUpdate = true; plane.visible = true;
  }, undefined, e => console.error('[conference] artwork failed to load', work.id, e));
};

// ---------------------------------------------------------------- Bloopy's retired robots: pace, shiver, peer at visitors
function oldRobots(S, rec) {
  const area = { x0: -11.3, x1: -6.9, z0: -14.1, z1: -12.1 };
  const list = (data().robots || []).map((spec, i) => {
    const m = makeRobot({ ...spec, mono: true }), R = { spec, ...m, x: spec.x, z: spec.z, tx: spec.x, tz: spec.z, heading: 0, wait: 2 + i * 2.5, ph: i * 2.1, calm: 0, chat: 3 + i * 4, wave: 0 };
    dynamic(m.g).name = 'expo_robot_' + i; m.g.position.set(R.x, 0.16, R.z); S.room.group.add(m.g);
    R.bub = speechBubble(m.g);
    R.i = hotspot(S, 'expo_robot_' + i, R.x, R.z, 3.2, `${spec.name} · Retired model`, null, null,
      () => robotTalk(spec, { tag: 'First generation', reassure: data().robotReassure, onReassure: () => { R.calm = 25; R.wave = 2; } }), 'Talk');
    R.i.priority = 0.5;
    return R;
  });
  const update = (dt, T, px, pz) => {
    for (const R of list) {
      R.calm = Math.max(0, R.calm - dt); R.wave = Math.max(0, R.wave - dt); R.bub.tick(dt);
      const near = Math.hypot(px - R.x, pz - R.z) < 5, dx = R.tx - R.x, dz = R.tz - R.z, d = Math.hypot(dx, dz), moving = d > 0.08 && !near;
      let want = near ? Math.atan2(px - R.x, pz - R.z) : 0;
      if (moving) { want = Math.atan2(dx, dz); R.x += dx / d * 0.45 * dt; R.z += dz / d * 0.45 * dt; }
      else if (!near && (R.wait -= dt) <= 0) {
        R.wait = 3 + rng.next() * 5; R.tx = area.x0 + rng.next() * (area.x1 - area.x0); R.tz = area.z0 + rng.next() * (area.z1 - area.z0);
        const other = list.find(q => q !== R); if (other && Math.hypot(R.tx - other.x, R.tz - other.z) < 1.2) { R.tx = R.x; R.tz = R.z; }
      }
      R.heading += Math.atan2(Math.sin(want - R.heading), Math.cos(want - R.heading)) * Math.min(1, 3 * dt);
      if ((R.chat -= dt) <= 0 && !R.bub.showing) { R.chat = 8 + rng.next() * 8; R.bub.speak(pick(data().robotQuips || ['...']), 2.6); if (near) R.wave = 1.6; }
      const sh = R.calm > 0 ? 0.3 : 1;
      R.g.position.set(R.x, 0.16, R.z); R.g.rotation.y = R.heading;
      R.body.rotation.z = Math.sin(T * 19 + R.ph) * 0.02 * sh; R.body.position.y = 0.2 + (moving ? Math.abs(Math.sin(T * 7 + R.ph)) * 0.02 : 0);
      R.head.rotation.y = near ? Math.sin(T * 0.9 + R.ph) * 0.12 : Math.sin(T * 0.6 + R.ph) * 0.7;
      const blink = Math.sin(T * 1.3 + R.ph) > 0.985 ? 0.15 : 1; for (const e of R.eyes) e.scale.y = 0.04 * blink;
      R.sweat.visible = near && R.calm <= 0;
      R.armL.rotation.set(-0.9 + Math.sin(T * 13 + R.ph) * 0.05 * sh, 0, -0.5);
      if (R.wave > 0) R.armR.rotation.set(-2.6, 0, 0.35 + Math.sin(T * 9) * 0.3); else R.armR.rotation.set(-0.9 + Math.sin(T * 11 + R.ph) * 0.05 * sh, 0, 0.5);
      R.i.pos.x = rec.origin.x + R.x; R.i.pos.z = rec.origin.z + R.z;
    }
  };
  return { list, update };
}

/** Glimmr's mascot: legs, a hat, and it never blinks. */
function glimmrMonster() {
  const g = dynamic(new THREE.Group()), pink = 0xe04aa0;
  g.name = 'glimmr_monster';
  g.add(sphere(0, 1.25, 0, 0.62, 0.58, 0.55, pink, { rough: 0.3 }));
  for (const s of [-1, 1]) {
    g.add(cyl(s * 0.24, 0.4, 0, 0.09, 0.75, pink, { rough: 0.3 }), sphere(s * 0.26, 0.08, 0.1, 0.15, 0.09, 0.24, 0x2a1030, { rough: 0.3 }));
    g.add(sphere(s * 0.24, 1.38, 0.46, 0.19, 0.22, 0.12, 0xffffff, { rough: 0.15 }), sphere(s * 0.24, 1.38, 0.565, 0.085, 0.1, 0.04, 0x140a1c, { rough: 0.1 }));
  }
  g.add(box(0, 1.03, 0.53, 0.34, 0.035, 0.04, 0x140a1c), cyl(0, 1.8, 0, 0.5, 0.05, 0x241436), cyl(0, 2.02, 0, 0.3, 0.42, 0x241436), cyl(0, 1.88, 0, 0.31, 0.09, 0xffd36b));
  return g;
}

function drawBigPhone(s) {
  const { ctx: x, w, h } = s, g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1b1033'); g.addColorStop(0.55, '#4a1f86'); g.addColorStop(1, '#f08a2c');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  const hr = Math.floor(G.clock.hour), mi = Math.floor((G.clock.hour % 1) * 60), time = `${((hr + 11) % 12) + 1}:${String(mi).padStart(2, '0')}`;
  x.fillStyle = '#ffe8cc'; x.textBaseline = 'middle'; x.font = '700 15px "Trebuchet MS",sans-serif'; x.textAlign = 'left'; x.fillText(time, 16, 20); x.textAlign = 'right'; x.fillText('SF3AM 5G', w - 16, 20);
  x.textAlign = 'center'; x.font = '900 58px "Trebuchet MS",sans-serif'; x.fillStyle = '#fff'; x.fillText(time, w / 2, 110);
  x.font = '800 26px "Trebuchet MS",sans-serif'; x.fillStyle = '#ffb15c'; x.fillText('SF3AM', w / 2, 160); x.font = '600 14px "Trebuchet MS",sans-serif'; x.fillStyle = '#ffe8cc'; x.fillText("for people who are still up", w / 2, 186);
  const icons = ['🗺', '💬', '📷', '📻', '🚕', '🌫', '♟', '🎤', '🌲'];
  x.font = '30px sans-serif'; icons.forEach((e, i) => { const cx = w / 2 + (i % 3 - 1) * 72, cy = 252 + Math.floor(i / 3) * 74; x.fillStyle = 'rgba(255,255,255,.16)'; x.beginPath(); x.roundRect(cx - 27, cy - 27, 54, 54, 14); x.fill(); x.fillStyle = '#fff'; x.fillText(e, cx, cy + 2); });
  s.update();
}

function drawPictures(s) {
  const { ctx: x, w, h } = s, g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f3c07a'); g.addColorStop(0.6, '#c9805a'); g.addColorStop(1, '#3a2a2a');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,240,210,.9)'; x.beginPath(); x.arc(w * 0.68, h * 0.4, 30, 0, 7); x.fill();
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 11; i++) {
    const tx = ((i * 97 + layer * 41) % 110) / 100 * w, th = h * (0.5 + layer * 0.14 + (i * 31 % 17) / 90), tw = 13 + layer * 7;
    x.fillStyle = ['rgba(122,70,58,.55)', 'rgba(66,46,40,.8)', '#1a1613'][layer];
    x.fillRect(tx - 2 - layer, h - th, 4 + layer * 2, th);
    for (let k = 0; k < 6; k++) { const y = h - th + k * th * 0.13; x.beginPath(); x.moveTo(tx, y - 12); x.lineTo(tx - tw * (0.4 + k * 0.13), y + 16); x.lineTo(tx + tw * (0.4 + k * 0.13), y + 16); x.fill(); }
  }
  x.fillStyle = 'rgba(16,12,10,.62)'; x.fillRect(0, h * 0.66, w, h * 0.34);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff1d8'; x.font = '800 30px Georgia,serif'; x.fillText('ALTA REDWOOD PICTURES', w / 2, h * 0.77);
  x.font = '600 17px "Trebuchet MS",sans-serif'; x.fillStyle = '#ffce8a'; x.fillText('▶ now playing on a channel near you', w / 2, h * 0.9);
  s.update();
}

function drawBeforehand(s, pair, asked) {
  const { ctx: x, w, h } = s;
  x.fillStyle = '#06282a'; x.fillRect(0, 0, w, h); x.textAlign = 'left'; x.textBaseline = 'middle';
  x.font = '700 16px "Trebuchet MS",sans-serif'; x.fillStyle = '#5fd6cf'; x.fillText('ANSWER', 22, 36); x.fillText('QUESTION', 22, 138);
  x.font = '800 25px "Trebuchet MS",sans-serif'; x.fillStyle = '#ffffff'; x.fillText(pair[0], 22, 74, w - 44);
  x.fillStyle = asked ? '#ffd28a' : '#3f7f7c'; x.fillText(asked ? pair[1] : '(pending)', 22, 176, w - 44);
  s.update();
}

// ---------------------------------------------------------------- stored office furniture
function officeChair(color = 0x2b2e35) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.add(strut(0, 0.1, 0, Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3, 0.045, EDGE), sphere(Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3, 0.04, 0.04, 0.04, 0x111214)); }
  g.add(cyl(0, 0.27, 0, 0.035, 0.36, 0x9a9ea6, { metal: 0.6 }), box(0, 0.48, 0, 0.5, 0.09, 0.48, color), box(0, 0.86, -0.23, 0.46, 0.56, 0.07, color));
  for (const s of [-1, 1]) g.add(box(s * 0.28, 0.66, 0, 0.05, 0.04, 0.32, EDGE), box(s * 0.28, 0.57, -0.1, 0.04, 0.2, 0.04, EDGE));
  return g;
}
function officeDesk() {
  const g = new THREE.Group();
  g.add(box(0, 0.73, 0, 1.6, 0.05, 0.75, 0xd9d4c8, { rough: 0.6 }), box(0, 1.1, -0.4, 1.7, 0.95, 0.06, 0x7f8a96, { rough: 1 }), box(0, 1.59, -0.4, 1.74, 0.04, 0.08, EDGE));
  for (const s of [-1, 1]) g.add(box(s * 0.76, 0.36, 0, 0.05, 0.72, 0.7, EDGE));
  g.add(box(0.5, 0.42, 0.02, 0.4, 0.55, 0.6, 0xb7b9bd, { metal: 0.3 })); for (const y of [0.3, 0.48, 0.63]) g.add(box(0.5, y, 0.33, 0.14, 0.02, 0.02, EDGE));
  return g;
}
function cabinet() {
  const g = new THREE.Group(); g.add(box(0, 0.68, 0, 0.48, 1.36, 0.6, 0x9ea3a8, { metal: 0.3, rough: 0.5 }));
  for (let i = 0; i < 4; i++) g.add(box(0, 0.2 + i * 0.33, 0.305, 0.43, 0.29, 0.015, 0xb4b8bd, { metal: 0.3, rough: 0.5 }), box(0, 0.27 + i * 0.33, 0.32, 0.14, 0.025, 0.025, EDGE));
  return g;
}

function furnitureStaging(S) {
  const { room } = S, g = room.group;
  g.add(box(18.2, 0.01, 9.2, 10.8, 0.02, 12.2, 0x6f7276, { rough: 1 }));
  for (const z of [5.0, 8.0, 11.0]) for (const x of [15.2, 17.0]) {
    room.add(officeDesk(), x, z); room.collider(x, z - 0.05, 1.7, 0.85);
    if ((x + z) % 2 > 0.5) { room.add(officeChair(), x - 0.2, z + 0.85, Math.PI + (z - 8) * 0.12); room.collider(x - 0.2, z + 0.85, 0.5, 0.5); }
  }
  const stack = (x, z, n, rot) => { for (let i = 0; i < n; i++) { const c = officeChair(i % 2 ? 0x2b2e35 : 0x3d5a7a); room.add(c, x + i * 0.03, z + i * 0.05, rot + i * 0.06, i * 0.42); } room.collider(x, z, 0.75, 0.75); };
  stack(19.9, 4.6, 4, 0.3); stack(20.9, 5.2, 3, -0.5); stack(20.0, 6.0, 4, 1.1);
  for (let i = 0; i < 7; i++) room.add(cabinet(), HW - 0.45, 5.0 + i * 0.52, -P2);
  room.collider(HW - 0.45, 6.55, 0.65, 3.7);
  for (let i = 0; i < 4; i++) { const t = box(HW - 0.5 - i * 0.14, 0.95, 11.3, 0.06, 1.85, 2.2, i % 2 ? 0x8a6a48 : 0xd9d4c8); t.rotation.z = -0.12 - i * 0.02; g.add(t); } // tabletops leaning on the wall
  room.collider(HW - 0.65, 11.3, 1.0, 2.3);
  for (let i = 0; i < 5; i++) { const r = cyl(20.7 + (i % 3) * 0.44 + (i > 2 ? 0.22 : 0), 0.2 + (i > 2 ? 0.38 : 0), 13.9, 0.2, 2.6, [0x5a3d9a, 0x2f6b66, 0x7a3a3a, 0x4a4e55, 0xb8792e][i], { rough: 1 }); r.rotation.x = P2; g.add(r); } // rolled carpet
  room.collider(21.2, 13.9, 1.5, 2.7);
  room.place('sofa', 15.4, 13.6, Math.PI); room.place('lamp', 17.2, 13.9, 0);
  const sign = board('FURNITURE STORAGE\nNOT AN EXHIBIT. PEOPLE KEEP ASKING.', 3.4, 0.9, { bg: '#f2c230', fg: '#17191c', border: '#17191c' }); sign.position.set(16.1, 2.0, 3.35); g.add(sign);
  for (const x of [14.3, 17.9]) g.add(box(x, 1.2, 3.3, 0.07, 2.4, 0.07, STEEL)); room.collider(14.3, 3.3, 0.15, 0.15); room.collider(17.9, 3.3, 0.15, 0.15);
  hotspot(S, 'expo_furniture', 17.9, 8.0, 2.2, 'Stored office furniture', 'Try a chair', () => toast(pick(['You sit. It sinks slowly, with a sigh. You both needed that.', 'This one leans left. So does the next one. You respect the consistency.', 'A tag on the armrest reads "PROPERTY OF A STARTUP". There is no startup listed.'])));
}

function boxCorner(S) {
  const { room } = S, g = room.group, card = [0xb08a5a, 0xa47e50, 0xbb9665];
  const stack = (x, z, n, r, s = 0.8) => {
    for (let i = 0; i < n; i++) { const w = s - i * 0.06, h = s * 0.8, m = box(x, h / 2 + i * h, z, w, h, w, card[(i + Math.round(Math.abs(x * 3))) % 3], { rough: 1 }); m.rotation.y = r + i * 0.2; g.add(m); const t = box(x, (i + 1) * h + 0.004, z, w * 0.16, 0.012, w, 0xd8c79c); t.rotation.y = m.rotation.y; g.add(t); }
    room.collider(x, z, s, s);
  };
  stack(-HW + 0.7, HD - 0.7, 4, 0.1, 0.9); stack(-HW + 1.7, HD - 0.7, 3, -0.15, 0.9); stack(-HW + 0.7, HD - 1.8, 3, 0.25, 0.9); stack(-HW + 2.7, HD - 0.75, 2, 0.3); stack(-HW + 0.75, HD - 2.9, 2, -0.3); stack(-HW + 1.8, HD - 1.8, 1, 0.5); stack(-HW + 3.8, HD - 0.8, 1, 0.1); stack(-HW + 1.0, HD - 4.3, 1, 0.7);
  for (const [x, z, y] of [[-19.0, HD - 0.6, 0], [-19.0, HD - 0.6, 0.42], [-18.2, HD - 0.6, 0]]) { const c = crate(0x8a6a42); c.position.set(x, y, z); g.add(c); }
  room.collider(-18.6, HD - 0.6, 1.5, 0.5);
  // A-frame ladder, splayed along x
  const lx = -20.4, lz = HD - 3.5, top = 3.1, yellow = 0xf2c230;
  for (const s of [-1, 1]) for (const e of [-1, 1]) g.add(strut(lx + s * 0.75, 0, lz + e * 0.36, lx + s * 0.06, top, lz + e * 0.24, 0.07, s < 0 ? yellow : 0x8f949b));
  for (let i = 1; i < 10; i++) { const t = i / 10; g.add(box(lx - 0.75 + 0.69 * t, top * t, lz, 0.1, 0.035, 0.72 - 0.24 * t, yellow)); }
  g.add(box(lx, top, lz, 0.34, 0.06, 0.58, 0xd0701c)); room.collider(lx, lz, 1.5, 0.8);
  g.add(cone(-18.4, 0.34, lz + 0.4, 0.17, 0.66, 0xf26a1b), box(-18.4, 0.02, lz + 0.4, 0.44, 0.04, 0.44, 0x222226));
  room.addSign('HALL B\nOPENING SOON', 'left', HD - 3.0, 2.5, 2.2, 0.9, { bg: '#17191c', fg: '#ffd9a0', border: '#f08a2c', px: 384, py: 160 });
  hotspot(S, 'expo_ladder', lx, lz - 0.9, 1.9, 'A ladder', 'Look up', () => toast(pick(['The ladder leads to where a light bulb would be, if there were a light bulb.', 'A sticky note on the third rung: "BACK IN 5." The ink has faded.', 'You consider it. The ladder considers you.'])));
}

// ---------------------------------------------------------------- Overpass Coffee
function buyCoffee(d) {
  if (G.state.player.money < d.price) return `That one's ${money(d.price)}. Water's free, and so is the view.`;
  if (!G.mods.items?.add?.({ id: d.id, name: d.name, desc: d.desc, shape: 'cup', fn: 'drink', value: Math.round(d.price / 2), useMsg: d.msg }, { silent: true })) return 'Your bag is full. Finish something first and I will keep it warm.';
  G.addMoney(-d.price); G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
  G.log?.({ icon: '☕', cat: 'shop', text: `Bought a ${d.name} at Overpass Coffee`, key: 'overpass_coffee', gap: 1 });
  return pick(['One for you. Hold it steady, here comes a bus.', 'Careful, it\'s hot and we\'re technically in motion.', 'There you go. Best seat is by the lattice.']);
}
function coffeeMenu(ctl, intro) {
  ctl.set(intro || 'Drip, espresso, cold brew. All of it elevated. Sorry. They make me say that.', [
    ...(data().coffee || []).map(d => ({ label: `☕ ${d.name} · ${money(d.price)}`, keep: true, fn: c => coffeeMenu(c, buyCoffee(d)) })), { label: 'Bye' }]);
}
function overpassCoffee(S) {
  const { room } = S, g = room.group, x = 19, z = -12.4;
  g.add(box(19, 0.012, -10.6, 9.6, 0.024, 10.4, 0x7a4a2c, { rough: 0.8 }));
  g.add(box(x, 0.52, z, 6, 1.04, 0.7, STEEL, { rough: 0.5 }), box(x, 1.07, z, 6.2, 0.07, 0.86, 0xc08a52, { rough: 0.5 })); room.collider(x, z, 6.2, 0.86);
  for (let i = 0; i < 5; i++) g.add(strut(x - 2.9 + i * 1.16, 0.1, z + 0.37, x - 2.32 + i * 1.16, 0.95, z + 0.37, 0.05, 0xf08a2c), strut(x - 2.32 + i * 1.16, 0.95, z + 0.37, x - 1.74 + i * 1.16, 0.1, z + 0.37, 0.05, 0xf08a2c));
  g.add(box(x, 0.5, -15.5, 6.4, 1.0, 0.7, 0x2a2d33), box(x, 1.03, -15.5, 6.5, 0.06, 0.76, 0xc08a52)); room.collider(x, -15.5, 6.5, 0.8);
  g.add(box(x + 1.5, 1.4, z, 1.1, 0.55, 0.5, 0xc9ccd2, { metal: 0.7, rough: 0.3 }), box(x + 1.5, 1.72, z, 1.0, 0.1, 0.46, STEEL), cyl(x + 0.5, 1.35, z, 0.1, 0.5, 0x2b2b2b), cyl(x + 0.5, 1.7, z, 0.14, 0.2, 0x6b4a2c));
  for (let i = 0; i < 9; i++) g.add(cyl(x - 2.6 + i * 0.28, 1.13, -15.4, 0.07, 0.14, i % 3 ? 0xf1ece0 : 0xf08a2c), cyl(x - 2.5 + (i % 5) * 0.12, 1.16, z - 0.15 + Math.floor(i / 5) * 0.16, 0.05, 0.13, 0xf1ece0));
  for (const y of [1.75, 2.3]) { g.add(box(x + 1.4, y, -15.75, 3, 0.05, 0.35, 0xc08a52)); for (let i = 0; i < 7; i++) g.add(box(x + 0.15 + i * 0.4, y + 0.15, -15.75, 0.2, 0.26, 0.15, [0x6a3aa0, 0xf08a2c, 0x2f6b66][i % 3])); }
  const sign = board('OVERPASS COFFEE', 3.4, 0.7, { bg: '#17191c', fg: '#ffb15c', border: '#f08a2c' }); sign.position.set(x - 1.5, 2.95, -15.9); g.add(sign);
  const menu = board((data().coffee || []).map(d => `${d.name}  ${money(d.price)}`).join('\n'), 2.3, 0.95, { bg: '#22252a', fg: '#f1ece0', fs: 42 }); menu.position.set(x - 1.5, 1.95, -15.9); g.add(menu);
  for (const [tx, tz] of [[15.8, -7.6], [19.2, -8.4], [22.0, -6.8]]) {
    g.add(cyl(tx, 0.74, tz, 0.48, 0.05, 0xc08a52, { rough: 0.5 }), cyl(tx, 0.37, tz, 0.045, 0.72, STEEL), cyl(tx, 0.02, tz, 0.28, 0.04, STEEL)); room.collider(tx, tz, 0.8, 0.8);
    room.place('chair', tx - 0.85, tz, P2); room.place('chair', tx + 0.85, tz, -P2);
  }
  room.place('plant', 23.3, -11.6, 0); room.place('plant', 14.9, -12.6, 0);
  const order = () => say('Overpass Coffee', 'Order at the counter. The cups are rattling in time with Franklin Street.', { portrait: '☕', tag: 'Counter', choices: [{ label: '☕ Order', keep: true, fn: c => coffeeMenu(c) }, { label: 'Bye' }] });
  staff(S, 'barista', x - 0.6, z - 1.1, { r: 3, act: order, actLabel: 'Order coffee', menu: () => [{ label: '☕ Order coffee', keep: true, fn: c => coffeeMenu(c) }] });
  hotspot(S, 'overpass_counter', x + 1.6, z + 1.2, 1.8, 'Overpass Coffee', 'Order coffee', order);
}

// ---------------------------------------------------------------- the hall
export function buildConference(b, api) {
  const S = scaffold(b, api, W, D, {
    h: H, floor: 'concrete', floor1: 0xa9abab, wall: 0x666b73, wall2: 0x565b62, style: 'plain', wainscotH: 0, trim: 0x17191c, ceilColor: 0x15171a, beamColor: 0x24272c, door: { x: 0 }, walls: { front: { cap: false } },
  }, { bg: 0x0d0f13, hemiSky: 0xf2efe6, hemiGround: 0x4a4c55, hemiI: 1.05, dirColor: 0xfff3e0, dirI: 0.95, fogNear: 45, fogFar: 110 });
  const { room, rec } = S, g = room.group, screens = [], textures = { list: [], disposed: false };
  rec.origin = api.origin;
  const screen = (w, h, pw, ph, x, y, z) => { const s = canvasPlane(w, h, pw, ph); s.mesh.position.set(x, y, z); g.add(box(x, y, z - 0.05, pw + 0.12, ph + 0.12, 0.07, 0x0c0d10), s.mesh); screens.push(s); return s; };

  // ---- shell: long windows behind a black W lattice, like the roof outside
  const win = { w: 3.1, h: 2.5, y: 0.75, curtains: false, plant: false, frame: STEEL };
  for (const z of [-13, -9, -5, -1, 3, 7]) room.addWindow('left', z, win);
  for (const z of [-9, -5, -1]) room.addWindow('right', z, win);
  lattice(g, -HW + 0.35, -15, -HW + 0.35, 9, 6, 0.45, 3.6); lattice(g, HW - 0.35, -11, HW - 0.35, 1, 3, 0.45, 3.6);
  lattice(g, -HW + 0.3, -HD + 0.25, 14, -HD + 0.25, 10, 3.0, 4.8);
  const title = board(data().show || 'EXPO', 13, 1.15, { px: 1024, bg: '#f08a2c', fg: '#17191c' }); title.position.set(-4, 3.85, -HD + 0.42); g.add(title);
  for (const x of [-12, 0, 12]) g.add(box(x, 0.006, -8.1, 9, 0.012, 2.6, 0x8b3a24, { rough: 1 })); // aisle carpet
  g.add(box(0, 0.006, 5.6, 2.8, 0.012, 20, 0x8b3a24, { rough: 1 }));

  // ---- registration
  g.add(box(-4.6, 0.52, 9.6, 4.2, 1.04, 0.7, STEEL), box(-4.6, 1.07, 9.6, 4.4, 0.06, 0.84, 0xe9e6de)); room.collider(-4.6, 9.6, 4.4, 0.84);
  const reg = board('REGISTRATION', 3.2, 0.5, { fg: '#ffb15c' }); reg.position.set(-4.6, 0.58, 9.96); g.add(reg);
  for (let i = 0; i < 4; i++) g.add(box(-5.8 + i * 0.32, 1.12, 9.6, 0.24, 0.05, 0.34, [0xf08a2c, 0x2f6bff, 0x5a3d9a, 0xe04aa0][i]));
  const badge = () => {
    const f = G.state.flags;
    if (f.expo_badge) return 'You have a badge already. Two badges and people start asking you for directions.';
    if (!G.mods.items?.add?.({ id: 'expo_badge', name: 'Tomorrow, Probably badge', desc: 'An expo badge from the Southspan Conference Center. Under "Title" it says "Probably".', shape: 'postcard', value: 2 }, { silent: true })) return 'Your bag is full. Make some room and I will print you one.';
    f.expo_badge = true; G.log?.({ icon: '🎫', cat: 'places', text: 'Picked up a badge at the Southspan Conference Center' });
    return 'Here you are. I left the job title as "Probably". Everyone did.';
  };
  staff(S, 'desk', -4.6, 8.7, { act: rec2 => say(rec2.name, badge(), { portrait: '🎫', tag: 'Registration' }), actLabel: 'Get a badge' });

  // ---- back row: Glimmr, Bloopy Labs, SF3AM
  booth(S, { x: -18, z: -15.4, w: 9, color: 0xa02a72, carpet: 0x3a1230, title: 'GLIMMR', sw: 3.4, sx: 1.6, desk: [-15.9, -12.2, 2.4] });
  g.add(cyl(-20.3, 0.2, -12.9, 1.05, 0.4, 0xf4f0f6, { rough: 0.3 }), cyl(-20.3, 0.41, -12.9, 1.0, 0.02, 0xffd36b)); room.collider(-20.3, -12.9, 1.8, 1.8);
  const monster = glimmrMonster(); monster.position.set(-20.3, 0.42, -12.9); g.add(monster);
  staff(S, 'glimmr', -15.9, -13.1);
  hotspot(S, 'expo_glimmr', -20.3, -11.4, 1.7, 'Glimmr Assist mascot', 'Stare back', () => toast(pick(['You stare. It stares. Your eyes water. Its do not.', 'You blink first. Somewhere, a dashboard goes up.', 'The hat tilts half a degree. It was probably the air conditioning.'])));

  booth(S, { x: -6.3, z: -15.4, w: 11.4, color: 0x2f6bff, carpet: 0x12264e, title: 'BLOOPY LABS', sw: 4.4, sx: 2.4, desk: [-2.6, -12.2, 2.4] });
  g.add(box(-9.1, 0.08, -13.1, 5.2, 0.16, 2.9, 0xf2f2f0, { rough: 0.5 })); for (let i = 0; i < 9; i++) g.add(box(-11.4 + i * 0.575, 0.165, -11.72, 0.29, 0.012, 0.14, 0x121214));
  const rope = (ax, az, bx, bz) => { g.add(strut(ax, 0.78, az, bx, 0.78, bz, 0.045, 0x121214)); for (const [x, z] of [[ax, az], [bx, bz]]) g.add(cyl(x, 0.42, z, 0.03, 0.84, 0xc9ccd2, { metal: 0.6 }), cyl(x, 0.02, z, 0.16, 0.04, 0xc9ccd2, { metal: 0.6 })); };
  rope(-11.8, -11.4, -9.1, -11.4); rope(-9.1, -11.4, -6.4, -11.4); rope(-6.4, -11.4, -6.4, -14.5);
  room.collider(-9.1, -11.45, 5.5, 0.12); room.collider(-6.4, -13.0, 0.12, 3.2);
  const old = board('THE ORIGINALS\nFIRST GENERATION · NO COLOR, MANY FEELINGS', 4.4, 0.72, { bg: '#f4f4f2', fg: '#121214', border: '#121214' }); old.position.set(-9.3, 1.25, -15.18); g.add(old);
  const lenny = screen(448, 280, 1.5, 0.94, -2.6, 1.35, -15.1); drawLenny(lenny.ctx, 448, 280, { eye: 'happy', mouth: 'grin', look: 0, cursor: true, text: 'hi, expo!' }); lenny.update();
  staff(S, 'bloopy', -2.6, -13.1);
  const robots = oldRobots(S, rec);

  booth(S, { x: 6.6, z: -15.4, w: 10, color: 0x2e1a4a, carpet: 0x1c1030, title: 'SF3AM', fg: '#ffb15c', sw: 3.2, sx: -1.6, desk: [4.4, -12.2, 2.4] });
  g.add(box(9.2, 1.95, -13.5, 2.0, 3.6, 0.22, 0x0c0a14, { rough: 0.3 }), box(9.2, 0.08, -13.5, 2.6, 0.16, 1.2, 0xf08a2c)); room.collider(9.2, -13.5, 2.6, 1.0);
  const phone = canvasPlane(256, 470, 1.84, 3.38); phone.mesh.position.set(9.2, 1.95, -13.38); g.add(phone.mesh); screens.push(phone); drawBigPhone(phone);
  staff(S, 'sf3am', 4.4, -13.1);
  hotspot(S, 'expo_phone', 9.2, -11.9, 1.9, 'The very large phone', 'Press the screen', () => toast(pick(['You lean on the map icon with both hands. It opens, politely, very far above you.', 'Full bars. Of course it has full bars.', 'It asks for your thumbprint. The sensor is the size of a doormat.'])));

  // ---- middle row: Beforehand, Second Fog, Alta Redwood, Seattle Gallery
  booth(S, { x: -18.4, z: -5.6, w: 7.4, d: 4.6, color: 0x0f6a66, carpet: 0x0a3634, title: 'BEFOREHAND AI', desk: [-20.1, -2.7, 2.2] });
  const ahead = screen(448, 224, 2.3, 1.15, -16.9, 1.2, -5.3);
  staff(S, 'beforehand', -20.1, -3.6);
  booth(S, { x: -9.4, z: -5.6, w: 7, d: 4.6, color: 0x77838f, carpet: 0x3d444c, title: 'SECOND FOG SYSTEMS', desk: [-10.9, -2.7, 2.2] });
  g.add(box(-7.5, 0.55, -3.7, 1.5, 1.1, 1.0, 0xc9d0d6, { metal: 0.4, rough: 0.4 }), cyl(-7.5, 1.25, -3.7, 0.34, 0.3, 0x3a4048), glowBox(-7.95, 0.8, -3.19, 0.1, 0.1, 0.02, 0x7fe0a0), glowBox(-7.75, 0.8, -3.19, 0.1, 0.1, 0.02, 0xffd36b)); room.collider(-7.5, -3.7, 1.5, 1.0);
  const puffs = Array.from({ length: 9 }, (_, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 1, transparent: true, opacity: 0.3, depthWrite: false })); m.geometry.userData.own = true; m.userData.t = i / 9; g.add(m); return m; });
  staff(S, 'secondfog', -10.9, -3.6);

  booth(S, { x: -0.2, z: -5.6, w: 8.4, d: 4.6, color: 0x5a3b26, carpet: 0x2c3a26, title: 'ALTA REDWOOD', fg: '#ffdca8', desk: [-2.4, -2.7, 2.0] });
  for (const [x, z, r] of [[-3.7, -4.5, 0.34], [3.3, -4.4, 0.4], [2.6, -5.0, 0.26]]) { g.add(cyl(x, 1.7, z, r, 3.4, 0x7a4630, { rough: 1 }), cyl(x, 0.12, z, r * 1.35, 0.24, 0x6a3a28, { rough: 1 })); for (let k = 0; k < 3; k++) g.add(cone(x, 3.3 + k * 0.6, z, r * 2.6 - k * 0.22, 0.95, [0x2f5a34, 0x37683b, 0x3f7642][k], { rough: 1 })); room.collider(x, z, r * 2, r * 2); }
  const film = screen(448, 252, 2.5, 1.4, 0.4, 1.2, -5.3); drawPictures(film);
  const watch = () => openModal('Alta Redwood Pictures', el('div', {},
    el('p', {}, 'The booth screen has a tiny keyboard and one very good bookmark. These open in a new tab:'),
    ...(data().links || []).map(l => el('p', {}, el('a', { class: 'btn', href: l.url, target: '_blank', rel: 'noopener' }, l.label)))), { buttons: [{ label: 'Close' }] });
  staff(S, 'altaredwood', -2.4, -3.6, { menu: () => [{ label: '▶ Alta Redwood Pictures', fn: watch }] });
  hotspot(S, 'expo_altaredwood', 0.8, -3.6, 1.8, 'Alta Redwood Pictures', 'Watch the channel', watch);
  for (const x of [0.0, 1.2]) { g.add(cyl(x, 0.24, -2.5, 0.27, 0.48, 0x8a5a38, { rough: 1 }), cyl(x, 0.49, -2.5, 0.25, 0.02, 0xd9b184)); room.collider(x, -2.5, 0.5, 0.5); } // stump stools

  booth(S, { x: 9.2, z: -5.6, w: 7.4, d: 4.6, color: 0x131619, carpet: 0x2a2d30, title: 'SEATTLE GALLERY', fg: '#e4dfce', sw: 3.6 });
  [SPACE_NEEDLE, SASQUATCH].forEach((work, i) => {
    const x = 7.5 + i * 3.4;
    picture(S, work, x, 1.15, -5.38, 1.9, 1.35, textures);
    hotspot(S, 'expo_art_' + i, x, -4.2, 1.5, work.title, 'Look at artwork', () => inspect(work));
  });
  staff(S, 'gallery', 9.2, -4.3, { r: 2.4, menu: () => [SPACE_NEEDLE, SASQUATCH].map(w => ({ label: `🖼 ${w.title}`, fn: () => inspect(w) })) });
  g.add(box(9.2, 0.22, -2.0, 1.9, 0.44, 0.5, 0x08090a)); room.collider(9.2, -2.0, 1.9, 0.5);

  // ---- NimbusLoaf's toaster
  booth(S, { x: -18.4, z: 2.6, w: 7.4, d: 4.6, color: 0xd98a40, carpet: 0x6a4224, title: 'NIMBUSLOAF', desk: [-20.2, 5.5, 2.0] });
  g.add(box(-16.9, 0.3, 4.6, 2.6, 0.6, 1.5, 0x2a2d33), box(-16.9, 1.15, 4.6, 2.1, 1.1, 1.0, 0xd5d8dd, { metal: 0.6, rough: 0.25 }), box(-16.9, 1.705, 4.6, 1.7, 0.02, 0.5, 0x0c0d10), box(-15.8, 1.3, 4.6, 0.12, 0.1, 0.3, 0x17191c), glowBox(-16.9, 0.85, 5.11, 0.5, 0.12, 0.02, 0x7fdcff)); room.collider(-16.9, 4.6, 2.6, 1.5);
  const loaf = dynamic(new THREE.Group()); loaf.add(box(0, 0, 0, 1.35, 0.85, 0.3, 0xe2b06a, { rough: 1 }), box(0, 0.44, 0, 1.45, 0.16, 0.32, 0x9a5a2c, { rough: 1 }), box(0, 0, 0.16, 1.15, 0.7, 0.01, 0xf3d9a4, { rough: 1 })); loaf.position.set(-16.9, 1.35, 4.6); g.add(loaf);
  staff(S, 'nimbusloaf', -20.2, 4.6);

  overpassCoffee(S); furnitureStaging(S); boxCorner(S);
  room.place('plant', 3.2, 14.6, 0); room.place('plant', -3.2, 14.6, 0);
  patrons(S, (data().visitors || []).map(v => ({ ...v })));

  rec.lights.length = 0;
  rec.lights.push({ x: -8, z: -11.5, y: 3.4, color: 0xdfe8ff, intensity: 26, distance: 13 }, { x: 19, z: -10.5, y: 3, color: 0xffc27a, intensity: 30, distance: 12 }, { x: 4, z: -2.5, y: 3.4, color: 0xffe2b8, intensity: 24, distance: 13 }, { x: -18, z: 3.5, y: 3.4, color: 0xffd9a8, intensity: 22, distance: 12 });
  bakeStatic(g);

  let T = 0, slow = 0, qa = 0, qaT = 0, asked = false;
  const pairs = data().beforehand?.length ? data().beforehand : [['Yes.', 'Is it on?']];
  drawBeforehand(ahead, pairs[0], false);
  rec.update = dt => {
    T += dt;
    const P = G.player.pos, px = P.x - rec.origin.x, pz = P.z - rec.origin.z;
    robots.update(dt, T, px, pz);
    const want = Math.atan2(px - monster.position.x, pz - monster.position.z);
    monster.rotation.y += Math.atan2(Math.sin(want - monster.rotation.y), Math.cos(want - monster.rotation.y)) * Math.min(1, 2 * dt); // it always finds you
    for (const m of puffs) {
      const t = m.userData.t = (m.userData.t + dt * 0.11) % 1, s = 0.16 + t * 0.55;
      m.position.set(-7.5 + Math.sin(t * 7 + m.id) * 0.3 * t, 1.4 + t * 1.5, -3.7 + Math.cos(t * 5 + m.id) * 0.25 * t); m.scale.setScalar(s); m.material.opacity = 0.34 * (1 - t);
    }
    const c = T % 7; // the loaf sits, pops, and sinks back
    loaf.position.y = 1.35 + (c < 5 ? 0 : c < 5.25 ? (c - 5) * 3.4 : 0.85 * Math.max(0, 1 - (c - 5.25) / 1.6)); loaf.rotation.z = c > 5 && c < 6 ? Math.sin(c * 20) * 0.02 : 0;
    if ((slow -= dt) <= 0) { slow = 5; drawBigPhone(phone); }
    if ((qaT += dt) > (asked ? 3.5 : 2.5)) { qaT = 0; asked = !asked; if (!asked) qa = (qa + 1) % pairs.length; drawBeforehand(ahead, pairs[qa], asked); }
  };
  rec.dispose = () => {
    textures.disposed = true; for (const t of textures.list) t.dispose();
    for (const s of screens) { s.tex.dispose(); s.mat.dispose(); } for (const m of puffs) m.material.dispose();
  };
  rec.name = b.name || 'Southspan Conference Center';
  rec.camDist = 12.5; rec.spawn = { x: 0, z: 10.6, heading: Math.PI };
  rec.conference = { robots: robots.list, monster };
  return rec;
}
