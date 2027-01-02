// Interiors framework: door interactables for every enterable building, enter/exit with fades, a cozy moody light rig,
// an open-top "dollhouse" room far from the world, collisions, hours, tipsy effect and a registerType() hook for other modules.
//
// Builder contract (registerType(name, builder)): builder(b, api) -> {
//   name, size:{w,d}, floorY?, group (THREE.Group, LOCAL coords: origin = room centre, +Z = door wall, player faces -Z on entry),
//   spawn:{x,z,heading} (local), exits:[{x,z,r}] (local), colliders:[{x,z,w,d,rot}] (local OBBs), interactables:[G.interact entries with WORLD-space pos],
//   update?(dt), dispose?(), groundAt?(lx,lz), camDist? (camera distance on entry, default 8.5), lights?:[{x,z,y,color,intensity,distance}], mood?:{bg,fogNear,fogFar,hemiSky,hemiGround,hemiI,dirColor,dirI} }
// The framework positions `group` at api.origin (world offset), so world = origin + local. api.world(lx,lz) gives a world {x,z}.
import * as THREE from 'three';
import { G, bus, clamp } from './core.js';
import { toast, fade } from './ui.js';
import { input } from './input.js';
import { makeRoom } from './interiors/room.js';
import { registerBuiltins } from './interiors/types.js';
import { sleepMenu, sleepFor } from './interiors/sleep.js';
import { updatePersons } from './interiors/people.js';

const OX = 3600, OZ = 3600;
const types = new Map();
const external = new Set();
export let current = null;
let transitioning = false, enterGrace = 0, doors = [], rig = null, saved = null, listenersBound = false;
const _c = { x: 0, z: 0 };

export const isInside = () => G.mode === 'inside' && !!current;
export function registerType(name, builder, opts = {}) { types.set(name, builder); if (!opts.builtin) external.add(name); return true; }
export const hasType = (name) => types.has(name);

// ---------------------------------------------------------------- opening hours
const HOURS = { bar: [15, 3], comedy: [10, 2], startup: [8, 23], conference: [8, 23], pinner: [20, 4], cardroom: [16, 5], shop: [8, 22], pawn: [9, 21], library: [9, 21], electronics: [10, 21], cafe: [7, 20], oregon_coffee: [7, 17], noodle_house: [11, 2], icecream: [11, 23], bakery: [6, 18], bookstore: [9, 21], gym: [5, 23], museum: [10, 17], uni_library: [8, 22], music_school: [8, 23], uni_hall: [7, 21], smoothie: [7, 19] };
const fmtH = (h) => { const ap = h >= 12 && h < 24 ? 'PM' : 'AM'; return `${((h + 11) % 12) + 1} ${ap}`; };
export function hoursOf(b) {
  if (!b || b.key === 'player_apartment') return null;
  const t = b.interior || 'home';
  if (b.shopKind === 'grocery') return [7, 23];
  return HOURS[t] || null;
}
export function isOpen(b, hour = G.clock.hour) {
  const h = hoursOf(b); if (!h) return true;
  return h[0] < h[1] ? (hour >= h[0] && hour < h[1]) : (hour >= h[0] || hour < h[1]);
}
const hoursText = (b) => { const h = hoursOf(b); return h ? `${fmtH(h[0])}–${fmtH(h[1])}` : 'always'; };

// ---------------------------------------------------------------- light rig (kept in the scene; toggled so light counts stay stable)
function ensureRig() {
  if (rig) return rig;
  const hemi = new THREE.HemisphereLight(0xffe2c0, 0x4a2a5a, 0.9);
  const dir = new THREE.DirectionalLight(0xffd9aa, 0.9);
  dir.castShadow = true; dir.shadow.mapSize.set(1024, 1024); dir.shadow.bias = -0.0005; dir.shadow.normalBias = 0.04;
  const sc = dir.shadow.camera; sc.near = 1; sc.far = 40; sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12;
  const pts = [];
  for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(0xffc27a, 0, 10, 2); pts.push(p); }
  rig = { hemi, dir, pts, group: new THREE.Group() };
  rig.group.add(hemi, dir, dir.target, ...pts); rig.group.visible = false; rig.group.name = 'interiorLights';
  G.scene.add(rig.group);
  return rig;
}
const DEF_MOOD = { bg: 0x150c27, fogNear: 30, fogFar: 90, hemiSky: 0xffe2c0, hemiGround: 0x4a2a5a, hemiI: 0.95, dirColor: 0xffd9aa, dirI: 1.0 };
function applyRig(rec) {
  const r = ensureRig(), m = { ...DEF_MOOD, ...(rec.mood || {}) };
  rec.moodNow = m;
  r.hemi.color.set(m.hemiSky); r.hemi.groundColor.set(m.hemiGround);
  r.dir.color.set(m.dirColor);
  const w = rec.size.w, d = rec.size.d;
  r.dir.position.set(OX + w * 0.2, 14, OZ + d * 0.35); r.dir.target.position.set(OX, 0, OZ); r.dir.target.updateMatrixWorld();
  const ext = Math.max(w, d) * 0.62; const sc = r.dir.shadow.camera; sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix();
  const spec = (rec.lights || []).slice().sort((a, b) => (b.intensity || 0) - (a.intensity || 0)).slice(0, r.pts.length);
  r.pts.forEach((p, i) => {
    const s = spec[i];
    if (!s) { p.intensity = 0; return; }
    p.color.set(s.color ?? 0xffc27a); p.intensity = s.intensity ?? 14; p.distance = s.distance ?? 10; p.decay = 2;
    p.position.set(OX + s.x, s.y ?? 2.4, OZ + s.z);
  });
  r.group.visible = true;
  tuneRig(true);
}
let rigT = 0;
function tuneRig(force) {
  if (!rig || !current || (!force && (rigT -= G.dt) > 0)) return; rigT = 1.5;
  const m = current.moodNow, day = G.clock.daylight();
  rig.hemi.intensity = m.hemiI * 1.3 * (0.85 + 0.35 * day);
  rig.dir.intensity = m.dirI * 1.15 * (0.75 + 0.35 * day);
  rig.dir.castShadow = !!(G.quality && G.quality.shadows);
}

// ---------------------------------------------------------------- builder api
function makeApi(b, list) {
  const api = {
    THREE, G, models: G.models, makeRoom, origin: { x: OX, z: OZ }, b,
    world(lx, lz) { return { x: OX + lx, z: OZ + lz }; },
    addInteractable(i) { G.interact.add(i); list.push(i); return i; },
    sleepMenu, sleepFor,
    get items() { return G.mods.items; },
  };
  return api;
}

function normalize(b, built, api, list) {
  const rec = built || {};
  rec.b = b; rec.type = b.interior || 'home';
  rec.name = rec.name || b.name || 'Inside';
  rec.size = rec.size || { w: rec.room ? rec.room.w : 12, d: rec.room ? rec.room.d : 10 };
  rec.floorY = rec.floorY || 0;
  rec.colliders = rec.colliders || (rec.room ? rec.room.colliders : []);
  rec.exits = rec.exits && rec.exits.length ? rec.exits : [{ x: 0, z: rec.size.d / 2 - 0.9, r: 1.5 }];
  rec.spawn = rec.spawn || { x: rec.exits[0].x, z: rec.size.d / 2 - 2.6, heading: Math.PI };
  rec.lights = rec.lights || (rec.room ? rec.room.lights : []);
  rec.origin = { x: OX, z: OZ };
  rec.toWorld = (x, z) => ({ x: OX + x, z: OZ + z });
  rec.toLocal = (x, z) => ({ x: x - OX, z: z - OZ });
  rec.group.position.set(OX, 0, OZ);
  const provided = Array.isArray(built.interactables) ? built.interactables : [];
  rec.interactables = list;
  for (const i of provided) if (!list.includes(i)) { G.interact.add(i); list.push(i); }
  rec.collide = (x, z, r) => collide(rec, x, z, r);
  rec.groundAt = (x, z) => (rec.groundLocal ? rec.groundLocal(x - OX, z - OZ) : rec.floorY);
  return rec;
}

function collide(rec, x, z, r) {
  let lx = x - OX, lz = z - OZ;
  const hw = rec.size.w / 2 - r - 0.12, hd = rec.size.d / 2 - r - 0.12;
  const cs = rec.colliders;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], rot = c.rot || 0, cr = Math.cos(rot), sr = Math.sin(rot);
      const dx = lx - c.x, dz = lz - c.z;
      const px = dx * cr - dz * sr, pz = dx * sr + dz * cr;
      const hx = c.w / 2, hz = c.d / 2;
      const qx = clamp(px, -hx, hx), qz = clamp(pz, -hz, hz);
      let ox = px - qx, oz = pz - qz; const d2 = ox * ox + oz * oz;
      if (d2 >= r * r) continue;
      let nx, nz;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; nx = ox * k; nz = oz * k; }
      else { const ex = hx - Math.abs(px), ez = hz - Math.abs(pz); if (ex < ez) { nx = (px >= 0 ? ex + r : -(ex + r)); nz = 0; } else { nx = 0; nz = (pz >= 0 ? ez + r : -(ez + r)); } }
      // rotate the push back to room space
      lx += nx * cr + nz * sr; lz += -nx * sr + nz * cr;
    }
  }
  lx = clamp(lx, -hw, hw); lz = clamp(lz, -hd, hd);
  _c.x = lx + OX; _c.z = lz + OZ; return _c;
}

// ---------------------------------------------------------------- enter / exit
function build(b) {
  const list = [];
  const api = makeApi(b, list);
  let name = b.interior || 'home';
  let builder = types.get(name) || types.get('generic');
  let built = null;
  try { built = builder(b, api); } catch (e) {
    console.error('[interiors] builder failed for', name, e);
    try { list.forEach(i => G.interact.remove(i)); list.length = 0; built = types.get('generic')(b, api); } catch (e2) { console.error('[interiors] generic failed', e2); }
  }
  if (!built || !built.group) return null;
  return normalize(b, built, api, list);
}

export async function enter(b, o = {}) {
  if (!b || transitioning || current || G.mode === 'inside') return false;
  const P = G.player;
  if (P.vehicle) { toast('Get out of the vehicle first.'); return false; }
  const type = b.interior || 'home';
  // parties can open a venue after hours (true) or keep a private home shut (a refusal message)
  const gate = G.mods.parties?.doorGate?.(b);
  if (typeof gate === 'string') { G.audio?.sfx?.('beep'); toast(gate); return false; }
  if (gate !== true && !external.has(type) && !isOpen(b)) { G.audio?.sfx?.('beep'); toast(`${b.name || 'It'} is closed right now (open ${hoursText(b)}).`); return false; }
  const barred = gate !== true && G.mods.comedy?.entryBlocked?.(b);
  if (barred) { G.audio?.sfx?.('beep'); toast(barred); return false; }
  if (gate !== true && b.interior === 'home' && b.key !== 'player_apartment') { toast('Nobody answers the door.'); return false; }
  transitioning = true; P.lock && P.lock('door');
  G.audio?.sfx?.('door');
  try { await fade(() => doEnter(b), 280); } catch (e) { console.error(e); }
  transitioning = false;
  return !!current;
}

function doEnter(b) {
  const rec = build(b);
  const P = G.player;
  if (!rec) { P.unlock && P.unlock(); toast('The door is stuck.'); return; }
  const sc = G.scene, w = G.world;
  saved = { bg: sc.background, fog: sc.fog, dist: input.cam.dist, pitch: input.cam.pitch, yaw: input.cam.yaw, shadowAuto: G.renderer.shadowMap.autoUpdate };
  current = rec;
  G.mode = 'inside'; G.interior = rec;
  G.worldGroup.visible = false;
  w.setSkyEnabled && w.setSkyEnabled(false); w.setLightsEnabled && w.setLightsEnabled(false);
  const m = { ...DEF_MOOD, ...(rec.mood || {}) };
  sc.background = new THREE.Color(m.bg); sc.fog = new THREE.Fog(m.bg, m.fogNear, m.fogFar);
  sc.add(rec.group);
  applyRig(rec);
  G.state.player.x = b.door.x; G.state.player.z = b.door.z; G.state.player.heading = b.rot;
  sc.add(P.obj);
  P.state = 'inside';
  const sp = rec.spawn;
  P.teleport(OX + sp.x, OZ + sp.z, sp.heading ?? Math.PI, rec.floorY);
  input.cam.yaw = sp.heading ?? Math.PI; input.cam.pitch = 0.72; input.cam.dist = Math.min(input.cam.max || 14, rec.camDist ?? 8.5);
  P.unlock && P.unlock();
  // exit door interactable
  const ex = rec.exits[0];
  const doorI = { id: 'exit_door', pos: { x: OX + ex.x, z: OZ + ex.z }, r: Math.max(1.6, ex.r || 1.5), label: 'Door', actLabel: 'Leave', act: () => exit(), talk: null, active: () => !transitioning };
  G.interact.add(doorI); rec.interactables.push(doorI);
  enterGrace = 1.2;
  bus.emit('interior:built', { b, interior: rec });
  bus.emit('interior:enter', rec);
  if (G.audio && G.audio.tone) G.audio.tone(392, 0.4, 'sine', 0.05, 0.02);
}

export async function exit(silent) {
  if (!current || (transitioning && !silent)) return false;
  if (silent) { doExit(); return true; }
  transitioning = true; G.player.lock && G.player.lock('door');
  G.audio?.sfx?.('door');
  try { await fade(() => doExit(), 220); } catch (e) { console.error(e); }
  transitioning = false;
  return true;
}

function doExit() {
  const rec = current; if (!rec) return;
  const P = G.player, sc = G.scene, w = G.world, b = rec.b;
  bus.emit('interior:exit', rec);
  for (const i of rec.interactables) G.interact.remove(i);
  rec.interactables.length = 0;
  try { rec.dispose && rec.dispose(); } catch (e) { console.error(e); }
  try { rec.room && rec.room.dispose && rec.room.dispose(); } catch (e) { console.error(e); }
  rec.group.traverse(o => {
    const m = o.material; if (m && m.map && m.map.isCanvasTexture) m.map.dispose();
    if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
    if (o.geometry && o.geometry.userData && o.geometry.userData.own) o.geometry.dispose();
  });
  sc.remove(rec.group);
  current = null; G.interior = null; G.mode = 'outside';
  G.worldGroup.visible = true;
  w.setSkyEnabled && w.setSkyEnabled(true); w.setLightsEnabled && w.setLightsEnabled(true);
  if (saved) { sc.background = saved.bg; sc.fog = saved.fog; }
  if (rig) { rig.group.visible = false; }
  G.worldGroup.add(P.obj);
  P.state = 'walk';
  const heading = b.exitHeading ?? b.rot; // e.g. down the stairs when the follow camera would sit inside the facade
  P.teleport(b.door.x + Math.sin(b.rot) * 0.6, b.door.z + Math.cos(b.rot) * 0.6, heading);
  if (saved) { input.cam.dist = Math.max(input.cam.min || 2.5, saved.dist); input.cam.pitch = saved.pitch; input.cam.yaw = heading; }
  P.unlock && P.unlock();
  P.setPose && P.setPose('stand');
  saved = null;
}

// ---------------------------------------------------------------- drunk / tipsy
const absHours = () => (G.clock.day - 1) * 24 + G.clock.hour;
let tipsyLevel = 0, swayPrev = 0, tipsyWasOn = false;
export function tipsy() { return tipsyLevel; }
/** Called by bars (and club.js) after a drink: lasts a few real minutes, stacks up to ~3 drinks. */
export function drink(strength = 1) {
  const f = G.state.flags, now = absHours();
  const sober = (f.interiors_tipsyUntil || 0) <= now;
  const until = Math.min(now + 9, Math.max(now, f.interiors_tipsyUntil || 0) + 3 * (strength || 0));
  if (strength > 0) { f.interiors_tipsyUntil = until; if (sober) toast('🍸 You feel warm and a little wobbly…'); }
  return until;
}
function updateTipsy(dt) {
  const f = G.state.flags, now = absHours(), rem = (f.interiors_tipsyUntil || 0) - now;
  const target = clamp(rem / 6, 0, 1);
  tipsyLevel += (target - tipsyLevel) * Math.min(1, dt * 0.8);
  if (tipsyLevel < 0.01) tipsyLevel = 0;
  const cv = G.renderer && G.renderer.domElement;
  if (tipsyLevel > 0) {
    tipsyWasOn = true;
    const t = G.time, sw = Math.sin(t * 0.9) * 0.035 + Math.sin(t * 1.7) * 0.02;
    input.cam.yaw += (sw - swayPrev) * tipsyLevel * 2.2; swayPrev = sw;
    if (cv) {
      cv.style.filter = `blur(${(tipsyLevel * 1.4).toFixed(2)}px) saturate(${(1 + tipsyLevel * 0.35).toFixed(2)})`;
      cv.style.transform = `rotate(${(Math.sin(t * 0.8) * 1.1 * tipsyLevel).toFixed(2)}deg) scale(${(1.045 + tipsyLevel * 0.02).toFixed(3)})`;
    }
  } else if (tipsyWasOn) {
    tipsyWasOn = false; swayPrev = 0;
    if (cv) { cv.style.filter = ''; cv.style.transform = ''; }
    if (G.started) toast('You feel sober again.');
  }
}

// ---------------------------------------------------------------- door interactables for world buildings
function makeDoor(b) {
  const label = b.name || b.signText || 'Door';
  return {
    id: 'door_' + b.id, pos: { x: b.door.x, z: b.door.z }, r: 2.5, label,
    get actLabel() { const p = G.mods.parties?.doorLabel?.(b); if (p) return p; return isOpen(b) || external.has(b.interior || '') ? 'Enter' : 'Closed'; },
    act() { enter(b); },
    active() { return G.mode === 'outside' && !G.player.vehicle && !transitioning; },
  };
}

// ---------------------------------------------------------------- module
export function init() {
  registerBuiltins(registerType);
  const w = G.world;
  if (w && w.buildings) for (const b of w.buildings) { if (!b.enterable || !b.door) continue; const d = makeDoor(b); G.interact.add(d); doors.push(d); }
  if (!listenersBound) {
    listenersBound = true;
    bus.on('state:loaded', () => { if (G.mode === 'inside') exit(true); });
  }
  injectCss();
  if (G.scene) ensureRig();
}

export function update(dt) {
  if (G.started) updateTipsy(dt);
  const rec = current;
  if (!rec || G.mode !== 'inside') return;
  if (G.player.state !== 'inside') G.player.state = 'inside';
  if (rec.room && rec.room.update) rec.room.update(dt);
  if (rec.update) rec.update(dt);
  if (rec.persons) updatePersonsSafe(rec, dt);
  tuneRig();
  // walking into the doorway leaves
  enterGrace -= dt;
  const P = G.player;
  if (enterGrace <= 0 && !transitioning && !P.locked && !G.uiBusy() && P.speed > 0.4) {
    const lx = P.pos.x - OX, lz = P.pos.z - OZ;
    for (const e of rec.exits) {
      if (Math.abs(lx - e.x) < Math.max(0.9, (e.r || 1.5) * 0.55) && lz > rec.size.d / 2 - 1.15 && Math.abs(lz - e.z) < 1.2) { exit(); break; }
    }
  }
}
function updatePersonsSafe(rec, dt) { updatePersons(rec.persons, dt); }

function injectCss() {
  if (document.getElementById('sf-interiors-css')) return;
  const s = document.createElement('style'); s.id = 'sf-interiors-css';
  s.textContent = '#game{will-change:auto}';
  document.head.append(s);
}

export const api = { enter, exit, registerType, isInside, isOpen, hoursOf, drink, tipsy, sleepMenu, sleepFor, get current() { return current; }, OX, OZ };
