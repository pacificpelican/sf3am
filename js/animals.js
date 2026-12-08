// SF3AM animals: ambient fauna by zone (pigeons, gulls, pelicans, sea lions, raccoons, coyotes, buffalo, squirrels, cats),
// leashless pets that follow NPC owners, and rideable horses. API (G.mods.animals): list, count, spawn, remove, spawnHorse,
// releaseHorse, attachPet, detachPet, reactTo, horses.
import * as THREE from 'three';
import { G, bus, clamp, damp } from './core.js';
import { toast } from './ui.js';
import { h3, stream, turnToward, wrapAng, d2p, inView, TAU } from './entities/common.js';

export const list = [];
export const horses = [];
export const count = () => list.length;

let W = null, ready = false;
const zones = [];           // {kind, x, z, r, w, d, animals:[], state}
const pets = new Map();     // npc.id -> dog record
const rnd = Math.random;
const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
const MAX_ANIMALS = 130;
let seq = 0, mgmtT = 0, frameNo = 0, howlT = 30, barkT = 8, gullT = 12;

const CAT_NAMES = ['Mochi', 'Pickle', 'Biscotti', 'Fig', 'Doris', 'Ziggy', 'Mango', 'Noodle', 'Sir Whiskers', 'Gerald'];
const DOG_COATS = { golden: 'golden', poodle: 'cream', dalmatian: 'white', pitbull: 'brindle' };

const KIND = {
  pigeon: { model: 'pigeon', beh: 'bird', speed: 1.1, fly: 8.5, alt: [4, 9], flock: true },
  seagull: { model: 'seagull', beh: 'bird', speed: 1.2, fly: 8, alt: [9, 22], water: true },
  pelican: { model: 'pelican', beh: 'bird', speed: 1.0, fly: 9, alt: [6, 14], water: true },
  goose: { model: 'goose', beh: 'goose', speed: 1.15, swim: 1.35, fly: 7.5, alt: [3.2, 6.2], water: true },
  sealion: { model: 'sealion', beh: 'sealion' },
  raccoon: { model: 'raccoon', beh: 'critter', speed: 1.0, run: 5.2, wary: 7, wild: true },
  coyote: { model: 'coyote', beh: 'critter', speed: 1.4, run: 6.5, wary: 22, wild: true },
  squirrel: { model: 'squirrel', beh: 'critter', speed: 1.2, run: 6.0, wary: 6, dash: true },
  buffalo: { model: 'buffalo', beh: 'buffalo', speed: 0.8 },
  cat: { model: 'cat', beh: 'cat', speed: 0.9 },
  dog: { model: 'dog', beh: 'dog', speed: 1.6 },
};

// ------------------------------------------------------------------------------------------------ init
export async function init(g) {
  W = g.world;
  const Z = (W.spawn && W.spawn.animalZones) || {};
  const add = (kind, arr) => { if (arr) for (const z of arr) zones.push({ kind, x: z.x, z: z.z, r: z.r || 20, w: z.w, d: z.d, animals: [], on: false }); };
  add('pigeon', Z.pigeons); add('seagull', Z.seagulls); add('pelican', Z.pelicans); add('goose', Z.geese); add('sealion', Z.sealions);
  add('raccoon', Z.raccoons); add('coyote', Z.coyotes); add('squirrel', Z.squirrels); add('cat', Z.cats); add('buffalo', Z.buffalo);
  bus.on('player:honk', () => { const p = G.player.pos; reactTo(p.x, p.z, 14, 'honk'); });
  bus.on('crash', (v) => { if (v && v.obj) reactTo(v.obj.position.x, v.obj.position.z, 30, 'crash'); });
  bus.on('state:loaded', () => { for (const h of horses.slice()) if (!h.hasPlayer) releaseHorse(h); });
  ready = true;
}

// ------------------------------------------------------------------------------------------------ helpers
const gy = (x, z) => { const y = W.groundAt(x, z); return y; };
function landOk(kind, x, z) {
  const s = W.surfaceAt(x, z);
  if (s === 'building') return false;
  if (KIND[kind].water) return true;
  if (s === 'water') return false;
  if (kind === 'pigeon' && s === 'road') return false;
  if (kind === 'sealion') return s === 'pier';
  return s !== 'road' || kind === 'cat';
}
function zonePoint(z, kind, out) {
  for (let k = 0; k < 14; k++) {
    let x, zz;
    if (z.w) { x = z.x + (rnd() - 0.5) * z.w * 0.9; zz = z.z + (rnd() - 0.5) * z.d * 0.9; }
    else { const a = rnd() * TAU, r = Math.sqrt(rnd()) * z.r; x = z.x + Math.cos(a) * r; zz = z.z + Math.sin(a) * r; }
    if (landOk(kind, x, zz)) { out.x = x; out.z = zz; return true; }
  }
  out.x = z.x; out.z = z.z; return false;
}
const _pt = { x: 0, z: 0 };

function makeAnimalObj(kind, o) {
  const def = KIND[kind];
  const obj = G.models.makeAnimal(def.model, o);
  obj.traverse(m => { m.castShadow = true; });
  return obj;
}

function newAnimal(kind, x, z, o = {}) {
  const def = KIND[kind];
  const obj = makeAnimalObj(kind, o.model || {});
  const a = {
    id: 'an' + (++seq), kind, def, obj, pos: obj.position, heading: o.heading != null ? o.heading : rnd() * TAU, state: 'idle', timer: 1 + rnd() * 3,
    zone: o.zone || null, home: { x, z, r: o.r || 14 }, name: o.name || null, owner: o.owner || null, t: rnd() * 10, tx: x, tz: z, alt: 0, vy: 0,
    flying: false, fly: null, speed: 0, wild: !!def.wild, interact: null, petT: 0, panic: 0, spd: def.speed || 1,
  };
  obj.position.set(x, gy(x, z), z); obj.rotation.y = a.heading;
  G.worldGroup.add(obj);
  list.push(a);
  return a;
}

function addPetInteract(a, label) {
  a.interact = G.interact.add({
    id: 'pet:' + a.id, pos: a.pos, r: 2.4, label, talkLabel: 'Praise', actLabel: 'Pet', talk: () => praise(a), act: () => pet(a),
    active: () => !a.dead && G.mode !== 'inside',
  });
}

const PRAISE_DOG = ['Good dog!', 'Who\'s a good boy? You are!', 'Such a good dog!', 'Look at you, so clever!', 'Best dog in the neighborhood!'];
const PRAISE_CAT = ['Good kitty!', 'Aren\'t you elegant.', 'Very dignified. Very good.', 'Pretty kitty!'];
function praise(a) {
  a.petT = 2;
  const p = G.player.pos; a.heading = Math.atan2(p.x - a.pos.x, p.z - a.pos.z);
  if (a.obj.userData.setPose) a.obj.userData.setPose('idle');
  G.state.flags.animals_praised = (G.state.flags.animals_praised || 0) + 1;
  const nm = a.name || a.kind, cat = a.kind === 'cat';
  if (G.audio) { G.audio.tone(cat ? 520 : 660, 0.12, 'triangle', 0.07); setTimeout(() => G.audio.tone(cat ? 620 : 880, 0.14, 'triangle', 0.07), 110); }
  toast(`"${pick(cat ? PRAISE_CAT : PRAISE_DOG)}" ${nm} ${cat ? 'blinks slowly. 😸' : 'perks up and wags. 🐕'}`);
}

function pet(a) {
  a.petT = 3; if (a.obj.userData.setPose) a.obj.userData.setPose('sit');
  const p = G.player.pos; a.heading = Math.atan2(p.x - a.pos.x, p.z - a.pos.z);
  G.state.flags.animals_pets = (G.state.flags.animals_pets || 0) + 1;
  const nm = a.name || a.kind;
  if (G.audio) { G.audio.tone(a.kind === 'cat' ? 440 : 330, 0.18, 'triangle', 0.08); }
  toast(a.kind === 'cat' ? `${nm} purrs and leans into your hand. 🐱` : `${nm} wags happily and licks your hand. 🐶`);
}

export function remove(a) {
  if (!a || a.dead) return;
  a.dead = true;
  if (a.interact) { G.interact.remove(a.interact); a.interact = null; }
  if (a.obj && a.obj.parent) a.obj.parent.remove(a.obj);
  const k = list.indexOf(a); if (k >= 0) { list[k] = list[list.length - 1]; list.pop(); }
  const h = horses.indexOf(a); if (h >= 0) horses.splice(h, 1);
  if (a.zone) { const i = a.zone.animals.indexOf(a); if (i >= 0) a.zone.animals.splice(i, 1); }
  if (a.owner && pets.get(a.owner.id) === a) pets.delete(a.owner.id);
}

/** spawn(kind,x,z,{r,name,heading,model:{breed,coat}}) generic ambient animal that wanders around (x,z). */
export function spawn(kind, x, z, o = {}) {
  if (kind === 'horse') return spawnHorse(x, z, o);
  if (!KIND[kind]) return null;
  const a = newAnimal(kind, x, z, o);
  initBehavior(a);
  if (kind === 'cat' || kind === 'dog') addPetInteract(a, a.name || kind);
  return a;
}

function initBehavior(a) {
  const k = a.kind;
  if (k === 'sealion') { a.state = rnd() < 0.7 ? 'sleep' : 'idle'; a.timer = 5 + rnd() * 20; }
  if (k === 'seagull' || k === 'pelican') { if (rnd() < 0.5) takeoff(a, true); }
  if (k === 'goose') {
    const lk = gooseLake(a);
    if (lk) {
      const ang = rnd() * TAU, f = 0.2 + rnd() * 0.65;
      a.pos.set(lk.x + Math.cos(ang) * lk.rx * f, lk.level - 0.08, lk.z + Math.sin(ang) * lk.rz * f);
      const tAng = ang + 0.8 + rnd() * 2.4, tf = 0.2 + rnd() * 0.65;
      a.tx = lk.x + Math.cos(tAng) * lk.rx * tf; a.tz = lk.z + Math.sin(tAng) * lk.rz * tf;
    }
    a.state = 'swim'; a.timer = 6 + rnd() * 10; setPose(a, 'sit'); return;
  }
  if (k === 'cat') { a.state = pick(['sit', 'idle', 'sleep']); a.name = a.name || pick(CAT_NAMES); }
  setPose(a, a.state === 'sleep' ? 'sleep' : a.state === 'sit' ? 'sit' : 'idle');
}

function setPose(a, p) { const u = a.obj.userData; if (a.pose !== p && u.setPose) { u.setPose(p); a.pose = p; } }

// ------------------------------------------------------------------------------------------------ zones
function wantCount(z) {
  switch (z.kind) {
    case 'pigeon': return 5 + Math.floor(h3(z.x | 0, z.z | 0, 1) * 4);
    case 'seagull': return 4;
    case 'pelican': return 2;
    case 'goose': return 6;
    case 'sealion': return z.r >= 14 ? 5 : 3;
    case 'raccoon': return 2;
    case 'coyote': return 2;
    case 'squirrel': return 3;
    case 'cat': return 2;
    case 'buffalo': return 5;
    default: return 3;
  }
}
const isDark = () => G.clock.daylight() < 0.55;

// ------------------------------------------------------------------------------------------------ photos
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _pv = new THREE.Vector3();
/** Animals of `kind` (any kind when null) that are recognisable in a photo taken with `cam`: inside the frame, at least `minFrac` of the frame
 *  height tall (so far-off specks don't count, but zooming in helps) and not hidden behind a hill or a building. */
export function inPhoto(kind, cam = G.camera, minFrac = 0.02) {
  if (!cam || G.mode === 'inside') return [];
  cam.updateMatrixWorld(); _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
  const cp = cam.position, tanH = Math.tan(cam.fov * Math.PI / 360), out = [];
  for (const a of list) {
    if ((kind && a.kind !== kind) || a.dead || !a.obj.visible || !a.obj.parent) continue;
    _pv.set(a.pos.x, a.pos.y + 0.45, a.pos.z);
    if (!_fr.containsPoint(_pv)) continue;
    const d = cp.distanceTo(_pv);
    if (0.9 / (2 * d * tanH) < minFrac) continue;
    let blocked = false;
    for (let s = 1.5; s < d - 1 && !blocked; s += 2) {
      const k = s / d, x = cp.x + (_pv.x - cp.x) * k, z = cp.z + (_pv.z - cp.z) * k, y = cp.y + (_pv.y - cp.y) * k;
      const g = W.groundAt(x, z);
      blocked = g > y || (W.surfaceAt(x, z) === 'building' && y - g < 25);
    }
    if (!blocked) out.push(a);
  }
  return out;
}

function zoneActive(z) {
  if (z.kind === 'raccoon') return isDark();
  if (z.kind === 'coyote') return isDark() || h3(z.x | 0, z.z | 0, G.clock.day | 0) < 0.35;
  return true;
}

function manage() {
  const pp = G.player.pos;
  for (const z of zones) {
    const dx = z.x - pp.x, dz = z.z - pp.z, d2 = dx * dx + dz * dz, reach = 185 + (z.r || 0) * 0.5;
    const should = d2 < reach * reach && zoneActive(z);
    if (should && !z.on) {
      const n = wantCount(z);
      if (list.length + n > MAX_ANIMALS) continue;
      z.on = true;
      for (let i = 0; i < n; i++) {
        zonePoint(z, z.kind, _pt);
        const model = {};
        const a = newAnimal(z.kind, _pt.x, _pt.z, { zone: z, r: z.r, model });
        z.animals.push(a);
        initBehavior(a);
        if (z.kind === 'cat') addPetInteract(a, a.name);
        if (z.kind === 'buffalo') { a.home.w = z.w; a.home.d = z.d; a.home.cx = z.x; a.home.cz = z.z; }
      }
    } else if (z.on && (d2 > (reach + 60) * (reach + 60) || !zoneActive(z) && d2 > 30 * 30)) {
      z.on = false;
      for (const a of z.animals.slice()) remove(a);
      z.animals.length = 0;
    }
  }
}

// ------------------------------------------------------------------------------------------------ movement
function stepToward(a, tx, tz, speed, dt, turn = 6) {
  const p = a.pos, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d > 0.05) {
    a.heading = turnToward(a.heading, Math.atan2(dx, dz), turn * dt);
    const st = Math.min(speed * dt, d);
    p.x += Math.sin(a.heading) * st; p.z += Math.cos(a.heading) * st;
  }
  return d;
}
function groundFollow(a, dt, near) {
  const p = a.pos;
  if (near) { const c = W.collide(p.x, p.z, a.kind === 'buffalo' ? 0.9 : 0.3); if (!a.def.water || W.surfaceAt(p.x, p.z) !== 'water') { p.x = c.x; p.z = c.z; } }
  let y = gy(p.x, p.z); if (a.def.water && y < 0) y = 0;
  p.y = damp(p.y, y, 14, dt);
}

function takeoff(a, orbit) {
  const d = a.def;
  a.flying = true; a.state = orbit ? 'orbit' : 'flyto'; a.alt = d.alt[0] + rnd() * (d.alt[1] - d.alt[0]); a.timer = orbit ? 12 + rnd() * 25 : 4;
  const h = a.home;
  if (orbit) { a.orbit = { cx: h.x + (rnd() - 0.5) * 30, cz: h.z + (rnd() - 0.5) * 30, rad: 18 + rnd() * 40, ang: rnd() * TAU, dir: rnd() < 0.5 ? 1 : -1 }; a.pos.y = gy(a.pos.x, a.pos.z) + (orbit ? a.alt * 0.6 : 0.5); }
  setPose(a, 'fly');
}

function scatterBird(a, fx, fz) {
  if (a.flying || a.panic > 0) return;
  const d = a.def, ang = Math.atan2(a.pos.x - fx, a.pos.z - fz) + (rnd() - 0.5) * 1.6, dist = 18 + rnd() * 24;
  a.flying = true; a.state = 'flyto'; a.alt = d.alt[0] + rnd() * (d.alt[1] - d.alt[0]); a.timer = 4 + rnd() * 2;
  a.tx = a.pos.x + Math.sin(ang) * dist; a.tz = a.pos.z + Math.cos(ang) * dist;
  if (a.zone && Math.hypot(a.tx - a.zone.x, a.tz - a.zone.z) > a.zone.r + 40) { a.tx = a.zone.x + (rnd() - 0.5) * a.zone.r; a.tz = a.zone.z + (rnd() - 0.5) * a.zone.r; }
  a.vy = 3; setPose(a, 'fly');
  if (G.audio && d2p(a.pos.x, a.pos.z) < 30 * 30 && rnd() < 0.3) G.audio.tone(900 + rnd() * 300, 0.06, 'triangle', 0.025);
}

function landBird(a) {
  a.flying = false; a.orbit = null;
  if (a.zone) { zonePoint(a.zone, a.kind, _pt); a.tx = _pt.x; a.tz = _pt.z; } else { a.tx = a.pos.x; a.tz = a.pos.z; }
  a.state = 'landing'; a.timer = 5;
}

function updateBird(a, dt, near, d2, pp) {
  const p = a.pos, d = a.def;
  if (a.flying) {
    const sp = d.fly;
    if (a.state === 'orbit') {
      const o = a.orbit; o.ang += o.dir * (sp / o.rad) * dt;
      const nx = o.cx + Math.cos(o.ang) * o.rad, nz = o.cz + Math.sin(o.ang) * o.rad;
      a.heading = Math.atan2(nx - p.x, nz - p.z) || a.heading; p.x = nx; p.z = nz;
      p.y = damp(p.y, Math.max(0, gy(nx, nz)) + a.alt + Math.sin(a.t * 0.7) * 1.2, 1.2, dt);
      a.timer -= dt; if (a.timer <= 0) { if (a.zone) { zonePoint(a.zone, a.kind, _pt); a.tx = _pt.x; a.tz = _pt.z; } else { a.tx = o.cx; a.tz = o.cz; } a.state = 'flyto'; a.timer = 6; }
    } else {
      const dd = stepToward(a, a.tx, a.tz, sp, dt, 3.5);
      const target = Math.max(0, gy(p.x, p.z)) + (dd < 14 ? 0.6 : a.alt);
      p.y = damp(p.y, target, 1.6, dt);
      a.timer -= dt;
      if (dd < 2.5 || a.timer <= 0 && dd < 18) { landBird(a); }
    }
    if (near) a.obj.userData.animate(dt, sp);
    a.obj.rotation.y = a.heading;
    return;
  }
  if (a.state === 'landing') {
    const dd = stepToward(a, a.tx, a.tz, 4, dt, 4);
    const gyy = Math.max(0, gy(p.x, p.z)); p.y = damp(p.y, gyy, 3, dt);
    if (p.y - gyy < 0.12 && dd < 1.5) { a.state = 'idle'; a.timer = 2 + rnd() * 4; setPose(a, 'idle'); p.y = gyy; }
    else if ((a.timer -= dt) < -3) { a.state = 'idle'; a.timer = 2; setPose(a, 'idle'); }
    if (near) a.obj.userData.animate(dt, 3);
    a.obj.rotation.y = a.heading; return;
  }
  // grounded behaviour
  const dp = Math.sqrt(d2);
  if (a.kind === 'pigeon') {
    const pr = G.player.speed || 0;
    if (dp < 2.8 || (dp < 6 && pr > 4.5)) { scatterBird(a, pp.x, pp.z); alertFlock(a); return; }
  } else if (dp < 4.2) { takeoff(a, a.kind === 'seagull' && rnd() < 0.5); if (!a.orbit) { a.state = 'flyto'; const ang = Math.atan2(p.x - pp.x, p.z - pp.z); a.tx = p.x + Math.sin(ang) * 30; a.tz = p.z + Math.cos(ang) * 30; a.timer = 4; } return; }
  a.timer -= dt;
  let spd = 0;
  switch (a.state) {
    case 'walk': {
      const dd = stepToward(a, a.tx, a.tz, d.speed * 1.1, dt, 6); spd = d.speed * 1.1;
      if (dd < 0.4) { a.state = 'idle'; a.timer = 1 + rnd() * 3; setPose(a, 'idle'); }
      break;
    }
    case 'eat': if (a.timer <= 0) { a.state = 'idle'; a.timer = 1 + rnd() * 2; setPose(a, 'idle'); } break;
    default: {
      if (a.timer <= 0) {
        const r = rnd();
        if (r < 0.45) { a.state = 'eat'; a.timer = 2 + rnd() * 4; setPose(a, 'eat'); }
        else if (r < 0.85) {
          const hh = a.zone ? a.zone : a.home;
          const rr = Math.min(hh.r || 10, 12), ang = rnd() * TAU, dist = 1 + rnd() * rr;
          a.tx = a.pos.x + Math.sin(ang) * Math.min(dist, 6); a.tz = a.pos.z + Math.cos(ang) * Math.min(dist, 6);
          if (!landOk(a.kind, a.tx, a.tz)) { a.tx = a.pos.x; a.tz = a.pos.z; }
          a.state = 'walk'; setPose(a, 'walk');
        } else if (d.alt && (a.kind === 'seagull' || a.kind === 'pelican') && rnd() < 0.5) takeoff(a, true);
        else a.timer = 1 + rnd() * 3;
      }
    }
  }
  groundFollow(a, dt, near);
  a.obj.rotation.y = a.heading;
  if (near) a.obj.userData.animate(dt, spd);
  if (a.kind === 'seagull' && near && dp < 40 && (gullT -= dt * 0.02) <= 0) { gullT = 14 + rnd() * 20; if (G.audio) { G.audio.tone(1400, 0.18, 'triangle', 0.03); setTimeout(() => G.audio && G.audio.tone(1100, 0.22, 'triangle', 0.03), 180); } }
}

function alertFlock(src) {
  for (const a of list) {
    if (a === src || a.kind !== 'pigeon' || a.flying) continue;
    const dx = a.pos.x - src.pos.x, dz = a.pos.z - src.pos.z;
    if (dx * dx + dz * dz < 64) scatterBird(a, src.pos.x - Math.sin(src.heading) * 2, src.pos.z - Math.cos(src.heading) * 2);
  }
}

function gooseLake(a) {
  if (a.lake) return a.lake;
  const cx = a.zone ? a.zone.x : a.home.x, cz = a.zone ? a.zone.z : a.home.z;
  a.lake = W?.lakeAt?.(cx, cz) || (W?.lakes || []).find(l => Math.hypot(l.x - cx, l.z - cz) < Math.max(l.rx, l.rz) + 20) || null;
  return a.lake;
}

function gooseFlapLoop(a) {
  const lk = gooseLake(a);
  const cx = lk ? lk.x : a.home.x, cz = lk ? lk.z : a.home.z;
  const rx = lk ? lk.rx : 24, rz = lk ? lk.rz : 14;
  a.flying = true;
  a.state = 'flap_loop';
  a.alt = a.def.alt[0] + rnd() * (a.def.alt[1] - a.def.alt[0]);
  a.orbit = {
    cx, cz, rx: rx * (0.7 + rnd() * 0.45), rz: rz * (0.7 + rnd() * 0.45),
    ang: Math.atan2((a.pos.z - cz) / Math.max(1, rz), (a.pos.x - cx) / Math.max(1, rx)),
    dir: rnd() < 0.5 ? 1 : -1,
  };
  a.timer = 5 + rnd() * 4.5;
  setPose(a, 'fly');
  if (G.audio && Math.hypot(a.pos.x - G.player.pos.x, a.pos.z - G.player.pos.z) < 55 && rnd() < 0.5) {
    G.audio.tone(320 + rnd() * 70, 0.14, 'sawtooth', 0.035);
    setTimeout(() => G.audio && G.audio.tone(290 + rnd() * 60, 0.16, 'sawtooth', 0.03), 160);
  }
}

function updateGoose(a, dt, near, d2, pp) {
  const p = a.pos, d = a.def, lk = gooseLake(a);
  const cx = lk ? lk.x : a.home.x, cz = lk ? lk.z : a.home.z;
  const rx = lk ? lk.rx : 24, rz = lk ? lk.rz : 14;
  const waterY = lk ? lk.level - 0.08 : gy(p.x, p.z);
  const dp = Math.sqrt(d2);

  if (a.flying) {
    const sp = d.fly;
    if (a.state === 'flap_loop') {
      const o = a.orbit;
      o.ang += o.dir * (sp / Math.max(8, (o.rx + o.rz) * 0.5)) * dt;
      const nx = o.cx + Math.cos(o.ang) * o.rx, nz = o.cz + Math.sin(o.ang) * o.rz;
      a.heading = Math.atan2(nx - p.x, nz - p.z) || a.heading;
      p.x = nx; p.z = nz;
      const baseH = Math.max(waterY, gy(nx, nz));
      p.y = damp(p.y, baseH + a.alt + Math.sin(a.t * 1.4) * 0.45, 2.2, dt);
      a.timer -= dt;
      if (a.timer <= 0) {
        // Swoop back to land at the water's edge
        const edgeAng = o.ang + o.dir * 0.65;
        const edgeFrac = 0.88 + rnd() * 0.18;
        a.tx = cx + Math.cos(edgeAng) * rx * edgeFrac;
        a.tz = cz + Math.sin(edgeAng) * rz * edgeFrac;
        a.state = 'landing'; a.timer = 6;
      }
    } else {
      const dd = stepToward(a, a.tx, a.tz, 4.8, dt, 4);
      const targetY = Math.max(gy(p.x, p.z), lk && W.lakeAt?.(p.x, p.z) ? waterY : gy(p.x, p.z));
      p.y = damp(p.y, targetY + (dd > 6 ? 1.4 : 0), 2.8, dt);
      a.timer -= dt;
      if ((dd < 1.6 && p.y - targetY < 0.25) || a.timer <= 0) {
        a.flying = false; a.orbit = null;
        const inWater = !!(lk && W.lakeAt?.(p.x, p.z));
        a.state = inWater ? 'swim' : 'shore';
        a.timer = 3 + rnd() * 6;
        p.y = targetY;
        setPose(a, inWater ? 'sit' : 'idle');
      }
    }
    if (near) a.obj.userData.animate(dt, sp);
    a.obj.rotation.y = a.heading;
    return;
  }

  // Startle into a quick flapping loop if the player gets right next to a goose
  if (dp < 3.4 && G.mode !== 'inside') { gooseFlapLoop(a); return; }

  a.timer -= dt;
  let spd = 0;
  const inWater = !!(lk && W.lakeAt?.(p.x, p.z) && gy(p.x, p.z) < waterY + 0.05);

  if (a.state === 'swim') {
    const dd = stepToward(a, a.tx, a.tz, d.swim, dt, 3.2);
    spd = dd > 0.35 ? d.swim : 0;
    if (dd < 0.5 || a.timer <= 0) {
      const r = rnd();
      if (r < 0.2) { gooseFlapLoop(a); return; }
      if (r < 0.45) {
        // Head to the water's edge to graze
        const ang = rnd() * TAU, f = 0.96 + rnd() * 0.16;
        a.tx = cx + Math.cos(ang) * rx * f; a.tz = cz + Math.sin(ang) * rz * f;
        a.state = 'shore'; a.timer = 6 + rnd() * 6;
      } else {
        // Pick another spot on the lake to swim toward
        const ang = rnd() * TAU, f = 0.18 + rnd() * 0.68;
        a.tx = cx + Math.cos(ang) * rx * f; a.tz = cz + Math.sin(ang) * rz * f;
        a.timer = 5 + rnd() * 9;
      }
    }
    setPose(a, inWater ? 'sit' : (spd > 0.2 ? 'walk' : 'idle'));
  } else if (a.state === 'eat') {
    if (a.timer <= 0) {
      if (rnd() < 0.25) { gooseFlapLoop(a); return; }
      const ang = rnd() * TAU, f = 0.25 + rnd() * 0.55;
      a.tx = cx + Math.cos(ang) * rx * f; a.tz = cz + Math.sin(ang) * rz * f;
      a.state = 'swim'; a.timer = 6 + rnd() * 8;
    }
  } else {
    // 'shore': waddle to water's edge, then graze or slip back in
    const dd = stepToward(a, a.tx, a.tz, d.speed, dt, 4.5);
    spd = dd > 0.35 ? d.speed : 0;
    if (dd < 0.5 || a.timer <= 0) {
      const r = rnd();
      if (r < 0.45) { a.state = 'eat'; a.timer = 2.5 + rnd() * 4; setPose(a, 'eat'); }
      else if (r < 0.65) { gooseFlapLoop(a); return; }
      else {
        const ang = rnd() * TAU, f = 0.2 + rnd() * 0.6;
        a.tx = cx + Math.cos(ang) * rx * f; a.tz = cz + Math.sin(ang) * rz * f;
        a.state = 'swim'; a.timer = 6 + rnd() * 8;
      }
    } else {
      setPose(a, inWater ? 'sit' : 'walk');
    }
  }

  const gY = gy(p.x, p.z);
  const wantY = inWater ? waterY + Math.sin(a.t * 2.4) * 0.025 : gY;
  p.y = damp(p.y, wantY, 6, dt);
  a.obj.rotation.y = a.heading;
  if (near) a.obj.userData.animate(dt, inWater ? 0 : spd);
}

function updateSeaLion(a, dt, near, d2) {
  a.timer -= dt;
  const dp = Math.sqrt(d2);
  if (a.state === 'sleep' && dp < 9 && rnd() < 0.5 * dt) { a.state = 'idle'; a.timer = 4; setPose(a, 'idle'); }
  if (a.timer <= 0) {
    const r = rnd();
    if (a.state === 'sleep') { a.state = 'idle'; a.timer = 3 + rnd() * 5; setPose(a, 'idle'); }
    else if (r < 0.45) { a.state = 'sleep'; a.timer = 10 + rnd() * 25; setPose(a, 'sleep'); }
    else if (r < 0.7 && a.zone) { zonePoint(a.zone, 'sealion', _pt); a.tx = _pt.x; a.tz = _pt.z; a.state = 'walk'; a.timer = 6; setPose(a, 'walk'); }
    else { a.state = 'idle'; a.timer = 3 + rnd() * 6; setPose(a, 'idle'); a.bark = true; }
  }
  let spd = 0;
  if (a.state === 'walk') { const dd = stepToward(a, a.tx, a.tz, 0.9, dt, 3); spd = 0.9; if (dd < 0.5) { a.state = 'idle'; a.timer = 2; setPose(a, 'idle'); } }
  if (a.state === 'idle' && a.bark && dp < 70) {
    a.bark = false;
    if (dp < 45 && (barkT -= 1) <= 0 && G.audio) { barkT = 2 + Math.floor(rnd() * 4); const f = 150 + rnd() * 60; G.audio.tone(f, 0.22, 'sawtooth', 0.07, 0.01); setTimeout(() => G.audio && G.audio.tone(f * 0.8, 0.2, 'sawtooth', 0.06, 0.01), 260); if (rnd() < 0.5) setTimeout(() => G.audio && G.audio.tone(f * 0.9, 0.2, 'sawtooth', 0.05, 0.01), 520); }
  }
  if (a.state === 'idle' && dp < 30) a.heading = turnToward(a.heading, Math.atan2(G.player.pos.x - a.pos.x, G.player.pos.z - a.pos.z), 0.8 * dt);
  groundFollow(a, dt, false);
  if (near) { const y = W.groundAt(a.pos.x, a.pos.z); a.pos.y = y; a.obj.userData.animate(dt, spd); }
  a.obj.rotation.y = a.heading;
}

function updateCritter(a, dt, near, d2, pp) {
  const d = a.def, dp = Math.sqrt(d2);
  a.timer -= dt; if (a.panic > 0) a.panic -= dt;
  let spd = 0;
  const scared = dp < d.wary && (a.kind !== 'coyote' || dp < d.wary) && !(G.mode === 'inside');
  if (scared && a.state !== 'flee') {
    a.state = 'flee'; a.panic = 3 + rnd() * 2;
    const ang = Math.atan2(a.pos.x - pp.x, a.pos.z - pp.z) + (rnd() - 0.5) * 1.1, dist = 18 + rnd() * 14;
    a.tx = a.pos.x + Math.sin(ang) * dist; a.tz = a.pos.z + Math.cos(ang) * dist;
    if (!landOk(a.kind, a.tx, a.tz)) { a.tx = a.pos.x - (pp.x - a.pos.x); a.tz = a.pos.z - (pp.z - a.pos.z); }
    setPose(a, 'run');
  }
  switch (a.state) {
    case 'flee': {
      spd = d.run; const dd = stepToward(a, a.tx, a.tz, spd, dt, 9);
      if (dd < 1 || a.panic <= 0) { a.state = 'idle'; a.timer = 2 + rnd() * 4; setPose(a, a.kind === 'coyote' ? 'sit' : 'idle'); }
      break;
    }
    case 'walk': {
      spd = d.speed; const dd = stepToward(a, a.tx, a.tz, spd, dt, 4);
      if (dd < 0.6 || a.timer <= 0) { a.state = 'idle'; a.timer = 1 + rnd() * (a.kind === 'squirrel' ? 2 : 6); setPose(a, 'idle'); }
      break;
    }
    case 'dash': {
      spd = d.run * 0.6; const dd = stepToward(a, a.tx, a.tz, spd, dt, 10);
      if (dd < 0.5 || a.timer <= 0) { a.state = 'idle'; a.timer = 0.5 + rnd() * 2; setPose(a, 'idle'); }
      break;
    }
    case 'eat': if (a.timer <= 0) { a.state = 'idle'; a.timer = 1 + rnd() * 3; setPose(a, 'idle'); } break;
    default: {
      if (a.timer <= 0) {
        const r = rnd();
        if (a.kind === 'coyote' && r < 0.15 && isDark()) { a.state = 'idle'; a.timer = 8; setPose(a, 'sit'); a.howl = true; }
        else if (r < 0.25) { a.state = 'eat'; a.timer = 2 + rnd() * 4; setPose(a, 'eat'); }
        else {
          if (a.zone) zonePoint(a.zone, a.kind, _pt); else { _pt.x = a.home.x + (rnd() - 0.5) * a.home.r * 2; _pt.z = a.home.z + (rnd() - 0.5) * a.home.r * 2; }
          a.tx = _pt.x; a.tz = _pt.z;
          if (Math.hypot(a.tx - a.pos.x, a.tz - a.pos.z) > 40) { const dxx = a.tx - a.pos.x, dzz = a.tz - a.pos.z, l = Math.hypot(dxx, dzz); a.tx = a.pos.x + dxx / l * 40; a.tz = a.pos.z + dzz / l * 40; }
          a.state = d.dash && r < 0.7 ? 'dash' : 'walk'; a.timer = 14; setPose(a, a.state === 'dash' ? 'run' : 'walk');
        }
      }
    }
  }
  if (a.howl && dp < 140 && G.audio) { a.howl = false; if ((howlT -= 1) <= 0) { howlT = 3; G.audio.tone(330, 1.4, 'sine', 0.05, 0.3); setTimeout(() => G.audio && G.audio.tone(520, 1.6, 'sine', 0.05, 0.3), 700); setTimeout(() => G.audio && G.audio.tone(400, 1.4, 'sine', 0.04, 0.2), 1500); } }
  groundFollow(a, dt, near);
  a.obj.rotation.y = a.heading;
  if (near) a.obj.userData.animate(dt, spd);
}

function updateBuffalo(a, dt, near, d2) {
  a.timer -= dt;
  const h = a.home; let spd = 0;
  if (a.state === 'walk') {
    spd = a.def.speed; const dd = stepToward(a, a.tx, a.tz, spd, dt, 1.4);
    if (dd < 1.2 || a.timer <= 0) { a.state = 'idle'; a.timer = 3 + rnd() * 6; setPose(a, 'idle'); }
  } else if (a.timer <= 0) {
    const r = rnd();
    if (r < 0.5) { a.state = 'eat'; a.timer = 8 + rnd() * 14; setPose(a, 'eat'); }
    else if (r < 0.8 && h.w) { a.tx = h.cx + (rnd() - 0.5) * (h.w - 12); a.tz = h.cz + (rnd() - 0.5) * (h.d - 12); a.state = 'walk'; a.timer = 25; setPose(a, 'walk'); }
    else { a.state = 'idle'; a.timer = 4 + rnd() * 8; setPose(a, 'idle'); }
  }
  if (h.w) { // keep inside the paddock
    const hx = h.w * 0.5 - 3, hz = h.d * 0.5 - 3;
    a.pos.x = clamp(a.pos.x, h.cx - hx, h.cx + hx); a.pos.z = clamp(a.pos.z, h.cz - hz, h.cz + hz);
  }
  a.pos.y = damp(a.pos.y, gy(a.pos.x, a.pos.z), 10, dt);
  a.obj.rotation.y = a.heading;
  if (near) a.obj.userData.animate(dt, spd);
}

function updateCat(a, dt, near, d2, pp) {
  a.timer -= dt; const dp = Math.sqrt(d2);
  if (a.petT > 0) { a.petT -= dt; a.obj.rotation.y = a.heading; if (near) a.obj.userData.animate(dt, 0); if (a.petT <= 0) { a.state = 'sit'; a.timer = 6; } return; }
  let spd = 0;
  if (a.state === 'walk') { const dd = stepToward(a, a.tx, a.tz, 0.9, dt, 5); spd = 0.9; if (dd < 0.4 || a.timer <= 0) { a.state = 'sit'; a.timer = 5 + rnd() * 12; setPose(a, 'sit'); } }
  else if (a.state === 'flee') { const dd = stepToward(a, a.tx, a.tz, 5.5, dt, 10); spd = 5.5; if (dd < 1 || a.timer <= 0) { a.state = 'sit'; a.timer = 5; setPose(a, 'sit'); } }
  else {
    if (dp < 1.2 && G.player.speed > 5) { a.state = 'flee'; a.timer = 2; const ang = Math.atan2(a.pos.x - pp.x, a.pos.z - pp.z); a.tx = a.pos.x + Math.sin(ang) * 8; a.tz = a.pos.z + Math.cos(ang) * 8; setPose(a, 'run'); }
    else if (a.timer <= 0) {
      const r = rnd();
      if (r < 0.35) { a.state = 'sleep'; a.timer = 12 + rnd() * 25; setPose(a, 'sleep'); }
      else if (r < 0.65) { a.tx = a.pos.x + (rnd() - 0.5) * 10; a.tz = a.pos.z + (rnd() - 0.5) * 10; if (landOk('cat', a.tx, a.tz)) { a.state = 'walk'; a.timer = 8; setPose(a, 'walk'); } }
      else { a.state = 'sit'; a.timer = 5 + rnd() * 10; setPose(a, 'sit'); }
    }
    if (a.state === 'sit' && dp < 6) a.heading = turnToward(a.heading, Math.atan2(pp.x - a.pos.x, pp.z - a.pos.z), 1.2 * dt);
  }
  groundFollow(a, dt, near);
  a.obj.rotation.y = a.heading;
  if (near) a.obj.userData.animate(dt, spd);
}

function updateDog(a, dt, near, d2, pp) {
  const o = a.owner;
  if (!o || !o.spawned || !o.obj || a.dead) { remove(a); return; }
  const op = o.pos, h = o.heading;
  const tx = op.x - Math.sin(h) * 1.5 + Math.cos(h) * 0.7, tz = op.z - Math.cos(h) * 1.5 - Math.sin(h) * 0.7;
  let spd = 0;
  if (a.petT > 0) { a.petT -= dt; if (near) a.obj.userData.animate(dt, 0); a.obj.rotation.y = a.heading; return; }
  const dd = Math.hypot(tx - a.pos.x, tz - a.pos.z);
  const ow = o.speedNow || 0;
  if (dd > 0.7 || ow > 0.5) {
    spd = clamp(dd * 1.6 + ow * 0.6, 0.4, 6);
    stepToward(a, tx, tz, spd, dt, 8);
    if (a.pose !== (spd > 3.2 ? 'run' : 'walk')) setPose(a, spd > 3.2 ? 'run' : 'walk');
    a.timer = 2 + rnd() * 3;
  } else {
    a.timer -= dt;
    if (a.timer <= 0) { const r = rnd(); setPose(a, r < 0.4 ? 'eat' : r < 0.8 ? 'sit' : 'idle'); a.timer = 2 + rnd() * 4; }
    a.heading = turnToward(a.heading, Math.atan2(op.x - a.pos.x, op.z - a.pos.z), 2 * dt);
  }
  if (dd > 25) { a.pos.x = tx; a.pos.z = tz; }
  groundFollow(a, dt, near);
  a.obj.rotation.y = a.heading;
  if (near) a.obj.userData.animate(dt, spd);
}

// ------------------------------------------------------------------------------------------------ pets
export function attachPet(npc, def) {
  if (!ready || !npc || !def || pets.has(npc.id) || list.length >= MAX_ANIMALS) return null;
  const breed = def.breed || 'golden';
  const x = npc.pos.x - Math.sin(npc.heading) * 1.5, z = npc.pos.z - Math.cos(npc.heading) * 1.5;
  const a = newAnimal('dog', x, z, { owner: npc, name: def.name, model: { breed, coat: DOG_COATS[breed] } });
  a.heading = npc.heading; a.name = def.name || 'Dog'; a.breed = breed;
  pets.set(npc.id, a);
  addPetInteract(a, `${a.name} (${breed})`);
  return a;
}
export function detachPet(npc) { const a = pets.get(npc && npc.id); if (a) remove(a); }

// ------------------------------------------------------------------------------------------------ horses
/** spawnHorse(x,z,{coat,rentable,heading}) -> vehicle-like record {kind:'horse'} (boardable with player.board, kind horse). */
export function spawnHorse(x, z, o = {}) {
  const obj = G.models.makeAnimal('horse', { coat: o.coat || pick(['bay', 'chestnut', 'grey', 'black', 'palomino']) });
  obj.traverse(m => { m.castShadow = true; });
  const heading = o.heading != null ? o.heading : (G.player ? G.player.heading : 0);
  obj.position.set(x, gy(x, z), z); obj.rotation.set(0, heading, 0); obj.rotation.order = 'YXZ';
  G.worldGroup.add(obj);
  const h = {
    id: 'horse' + (++seq), kind: 'horse', obj, pos: obj.position, heading, speed: 0, driver: null, hasPlayer: false, noControl: false, rentable: !!o.rentable,
    def: { maxSpeed: 13, accel: 7, brake: 12, turn: 2.2, reverse: 2, len: 2.4, radius: 0.9, boost: 19, wheelR: 1, lift: 0 },
    noExitMsg: '', home: { x, z, r: 6 }, state: 'idle', timer: 2, t: rnd() * 10, idleT: 0, name: o.name || pick(['Biscuit', 'Thunder', 'Juniper', 'Marigold', 'Clover', 'Nimbus', 'Ranger']), dead: false, flying: false, wild: false,
    canExit() { return Math.abs(h.speed) < 5; },
    onBoard() { h.state = 'ridden'; h.idleT = 0; if (h.obj.userData.setPose) h.obj.userData.setPose('idle'); }, // idle lets the gait follow speed; a grazing horse would otherwise stay head-down
    onExit() { h.state = 'idle'; h.timer = 3; },
  };
  h.interact = G.interact.add({
    id: 'horse:' + h.id, pos: h.pos, r: 3.2, label: `${h.name} (horse)`, talkLabel: 'Mount', actLabel: 'Mount',
    talk: () => mountHorse(h), act: () => mountHorse(h), active: () => !h.dead && !h.hasPlayer && !G.player.vehicle && G.mode !== 'inside',
  });
  list.push(h); horses.push(h);
  if (obj.userData.setPose) obj.userData.setPose('idle');
  return h;
}
function mountHorse(h) {
  if (G.player.vehicle || h.dead) return;
  G.player.board(h, { driver: true, kind: 'horse' });
  toast(`You mount ${h.name}. Use WASD / D-pad, hold run to gallop. , to dismount.`);
}
export function releaseHorse(h) {
  if (!h || h.dead) return;
  if (h.hasPlayer && G.player.vehicle === h) G.player.dismount(true);
  h.dead = true;
  if (h.interact) { G.interact.remove(h.interact); h.interact = null; }
  if (h.obj.parent) h.obj.parent.remove(h.obj);
  const k = list.indexOf(h); if (k >= 0) { list[k] = list[list.length - 1]; list.pop(); }
  const i = horses.indexOf(h); if (i >= 0) horses.splice(i, 1);
}

function updateHorse(h, dt, d2) {
  if (h.hasPlayer) { h.idleT = 0; return; }
  h.timer -= dt; h.idleT += dt;
  const near = d2 < 90 * 90;
  const o = h.obj;
  let spd = 0;
  if (h.state === 'walk') { const dx = h.tx - o.position.x, dz = h.tz - o.position.z, d = Math.hypot(dx, dz); h.heading = turnToward(h.heading, Math.atan2(dx, dz), 2 * dt); spd = 1.1; o.position.x += Math.sin(h.heading) * spd * dt; o.position.z += Math.cos(h.heading) * spd * dt; if (d < 0.8 || h.timer <= 0) { h.state = 'idle'; h.timer = 3 + rnd() * 6; } }
  else if (h.timer <= 0) {
    const r = rnd();
    if (r < 0.4) { h.state = 'eat'; h.timer = 4 + rnd() * 6; o.userData.setPose('eat'); }
    else if (r < 0.65) { h.tx = h.home.x + (rnd() - 0.5) * 10; h.tz = h.home.z + (rnd() - 0.5) * 10; if (landOk('cat', h.tx, h.tz)) { h.state = 'walk'; h.timer = 10; o.userData.setPose('walk'); } }
    else { h.state = 'idle'; h.timer = 3 + rnd() * 5; o.userData.setPose('idle'); }
  }
  if (h.state === 'idle') o.userData.setPose('idle');
  const c = W.collide(o.position.x, o.position.z, 0.8); o.position.x = c.x; o.position.z = c.z;
  o.position.y = damp(o.position.y, gy(o.position.x, o.position.z), 12, dt);
  o.rotation.y = h.heading; o.rotation.x = damp(o.rotation.x, 0, 6, dt);
  h.speed = 0;
  if (near) o.userData.animate(dt, spd);
  // rentals wander off into the sunset when abandoned
  if (h.rentable && (h.idleT > 360 && d2 > 120 * 120 || d2 > 600 * 600)) releaseHorse(h);
}

// ------------------------------------------------------------------------------------------------ reactions
export function reactTo(x, z, radius, event) {
  for (let i = 0; i < list.length; i++) {
    const a = list[i]; if (a.dead || a.kind === 'horse') continue;
    const dx = a.pos.x - x, dz = a.pos.z - z, d = Math.hypot(dx, dz);
    if (d > radius) continue;
    switch (a.def.beh) {
      case 'bird': scatterBird(a, x, z); break;
      case 'goose': if (!a.flying) gooseFlapLoop(a); break;
      case 'critter': if (a.state !== 'flee') { a.state = 'flee'; a.panic = 3; const l = d || 1; a.tx = a.pos.x + dx / l * 25; a.tz = a.pos.z + dz / l * 25; setPose(a, 'run'); } break;
      case 'sealion': a.bark = true; if (a.state === 'sleep') { a.state = 'idle'; a.timer = 3; setPose(a, 'idle'); } break;
      case 'cat': if (event === 'crash' || event === 'honk') { a.state = 'flee'; a.timer = 2; a.tx = a.pos.x + dx / (d || 1) * 8; a.tz = a.pos.z + dz / (d || 1) * 8; setPose(a, 'run'); } else a.heading = Math.atan2(-dx, -dz); break;
      case 'dog': a.heading = Math.atan2(-dx, -dz); break;
      case 'buffalo': a.heading = turnToward(a.heading, Math.atan2(-dx, -dz), 0.5); break;
      default: break;
    }
  }
}

// ------------------------------------------------------------------------------------------------ main update
export function update(dt) {
  if (!ready || !G.player || !G.world) return;
  frameNo++;
  if (G.mode === 'inside') return;
  mgmtT -= dt; if (mgmtT <= 0) { mgmtT = 0.6; manage(); }
  const pp = G.player.pos;
  for (let i = list.length - 1; i >= 0; i--) {
    const a = list[i]; if (!a || a.dead) continue;
    const dx = a.pos.x - pp.x, dz = a.pos.z - pp.z, d2 = dx * dx + dz * dz;
    a.t += dt;
    if (a.kind === 'horse') { updateHorse(a, dt, d2); continue; }
    const near = d2 < 85 * 85 && (d2 < 28 * 28 || inView(a.pos.x, a.pos.z));
    if (d2 > 260 * 260 && !a.owner) continue;
    switch (a.def.beh) {
      case 'bird': updateBird(a, dt, near, d2, pp); break;
      case 'goose': updateGoose(a, dt, near, d2, pp); break;
      case 'sealion': updateSeaLion(a, dt, near, d2); break;
      case 'critter': updateCritter(a, dt, near, d2, pp); break;
      case 'buffalo': updateBuffalo(a, dt, near, d2); break;
      case 'cat': updateCat(a, dt, near, d2, pp); break;
      case 'dog': updateDog(a, dt, near, d2, pp); break;
      default: break;
    }
  }
}

export function debugState() { return { animals: list.length, zonesOn: zones.filter(z => z.on).length, zones: zones.length, horses: horses.length, pets: pets.size }; }
