// Shared scaffolding + decor props for interior builders.
import * as THREE from 'three';
import { G, hashStr, RNG, el } from '../core.js';
import { say } from '../ui.js';
import { box, sphere, cyl, cone, glowSphere, glowBox, mesh, stdMat, textSign } from './room.js';
import { addPerson } from './people.js';

export { box, sphere, cyl, cone, glowSphere, glowBox, stdMat };

/** Common start of every builder: room + people context + the interior record skeleton. */
export function scaffold(b, api, w, d, ro = {}, mood = {}) {
  const room = api.makeRoom(w, d, { name: b.name, seed: hashStr(b.id || b.name || 'x'), ...ro });
  const ctx = { persons: [], api, room };
  const rec = {
    name: b.name || 'Inside', size: { w, d }, group: room.group, room, colliders: room.colliders, persons: ctx.persons,
    exits: [{ x: room.doorX, z: d / 2 - 0.9, r: 1.7 }], spawn: { x: room.doorX, z: d / 2 - 2.6, heading: Math.PI }, lights: room.lights, mood,
  };
  return { room, ctx, rec, api, b, rnd: new RNG(hashStr(b.id || b.name || 'x')) };
}

export const person = (S, o) => addPerson(S.ctx, S.room, o);

/** Register a plain interactable at a local position. */
export function hotspot(S, id, x, z, r, label, actLabel, act, talk, talkLabel) {
  return S.api.addInteractable({ id, pos: S.api.world(x, z), r, label, actLabel, act, talk, talkLabel });
}

export const LOOKS = {
  barista: { female: true, outfit: 'casual', top: 0x6b3fa0, hair: 0x3a2418, hairStyle: 'bun', accessories: ['glasses'] },
  clerk: { female: false, outfit: 'casual', top: 0x2f7f86, hairStyle: 'short', accessories: ['glasses'] },
  boss: { female: false, outfit: 'suit', hairStyle: 'short', hair: 0xbdbdc4 },
  chef: { female: true, outfit: 'chef', hairStyle: 'bun' },
  officer: { female: false, outfit: 'cop' },
};

export function patrons(S, spots, rnd = S.rnd) {
  const outf = ['casual', 'hoodie', 'coat', 'hipster', 'dress', 'casual'];
  spots.forEach((s, i) => {
    person(S, {
      name: s.name || 'Patron ' + (i + 1), interact: s.talk !== false && !!s.lines, x: s.x, z: s.z, rot: s.rot || 0, pose: s.pose || 'stand', turn: 0.6,
      look: { female: rnd.chance(0.5), outfit: rnd.pick(outf), seed: 500 + hashStr((S.b.id || '') + i) % 400, hat: null }, lines: s.lines, title: s.title || 'Local',
      y: s.y || 0, greet: s.greet, menu: s.menu,
    });
  });
}

// ---------------------------------------------------------------- decor props
export function crate(color = 0x9a6a42) {
  const g = new THREE.Group();
  g.add(box(0, 0.2, 0, 0.6, 0.4, 0.45, color, { rough: 0.9 }));
  g.add(box(0, 0.4, 0, 0.62, 0.03, 0.47, 0x6a4a2c));
  return g;
}
export function produceCrate(color, kind = 'sphere') {
  const g = crate();
  for (let i = 0; i < 7; i++) {
    const x = -0.2 + (i % 4) * 0.13, z = -0.1 + Math.floor(i / 4) * 0.18;
    if (kind === 'sphere') g.add(sphere(x, 0.46, z, 0.07, 0.07, 0.07, color, { rough: 0.55 }));
    else g.add(cyl(x, 0.48, z, 0.035, 0.18, color));
  }
  return g;
}
export function balloon(color) {
  const g = new THREE.Group();
  g.add(sphere(0, 2.1, 0, 0.2, 0.25, 0.2, color, { rough: 0.25 }));
  g.add(cyl(0, 1.0, 0, 0.004, 2.0, 0xffffff));
  return g;
}
export function bottleRow(n, y, w, colors) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * (w / n), c = colors[i % colors.length], h = 0.22 + (i * 7 % 5) * 0.02;
    g.add(cyl(x, y + h / 2, 0, 0.04, h, c, { rough: 0.2 }));
    g.add(cyl(x, y + h + 0.05, 0, 0.015, 0.1, c, { rough: 0.2 }));
  }
  return g;
}
export function clothesRack(colors) {
  const g = new THREE.Group(), steel = 0xb8bcc8;
  g.add(cyl(-0.7, 0.8, 0, 0.02, 1.6, steel, { metal: 0.6 })); g.add(cyl(0.7, 0.8, 0, 0.02, 1.6, steel, { metal: 0.6 }));
  const rail = cyl(0, 1.5, 0, 0.015, 1.5, steel, { metal: 0.6 }); rail.rotation.z = Math.PI / 2; g.add(rail);
  g.add(box(0, 0.02, 0, 1.6, 0.04, 0.5, 0x3a2a4a));
  for (let i = 0; i < 9; i++) {
    const c = colors[i % colors.length];
    const x = -0.62 + i * 0.155;
    g.add(box(x, 1.18, 0, 0.1, 0.55, 0.3, c, { rough: 1 }));
    g.add(box(x, 1.45, 0, 0.11, 0.08, 0.32, c, { rough: 1 }));
  }
  return g;
}
export function mirror(w = 0.8, h = 1.9) {
  const g = new THREE.Group();
  g.add(box(0, h / 2, 0, w + 0.1, h + 0.1, 0.05, 0xd8a030, { metal: 0.5, rough: 0.4 }));
  g.add(box(0, h / 2, 0.03, w, h, 0.01, 0xcfe4ee, { rough: 0.08, metal: 0.9 }));
  return g;
}
export function recordBin(colors) {
  const g = new THREE.Group();
  g.add(box(0, 0.35, 0, 1.3, 0.7, 0.55, 0x7a4a2c, { rough: 0.9 }));
  for (let i = 0; i < 14; i++) { const c = colors[i % colors.length]; const s = box(-0.58 + i * 0.09, 0.78, 0, 0.012, 0.32, 0.32, c); s.rotation.z = (i % 2 ? 0.15 : -0.1); g.add(s); }
  return g;
}
export function pedestal(h = 1.0, top = 0xe8e0d0) {
  const g = new THREE.Group();
  g.add(box(0, h / 2, 0, 0.7, h, 0.7, 0xd8d0c4, { rough: 0.6 }));
  g.add(box(0, h + 0.03, 0, 0.8, 0.06, 0.8, top, { rough: 0.5 }));
  return g;
}
export function tool(colorA) {
  const g = new THREE.Group();
  g.add(cyl(0, 0.15, 0, 0.015, 0.3, 0x6a3a1c)); g.add(box(0, 0.32, 0, 0.14, 0.06, 0.03, colorA, { metal: 0.6 }));
  return g;
}
/** Wall pegboard with tool silhouettes drawn on a canvas. */
export function pegboard(w, h, color = '#b9986a') {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w); const x = c.getContext('2d');
  x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = 'rgba(0,0,0,.18)'; for (let py = 8; py < c.height; py += 16) for (let px = 8; px < c.width; px += 16) { x.beginPath(); x.arc(px, py, 1.6, 0, 6.3); x.fill(); }
  x.fillStyle = 'rgba(30,20,40,.7)';
  for (let i = 0; i < 6; i++) { const px = 22 + i * 38; x.fillRect(px, 24, 6, 60); x.fillRect(px - 8, 20, 22, 10); }
  x.fillStyle = 'rgba(240,138,44,.85)'; for (let i = 0; i < 4; i++) { x.fillRect(30 + i * 52, 110, 8, 70); x.fillRect(24 + i * 52, 104, 20, 12); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })); m.receiveShadow = true; m.geometry.userData.own = true;
  m.userData.tex = t; return m;
}

/** Frame a text label above a counter etc. */
export function plaque(text, w, h, o = {}) {
  const t = new THREE.CanvasTexture(textSign(text, { bg: o.bg || '#2e1a4a', fg: o.fg || '#ffd9a0', border: o.border || '#d8a030', px: 256, py: Math.round(256 * h / w) })); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); m.geometry.userData.own = true; m.userData.tex = t; return m;
}

/** A small clickable book cover for in-game readers: opens the public-domain edition (`url`) in a new tab. */
export function bookCover(url, title, byline, o = {}) {
  const bg = o.bg || '#6a2a1c', fg = o.fg || '#f6e6b8';
  return el('a', {
    href: url, target: '_blank', rel: 'noopener', title: `Open ${title} at Standard Ebooks (new tab)`,
    style: `display:flex;align-items:center;gap:12px;margin:0 0 12px;padding:10px 14px;border-radius:4px 10px 10px 4px;border-left:8px solid rgba(0,0,0,.35);background:${bg};color:${fg};text-decoration:none;box-shadow:0 2px 6px rgba(0,0,0,.35)`,
  },
    el('span', { style: 'font-size:28px;line-height:1' }, '📖'),
    el('span', {}, el('b', { style: 'display:block;font-size:1.05em' }, title), el('span', { style: 'font-size:.82em;opacity:.85' }, byline), el('span', { style: 'display:block;font-size:.72em;opacity:.7;margin-top:2px' }, 'Click the book to read it free at Standard Ebooks ↗')));
}

export function say2(name, text, opts) { return say(name, text, opts); }
export { mesh };
