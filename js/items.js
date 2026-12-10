// Items: ~55 predefined collectibles & tools, bag UI (12 slots), hold/use/drop/sell, bubble cannon, vintage camera, drone, tent camping,
// shop + pawn UIs, selling to NPCs, and generated products (procedural SVG icons + names, AI-assisted when available).
import * as THREE from 'three';
import { G, bus, el, esc, money, rng, RNG, hashStr, clamp, angDiff } from './core.js';
import { toast, say, openModal, closeModal, modalOpen, captureElement, lightbox } from './ui.js';
import { ai } from './ai.js';
import { input } from './input.js';
import { svg as svgOf, shapeNames, hasArt } from './items/svg.js';
import { sleepFor, sleepMenu } from './interiors/sleep.js';

export const defs = {};
export const svg = (item, o) => svgOf(item, o);
let cfg = { bagCapacity: 12, markup: {}, gen: {}, fortunes: [], rarityColors: {} };
const MELODIES = { chime: [988, 1319], bark: [196, 165], squeak: [1320, 1760], play: [392, 440, 523, 494, 392, 330], sound: [523, 659, 784] };

const flags = () => G.state.flags;
const inv = () => G.state.inventory;
const cap = () => cfg.bagCapacity || 12;
const uid = () => Math.random().toString(36).slice(2, 8);
const tone = (f, d, t = 'sine', v = 0.12) => G.audio && G.audio.tone && G.audio.tone(f, d, t, v);
const sfx = (n) => G.audio && G.audio.sfx && G.audio.sfx(n);

// ---------------------------------------------------------------- inventory
const clone = (d) => JSON.parse(JSON.stringify(d));
function resolveDef(idOrItem) {
  if (!idOrItem) return null;
  if (typeof idOrItem === 'object') return idOrItem;
  if (defs[idOrItem]) return defs[idOrItem];
  const g = (flags().items_gen || []).find(e => e.item.id === idOrItem);
  return g ? g.item : null;
}
export function has(id) { return inv().some(i => i.id === id || i.uid === id); }
export function list() { return inv(); }
export function heldItem() { const h = G.state.held; return h ? inv().find(i => i.id === h || i.uid === h) || null : null; }
export const held = heldItem;

export function add(idOrItem, o = {}) {
  const def = resolveDef(idOrItem);
  if (!def || !def.id) return false;
  if (inv().length >= cap()) { if (!o.silent) toast(`Your bag is full (${cap()} items). Sell or drop something first.`); return false; }
  const it = clone(def); delete it.shops; delete it.price; delete it.isNew;
  it.uid = uid(); if (!it.palette) it.palette = ['#6a3aa0', '#f08a2c', '#f1e3c8'];
  inv().push(it);
  if (!o.silent) { toast(`🎒 ${it.name} added to your bag.`); sfx('ui'); }
  bus.emit('item:added', it);
  return true;
}
export function remove(idOrUid) {
  const k = inv().findIndex(i => i.uid === idOrUid || i.id === idOrUid);
  if (k < 0) return null;
  const [it] = inv().splice(k, 1);
  if (G.state.held && !inv().some(i => i.id === G.state.held)) hold(null, true);
  bus.emit('item:removed', it);
  return it;
}

// ---------------------------------------------------------------- held item model + HUD
let heldObj = null, heldKey = '', umbrellaOpen = false, flashlightOn = false;
const texCache = new Map();
const iconCanvas = () => { const c = document.createElement('canvas'); c.width = c.height = 128; return c; };
// Icon strings rely on the HTML parser's leniency (some repeat an attribute, which strict SVG images reject),
// so re-serialise through it exactly as the bag displays them before decoding the icon as an image.
function strictSvg(markup) {
  const tpl = document.createElement('template'); tpl.innerHTML = markup;
  return new XMLSerializer().serializeToString(tpl.content.firstElementChild);
}
function iconTexture(it) {
  const key = (hasArt(it) ? it.id + '|' + it.shape : 'parcel') + '|' + (it.palette || []).join('') + '|' + (it.svgSeed || 0);
  if (texCache.has(key)) return texCache.get(key);
  const t = new THREE.CanvasTexture(iconCanvas()); t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  const draw = (art, fallback) => {
    const img = new Image();
    img.onload = () => { const c = iconCanvas(); c.getContext('2d').drawImage(img, 0, 0, 128, 128); t.image = c; t.needsUpdate = true; };
    img.onerror = () => { console.warn(`Item icon could not be rendered for ${it.id}; using the parcel marker.`); if (fallback) draw({ name: it.name, shape: 'parcel' }, false); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(strictSvg(svgOf(art, { bg: false, size: 128 })));
  };
  draw(it, hasArt(it));
  return t;
}
function mk(geo, color, o = {}) { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0 })); m.castShadow = true; return m; }
function heldModel(it) {
  const g = new THREE.Group();
  switch (it.fn) {
    case 'kite': { // winder spool; the kite itself lives in kites.js
      const s = mk(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 12), 0xc89b62); s.rotation.z = Math.PI / 2; g.add(s);
      const w = mk(new THREE.CylinderGeometry(0.045, 0.045, 0.072, 12), 0xf6f0e0); w.rotation.z = Math.PI / 2; g.add(w);
      const h = mk(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), 0x6a4a2c); h.position.set(0, -0.06, 0); g.add(h);
      const tip = new THREE.Object3D(); tip.position.set(0, 0.05, 0); g.add(tip); g.userData.lineTip = tip;
      g.position.set(0, 0.02, 0.08); break;
    }
    case 'bubble': { const c = G.models.makeBubbleCannon(); g.add(c); g.userData.muzzle = c.userData.muzzle; break; }
    case 'camera': { g.add(mk(new THREE.BoxGeometry(0.16, 0.1, 0.07), 0x3a2a4a)); const l = mk(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 12), 0xc8a050, { metal: 0.6 }); l.rotation.x = Math.PI / 2; l.position.set(0, 0, 0.06); g.add(l); g.position.set(0, 0.02, 0.1); break; }
    case 'drone': { g.add(mk(new THREE.BoxGeometry(0.1, 0.035, 0.1), 0x2f2c3c)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const r = mk(new THREE.CylinderGeometry(0.05, 0.05, 0.005, 10), 0xf08a2c); r.position.set(sx * 0.085, 0.03, sz * 0.085); g.add(r); } g.position.set(0, 0.04, 0.12); break; }
    case 'tent': { const r = mk(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 12), 0xf08a2c); r.rotation.z = Math.PI / 2; g.add(r); const s = mk(new THREE.BoxGeometry(0.08, 0.15, 0.15), 0x3b2a4a); g.add(s); g.position.set(0, 0.04, 0.12); break; }
    case 'umbrella': { const r = mk(new THREE.CylinderGeometry(0.012, 0.012, 0.8, 6), 0x2e1a4a); r.rotation.x = Math.PI / 2; r.position.z = 0.25; g.add(r); const c = mk(new THREE.ConeGeometry(0.07, 0.35, 10), 0x6a3aa0); c.rotation.x = Math.PI / 2; c.position.z = 0.55; g.add(c); break; }
    case 'flashlight': {
      const body = mk(new THREE.CylinderGeometry(0.022, 0.02, 0.17, 10), 0x2f2c3c, { rough: 0.4, metal: 0.45 });
      body.rotation.x = Math.PI / 2; body.position.set(0, 0.02, 0.09); g.add(body);
      const head = mk(new THREE.CylinderGeometry(0.036, 0.023, 0.06, 12), 0xffb347, { rough: 0.35, metal: 0.3 });
      head.rotation.x = Math.PI / 2; head.position.set(0, 0.02, 0.195); g.add(head);
      const lensMat = new THREE.MeshStandardMaterial({ color: 0xfff3d4, emissive: 0xffe8a8, emissiveIntensity: flashlightOn ? 3.0 : 0.12, roughness: 0.2 });
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.032, 12), lensMat);
      lens.position.set(0, 0.02, 0.227); g.add(lens);
      const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.02, 0.24); g.add(muzzle);
      g.userData.lensMat = lensMat; g.userData.muzzle = muzzle;
      break;
    }
    default: { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(it), transparent: true, depthWrite: false, toneMapped: false })); sp.name = 'bag-item-marker'; sp.scale.set(0.3, 0.3, 1); sp.position.set(0, 0.05, 0.14); g.add(sp); }
  }
  return g;
}
function umbrellaOverhead() {
  const g = new THREE.Group();
  const r = mk(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 6), 0x2e1a4a); r.position.y = 1.45; g.add(r);
  const c = mk(new THREE.SphereGeometry(0.62, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x6a3aa0, { rough: 0.8 }); c.material.side = THREE.DoubleSide; c.position.y = 1.95; c.scale.y = 0.6; g.add(c);
  const rim = mk(new THREE.TorusGeometry(0.62, 0.012, 6, 24), 0xf08a2c); rim.rotation.x = Math.PI / 2; rim.position.y = 1.95; g.add(rim);
  g.position.set(-0.3, 0, 0.1);
  return g;
}
function clearHeldObj() { if (heldObj && heldObj.parent) heldObj.parent.remove(heldObj); heldObj = null; heldKey = ''; }
function refreshHeld() {
  const it = heldItem(), P = G.player;
  if (!it || it.fn !== 'flashlight') flashlightOn = false;
  const hand = P.obj && P.obj.userData && P.obj.userData.handR;
  const key = it ? it.id + (it.fn === 'umbrella' && umbrellaOpen ? ':open' : '') : '';
  if (key !== heldKey) {
    clearHeldObj();
    if (it && P.obj) {
      heldKey = key;
      if (it.fn === 'umbrella' && umbrellaOpen) { heldObj = umbrellaOverhead(); P.obj.add(heldObj); }
      else { heldObj = heldModel(it); (hand || P.obj).add(heldObj); }
    }
  }
  if (heldObj && heldObj.userData.lensMat) heldObj.userData.lensMat.emissiveIntensity = flashlightOn ? 3.0 : 0.12;
  const hb = document.getElementById('heldbar');
  if (hb) {
    if (!it) { if (!hb.classList.contains('hidden')) { hb.classList.add('hidden'); hb.innerHTML = ''; } }
    else {
      const hbk = it.id + (it.fn === 'flashlight' ? (flashlightOn ? ':on' : ':off') : it.fn === 'kite' ? (G.mods.kites?.flying?.() ? ':up' : ':down') : '');
      if (hb.dataset.k !== hbk) {
        hb.dataset.k = hbk; hb.classList.remove('hidden');
        const hint = it.fn === 'flashlight' ? ` · <b>.</b> ${flashlightOn ? 'off' : 'on'}` : it.fn === 'kite' ? ` · <b>.</b> ${G.mods.kites?.flying?.() ? 'reel in' : 'fly'}` : (it.fn ? ' · <b>.</b> use' : '');
        hb.innerHTML = `${svgOf(it, { bg: false, size: 28 })}<span>${esc(it.name)}${hint}</span>`;
      }
    }
    if (!it) hb.dataset.k = '';
  }
}
export function flashlightState() {
  const it = heldItem();
  if (!flashlightOn || !it || it.fn !== 'flashlight') return null;
  return { muzzle: (heldObj && heldObj.userData.muzzle) || null };
}
export function hold(id, silent) {
  if (!id) { G.state.held = null; flashlightOn = false; refreshHeld(); return true; }
  const it = inv().find(i => i.uid === id || i.id === id);
  if (!it) return false;
  G.state.held = it.id; umbrellaOpen = false; flashlightOn = false;
  refreshHeld();
  if (!silent) toast(`Holding ${it.name}${it.fn ? ' — press . to use' : ''}.`);
  sfx('ui');
  return true;
}

// ---------------------------------------------------------------- using items
export function useHeld() {
  const it = heldItem();
  if (!it) { toast("Nothing in hand. Press ' to open your bag."); return false; }
  const P = G.player;
  if (P.vehicle) { toast("Can't use that while riding."); return false; }
  switch (it.fn) {
    case 'skateboard': return G.mods.skateboard?.mount(it) || false;
    case 'kite': return G.mods.kites?.toggle?.(it) || false;
    case 'bubble': return fireBubbles();
    case 'camera': return shoot('bw', 'Vintage Camera');
    case 'drone': return flyDrone();
    case 'tent': return pitchTent();
    case 'umbrella': { const raining = G.weather && G.weather.rain > 0.15; umbrellaOpen = !umbrellaOpen; if (umbrellaOpen && !raining) toast('You open the umbrella. Optimistic.'); else if (umbrellaOpen) toast('☂ Dry as a bone.'); heldKey = ''; refreshHeld(); sfx('ui'); return true; }
    case 'eat': { toast(it.useMsg || `😋 You enjoy the ${it.name.toLowerCase()}. Tastes like the city.`); remove(it.uid); sfx('pop'); return true; }
    case 'drink': { toast(it.useMsg || `☕ You sip the ${it.name.toLowerCase()}. Warm hands, warm heart.`); remove(it.uid); return true; }
    case 'gallery_print': {
      if (!G.mods.gallery?.openPrint) { toast('The print viewer is unavailable. Please try again later.'); return false; }
      G.mods.gallery.openPrint(it); return true;
    }
    case 'fortune': { const f = cfg.fortunes.length ? cfg.fortunes[(rng.next() * cfg.fortunes.length) | 0] : 'You will find a bubble.'; remove(it.uid); say('Fortune cookie', `"${f}"`, { portrait: '🥠', tag: 'Fortune' }); return true; }
    case 'chime': { sfx('bell'); toast(`🔔 ${it.name} rings.`); return true; }
    case 'bark': { tone(196, 0.16, 'sawtooth', 0.1); setTimeout(() => tone(165, 0.2, 'sawtooth', 0.1), 170); toast('Arf! Arf! (it is a very grumpy plush)'); G.mods.animals?.reactTo?.(P.pos.x, P.pos.z, 12, 'bark'); return true; }
    case 'squeak': { tone(1320, 0.08, 'square', 0.08); setTimeout(() => tone(1760, 0.08, 'square', 0.08), 90); toast('Squeak!'); return true; }
    case 'play': { playMelody(MELODIES.play, 0.22); toast('🎵 You play a few bars.'); G.mods.npcs?.reactTo?.(P.pos.x, P.pos.z, 14, 'bubbles'); return true; }
    case 'sound': { const m = it.melody || MELODIES.sound; playMelody(m, 0.16); toast(`♪ ${it.name} sings a little tune.`); return true; }
    case 'sparkle': { sparkleBurst(); toast('✨ Sparkles!'); return true; }
    case 'flashlight': {
      flashlightOn = !flashlightOn;
      tone(flashlightOn ? 880 : 620, 0.05, 'square', 0.06);
      toast(flashlightOn ? '🔦 Flashlight on.' : '🔦 Flashlight off.');
      refreshHeld();
      return true;
    }
    case 'joint': case 'edible': { const H = G.mods.herb; if (!H || !H.use) { toast(it.desc || it.name); return true; } if (H.use(it)) remove(it.uid); return true; }
    default: toast(it.desc || it.name); return true;
  }
}
function playMelody(notes, step) { notes.forEach((f, i) => setTimeout(() => tone(f, step * 1.4, 'triangle', 0.1), i * step * 1000)); }

// ---- bubbles
const MAXB = 90;
let bub = null;
function ensureBubbles() {
  if (bub) return bub;
  const geo = new THREE.SphereGeometry(1, 14, 10);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vN = normalize(normalMatrix * mat3(instanceMatrix) * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform float uT; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); vec3 c = 0.55 + 0.45 * cos(6.2831 * (f * 1.1 + vec3(0.0, 0.33, 0.67) + uT * 0.15)); gl_FragColor = vec4(mix(c, vec3(1.0), 0.25), 0.14 + f * 0.85); }',
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAXB); mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 8;
  G.scene.add(mesh);
  bub = { mesh, mat, n: 0, p: new Float32Array(MAXB * 11), queue: 0, qt: 0, qdir: new THREE.Vector3(), qpos: new THREE.Vector3(), popT: 0, m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), v: new THREE.Vector3(), cool: 0 };
  return bub;
}
// per bubble: x y z vx vy vz life age size ph wob
function spawnBubble(B, pos, dir) {
  if (B.n >= MAXB) return;
  const o = B.n++ * 11, sp = 3.5 + rng.next() * 5.5, sz = 0.14 + rng.next() * 0.32;
  B.p[o] = pos.x; B.p[o + 1] = pos.y; B.p[o + 2] = pos.z;
  B.p[o + 3] = dir.x * sp + (rng.next() - 0.5) * 3.2; B.p[o + 4] = dir.y * sp + 0.4 + rng.next() * 1.6; B.p[o + 5] = dir.z * sp + (rng.next() - 0.5) * 3.2;
  B.p[o + 6] = 4 + rng.next() * 4; B.p[o + 7] = 0; B.p[o + 8] = sz; B.p[o + 9] = rng.next() * 6.28; B.p[o + 10] = 0.6 + rng.next();
}
function fireBubbles() {
  const B = ensureBubbles(), P = G.player;
  if (B.cool > 0) return false;
  B.cool = 0.9;
  const m = heldObj && heldObj.userData.muzzle;
  if (m) m.getWorldPosition(B.qpos); else B.qpos.set(P.pos.x + Math.sin(P.heading) * 0.6, P.pos.y + 1.1, P.pos.z + Math.cos(P.heading) * 0.6);
  B.qdir.set(Math.sin(P.heading), 0.18, Math.cos(P.heading)).normalize();
  B.queue = 16; B.qt = 0;
  sfx('pop'); tone(700, 0.25, 'sine', 0.07); setTimeout(() => tone(980, 0.2, 'sine', 0.06), 90);
  const x = P.pos.x, z = P.pos.z;
  if (G.mode !== 'inside') { G.mods.npcs?.reactTo?.(x, z, 16, 'bubbles'); G.mods.animals?.reactTo?.(x, z, 16, 'bubbles'); }
  bus.emit('items:bubbles', { x, z });
  G.state.flags.items_bubbleShots = (G.state.flags.items_bubbleShots || 0) + 1;
  return true;
}
function sparkleBurst() {
  const B = ensureBubbles(), P = G.player;
  for (let i = 0; i < 14; i++) { B.qpos.set(P.pos.x, P.pos.y + 1.2, P.pos.z); B.qdir.set((rng.next() - 0.5) * 1.5, 0.8 + rng.next(), (rng.next() - 0.5) * 1.5).normalize(); spawnBubble(B, B.qpos, B.qdir); }
}
function updateBubbles(dt) {
  if (!bub) return;
  const B = bub; B.cool = Math.max(0, B.cool - dt); B.mat.uniforms.uT.value += dt;
  if (B.queue > 0) { B.qt -= dt; while (B.qt <= 0 && B.queue > 0) { B.qt += 0.035; B.queue--; spawnBubble(B, B.qpos, B.qdir); } }
  const p = B.p; let n = B.n;
  for (let i = 0; i < n;) {
    const o = i * 11;
    p[o + 7] += dt;
    if (p[o + 7] > p[o + 6]) { // pop
      if (B.popT <= 0 && rng.next() < 0.5) { tone(900 + rng.next() * 600, 0.04, 'sine', 0.04); B.popT = 0.06; }
      const last = (n - 1) * 11; for (let k = 0; k < 11; k++) p[o + k] = p[last + k]; n--; continue;
    }
    p[o + 3] *= 1 - 0.45 * dt; p[o + 5] *= 1 - 0.45 * dt; p[o + 4] += (0.35 - p[o + 4]) * 0.9 * dt;
    const t = p[o + 7] * p[o + 10];
    p[o] += (p[o + 3] + Math.sin(t * 2.1 + p[o + 9]) * 0.35) * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += (p[o + 5] + Math.cos(t * 1.8 + p[o + 9]) * 0.35) * dt;
    const a = p[o + 7] / p[o + 6], sc = p[o + 8] * (a < 0.08 ? a / 0.08 : a > 0.92 ? 1 + (a - 0.92) * 8 : 1);
    B.s.set(sc, sc * (1 + Math.sin(t * 6 + p[o + 9]) * 0.06), sc);
    B.m.compose(B.v.set(p[o], p[o + 1], p[o + 2]), B.q, B.s); B.mesh.setMatrixAt(i, B.m);
    i++;
  }
  B.n = n; B.mesh.count = n; B.popT -= dt;
  if (n) B.mesh.instanceMatrix.needsUpdate = true;
}

// ---- camera / drone
function flash() {
  let f = document.getElementById('sf-shutter');
  if (!f) { f = document.createElement('div'); f.id = 'sf-shutter'; f.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:70;transition:opacity .35s ease-out'; document.body.append(f); }
  f.style.transition = 'none'; f.style.opacity = '0.9'; void f.offsetWidth; f.style.transition = 'opacity .45s ease-out'; f.style.opacity = '0';
}
function shoot(filter, title) {
  flash(); tone(1800, 0.03, 'square', 0.06); setTimeout(() => tone(1200, 0.05, 'square', 0.05), 60);
  G.mods.npcs?.reactTo?.(G.player.pos.x, G.player.pos.z, 10, 'bubbles');
  setTimeout(() => { if (G.screenshot) G.screenshot({ filter, title }); }, 250);
  return true;
}
let drone = null;
function flyDrone() {
  if (drone) return false;
  const P = G.player, c = input.cam;
  const obj = heldModel({ fn: 'drone' });
  obj.scale.setScalar(2.2); G.scene.add(obj);
  drone = { t: 0, phase: 'up', obj, saved: { dist: c.dist, pitch: c.pitch }, x: P.pos.x, z: P.pos.z, y0: P.pos.y + 1.2, shot: false };
  obj.position.set(drone.x, drone.y0, drone.z);
  P.lock && P.lock('drone');
  toast('🛸 Launching the drone…'); tone(300, 0.6, 'sawtooth', 0.04);
  return true;
}
function updateDrone(dt) {
  if (!drone) return;
  const d = drone, c = input.cam, P = G.player; d.t += dt;
  const maxD = G.mode === 'inside' ? 13 : 55;
  if (d.phase === 'up') {
    const k = Math.min(1, d.t / 1.4);
    d.obj.position.set(d.x, d.y0 + k * k * (G.mode === 'inside' ? 4 : 14), d.z); d.obj.rotation.y += dt * 8;
    c.dist += (maxD - c.dist) * Math.min(1, dt * 2.5); c.pitch += ((G.mode === 'inside' ? 1.25 : 1.15) - c.pitch) * Math.min(1, dt * 2.5);
    if (d.t > 1.7) { d.phase = 'shoot'; d.t = 0; }
  } else if (d.phase === 'shoot') {
    if (!d.shot && d.t > 0.45) { d.shot = true; flash(); tone(1500, 0.05, 'square', 0.06); if (G.screenshot) G.screenshot({ title: 'Drone Shot' }); d.phase = 'down'; d.t = 0; }
  } else {
    d.obj.position.y += (d.y0 - d.obj.position.y) * Math.min(1, dt * 3);
    c.dist += (d.saved.dist - c.dist) * Math.min(1, dt * 3); c.pitch += (d.saved.pitch - c.pitch) * Math.min(1, dt * 3);
    if (d.t > 0.9) { G.scene.remove(d.obj); c.dist = d.saved.dist; c.pitch = d.saved.pitch; drone = null; P.unlock && P.unlock(); }
  }
}

// ---------------------------------------------------------------- tent camping
let tent = null;
const BUSY = new Set(['Fisherman\'s Wharf', 'Market Street', 'Japantown', 'Marina', 'Hayes Valley', 'Haight']);
function tentRisk(x, z) {
  const w = G.world; let r = 0.12;
  const s = w.surfaceAt(x, z);
  if (s === 'sidewalk' || s === 'plaza') r = 0.5;
  else if (s === 'park' || s === 'grass') r = 0.14;
  let road = false;
  for (const [dx, dz] of [[7, 0], [-7, 0], [0, 7], [0, -7]]) if (w.surfaceAt(x + dx, z + dz) === 'road') road = true;
  if (road && (s === 'sidewalk' || s === 'plaza')) r += 0.12;
  if (BUSY.has(w.district(x, z))) r += 0.12;
  if (G.clock.isNight()) r += 0.05;
  return clamp(r, 0.05, 0.75);
}
export function pitchTent() {
  if (G.mode === 'inside') { toast("Not in here. Take the tent outside."); return false; }
  const P = G.player, w = G.world;
  if (tent) { toast('You already have a tent pitched. Pack it up first.'); return false; }
  const it = heldItem(); if (!it || it.fn !== 'tent') return false;
  const x = P.pos.x + Math.sin(P.heading) * 2.9, z = P.pos.z + Math.cos(P.heading) * 2.9;
  const s = w.surfaceAt(x, z);
  if (s === 'water') { toast('Too wet to camp here.'); return false; }
  if (s === 'road') { toast("You can't pitch a tent in the road."); return false; }
  if (s === 'building' || s === 'bridge') { toast('There is no room to pitch a tent here.'); return false; }
  const c = w.collide(x, z, 1.4);
  if (Math.hypot(c.x - x, c.z - z) > 0.25) { toast('Not enough room here — try somewhere more open.'); return false; }
  const item = remove(it.uid);
  placeTent(x, z, P.heading + Math.PI, item, true);
  return true;
}
function placeTent(x, z, rot, item, fresh) {
  removeTentObj();
  const w = G.world, obj = G.models.makeTent((item && item.palette && item.palette[0]) || 0xf08a2c);
  obj.position.set(x, w.groundAt(x, z), z); obj.rotation.y = rot; G.worldGroup.add(obj);
  const pos = { x, z };
  const i = { id: 'items_tent', pos, r: 3.0, label: 'Your tent', talkLabel: 'Pack up', actLabel: 'Sleep', talk: () => packTent(), act: () => sleepInTent(), active: () => G.mode === 'outside' };
  G.interact.add(i);
  tent = { obj, i, x, z, rot, item: item || { id: 'tent' }, risk: tentRisk(x, z), eventT: -1, done: false };
  flags().items_tent = { x, z, rot, item: tent.item };
  if (fresh) {
    toast('⛺ Tent pitched. Press . to sleep in it, / to pack it up.');
    sfx('pop'); bus.emit('tent:pitched', { x, z });
    G.mods.npcs?.reactTo?.(x, z, 24, 'tent');
    if (rng.next() < tent.risk) tent.eventT = 7 + rng.next() * 9;
  }
}
function removeTentObj() { if (!tent) return; if (tent.obj.parent) tent.obj.parent.remove(tent.obj); G.interact.remove(tent.i); tent = null; }
export function packTent(silent) {
  if (!tent) return false;
  const item = tent.item; removeTentObj(); delete flags().items_tent;
  if (!add(item && item.name ? item : 'tent', { silent: true })) { // bag full: leave it on the ground as a pickup
    dropItem(item && item.name ? item : clone(defs.tent), G.player.pos.x, G.player.pos.z);
    toast('Bag full — the tent is on the ground.');
  } else if (!silent) toast('You pack the tent away.');
  return true;
}
function sleepInTent() {
  if (!tent) return;
  const P = G.player, t = tent;
  sleepMenu({
    title: 'Tent', where: 'tent', text: `The tent smells of rain and adventure. ${t.risk > 0.35 ? 'It is a fairly conspicuous spot…' : 'Nice and quiet here.'}`, portrait: '⛺', tag: 'Camp',
    onSleep: () => { if (P.obj) P.obj.visible = false; },
    after: () => { if (P.obj) P.obj.visible = true; if (tent && rng.next() < tent.risk * 0.7) setTimeout(() => encounter(), 800); else if (tent) toast('Slept like a log. Nobody bothered you. It is SF, after all.'); },
  });
}
// annoyed neighbor (a Karen or her male counterpart, the block-captain jamoke) / cop
const NEIGHBORS = [
  { name: 'Neighbor (Karen)', pron: 'She', look: { female: true, outfit: 'coat', top: 0xf1e3c8, bottom: 0x2c2c3a, hair: 0xd4ae6a, hairStyle: 'bob', accessories: ['bag', 'glasses'], seed: 44 },
    open: 'Excuse me!! You cannot just camp here. This is a NEIGHBORHOOD. I am going to call someone!', storm: 'I will be speaking to the HOA!' },
  { name: 'Neighbor (Gary)', pron: 'He', look: { female: false, outfit: 'coat', top: 0x3a6c6a, bottom: 0x333333, hair: 0x6a5a48, hairStyle: 'short', hat: 'cap', seed: 45 },
    open: 'Whoa whoa whoa. Chief. Buddy. You can\'t just plop a tent down here. I\'ve got a doorbell camera and I am NOT afraid to use it!', storm: 'You\'re going in the neighborhood forum, pal. With photos!' },
];
let visitor = null;
function encounter(force) {
  if (!tent || visitor || G.mode === 'inside') return;
  const w = G.world, kind = force || ((G.clock.isNight() || rng.next() < 0.4) ? 'cop' : 'karen');
  let sx = 0, sz = 0, ok = false;
  for (let k = 0; k < 14 && !ok; k++) {
    const a = rng.next() * 6.283, r = 16 + rng.next() * 8; sx = tent.x + Math.cos(a) * r; sz = tent.z + Math.sin(a) * r;
    const s = w.surfaceAt(sx, sz); ok = s !== 'water' && s !== 'building' && s !== 'bridge';
  }
  if (!ok) return;
  const nb = kind === 'cop' ? null : NEIGHBORS[Math.floor(rng.next() * NEIGHBORS.length)];
  const look = nb ? nb.look : { female: rng.next() < 0.4, outfit: 'cop', seed: 31 };
  const obj = G.models.makePerson(look); obj.position.set(sx, w.groundAt(sx, sz), sz); G.worldGroup.add(obj);
  obj.userData.setPose && obj.userData.setPose('walk');
  visitor = { kind, nb, obj, state: 'come', t: 0, x: sx, z: sz, ax: 0, az: 0 };
  toast(kind === 'cop' ? '🚓 Someone in uniform is heading your way…' : '😠 An annoyed neighbor is marching toward your tent…');
}
function visitorTalk() {
  const v = visitor; if (!v || !tent) return;
  v.state = 'talk';
  v.obj.userData.setPose && v.obj.userData.setPose('talk');
  const leave = () => { v.state = 'leave'; v.obj.userData.setPose && v.obj.userData.setPose('walk'); const a = rng.next() * 6.283; v.ax = v.obj.position.x + Math.cos(a) * 40; v.az = v.obj.position.z + Math.sin(a) * 40; v.t = 0; };
  const P = G.player;
  if (v.kind === 'karen') {
    const nb = v.nb || NEIGHBORS[0];
    say(nb.name, nb.open, {
      portrait: '😠', tag: 'Annoyed', onClose: () => { if (v.state === 'talk') leave(); },
      choices: [
        { label: 'Sorry, I\'ll move on', fn: () => { packTent(true); toast(`You pack up. ${nb.pron} nods, deeply unsatisfied.`); leave(); } },
        { label: "It's SF. Relax.", fn: () => { if (rng.next() < 0.4) { say(nb.name, nb.storm, { portrait: '😤', tag: 'Annoyed' }); toast(`${nb.pron} storms off. The tent stays.`); leave(); } else { toast(`${nb.pron} phones someone. A patrol car is coming…`); leave(); setTimeout(() => { if (tent) encounter('cop'); }, 6000); } } },
        { label: 'Offer $20 for peace', fn: () => { if (G.state.player.money >= 20) { G.addMoney(-20); toast(`${nb.pron} pockets it. "Fine. Keep it down."`); } else toast("You don't have $20."); leave(); } },
      ],
    });
  } else {
    say('Officer', 'Evening. We got a call about a tent. You can\'t camp here, I\'m afraid — need you to move along.', {
      portrait: '👮', tag: 'SFPD', onClose: () => { if (v.state === 'talk') leave(); },
      choices: [
        { label: 'Sure thing, officer', fn: () => { packTent(true); toast('You pack up. "Have a good night."'); leave(); } },
        { label: 'Just a few hours?', fn: () => { if (rng.next() < 0.5) { say('Officer', 'Eh. It\'s SF. Keep it quiet and be gone by sunrise.', { portrait: '👮', tag: 'SFPD' }); } else { const fine = Math.min(40, G.state.player.money); G.addMoney(-fine); packTent(true); toast(`Citation: ${money(fine)}. Tent packed.`); } leave(); } },
        { label: 'Say nothing', fn: () => { toast('The officer shrugs and leaves. Mostly nothing happens.'); leave(); } },
      ],
    });
  }
  void P;
}
function updateTent(dt) {
  if (tent && tent.eventT > 0) { tent.eventT -= dt; if (tent.eventT <= 0) { tent.eventT = -1; encounter(); } }
  const v = visitor; if (!v) return;
  const o = v.obj, w = G.world;
  const walk = (tx, tz, sp) => {
    const dx = tx - o.position.x, dz = tz - o.position.z, d = Math.hypot(dx, dz);
    if (d < 0.01) return d;
    o.rotation.y += angDiff(o.rotation.y, Math.atan2(dx, dz)) * Math.min(1, 6 * dt);
    const nx = o.position.x + dx / d * sp * dt, nz = o.position.z + dz / d * sp * dt, c = w.collide(nx, nz, 0.4);
    o.position.x = c.x; o.position.z = c.z; o.position.y = w.groundAt(c.x, c.z);
    return d;
  };
  v.t += dt;
  if (v.state === 'come') {
    if (!tent) { v.state = 'leave'; v.ax = o.position.x + 30; v.az = o.position.z + 30; }
    else if (walk(tent.x + Math.sin(tent.rot) * 2.6, tent.z + Math.cos(tent.rot) * 2.6, 1.9) < 1.2 || v.t > 40) { if (!G.uiBusy()) visitorTalk(); }
  } else if (v.state === 'leave') {
    walk(v.ax, v.az, 2.0);
    if (v.t > 14) { if (o.parent) o.parent.remove(o); visitor = null; }
  } else if (v.state === 'talk') {
    if (tent) o.rotation.y += angDiff(o.rotation.y, Math.atan2(G.player.pos.x - o.position.x, G.player.pos.z - o.position.z)) * Math.min(1, 4 * dt);
  }
  if (visitor) o.userData.animate && o.userData.animate(dt, v.state === 'talk' ? 0 : 1.8);
}

// ---------------------------------------------------------------- drop / pickups
const pickups = [];
function dropItem(item, x, z) {
  const w = G.world, y = G.mode === 'inside' && G.interior ? G.interior.groundAt(x, z) : w.groundAt(x, z);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(item), transparent: true, depthWrite: false, toneMapped: false }));
  sp.name = 'bag-item-pickup';
  sp.scale.set(0.65, 0.65, 1); sp.position.set(x, y + 0.45, z);
  (G.mode === 'inside' ? G.scene : G.worldGroup).add(sp);
  const pos = { x, z }, rec = { item, sp, pos, y: y + 0.45, t: 0, inside: G.mode === 'inside' };
  rec.i = { id: 'items_pickup', pos, r: 2.0, label: item.name, actLabel: 'Pick up', act: () => { if (add(item)) { bus.emit('log', { icon: '🎁', cat: 'shop', text: `Picked up ${item.name}` }); if (sp.parent) sp.parent.remove(sp); G.interact.remove(rec.i); pickups.splice(pickups.indexOf(rec), 1); } }, active: () => rec.inside === (G.mode === 'inside') };
  G.interact.add(rec.i); pickups.push(rec);
  while (pickups.length > 12) { const o = pickups.shift(); if (o.sp.parent) o.sp.parent.remove(o.sp); G.interact.remove(o.i); }
}
export function drop(id) {
  const it = remove(id); if (!it) return false;
  const P = G.player; dropItem(it, P.pos.x + Math.sin(P.heading) * 1.1, P.pos.z + Math.cos(P.heading) * 1.1);
  toast(`You drop the ${it.name}.`); return true;
}
export function putAway() {
  const it = heldItem(); if (!it) return false;
  hold(null, true); toast(`You put the ${it.name} back in your bag.`); sfx('ui'); return true;
}
function updatePickups(dt) { for (const p of pickups) { p.t += dt; p.sp.position.y = p.y + Math.sin(p.t * 2) * 0.06; } }

// ---------------------------------------------------------------- bag UI
let bagOpenedAt = 0, bagSel = null;
export function closeBag() { if (bagOpen()) closeModal(); }
const bagOpen = () => modalOpen() && !!document.getElementById('sf-bag');
export function openBag() {
  if (bagOpen()) { closeModal(); return; }
  if (G.uiBusy && G.uiBusy()) return;
  bagOpenedAt = performance.now(); bagSel = heldItem() ? heldItem().uid : null;
  const root = el('div', { id: 'sf-bag' });
  openModal('Your Bag', root, { buttons: [{ label: 'Close' }] });
  renderBag(root);
}
/** The bag is a modal, not a phone app, so it gets its own capture: the whole dialog minus the camera button and Close bar. */
async function bagScreenshot(btn) {
  const box = document.getElementById('modal');
  if (!box || !G.screenshot) return;
  const body = document.getElementById('modal-body'), foot = document.getElementById('modal-foot');
  const saved = [box.style.maxHeight, body.style.overflow, foot.style.display];
  // Unclamp so every slot is in the shot; captureElement reads layout synchronously, so restoring right after the call never paints.
  box.style.maxHeight = 'none'; body.style.overflow = 'visible'; foot.style.display = 'none';
  let canvas;
  try {
    const p = captureElement(box, { skip: (n) => n === btn || n.id === 'modal-x' });
    [box.style.maxHeight, body.style.overflow, foot.style.display] = saved;
    canvas = await p;
  } catch (e) { [box.style.maxHeight, body.style.overflow, foot.style.display] = saved; console.warn('bag capture failed', e); toast('Could not capture your bag.'); return; }
  G.screenshot({ canvas, title: 'Bag Screenshot', onClose: () => { if (!modalOpen()) openBag(); } });
}
const rc = (r) => (cfg.rarityColors && cfg.rarityColors[r]) || '#cfc3e8';
function renderBag(root) {
  root.innerHTML = '';
  const list = inv(), h = heldItem();
  const shot = el('button', { class: 'icon-btn small', title: 'Screenshot your bag', 'aria-label': 'Screenshot your bag', style: 'opacity:.55;font-size:14px;padding:2px 6px;margin-left:6px', onclick: () => bagScreenshot(shot) }, '📷');
  root.append(el('div', { class: 'row sp', style: 'margin-bottom:8px' }, el('b', {}, `🎒 ${list.length}/${cap()} items`), el('span', { class: 'fine' }, h ? `Holding: ${h.name}` : 'Hands empty', shot)));
  const grid = el('div', { class: 'grid' });
  for (let i = 0; i < cap(); i++) {
    const it = list[i];
    if (!it) { grid.append(el('div', { class: 'tile', style: 'opacity:.3;border-style:dashed;cursor:default;min-height:58px' }, '')); continue; }
    const t = el('button', { class: 'tile' + (bagSel === it.uid ? ' sel' : ''), style: 'color:inherit;font-family:inherit', onclick: () => { bagSel = it.uid; renderBag(root); } });
    t.innerHTML = `${svgOf(it)}<div>${esc(it.name)}</div>${h && h.uid === it.uid ? '<div class="fine">✋ held</div>' : ''}`;
    grid.append(t);
  }
  root.append(grid);
  const it = list.find(i => i.uid === bagSel);
  const card = el('div', { class: 'card', style: 'margin:0 0 10px' });
  if (!it) card.append(el('div', { class: 'fine' }, list.length ? 'Select an item to hold, use, drop or sell it.' : 'Your bag is empty. Shops, pawn shops and strangers deal in curiosities.'));
  else {
    const isHeld = h && h.uid === it.uid;
    card.innerHTML = `<div class="row"><div style="flex:none">${svgOf(it, { size: 56 })}</div><div><b>${esc(it.name)}</b> <span class="tag" style="background:${rc(it.rarity)};color:#1b1033">${esc(it.rarity || 'common')}</span><div class="fine">${esc(it.desc || '')}</div><div class="fine">Worth about ${money(it.value || 0)}${it.fn ? ' · usable' : ''}</div></div></div>`;
    const row = el('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:8px' });
    row.append(el('button', { class: 'btn small primary', onclick: () => { if (isHeld) hold(null); else hold(it.uid); renderBag(root); } }, isHeld ? 'Put away' : '✋ Hold'));
    if (it.fn) row.append(el('button', { class: 'btn small', onclick: () => { hold(it.uid, true); closeModal(); setTimeout(() => useHeld(), 250); } }, '▶ Use'));
    if (it.image) row.append(el('button', { class: 'btn small', onclick: () => lightbox(it.image, it.name) }, '🖼 View'));
    row.append(el('button', { class: 'btn small', onclick: () => { if (G.mode === 'inside') { toast('Better not litter in here.'); return; } drop(it.uid); bagSel = null; renderBag(root); } }, 'Drop'));
    row.append(el('button', { class: 'btn small', onclick: () => sellFromBag(it) }, `💰 Sell`));
    card.append(row);
  }
  root.insertBefore(card, grid);
}
function sellFromBag(it) {
  if (it.noSell) { toast("That's not something you can sell."); return; }
  const I = G.interior;
  if (G.mode === 'inside' && I && I.b && I.b.interior === 'pawn') { closeModal(); setTimeout(() => openPawn(I.b, it.uid), 50); return; }
  const P = G.player, n = G.mods.npcs?.nearest?.(P.pos.x, P.pos.z, 6);
  if (n) { hold(it.uid, true); closeModal(); setTimeout(() => sellToNpc(n), 50); return; }
  toast('Find a pawn shop (💰) or hold it out to a stranger nearby.');
}
bus.on('key', (k) => { if (k === "'" && bagOpen() && performance.now() - bagOpenedAt > 150) closeModal(); });

// ---------------------------------------------------------------- stock / products
const stockCache = new Map();
const soldKey = (b, kind) => `${(b && b.id) || kind}:${G.clock.day}`;
const markupOf = (kind) => cfg.markup[kind] || cfg.markup.default || 1.6;
export function stockFor(kind, b) {
  const day = G.clock.day, k = `${(b && b.id) || kind}:${kind}:${day}`;
  let list = stockCache.get(k);
  if (!list) {
    const r = new RNG(hashStr(k));
    let pool;
    if (kind === 'pawn') {
      pool = Object.values(defs).filter(d => d.value >= 14);
      const mine = ((flags().items_pawnStock || {})[(b && b.id) || 'x'] || []).map(i => ({ ...i, price: Math.round(i.value * 1.25) }));
      list = r.shuffle(pool).slice(0, 6).map(d => ({ ...d, price: Math.max(3, Math.round(d.value * 1.3 * (0.9 + r.next() * 0.25))) }));
      list.unshift(...mine);
    } else {
      pool = Object.values(defs).filter(d => d.shops && d.shops.includes(kind));
      const gens = (flags().items_gen || []).filter(e => (e.kind === kind) && day - e.day < 14).slice(-3).map(e => ({ ...e.item, isNew: day - e.day < 3 }));
      list = r.shuffle(pool).slice(0, 8).map(d => ({ ...d }));
      list.push(...gens);
      const staples = pool.filter(d => d.alwaysStocked && !list.some(it => it.id === d.id));
      list.unshift(...staples.map(d => ({ ...d })));
      for (const it of list) it.price = Math.max(2, Math.round(it.value * markupOf(kind) * (0.92 + r.next() * 0.16)));
      if (list.length < 4) for (const d of r.shuffle(Object.values(defs).filter(d => d.value < 40 && !d.noSell)).slice(0, 4 - list.length)) list.push({ ...d, price: Math.round(d.value * markupOf(kind)) });
    }
    stockCache.set(k, list);
  }
  const sold = (flags().items_sold || {})[soldKey(b, kind)] || [];
  return list.filter(i => !sold.includes(i.id));
}
export function openShop(kind, b) {
  const name = (b && (b.name || b.signText)) || 'Shop';
  const root = el('div', { id: 'sf-shop' });
  let sel = null;
  const render = () => {
    root.innerHTML = '';
    const stock = stockFor(kind, b);
    root.append(el('div', { class: 'row sp', style: 'margin-bottom:8px' }, el('b', {}, `${money(G.state.player.money)}`), el('span', { class: 'fine' }, `Bag ${inv().length}/${cap()} · stock changes daily`)));
    if (!stock.length) root.append(el('div', { class: 'fine' }, 'Sold out for today. Check back tomorrow!'));
    const grid = el('div', { class: 'grid' });
    for (const it of stock) {
      const t = el('button', { class: 'tile' + (sel === it.id ? ' sel' : ''), style: 'color:inherit;font-family:inherit', onclick: () => { sel = it.id; render(); } });
      t.innerHTML = `${svgOf(it)}<div>${esc(it.name)}</div><div class="fine" style="color:#9bd04a">${money(it.price)}${it.isNew ? ' · NEW' : ''}</div>`;
      grid.append(t);
    }
    root.append(grid);
    const it = stock.find(i => i.id === sel);
    if (it) {
      const card = el('div', { class: 'card', style: 'margin-top:10px' });
      card.innerHTML = `<div class="row"><div style="flex:none">${svgOf(it, { size: 56 })}</div><div><b>${esc(it.name)}</b> <span class="tag" style="background:${rc(it.rarity)};color:#1b1033">${esc(it.rarity || 'common')}</span>${it.fn ? ' <span class="tag">usable</span>' : ''}<div class="fine">${esc(it.desc || '')}</div></div></div>`;
      card.append(el('button', { class: 'btn small primary', onclick: () => buy(it) }, `Buy for ${money(it.price)}`));
      root.insertBefore(card, grid);
    }
  };
  const buy = (it) => {
    if (G.state.player.money < it.price) { toast('Not enough cash.'); return; }
    if (inv().length >= cap()) { toast(`Your bag is full (${cap()}). Sell or drop something first.`); return; }
    if (!add(it, { silent: true })) return;
    G.addMoney(-it.price); G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
    const f = flags(); (f.items_sold ||= {}); const key = soldKey(b, kind); (f.items_sold[key] ||= []).push(it.id);
    if (it.fn !== 'eat' || true) toast(`Bought ${it.name} for ${money(it.price)}.`);
    bus.emit('log', { icon: '🛍', cat: 'shop', text: `Bought ${it.name} at ${(b && b.name) || 'a shop'}`, money: -it.price });
    sfx('coin'); sel = null; render();
  };
  openModal(name, root, { buttons: [{ label: 'Close' }] });
  render();
}

// ---------------------------------------------------------------- pawn
function offerFor(b, it, mult = 1) {
  const r = new RNG(hashStr(((b && b.id) || 'p') + ':' + it.uid));
  return Math.max(1, Math.round((it.value || 5) * (0.35 + r.next() * 0.25) * mult));
}
export function openPawn(b, presel) {
  const root = el('div', { id: 'sf-pawn' });
  let tab = 'sell', sel = presel || null; const hag = {};
  const render = () => {
    root.innerHTML = '';
    root.append(el('div', { class: 'tabs' }, el('button', { class: tab === 'sell' ? 'on' : '', onclick: () => { tab = 'sell'; render(); } }, 'Sell to broker'), el('button', { class: tab === 'buy' ? 'on' : '', onclick: () => { tab = 'buy'; sel = null; render(); } }, 'Buy from shelves')));
    root.append(el('div', { class: 'fine', style: 'margin-bottom:6px' }, `Cash ${money(G.state.player.money)} · Bag ${inv().length}/${cap()}`));
    if (tab === 'sell') {
      const grid = el('div', { class: 'grid' });
      if (!inv().length) root.append(el('div', { class: 'fine' }, 'Your bag is empty. Come back with something shiny.'));
      for (const it of inv()) {
        const t = el('button', { class: 'tile' + (sel === it.uid ? ' sel' : ''), style: 'color:inherit;font-family:inherit', onclick: () => { sel = it.uid; render(); } });
        t.innerHTML = `${svgOf(it)}<div>${esc(it.name)}</div><div class="fine" style="color:#ffb347">offer ${money(offerFor(b, it, hag[it.uid] || 1))}</div>`;
        grid.append(t);
      }
      root.append(grid);
      const it = inv().find(i => i.uid === sel);
      if (it) {
        const mult = hag[it.uid] || 1, o = offerFor(b, it, mult);
        const card = el('div', { class: 'card', style: 'margin-top:10px' });
        card.innerHTML = `<div class="row"><div style="flex:none">${svgOf(it, { size: 56 })}</div><div><b>${esc(it.name)}</b><div class="fine">${esc(it.desc || '')}</div><div>Broker offers <b style="color:#ffb347">${money(o)}</b> <span class="fine">(worth ~${money(it.value)})</span></div></div></div>`;
        const row = el('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:8px' });
        row.append(el('button', { class: 'btn small primary', onclick: () => accept(it, o) }, `Accept ${money(o)}`));
        if (!hag[it.uid]) row.append(el('button', { class: 'btn small', onclick: () => { const win = rng.next() < 0.55; hag[it.uid] = win ? 1.18 : 0.88; toast(win ? '😏 "Alright, alright — a little more."' : '😒 "You\'re pushing it. Less."'); if (!win) hag[it.uid] = 0.88; render(); } }, 'Haggle'));
        card.append(row); root.insertBefore(card, grid);
      }
    } else {
      const stock = stockFor('pawn', b), grid = el('div', { class: 'grid' });
      for (const it of stock) {
        const t = el('button', { class: 'tile' + (sel === it.id ? ' sel' : ''), style: 'color:inherit;font-family:inherit', onclick: () => { sel = it.id; render(); } });
        t.innerHTML = `${svgOf(it)}<div>${esc(it.name)}</div><div class="fine" style="color:#9bd04a">${money(it.price)}</div>`; grid.append(t);
      }
      root.append(grid);
      const it = stock.find(i => i.id === sel);
      if (it) {
        const card = el('div', { class: 'card', style: 'margin-top:10px' });
        card.innerHTML = `<div class="row"><div style="flex:none">${svgOf(it, { size: 56 })}</div><div><b>${esc(it.name)}</b><div class="fine">${esc(it.desc || '')}</div></div></div>`;
        card.append(el('button', { class: 'btn small primary', onclick: () => buyPawn(it) }, `Buy for ${money(it.price)}`));
        root.insertBefore(card, grid);
      }
    }
  };
  const accept = (it, o) => {
    if (it.noSell) { toast('The broker slides it back across the counter. "Not in here."'); return; }
    const rem = remove(it.uid); if (!rem) return;
    G.addMoney(o); G.state.stats.itemsSold = (G.state.stats.itemsSold || 0) + 1;
    const f = flags(); f.items_pawnStock ||= {}; const k = (b && b.id) || 'x'; (f.items_pawnStock[k] ||= []).push(rem); if (f.items_pawnStock[k].length > 6) f.items_pawnStock[k].shift();
    for (const kk of [...stockCache.keys()]) if (kk.includes(':pawn:')) stockCache.delete(kk);
    toast(`Sold ${rem.name} for ${money(o)}.`); sfx('coin'); sel = null; render();
    bus.emit('log', { icon: '💰', cat: 'shop', text: `Sold ${rem.name} at ${(b && b.name) || 'the pawn shop'}`, money: o });
  };
  const buyPawn = (it) => {
    if (G.state.player.money < it.price) { toast('Not enough cash.'); return; }
    if (inv().length >= cap()) { toast(`Your bag is full (${cap()}).`); return; }
    const k = (b && b.id) || 'x', own = (flags().items_pawnStock || {})[k] || [], oi = own.findIndex(x => x.id === it.id);
    if (!add(it, { silent: true })) return;
    G.addMoney(-it.price); G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
    if (oi >= 0) own.splice(oi, 1); else { const f = flags(); f.items_sold ||= {}; (f.items_sold[soldKey(b, 'pawn')] ||= []).push(it.id); }
    for (const kk of [...stockCache.keys()]) if (kk.includes(':pawn:')) stockCache.delete(kk);
    toast(`Bought ${it.name}.`); sfx('coin'); sel = null; render();
    bus.emit('log', { icon: '🛍', cat: 'shop', text: `Bought ${it.name} at ${(b && b.name) || 'the pawn shop'}`, money: -it.price });
  };
  openModal((b && b.name) || 'Pawn Shop', root, { buttons: [{ label: 'Close' }] });
  render();
}

// ---------------------------------------------------------------- selling to random NPCs
export function sellToNpc(npc) {
  const name = (npc && (npc.name || (npc.profile && npc.profile.fullName))) || 'Passerby', nid = (npc && (npc.id || npc.name)) || name;
  const it = heldItem();
  if (!it) { say(name, 'Whatcha got? Hold something up first — open your bag with \' and pick an item.', { portrait: '🧑' }); return false; }
  if (it.noSell) { say(name, "Whoa, put that away. I'm not buying that.", { portrait: '🙂' }); return false; }
  const f = flags(); f.items_npcTried ||= {};
  if (f.items_npcTried[nid] === G.clock.day) { say(name, 'We already did this today. Try someone else?', { portrait: '🧑' }); return false; }
  f.items_npcTried[nid] = G.clock.day;
  const h = hashStr(String(nid) + ':' + it.id);
  const interested = (h % 100) < 65 || it.rarity === 'rare' || it.rarity === 'epic';
  if (!interested) { say(name, `Hmm, a ${it.name}? Not really my thing, sorry.`, { portrait: '🙂' }); return false; }
  const offer = Math.max(1, Math.round((it.value || 5) * (0.5 + (h % 41) / 100)));
  say(name, `Is that a ${it.name}?! I'll give you ${money(offer)} for it. Deal?`, {
    portrait: '🤩', tag: 'Offer',
    choices: [
      { label: `Sell for ${money(offer)}`, fn: () => { if (remove(it.uid)) { G.addMoney(offer); G.state.stats.itemsSold = (G.state.stats.itemsSold || 0) + 1; toast(`Sold ${it.name} for ${money(offer)}.`); sfx('coin'); bus.emit('log', { icon: '💰', cat: 'shop', text: `Sold ${it.name} to ${name}`, money: offer }); } } },
      { label: 'No thanks' },
    ],
  });
  return true;
}

// ---------------------------------------------------------------- generated products
export function generateProduct(kind = 'curio', seedExtra = 0) {
  const g = cfg.gen || {}, f = flags();
  const n = (f.items_genCount = (f.items_genCount || 0) + 1);
  const seed = hashStr(`${kind}:${G.clock.day}:${n}:${seedExtra}`), r = new RNG(seed);
  const shapes = (g.kindShapes && g.kindShapes[kind]) || shapeNames;
  const shape = r.pick(shapes.filter(s => shapeNames.includes(s)).length ? shapes.filter(s => shapeNames.includes(s)) : shapeNames);
  const adj = r.pick(g.adjectives || ['Lucky']), noun = r.pick((g.nouns && g.nouns[shape]) || ['Thing']);
  const pal = r.pick(g.palettes || [['#6a3aa0', '#f08a2c', '#f1e3c8']]);
  const rarity = r.weighted({ common: 6, uncommon: 3, rare: 1.2 });
  const value = rarity === 'common' ? r.int(6, 24) : rarity === 'uncommon' ? r.int(24, 60) : r.int(60, 130);
  const fn = r.chance(0.28) ? r.pick(g.novelty || ['sound']) : undefined;
  const it = {
    id: 'gen_' + seed.toString(36), name: `${adj} ${noun}`, desc: `A ${adj.toLowerCase()} ${noun.toLowerCase()}. ${r.pick(g.tails || ['One of a kind.'])}`,
    value, rarity, shape, palette: pal.slice(), svgSeed: seed % 9973, generated: true, shops: [kind],
  };
  if (fn) { it.fn = fn; if (fn === 'sound') it.melody = Array.from({ length: 4 }, () => r.pick([392, 440, 494, 523, 587, 659, 784])); }
  return it;
}
/** Like generateProduct, but asks the AI (when available) for a fresh name/description/function; always resolves to a valid item. */
export async function generateProductAI(kind = 'curio') {
  const it = generateProduct(kind, 7);
  try { return await refineWithAI(it, kind); } catch { return it; }
}
async function refineWithAI(it, kind) {
  if (!ai.available) return it;
  const sys = 'You invent whimsical, charming collectible products for small San Francisco shops. Reply with JSON only.';
  const msg = `Invent a product for a "${kind}" shop. Allowed icon shapes: ${shapeNames.join(', ')}. Return {"name":"2-4 words","desc":"one sentence, max 140 characters","shape":"one allowed shape","fn":"none|sound|fortune|sparkle|chime","value":number 5-120}`;
  const res = await ai.chat({ system: sys, messages: [{ role: 'user', content: msg }], json: true, max_tokens: 140 });
  const j = res && ai.parseJSON(res.text);
  if (!j || typeof j.name !== 'string' || typeof j.desc !== 'string') return it;
  const out = { ...it, name: j.name.trim().slice(0, 32), desc: j.desc.trim().slice(0, 180), aiMade: true };
  if (shapeNames.includes(j.shape)) out.shape = j.shape;
  if (['sound', 'fortune', 'sparkle', 'chime'].includes(j.fn)) out.fn = j.fn; else if (j.fn === 'none') delete out.fn;
  if (typeof j.value === 'number' && j.value >= 3 && j.value <= 200) out.value = Math.round(j.value);
  return out;
}
async function dailyProducts() {
  const kinds = Object.keys((cfg.gen && cfg.gen.kindShapes) || {}).filter(k => k !== 'pawn');
  if (!kinds.length) return;
  const r = new RNG(hashStr('daily:' + G.clock.day));
  const n = 1 + (r.chance(0.5) ? 1 : 0), f = flags(); f.items_gen ||= [];
  for (let i = 0; i < n; i++) {
    const kind = r.pick(kinds);
    let it = generateProduct(kind, i);
    try { it = await refineWithAI(it, kind); } catch { /* keep fallback */ }
    f.items_gen.push({ item: it, kind, day: G.clock.day });
    if (f.items_gen.length > 30) f.items_gen.shift();
    for (const k of [...stockCache.keys()]) if (k.includes(`:${kind}:`)) stockCache.delete(k);
    const shops = (G.world.buildings || []).filter(b => b.enterable && (b.shopKind === kind || b.interior === kind));
    const shop = shops.length ? shops[(r.next() * shops.length) | 0] : null;
    bus.emit('news', { title: `New at ${shop ? shop.name : 'local shops'}`, body: `${it.name}: ${it.desc}` });
  }
}

// ---------------------------------------------------------------- Cracker
export function grantCracker() {
  const f = flags(); const first = !f.crackerOwned;
  f.crackerOwned = true;
  if (first) { toast('📱 Cracker installed! Open it from your phone and switch it on.'); sfx('win'); bus.emit('cracker:granted'); }
  return true;
}

// ---------------------------------------------------------------- module lifecycle
export async function init() {
  let data = G.data && G.data.items;
  if (!data || !data.items) { try { const r = await fetch('data/items.json'); data = await r.json(); G.data.items = data; } catch { data = { items: [] }; } }
  cfg = { ...cfg, ...data };
  for (const d of data.items || []) { defs[d.id] = d; if (!d.palette) d.palette = ['#6a3aa0', '#f08a2c', '#f1e3c8']; }
  bus.on('state:loaded', () => {
    stockCache.clear(); flashlightOn = false; clearHeldObj(); removeTentObj();
    if (visitor) { if (visitor.obj.parent) visitor.obj.parent.remove(visitor.obj); visitor = null; }
    while (pickups.length) { const o = pickups.pop(); if (o.sp.parent) o.sp.parent.remove(o.sp); G.interact.remove(o.i); }
    const t = flags().items_tent;
    if (t && G.world) placeTent(t.x, t.z, t.rot, t.item, false);
    for (const i of inv()) { if (!i.uid) i.uid = uid(); }
    refreshHeld();
  });
  bus.on('game:start', (e) => {
    if (e && !e.cont && !flags().items_starter) {
      flags().items_starter = true; add('lunch_sandwich', { silent: true });
      const f = flags(); f.items_gen ||= [];
      for (const k of ['curio', 'toy', 'camping']) f.items_gen.push({ item: generateProduct(k, 99), kind: k, day: G.clock.day });
    }
    refreshHeld();
  });
  bus.on('newday', () => { stockCache.clear(); dailyProducts(); });
}

let acc = 0;
export function update(dt) {
  if (!G.started) return;
  updateBubbles(dt); updateDrone(dt); updateTent(dt); updatePickups(dt);
  acc += dt;
  if (acc > 0.5) {
    acc = 0;
    const it = heldItem();
    if (it && it.fn === 'umbrella') { const wet = G.weather && G.weather.rain > 0.2 && G.mode !== 'inside'; if (wet && !umbrellaOpen) { umbrellaOpen = true; toast('☂ You pop open your umbrella.'); heldKey = ''; } else if (!wet && umbrellaOpen && G.mode === 'inside') { umbrellaOpen = false; heldKey = ''; } }
    refreshHeld();
  }
  if (heldObj && heldKey && heldObj.parent && G.player.obj && heldObj.parent !== G.player.obj && heldObj.parent !== (G.player.obj.userData.handR)) { heldKey = ''; refreshHeld(); }
}
