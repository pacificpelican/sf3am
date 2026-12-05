// SF3AM pedestrians + named NPCs: persistent identities, sidewalk walking, crosswalk signals, dialogue, profiles, texts.
// Public API (G.mods.npcs): list, named, count, byId, byName, byHex, nearest, spawnAt, remove, walkTo, talk, greet, reactTo,
// getTexts, nextTexts, anyNear, bump, profileOf, say-bubbles (bubble).
import * as THREE from 'three';
import { G, bus, clamp, damp, hashStr, clockStr, money } from './core.js';
import { say } from './ui.js';
import { ai } from './ai.js';
import { h3, stream, Grid, turnToward, wrapAng, d2p, inView, TAU } from './entities/common.js';

export const list = [];           // spawned NPCs (records with a mesh)
export const named = [];          // all named NPC records (mesh may be absent when far away)
const byIdMap = new Map();        // id -> record (named + cached ambient)
const hexMap = new Map();         // HEX -> record
let D = {}, DLG = {};             // data/npcs.json, data/dialogue.json
let W = null;                     // world
let ready = false;

const SKINS = [0xf2cfae, 0xe8b996, 0xd9a47c, 0xc08457, 0x9a6642, 0x75482d, 0x553420, 0xf6dcc2];
const HAIRS = [0x1b1411, 0x2e1d14, 0x4a2f1d, 0x7a4a26, 0xa9743a, 0xd4ae6a, 0x8d3b24, 0x2a2a33, 0xbdbdc4, 0x3b2a52];
const TOPS = [0x6b3fa0, 0xff8a2a, 0x2f7f86, 0xb9a3e3, 0x3e5c9a, 0xe9d8a6, 0x7d9b3a, 0xe2762b, 0x4b3a6b, 0x8fb3d9, 0xf0b44c, 0x2c2c3a];
const BOTTOMS = [0x2c2c3a, 0x3b4a6b, 0x4a3d33, 0x55506b, 0x6d7a8c, 0x241e2e, 0x7a6a56, 0x35523f];
const PORTRAITS_F = ['👩', '👩‍🦰', '👩‍🦱', '👱‍♀️', '👩‍🎤', '🧕', '👩‍💼'];
const PORTRAITS_M = ['👨', '👨‍🦰', '🧔', '👨‍🦱', '👨‍🎤', '👱‍♂️', '👨‍💼'];
const OUTFIT_PORTRAIT = { cop: ['👮‍♀️', '👮'], chef: ['👩‍🍳', '👨‍🍳'], tourist: ['🧑‍🦱', '🧔'], dj: ['🎧', '🎧'], uniform: ['🧑‍✈️', '🧑‍✈️'], mascot: ['🐺', '🐺'] };

const SPAWN_R = 170, DESPAWN_R = 225;
const _out = [];
const _bd = { x: 0, z: 0 };
const grid = new Grid(6);
const _tmpV = new THREE.Vector3();
let looks = [];
let swp = [], swGrid = null;           // sidewalk points + spatial index
let campusIdx = [], campusDoors = [];  // University of the City walk points + building doors (students)
const STUDENT_TITLES = ['Econ Student', 'Music Major', 'Business Student', 'Grad Student', 'Comp Lit Major'];
const neighCache = new Map();
const cwLinks = new Map();             // point index -> [{to, cw, ax,az,bx,bz}]
let streetNames = [];
let barDoors = [];
let clubB = null;
let scale = 1, perfT = 0, perfAcc = 0, perfN = 0, spawnT = 0, mgmtT = 0, queueT = 0;
let ambientSeq = 0, started = false;
const bubbles = [];
const dbg = { tries: 0, noSwp: 0, ring: 0, view: 0, dens: 0, dup: 0, calls: 0 };

const rnd = Math.random;
const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
const fill = (s, n) => String(s).replace(/\{(\w+)\}/g, (m, k) => (n && n.fmt && n.fmt[k] != null ? n.fmt[k] : m));

// ------------------------------------------------------------------------------------------------ init
export async function init(g) {
  W = g.world;
  D = (g.data.npcs && g.data.npcs.named) ? g.data.npcs : await fetchJSON('data/npcs.json');
  DLG = (g.data.dialogue && g.data.dialogue.topics) ? g.data.dialogue : await fetchJSON('data/dialogue.json');
  if (!D.named) D.named = [];
  buildStreets();
  buildSidewalkIndex();
  buildLooks();
  barDoors = W.buildings.filter(b => b.enterable && (b.interior === 'bar' || b.interior === 'club')).map(b => b.door);
  clubB = W.byKey && W.byKey.foundation_club;
  for (const nd of D.named) createNamed(nd);
  for (const n of named) if (n.pet) n.petDef = n.pet;
  makeBubbles();
  bus.on('interior:exit', () => { for (const n of list.slice()) if (n.interior) releaseInterior(n); });
  bus.on('player:honk', () => { const p = G.player.pos; reactTo(p.x, p.z, 22, 'honk'); });
  bus.on('crash', (v) => { if (v && v.obj) reactTo(v.obj.position.x, v.obj.position.z, 28, 'crash'); });
  bus.on('state:loaded', () => { for (const n of list) if (n.met) n.met = false; });
  ready = true;
}

async function fetchJSON(p) { try { const r = await fetch(p); return r.ok ? await r.json() : {}; } catch { return {}; } }

function buildStreets() {
  const s = new Set();
  for (const e of W.roads.edges) if (e.type !== 'alley' && e.name && !e.special) s.add(e.name);
  streetNames = [...s];
  if (!streetNames.length) streetNames = D.streets || ['Fillmore St'];
}

function buildSidewalkIndex() {
  swp = W.sidewalkPoints || [];
  swGrid = new Grid(24);
  for (let i = 0; i < swp.length; i++) swGrid.add(i, swp[i].x, swp[i].z);
  campusIdx = []; for (let i = 0; i < swp.length; i++) if (swp[i].campus) campusIdx.push(i);
  campusDoors = (W.buildings || []).filter(b => b.campus && b.door);
  for (let c = 0; c < (W.crosswalks || []).length; c++) {
    const cw = W.crosswalks[c];
    const ia = nearestSwp(cw.a.x, cw.a.z, 9), ib = nearestSwp(cw.b.x, cw.b.z, 9);
    if (ia < 0 || ib < 0 || ia === ib) continue;
    addCw(ia, ib, cw); addCw(ib, ia, cw);
  }
}
function addCw(from, to, cw) {
  let a = cwLinks.get(from); if (!a) { a = []; cwLinks.set(from, a); }
  const flip = to === from;
  const fromA = Math.hypot(swp[from].x - cw.a.x, swp[from].z - cw.a.z) < Math.hypot(swp[from].x - cw.b.x, swp[from].z - cw.b.z);
  a.push({ to, cw, s: fromA ? cw.a : cw.b, e: fromA ? cw.b : cw.a, flip });
}

function nearestSwp(x, z, maxR = 60) {
  let best = -1, bd = maxR * maxR;
  swGrid.query(x, z, maxR, _out);
  for (let k = 0; k < _out.length; k++) { const i = _out[k], dx = swp[i].x - x, dz = swp[i].z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  return best;
}

const _nb = [];
function neighbors(i) {
  let a = neighCache.get(i); if (a) return a;
  const p = swp[i], park = p.kind === 'park' || p.kind === 'plaza', R = park ? 40 : 19.5, res = [];
  swGrid.query(p.x, p.z, R, _nb);
  for (let k = 0; k < _nb.length; k++) {
    const j = _nb[k]; if (j === i) continue;
    const q = swp[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    if (d > R || d < 3) continue;
    if (!park && (q.kind === 'park' || q.kind === 'plaza')) continue;
    const mx = p.x + dx * 0.5, mz = p.z + dz * 0.5, s = W.surfaceAt(mx, mz);
    if (s === 'road' || s === 'building' || s === 'water') continue;
    res.push(j);
  }
  a = Int32Array.from(res);
  neighCache.set(i, a);
  return a;
}

// ------------------------------------------------------------------------------------------------ looks / identities
const DENSITY = { 'Japantown': 1.3, "Fisherman's Wharf": 1.4, 'Market Street': 1.2, 'Hayes Valley': 1.1, 'Fillmore': 1.0, 'The Presidio': 0.45, 'Golden Gate Park': 0.7, 'Inner Richmond': 0.6, 'Twin Peaks': 0.3, 'Marina': 1.0 };

function buildLooks() {
  const jobs = D.jobs || [];
  const outfits = {};
  for (const j of jobs) (outfits[j.outfit] ||= []).push(j);
  const names = Object.keys(outfits);
  const wsum = names.map(o => outfits[o].reduce((s, j) => s + (j.w || 1), 0));
  for (let i = 0; i < 40; i++) {
    const s = stream('look' + i), female = i % 2 === 0;
    let r = s() * wsum.reduce((a, b) => a + b, 0), oi = 0;
    for (; oi < names.length - 1; oi++) { r -= wsum[oi]; if (r <= 0) break; }
    const outfit = names[oi] || 'casual';
    const hairStyle = female ? s.pick(['bob', 'long', 'long', 'bun', 'curly', 'ponytail', 'short']) : s.pick(['short', 'short', 'short', 'curly', 'bald', 'ponytail']);
    const look = { female, outfit, skin: s.pick(SKINS), hair: s.pick(HAIRS), hairStyle, top: s.pick(TOPS), bottom: s.pick(BOTTOMS), seed: 100 + i, outfitKey: outfit };
    if (['cop', 'chef', 'uniform', 'dj', 'tourist'].includes(outfit)) { delete look.top; delete look.bottom; }
    if (outfit === 'casual' && s.chance(0.18)) look.hat = s.pick(['beanie', 'cap']);
    if (s.chance(0.14)) look.accessories = [s.pick(['glasses', 'bag', 'scarf', 'headphones'])];
    looks.push(look);
  }
  D._outfitJobs = outfits;
}

function makeHex(id) {
  let h = hashStr(id) & 0xffff;
  for (let k = 0; k < 64; k++) {
    const hx = (h & 0xffff).toString(16).toUpperCase().padStart(4, '0');
    if (!hexMap.has(hx)) return hx;
    h += 0x9e37;
  }
  return Math.floor(rnd() * 65535).toString(16).toUpperCase().padStart(4, '0');
}

function streetNear(x, z) {
  let best = null, bd = 1e12;
  for (const n of W.roads.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best ? (best.streets.find(s => s && s !== 'alley') || streetNames[0]) : streetNames[0];
}

function makeProfile(n, s) {
  const first = n.name.split(' ')[0], last = n.name.split(' ').slice(1).join(' ') || 'Doe';
  const nd = n.def || {};
  const job = n.job || {};
  const interests = nd.interests ? nd.interests.slice() : [];
  while (interests.length < 3) { const it = s.pick(D.interests || ['walking']); if (!interests.includes(it)) interests.push(it); }
  const street = n.addrStreet || s.pick(streetNames);
  const strip = (t) => t.normalize('NFD').replace(/[^a-zA-Z.]/g, '').toLowerCase();
  const prof = {
    fullName: n.name,
    age: nd.age || s.int(19, 74),
    occupation: n.title,
    employer: nd.employer || (job.employer ? s.pick(job.employer) : 'self-employed'),
    address: `${s.int(1, 29) * 100 + s.int(0, 99)} ${street}, ${n.district || 'San Francisco'}`,
    phone: `(415) 555-${String(s.int(100, 999)).padStart(4, '0').slice(-4)}`,
    email: `${strip(first)}.${strip(last)}@fogmail.sf`,
    mood: s.pick(D.moods || ['relaxed']),
    interests,
    secret: nd.secret || s.pick(D.secrets || ['has no secrets (suspicious)']),
    bankBalance: nd.bank || Math.round(150 + Math.pow(s(), 2.6) * 21000),
    relationship: s.pick(D.relationships || ['single']),
    vehicle: nd.vehicle || s.pick(D.vehicles || ['none']),
    hex: n.hex,
  };
  Object.defineProperty(prof, 'lastSeen', {
    enumerable: true, configurable: true,
    get() { const p = n.pos; return `${W.district(p.x, p.z) || 'San Francisco'} (${Math.round(p.x)}, ${Math.round(p.z)}) at ${clockStr(G.clock.hour)}`; },
  });
  return prof;
}

function portraitFor(n) {
  const k = n.look && n.look.outfit;
  if (OUTFIT_PORTRAIT[k]) return OUTFIT_PORTRAIT[k][n.female ? 0 : 1];
  const arr = n.female ? PORTRAITS_F : PORTRAITS_M;
  return arr[hashStr(n.id) % arr.length];
}

function newRecord(id, o) {
  const n = {
    id, name: o.name, named: !!o.named, title: o.title || 'Local', obj: null, pos: new THREE.Vector3(), heading: o.heading || 0,
    state: 'stand', hex: makeHex(id), profile: null, personality: o.personality, raceId: o.raceId || null, role: o.role || null,
    female: !!o.female, look: o.look, def: o.def || null, job: o.job || null, district: '',
    spawned: false, fixed: !!o.fixed, speed: 1.5, baseSpeed: 1.5, t: rnd() * 10, timer: 0, kind: o.kind || 'walker',
    met: false, convo: [], texts: null, partner: null, pet: o.pet || null, home: null, interior: null, interact: null,
    cur: -1, prev: -1, q: [], script: null, waitCw: null, drunk: false, lines: o.lines || null, post: null, gait: 0.9 + rnd() * 0.2,
    cool: 0, fmt: null, building: null,
  };
  byIdMap.set(id, n); hexMap.set(n.hex, n);
  return n;
}

function pickJob(look, s) {
  const arr = (D._outfitJobs && D._outfitJobs[look.outfitKey || look.outfit]) || D.jobs || [];
  if (!arr.length) return { title: 'Local', employer: ['self-employed'] };
  let tot = 0; for (const j of arr) tot += j.w || 1;
  let r = s() * tot;
  for (const j of arr) { r -= j.w || 1; if (r <= 0) return j; }
  return arr[0];
}

function makeAmbient(id) {
  const s = stream(id);
  const look = looks[hashStr(id) % looks.length];
  const female = look.female;
  const name = `${s.pick(female ? D.firstNamesF : D.firstNamesM)} ${s.pick(D.lastNames)}`;
  // campus students ("s…" ids, spawned around W.campus) get a backpack, a major and the university as employer
  const student = id[0] === 's';
  const job = student ? { title: s.pick(STUDENT_TITLES), employer: ['University of the City'] } : pickJob(look, s);
  const kindR = s();
  const kind = student ? (kindR < 0.25 ? 'loiterer' : 'walker') : kindR < 0.07 ? 'jogger' : kindR < 0.15 ? 'dogwalker' : kindR < 0.22 ? 'loiterer' : 'walker';
  let L = look;
  if (student) {
    const outfit = s.pick(['casual', 'hoodie', 'hipster', 'casual', 'coat']), extra = s.chance(0.3) ? [s.pick(['glasses', 'headphones', 'scarf'])] : [];
    L = { ...look, outfit, outfitKey: outfit, top: s.pick(TOPS), bottom: s.pick(BOTTOMS), hat: s.chance(0.15) ? 'beanie' : null, accessories: ['backpack', ...extra], accent: s.pick(TOPS), seed: look.seed };
  }
  if (kind === 'jogger') L = { ...look, outfit: 'casual', outfitKey: 'casual', top: s.pick(TOPS), bottom: s.pick(BOTTOMS), seed: look.seed };
  const n = newRecord(id, { name, title: job.title, female, look: L, job, kind, personality: { traits: [s.pick(D.traits), s.pick(D.traits)], style: s.pick(D.styles) } });
  n.title = kind === 'jogger' ? 'Jogger' : job.title;
  n.baseSpeed = kind === 'jogger' ? s.range(3.0, 3.8) : s.range(1.3, 2.1);
  n.speed = n.baseSpeed;
  if (kind === 'dogwalker') { const br = s.pick(['golden', 'poodle', 'dalmatian', 'pitbull']); n.pet = { kind: 'dog', breed: br, name: s.pick(['Rufus', 'Mochi', 'Pepper', 'Waffles', 'Ziggy', 'Olive', 'Bruno', 'Nacho', 'Maple', 'Juno', 'Bean', 'Otis']) }; n.baseSpeed = Math.min(n.baseSpeed, 1.6); n.speed = n.baseSpeed; }
  n.rs = s;
  n.profile = makeProfile(n, s);
  if (student) { n.student = true; n.profile.age = s.int(18, 27); }
  return n;
}

function createNamed(nd) {
  const female = !!nd.female;
  const look = {
    female, outfit: nd.outfit || 'casual', skin: SKINS[nd.skin] ?? nd.skin, hair: HAIRS[nd.hair] ?? nd.hair, hairStyle: nd.hairStyle, seed: hashStr(nd.id) & 0xffff,
    hat: nd.hat === undefined ? undefined : nd.hat, accessories: nd.accessories, top: nd.top, bottom: nd.bottom,
  };
  if (nd.jogger) look.outfit = 'casual';
  const n = newRecord(nd.id, { name: nd.name, named: true, title: nd.title, female, look, def: nd, raceId: nd.raceId, role: nd.role, pet: nd.pet, kind: 'named', personality: { traits: nd.traits || [], style: nd.style || '' }, lines: nd.lines });
  n.rs = stream(nd.id);
  n.job = { title: nd.title, employer: [nd.employer || 'self-employed'] };
  n.profile = makeProfile(n, n.rs);
  named.push(n);
  placePost(n, nd.post || {});
  n.baseSpeed = nd.jogger ? 3.3 : (nd.role === 'cop' ? 1.5 : (nd.pet ? 1.4 : 1.6)); n.speed = n.baseSpeed;
  if (nd.jogger) n.kind = 'jogger'; else if (nd.role === 'cop') n.kind = 'patrol'; else if (nd.pet) n.kind = 'dogwalker'; else if (nd.id === 'wes_calloway' || nd.id === 'ziggy_flores') n.kind = 'walker'; else n.kind = 'post';
  if (nd.roam === 'campus') { n.kind = 'walker'; n.student = true; n.baseSpeed = n.speed = 1.3; }
  if (nd.pet) n.pet = { ...nd.pet };
  if (nd.hold) n.pose = nd.hold;
  n.fixed = false;
  return n;
}

function placePost(n, p) {
  let x = 0, z = 0, h = 0, ok = false;
  const wb = W.buildings;
  const door = (b, o) => {
    const f = [Math.sin(b.rot), Math.cos(b.rot)], sd = [Math.cos(b.rot), -Math.sin(b.rot)];
    x = b.door.x + f[0] * (o.fwd ?? 2.8) + sd[0] * (o.side ?? 1.9); z = b.door.z + f[1] * (o.fwd ?? 2.8) + sd[1] * (o.side ?? 1.9); h = b.rot + Math.PI * 0.85; ok = true; n.building = b;
  };
  if (p.key && W.byKey[p.key]) door(W.byKey[p.key], p);
  else if (p.shopKind) {
    const list2 = wb.filter(b => b.enterable && b.shopKind === p.shopKind);
    const b = list2[(p.n || 0) % Math.max(1, list2.length)];
    if (b) door(b, p);
    else { const q = districtPoint('Western Addition', hashStr(n.id)); x = q.x; z = q.z; ok = true; }
  } else if (p.lm && W.landmarks[p.lm]) {
    const L = W.landmarks[p.lm];
    let bx = L.x, bz = L.z;
    if (bx == null && W.landmarks.streetcar_track && W.landmarks.streetcar_track.length) bx = W.landmarks.streetcar_track[Math.floor(W.landmarks.streetcar_track.length * 0.45)].x;
    if (bz == null) bz = 0;
    x = bx + (p.dx || 0); z = bz + (p.dz || 0); ok = true; if (!p.exact) snap();
    if (p.heading != null) h = p.heading;
  } else if (p.district) { const q = districtPoint(p.district, (p.seed || 0) * 7919 + hashStr(n.id)); x = q.x; z = q.z; ok = true; }
  else if (p.x != null) { x = p.x; z = p.z; ok = true; snap(); }
  if (!ok) { const q = swp[hashStr(n.id) % swp.length] || { x: 0, z: 0 }; x = q.x; z = q.z; }
  else if (!p.district && !p.key && !p.shopKind) { /* snapped above */ }
  const c = W.collide(x, z, 0.45); x = c.x; z = c.z;
  n.pos.set(x, W.groundAt(x, z) + ((n.def && n.def.lift) || 0), z); n.heading = h; n.post = { x, z, heading: h };
  n.home = { x, z }; n.district = W.district(x, z) || '';
  n.addrStreet = streetNear(x, z);
  n.profile && (n.profile.address = `${n.rs.int(1, 29) * 100 + n.rs.int(0, 99)} ${n.addrStreet}, ${n.district}`);
  function snap() { const i = nearestSwp(x, z, 90); if (i >= 0) { x = swp[i].x; z = swp[i].z; } }
}

function districtPoint(d, seed) {
  const N = swp.length; let i = Math.abs(seed | 0) % N;
  for (let k = 0; k < 1800; k++, i = (i + 13) % N) { if (W.district(swp[i].x, swp[i].z) === d) return swp[i]; }
  return swp[Math.abs(seed | 0) % N];
}

// ------------------------------------------------------------------------------------------------ mesh spawn / despawn
function spawnMesh(n, parent) {
  if (n.spawned) return n;
  const L = n.look;
  const opts = { ...L };
  if (n.rs) { opts.height = (n.named ? 0.97 : 0.9) + h3(hashStr(n.id), 3) * 0.17; opts.build = 0.92 + h3(hashStr(n.id), 4) * 0.2; }
  const obj = G.models.makePerson(opts);
  obj.position.copy(n.pos); n.pos = obj.position;
  obj.rotation.y = n.heading;
  (parent || G.worldGroup).add(obj);
  n.obj = obj; n.spawned = true; n.parent = parent || null;
  obj.userData.npc = n;
  obj.traverse(o => { o.castShadow = true; });
  // scene props (drums, seats, blankets) ride along with the person: def.props = [{kind, x, y, z, rot, s}], y relative to the ground
  if (n.def && n.def.props) for (const p of n.def.props) {
    const f = G.models.makeFurniture(p.kind); f.position.set(p.x || 0, (p.y || 0) - (n.def.lift || 0), p.z || 0); f.rotation.y = p.rot || 0; if (p.s) f.scale.setScalar(p.s);
    f.traverse(o => { o.castShadow = false; }); obj.add(f);
  }
  if (list.indexOf(n) < 0) list.push(n);
  n.interact = G.interact.add({
    id: 'npc:' + n.id, pos: n.pos, r: 2.7, label: n.name, talkLabel: n.raceId ? 'Talk / Race' : 'Talk',
    talk: () => talk(n), active: () => n.spawned && !n.hidden && n.state !== 'ride' && (G.mode !== 'inside' || !!n.interior),
  });
  if (n.pet && G.mods.animals && G.mods.animals.attachPet) G.mods.animals.attachPet(n, n.pet);
  applyPose(n);
  return n;
}

function despawnMesh(n) {
  if (!n.spawned) return;
  if (G.mods.animals && G.mods.animals.detachPet) G.mods.animals.detachPet(n);
  if (n.obj) { if (n.obj.parent) n.obj.parent.remove(n.obj); n.pos = n.pos.clone(); }
  if (n.interact) { G.interact.remove(n.interact); n.interact = null; }
  n.obj = null; n.spawned = false;
  const k = list.indexOf(n); if (k >= 0) { list[k] = list[list.length - 1]; list.pop(); }
}

export function remove(n) {
  if (!n) return;
  despawnMesh(n);
  if (!n.named) { byIdMap.delete(n.id); if (hexMap.get(n.hex) === n) hexMap.delete(n.hex); }
}

function applyPose(n) {
  if (!n.obj) return;
  const u = n.obj.userData, st = n.state;
  const pose = st === 'sit' ? 'sit' : st === 'talk' ? 'talk' : (st === 'walk' || st === 'flee') ? 'walk' : n.pose || 'stand';
  if (u.pose !== pose && u.setPose) u.setPose(pose);
}

// ------------------------------------------------------------------------------------------------ public queries
export const count = () => list.length;
export const byId = (id) => byIdMap.get(id) || null;
export function byName(name) { if (!name) return null; const q = String(name).toLowerCase(); for (const n of named) if (n.name.toLowerCase() === q) return n; for (const n of byIdMap.values()) if (n.name.toLowerCase() === q) return n; for (const n of named) if (n.name.toLowerCase().includes(q)) return n; return null; }
export const byHex = (code) => hexMap.get(String(code || '').trim().toUpperCase().replace(/^#|^0X/, '')) || null;
export function nearest(x, z, r = 6) {
  let best = null, bd = r * r;
  for (let i = 0; i < list.length; i++) { const n = list[i]; const dx = n.pos.x - x, dz = n.pos.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = n; } }
  return best;
}
export const profileOf = (n) => (n ? n.profile : null);

/** True if any spawned pedestrian stands within r of (x,z) (used by traffic to yield). */
export function anyNear(x, z, r) {
  grid.query(x, z, r, _out);
  for (let i = 0; i < _out.length; i++) { const n = _out[i]; if (n.state === 'ride') continue; const dx = n.pos.x - x, dz = n.pos.z - z; if (dx * dx + dz * dz < r * r) return true; }
  return false;
}
/** Push pedestrians out of the way of a moving body (vehicle) at (x,z) radius r; they flee if speed is high. */
export function bump(x, z, r, speed = 0) {
  grid.query(x, z, r + 1, _out);
  for (let i = 0; i < _out.length; i++) {
    const n = _out[i]; if (n.fixed && n.interior) continue;
    const dx = n.pos.x - x, dz = n.pos.z - z, d = Math.hypot(dx, dz);
    if (d < r + 0.6) {
      const k = (r + 0.6 - d) / (d || 1);
      n.pos.x += dx * k; n.pos.z += dz * k;
      if (speed > 3 && n.state !== 'flee') startFlee(n, x, z, 2.5, speed > 8 ? 'Whoa!' : null);
    }
  }
}

// ------------------------------------------------------------------------------------------------ spawn management
function targetCount() {
  const hr = G.clock.hour; let base = 92;
  if (hr >= 1 && hr < 5.5) base *= 0.28; else if (G.clock.isNight()) base *= 0.55; else if (hr < 7) base *= 0.6;
  if (G.weather && G.weather.rain > 0.5) base *= 0.75;
  return Math.round(base * scale);
}

function spawnAmbient(initial) {
  const pp = G.player.pos;
  const maxR = initial ? 150 : SPAWN_R - 10, minR = initial ? 16 : 55;
  for (let tries = 0; tries < 12; tries++) {
    const a = rnd() * TAU, r = minR + Math.sqrt(rnd()) * (maxR - minR);
    let x = pp.x + Math.cos(a) * r, z = pp.z + Math.sin(a) * r;
    dbg.tries++;
    let idx = nearestSwp(x, z, 28);
    if (idx < 0) { dbg.noSwp++; continue; }
    const p = swp[idx];
    const dd = Math.hypot(p.x - pp.x, p.z - pp.z);
    if (dd < minR - 8 || dd > maxR + 6) { dbg.ring++; continue; }
    if (!initial && dd < 110 && inView(p.x, p.z)) { dbg.view++; continue; }
    const dens = DENSITY[W.district(p.x, p.z)] ?? 0.9;
    if (rnd() > dens) { dbg.dens++; continue; }
    // identity by place (stable regulars)
    const variant = Math.floor(rnd() * 3);
    const id = `p${idx}_${variant}`;
    let n = byIdMap.get(id);
    if (n && n.spawned) { dbg.dup++; continue; }
    if (!n) n = makeAmbient(id);
    if (G.clock.isNight() && barDoors.length && rnd() < 0.25) n.drunk = true; else n.drunk = false;
    n.district = W.district(p.x, p.z) || '';
    n.pos.set(p.x + (rnd() - 0.5) * 2, 0, p.z + (rnd() - 0.5) * 2);
    n.pos.y = W.groundAt(n.pos.x, n.pos.z);
    n.heading = rnd() * TAU; n.cur = idx; n.prev = -1; n.q.length = 0; n.script = null; n.waitCw = null;
    n.state = n.kind === 'loiterer' ? 'stand' : 'walk'; n.timer = 3 + rnd() * 10;
    if (n.drunk) { n.speed = 1.0; }
    spawnMesh(n);
    if (n.state === 'walk') chooseNext(n);
    return true;
  }
  return false;
}

/** Named people with def.hours ([from, to] in game hours; def.fair = not in the rain) are only around during their shift. */
export function offDuty(n) {
  const d = n.def, h = d && d.hours; if (!h) return false;
  const t = G.clock.hour;
  if (!(h[0] <= h[1] ? t >= h[0] && t < h[1] : t >= h[0] || t < h[1])) return true;
  return !!d.fair && !!G.weather && G.weather.rain > 0.5;
}

function spawnNamedNear() {
  const pp = G.player.pos;
  for (const n of named) {
    if (n.spawned || n.hidden) continue;
    if (n.interior) continue;
    if (offDuty(n)) continue;
    const dx = n.pos.x - pp.x, dz = n.pos.z - pp.z;
    if (dx * dx + dz * dz < SPAWN_R * SPAWN_R) {
      n.state = (n.kind === 'post') ? 'stand' : 'walk';
      n.cur = nearestSwp(n.pos.x, n.pos.z, 40); n.prev = -1;
      if (n.cur < 0) n.state = 'stand';
      spawnMesh(n);
      if (n.state === 'walk') chooseNext(n);
      if (n.state === 'stand') { n.timer = 4 + rnd() * 6; if (n.post) n.heading = n.post.heading; n.obj.rotation.y = n.heading; }
      return;
    }
  }
}

function nearestCampus(x, z) {
  let best = -1, bd = 1e9;
  for (const i of campusIdx) { const d = Math.hypot(swp[i].x - x, swp[i].z - z); if (d < bd) { bd = d; best = i; } }
  return best;
}

/** Students around the University of the City: up to ~14 by day while the player is near campus. Instead of
 *  popping into view they walk out of a campus building door. */
function spawnStudents() {
  const C = W.campus; if (!C || !campusIdx.length) return;
  const pp = G.player.pos;
  if (Math.hypot(pp.x - C.x, pp.z - C.z) > 240) return;
  const hr = G.clock.hour, want = hr >= 7 && hr < 22 ? (G.weather && G.weather.rain > 0.5 ? 6 : 14) : 3;
  let have = 0; for (let i = 0; i < list.length; i++) if (list[i].student) have++;
  for (let made = 0, tries = 0; have < want && made < 2 && tries < 8; tries++) {
    const idx = campusIdx[Math.floor(rnd() * campusIdx.length)], p = swp[idx];
    const id = `s${idx}_${Math.floor(rnd() * 4)}`;
    let n = byIdMap.get(id); if (n && n.spawned) continue;
    let x = p.x, z = p.z;
    if (Math.hypot(x - pp.x, z - pp.z) < 6) continue;
    if (started && Math.hypot(x - pp.x, z - pp.z) < 110 && inView(x, z)) {
      const b = campusDoors[Math.floor(rnd() * campusDoors.length)]; if (!b) continue;
      x = b.door.x; z = b.door.z;
      if (Math.hypot(x - pp.x, z - pp.z) < 5) continue;
    }
    if (!n) n = makeAmbient(id);
    n.drunk = false; n.district = W.district(x, z) || '';
    n.pos.set(x, 0, z); n.pos.y = W.groundAt(x, z);
    n.heading = rnd() * TAU; n.cur = nearestCampus(x, z); n.prev = -1; n.q.length = 0; n.script = null; n.waitCw = null;
    n.state = n.kind === 'loiterer' ? 'stand' : 'walk'; n.timer = 3 + rnd() * 10;
    spawnMesh(n);
    if (n.state === 'walk') chooseNext(n);
    have++; made++;
  }
}

function manage(dt) {
  dbg.calls++;
  const pp = G.player.pos;
  let ambient = 0;
  for (let i = 0; i < list.length; i++) if (!list[i].named && !list[i].keep) ambient++;
  const target = targetCount();
  // despawn far / surplus
  for (let i = list.length - 1; i >= 0; i--) {
    const n = list[i]; if (n.keep || n.interior || n.fixed && !n.named) continue;
    const dx = n.pos.x - pp.x, dz = n.pos.z - pp.z, d2 = dx * dx + dz * dz;
    if (d2 > DESPAWN_R * DESPAWN_R) { despawnMesh(n); if (!n.named) ambient--; continue; }
    // end of shift: leave once nobody is looking
    if (n.named && n.def && n.def.hours && !n.lock && offDuty(n) && d2 > 35 * 35 && !inView(n.pos.x, n.pos.z)) { despawnMesh(n); continue; }
    if (!n.named && ambient > target + 6 && d2 > 90 * 90 && !inView(n.pos.x, n.pos.z)) { despawnMesh(n); ambient--; continue; }
    // go home at night
    if (!n.named && G.clock.hour > 1 && G.clock.hour < 5.5 && d2 > 50 * 50 && rnd() < 0.02 && !inView(n.pos.x, n.pos.z)) { despawnMesh(n); ambient--; }
  }
  const burst = started ? 2 : 8;
  let made = 0, guard = 0;
  while (ambient < target && made < burst && guard++ < burst * 4) { if (spawnAmbient(!started || ambient < target * 0.35)) { ambient++; made++; } }
  spawnStudents();
  started = true;
  spawnNamedNear();
}

function manageQueue() {
  // Foundation club queue (night)
  if (!clubB) return;
  const hr = G.clock.hour, open = hr >= 20 || hr < 4.2;
  const pp = G.player.pos, d2 = (clubB.door.x - pp.x) ** 2 + (clubB.door.z - pp.z) ** 2;
  const want = open && d2 < 200 * 200;
  for (let i = 0; i < 7; i++) {
    const id = 'queue_' + i; let n = byIdMap.get(id);
    if (want) {
      if (n && n.spawned) continue;
      if (!n) { n = makeAmbient(id); n.kind = 'queue'; n.title = 'Club-goer'; n.fixed = true; n.keep = true; }
      const b = clubB, f = [Math.sin(b.rot), Math.cos(b.rot)], sd = [Math.cos(b.rot), -Math.sin(b.rot)];
      n.pos.set(b.door.x + f[0] * 3.6 + sd[0] * (2.2 + i * 1.15), 0, b.door.z + f[1] * 3.6 + sd[1] * (2.2 + i * 1.15));
      n.pos.y = W.groundAt(n.pos.x, n.pos.z); n.heading = b.rot + Math.PI * 0.5 + (i % 2) * 0.3; n.state = 'wait'; n.drunk = i % 3 === 0;
      n.district = 'Foundation Nightclub queue';
      spawnMesh(n); n.keep = true; n.obj.rotation.y = n.heading;
    } else if (n && n.spawned) { n.keep = false; n.fixed = false; remove(n); }
  }
}

// ------------------------------------------------------------------------------------------------ AI states
function chooseNext(n) {
  if (n.student && (n.cur < 0 || !swp[n.cur].campus)) n.cur = nearestCampus(n.pos.x, n.pos.z);
  if (n.cur < 0) { n.cur = nearestSwp(n.pos.x, n.pos.z, 80); if (n.cur < 0) { n.state = 'stand'; n.timer = 5; return; } }
  const nb = neighbors(n.cur), cw = cwLinks.get(n.cur);
  const here = swp[n.cur];
  let best = -1, bs = -1e9, viaCw = null;
  const dirx = Math.sin(n.heading), dirz = Math.cos(n.heading);
  const home = n.home && (n.kind === 'patrol' || n.kind === 'dogwalker' || n.kind === 'jogger' || n.named) ? n.home : null;
  for (let k = 0; k < nb.length; k++) {
    const j = nb[k], q = swp[j];
    const dx = q.x - here.x, dz = q.z - here.z, d = Math.hypot(dx, dz) || 1;
    if (n.student && (!q.campus || d > 10.5)) continue; // students stay on the quad, in short hops between props
    let s = rnd() * 0.8 + (dx * dirx + dz * dirz) / d * 0.9;
    if (j === n.prev) s -= 1.6;
    if (home) { const hd = Math.hypot(q.x - home.x, q.z - home.z), hc = Math.hypot(here.x - home.x, here.z - home.z); if (hc > 140) s += (hc - hd) / d * 2.2; }
    if (s > bs) { bs = s; best = j; viaCw = null; }
  }
  if (cw && !n.student) for (const l of cw) {
    let s = rnd() * 0.8 + 0.28;
    if (l.to === n.prev) s -= 1.2;
    if (home) { const hd = Math.hypot(swp[l.to].x - home.x, swp[l.to].z - home.z), hc = Math.hypot(here.x - home.x, here.z - home.z); if (hc > 140) s += (hc - hd) / 20 * 1.2; }
    if (s > bs) { bs = s; best = l.to; viaCw = l; }
  }
  if (best < 0) { n.state = 'stand'; n.timer = 2 + rnd() * 3; n.cur = -1; return; }
  n.q.length = 0;
  if (viaCw) { n.q.push({ x: viaCw.s.x, z: viaCw.s.z, cw: viaCw.cw }); n.q.push({ x: viaCw.e.x, z: viaCw.e.z, cw: null }); }
  n.q.push({ x: swp[best].x + (rnd() - 0.5) * 2.2, z: swp[best].z + (rnd() - 0.5) * 2.2, cw: null, idx: best });
  n.prev = n.cur; n.cur = best;
}

function canCross(cw) {
  if (!cw) return true;
  const node = W.roads.nodes[cw.node];
  if (node && node.signal) return W.signals.canWalk(cw.node, cw.axis);
  const tr = G.mods.traffic;
  if (tr && tr.movingNear) return !tr.movingNear(cw.x, cw.z, 15);
  return true;
}

export function walkTo(n, x, z, cb, o = {}) {
  if (!n) return;
  n.script = { x, z, cb, speed: o.speed || 0, r: o.r || 1.2 };
  n.state = 'walk'; n.timer = 0; n.q.length = 0; n.waitCw = null; n.chat = null;
  if (!n.spawned) { n.pos.set(x, W.groundAt(x, z), z); }
}

function startFlee(n, fx, fz, dur, shout) {
  if (n.fixed && n.state === 'talk') return;
  if (n.spawned && n.obj && n.obj.parent !== G.worldGroup && n.interior) return;
  n.prevState = n.state === 'flee' ? n.prevState : n.state;
  n.state = 'flee'; n.timer = dur; n.fx = fx; n.fz = fz; n.script = null; n.q.length = 0; n.waitCw = null; n.chat = null;
  if (shout) bubble(n, shout);
}

function updateNpc(n, dt, d2, frame) {
  const near = d2 < 95 * 95;
  const o = n.obj; if (!o) return;
  n.t += dt;
  if (n.cool > 0) n.cool -= dt;
  let spd = 0;
  const p = n.pos;
  switch (n.state) {
    case 'walk': {
      if (n.fixed) break;
      let tx, tz, sp = n.speed, r = 1.0;
      if (n.script) { tx = n.script.x; tz = n.script.z; if (n.script.speed) sp = n.script.speed; r = n.script.r; }
      else {
        if (!n.q.length) chooseNext(n);
        if (n.state !== 'walk') break;
        const t = n.q[0]; tx = t.x; tz = t.z;
      }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d < r) {
        if (n.script) { const cb = n.script.cb; n.script = null; n.state = 'stand'; n.timer = 4; if (cb) { try { cb(n); } catch (e) { console.error(e); } } break; }
        const t = n.q.shift();
        if (t && t.cw && !canCross(t.cw)) { n.waitCw = t.cw; n.state = 'wait'; n.timer = 0; }
        else if (!n.q.length && n.kind !== 'jogger' && (n.kind === 'loiterer' || rnd() < 0.05)) { n.state = 'stand'; n.timer = 3 + rnd() * 7; n.pose = 'stand'; applyPose(n); }
        break;
      }
      let tgt = Math.atan2(dx, dz);
      if (n.drunk) { tgt += Math.sin(n.t * 2.1) * 0.9; sp *= 0.7 + 0.3 * Math.sin(n.t * 0.9); }
      n.heading = turnToward(n.heading, tgt, (n.drunk ? 3 : 6) * dt);
      const step = sp * dt * (1 - Math.min(0.6, Math.abs(wrapAng(tgt - n.heading)) * 0.5));
      p.x += Math.sin(n.heading) * step; p.z += Math.cos(n.heading) * step;
      spd = sp;
      // separation from other pedestrians and the player
      grid.query(p.x, p.z, 1.3, _out);
      for (let i = 0; i < _out.length; i++) { const m = _out[i]; if (m === n) continue; const ox = p.x - m.pos.x, oz = p.z - m.pos.z, dd = ox * ox + oz * oz; if (dd < 1.1 && dd > 1e-4) { const k = (1 - Math.sqrt(dd) / 1.05) * 1.6 * dt / Math.sqrt(dd); p.x += ox * k; p.z += oz * k; } }
      break;
    }
    case 'wait': {
      n.timer += dt;
      if (n.kind === 'queue') { n.pose = 'stand'; break; }
      if (n.waitCw) { if (n.timer > 0.4) { n.timer = 0; if (canCross(n.waitCw)) { n.waitCw = null; n.state = 'walk'; } } }
      else if (n.timer > 3) { n.state = 'walk'; }
      break;
    }
    case 'stand': {
      if (n.fixed) break;
      n.timer -= dt;
      if (n.def && n.def.hold) { // scene people (drum circle, nappers…) keep their pose and spot; they only turn to the player while talking
        n.pose = n.def.hold; n.heading = turnToward(n.heading, n.post.heading, 1.0 * dt);
        break;
      }
      if (n.kind === 'post' || n.named && n.kind === 'post') {
        // named at post: idle gestures, wave at the player
        if (near && d2 < 64 && n.cool <= 0 && !n.waving) { n.waving = 2.4; n.pose = 'wave'; n.cool = 14; applyPose(n); }
        if (n.waving) { n.waving -= dt; if (n.waving <= 0) { n.waving = 0; n.pose = 'stand'; applyPose(n); } }
        else if (n.timer <= 0) { n.timer = 5 + rnd() * 10; n.pose = (rnd() < 0.3) ? 'talk' : 'stand'; applyPose(n); }
        if (d2 < 36) { const pp = G.player.pos; n.heading = turnToward(n.heading, Math.atan2(pp.x - p.x, pp.z - p.z), 2.2 * dt); }
        else if (n.post) n.heading = turnToward(n.heading, n.post.heading, 1.0 * dt);
      } else if (n.timer <= 0) {
        n.pose = 'stand';
        const r = rnd();
        if (n.kind === 'loiterer' && r < 0.4) { n.state = 'sit'; n.timer = 0; benchOrStay(n); }
        else { n.state = 'walk'; n.q.length = 0; if (n.cur < 0) n.cur = nearestSwp(p.x, p.z, 60); applyPose(n); }
      }
      break;
    }
    case 'sit': {
      n.timer -= dt; if (n.timer <= 0) { n.state = 'walk'; n.pose = 'stand'; p.y = W.groundAt(p.x, p.z); n.q.length = 0; applyPose(n); }
      break;
    }
    case 'talk': {
      if (n.lock) { const pp = G.player.pos; n.heading = turnToward(n.heading, Math.atan2(pp.x - p.x, pp.z - p.z), 4 * dt); break; }
      n.timer -= dt;
      if (n.chat) { const m = n.chat; n.heading = turnToward(n.heading, Math.atan2(m.pos.x - p.x, m.pos.z - p.z), 3 * dt); if (!m.spawned || m.state !== 'talk') n.timer = 0; }
      if (n.timer <= 0) { n.chat = null; n.state = n.prevState && n.prevState !== 'talk' ? n.prevState : 'walk'; if (n.kind === 'post') n.state = 'stand'; n.q.length = 0; applyPose(n); }
      break;
    }
    case 'gawk': {
      n.timer -= dt;
      if (n.look_x != null) n.heading = turnToward(n.heading, Math.atan2(n.look_x - p.x, n.look_z - p.z), 5 * dt);
      if (n.timer <= 0) { n.pose = 'stand'; n.state = n.prevState || 'walk'; if (n.state === 'gawk') n.state = 'walk'; }
      break;
    }
    case 'flee': {
      n.timer -= dt;
      const dx = p.x - n.fx, dz = p.z - n.fz, d = Math.hypot(dx, dz) || 1;
      const th = Math.atan2(dx, dz); n.heading = turnToward(n.heading, th, 8 * dt);
      p.x += Math.sin(n.heading) * 4.5 * dt; p.z += Math.cos(n.heading) * 4.5 * dt; spd = 4.5;
      if (n.timer <= 0 || d > 22) { n.state = (n.prevState && n.prevState !== 'flee' && n.prevState !== 'talk') ? n.prevState : 'walk'; n.q.length = 0; n.cur = nearestSwp(p.x, p.z, 60); n.cool = 3; applyPose(n); }
      break;
    }
    default: break;
  }
  // ground + collision
  if (n.state === 'walk' || n.state === 'flee' || n.state === 'gawk') {
    if (near || frame % 3 === 0) { const c = W.collide(p.x, p.z, 0.32); p.x = c.x; p.z = c.z; }
    // pedestrians can't walk through parked or moving cars either
    if (near && !n.interior) { const T = G.mods.traffic; if (T && T.resolveBodies) { _bd.x = p.x; _bd.z = p.z; if (T.resolveBodies(_bd, 0.32)) { p.x = _bd.x; p.z = _bd.z; } } }
    if (n.state === 'walk' && n.script) { /* direct walks may graze walls; collide handles it */ }
    p.y = damp(p.y, W.groundAt(p.x, p.z), 14, dt);
  }
  n.speedNow = spd;
  o.rotation.y = n.heading;
  applyPose(n);
  if (near && (d2 < 30 * 30 || inView(p.x, p.z))) { const u = o.userData; if (u.animate) u.animate(dt, spd); }
}

function benchOrStay(n) {
  // find a bench in a small park if close; otherwise just stand and watch
  const p = n.pos; let best = null, bd = 400;
  for (const pk of W.parks) {
    if (pk.kind !== 'small' || pk.plaza || pk.campus) continue;
    const dx = pk.x - p.x, dz = pk.z - p.z, d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = pk; }
  }
  if (best) {
    const k = Math.floor(rnd() * 4), cx = best.x, cz = best.z;
    const B = [[-4.2, 3.2, 0, -1], [4.2, -3.2, 0, 1], [3.2, 4.2, 1, 0], [-3.2, -4.2, -1, 0]][k];
    p.x = cx + B[0]; p.z = cz + B[1]; p.y = W.groundAt(p.x, p.z) + 0.34;
    n.heading = Math.atan2(B[2] * 1, B[3] * 1);
    n.heading = Math.atan2(-B[0] * (B[2] ? 1 : 0), -B[1] * (B[2] ? 0 : 1)); // face the park centre
    n.state = 'sit'; n.timer = 15 + rnd() * 30; n.pose = 'sit'; applyPose(n); return;
  }
  n.state = 'stand'; n.timer = 6; n.pose = 'stand';
}

function socialize(frame) {
  if (frame % 20 !== 3) return;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a.state !== 'walk' || a.fixed || a.script || a.drunk || a.kind === 'jogger' || a.cool > 0) continue;
    grid.query(a.pos.x, a.pos.z, 2.6, _out);
    for (let k = 0; k < _out.length; k++) {
      const b = _out[k]; if (b === a || b.state !== 'walk' || b.fixed || b.script || b.cool > 0 || b.kind === 'jogger') continue;
      if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) > 2.4 || rnd() > 0.12) continue;
      const t = 7 + rnd() * 12;
      for (const [x, y] of [[a, b], [b, a]]) { x.prevState = 'walk'; x.state = 'talk'; x.timer = t; x.chat = y; x.cool = 30; x.pose = 'talk'; applyPose(x); }
      if (rnd() < 0.35) bubble(a, pick(DLG.smalltalk || ['...']).split('.')[0].slice(0, 44));
      return;
    }
  }
}

// ------------------------------------------------------------------------------------------------ main update
let frameNo = 0;
export function update(dt) {
  if (!ready || !G.player || !G.world) return;
  frameNo++;
  // performance-based density
  perfAcc += dt; perfN++;
  if (perfAcc > 2) { const avg = perfAcc / perfN; perfAcc = perfN = 0; if (avg > 0.03) scale = Math.max(0.45, scale - 0.1); else if (avg < 0.019) scale = Math.min(1, scale + 0.05); }
  if (G.npcScale != null) scale = G.npcScale;
  const inside = G.mode === 'inside';
  const pp = G.player.pos;
  // animate fixed/interior NPCs always
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.interior) { const u = n.obj && n.obj.userData; if (u && u.animate) u.animate(dt, 0); if (n.lock) { const pr = G.player.pos; } }
  }
  if (inside) { updateBubbles(dt); return; }
  mgmtT -= dt; if (mgmtT <= 0) { mgmtT = started ? 0.2 : 0.02; manage(dt); }
  queueT -= dt; if (queueT <= 0) { queueT = 2; manageQueue(); }
  grid.clear();
  for (let i = 0; i < list.length; i++) { const n = list[i]; if (!n.interior) grid.add(n, n.pos.x, n.pos.z); }
  for (let i = 0; i < list.length; i++) {
    const n = list[i]; if (n.interior || !n.obj) continue;
    const dx = n.pos.x - pp.x, dz = n.pos.z - pp.z, d2 = dx * dx + dz * dz;
    updateNpc(n, dt, d2, frameNo + i);
    // the player and pedestrians are solid to each other: walkers give way (shared), people holding position (posts, queues,
    // conversations, benches) hold their ground and the player is moved out instead
    if (d2 < 0.52 && G.player.state === 'walk') {
      const d = Math.sqrt(d2) || 0.01, pen = 0.72 - d;
      const ux = d2 > 1e-6 ? dx / d : Math.sin(G.player.heading), uz = d2 > 1e-6 ? dz / d : Math.cos(G.player.heading);
      const hold = n.fixed || n.lock || n.state === 'stand' || n.state === 'sit' || n.state === 'talk' || n.state === 'wait' || n.state === 'gawk';
      if (hold) { pp.x -= ux * pen; pp.z -= uz * pen; if (G.player.obj) G.player.obj.position.x = pp.x, G.player.obj.position.z = pp.z; }
      else { n.pos.x += ux * pen * 0.6; n.pos.z += uz * pen * 0.6; pp.x -= ux * pen * 0.4; pp.z -= uz * pen * 0.4; }
    }
  }
  socialize(frameNo);
  updateBubbles(dt);
}

// ------------------------------------------------------------------------------------------------ bubbles (floating speech)
function makeBubbles() {
  for (let i = 0; i < 6; i++) {
    const c = document.createElement('canvas'); c.width = 384; c.height = 96;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false });
    const sp = new THREE.Sprite(mat); sp.scale.set(3.6, 0.9, 1); sp.visible = false; sp.renderOrder = 20; sp.frustumCulled = false;
    G.worldGroup.add(sp);
    bubbles.push({ sp, c, tex, npc: null, t: 0 });
  }
}
export function bubble(n, text, dur = 2.8) {
  if (!n || !n.spawned || !text || G.mode === 'inside') return;
  let b = bubbles.find(x => x.npc === n) || bubbles.find(x => !x.npc) || bubbles.reduce((a, c) => (a.t < c.t ? a : c));
  const ctx = b.c.getContext('2d'), w = b.c.width, h = b.c.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(30,22,46,0.86)'; ctx.strokeStyle = 'rgba(255,170,90,0.95)'; ctx.lineWidth = 3;
  const r = 16; ctx.beginPath(); ctx.moveTo(r + 4, 6); ctx.lineTo(w - r - 4, 6); ctx.quadraticCurveTo(w - 4, 6, w - 4, r + 6); ctx.lineTo(w - 4, h - r - 16); ctx.quadraticCurveTo(w - 4, h - 16, w - r - 4, h - 16); ctx.lineTo(w / 2 + 10, h - 16); ctx.lineTo(w / 2, h - 4); ctx.lineTo(w / 2 - 10, h - 16); ctx.lineTo(r + 4, h - 16); ctx.quadraticCurveTo(4, h - 16, 4, h - r - 16); ctx.lineTo(4, r + 6); ctx.quadraticCurveTo(4, 6, r + 4, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff4e0'; ctx.font = '600 24px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let t = String(text); if (t.length > 40) t = t.slice(0, 38) + '…';
  ctx.fillText(t, w / 2, (h - 16) / 2 + 6, w - 24);
  b.tex.needsUpdate = true; b.npc = n; b.t = dur; b.sp.visible = true;
}
function updateBubbles(dt) {
  for (const b of bubbles) {
    if (!b.npc) continue;
    b.t -= dt;
    if (b.t <= 0 || !b.npc.spawned || G.mode === 'inside') { b.npc = null; b.sp.visible = false; continue; }
    const p = b.npc.pos, h = b.npc.obj && b.npc.obj.userData.height || 1.7;
    b.sp.position.set(p.x, p.y + h + 0.75, p.z);
    b.sp.material.opacity = Math.min(1, b.t * 2);
  }
}

// ------------------------------------------------------------------------------------------------ reactions
export function reactTo(x, z, radius, event) {
  const lines = (DLG.reactions && DLG.reactions[event]) || [];
  let spoke = 0;
  for (let i = 0; i < list.length; i++) {
    const n = list[i]; if (n.interior || n.lock || !n.obj) continue;
    if (n.def && n.def.hold) continue;
    const dx = n.pos.x - x, dz = n.pos.z - z, d = Math.hypot(dx, dz);
    if (d > radius) continue;
    if (event === 'crash' || event === 'shout' && d < 6) { if (d < radius * 0.7 && n.state !== 'talk') startFlee(n, x, z, 2.5 + rnd() * 2, spoke < 2 && lines.length ? pick(lines) : null); if (lines.length) spoke++; continue; }
    if (n.state === 'sit') continue;
    if (n.state === 'gawk' || n.state === 'flee') continue;
    if (event === 'honk' && d > 14 && rnd() > 0.3) continue;
    if (n.kind === 'queue') { n.heading = Math.atan2(dx * -1, dz * -1); continue; }
    n.prevState = n.state === 'wait' ? 'walk' : n.state; n.state = 'gawk'; n.timer = 2 + rnd() * 3; n.look_x = x; n.look_z = z; n.waitCw = null;
    if (event === 'bubbles' || event === 'race') n.pose = 'wave'; else n.pose = 'stand';
    const u = n.obj.userData; if (u.setPose) u.setPose(n.pose === 'wave' ? 'wave' : 'stand');
    if (spoke < 3 && lines.length && rnd() < (event === 'tent' ? 0.7 : 0.45)) { bubble(n, pick(lines)); spoke++; }
  }
}

// ------------------------------------------------------------------------------------------------ interiors / external spawns
function releaseInterior(n) {
  n.interior = null; n.fixed = false; n.lock = false;
  if (n.obj) { if (n.obj.parent) n.obj.parent.remove(n.obj); n.obj = null; n.spawned = false; if (n.interact) { G.interact.remove(n.interact); n.interact = null; } const k = list.indexOf(n); if (k >= 0) list.splice(k, 1); }
  if (n.post) { n.pos = new THREE.Vector3(n.post.x, W.groundAt(n.post.x, n.post.z), n.post.z); n.heading = n.post.heading; }
  n.state = 'stand';
  if (n.temp) remove(n);
}

/**
 * spawnAt(x,z,{name|id (named NPC), job/title, female, outfit, hat, look, role, heading, state, fixed, parent, keep, ttl, wander})
 * With opts.parent (e.g. an interior group) the NPC is placed there and treated as fixed until interior:exit.
 */
export function spawnAt(x, z, o = {}) {
  let n = null;
  if (o.id && byIdMap.get(o.id)) n = byIdMap.get(o.id);
  else if (o.name) n = named.find(m => m.name === o.name) || null;
  const interiorMode = !!o.parent;
  const y = o.y != null ? o.y : (interiorMode && G.interior && G.interior.groundAt ? G.interior.groundAt(x, z) : W.groundAt(x, z));
  if (n) {
    if (n.spawned) despawnMesh(n);
    n.pos.set(x, y, z);
    n.heading = o.heading || 0;
    n.state = o.state || 'stand'; n.fixed = interiorMode || !!o.fixed; n.keep = interiorMode || !!o.keep; n.interior = interiorMode ? o.parent : null;
    spawnMesh(n, o.parent);
    n.obj.rotation.y = n.heading;
    return n;
  }
  const id = o.id || ('x' + (++ambientSeq) + '_' + Math.floor(rnd() * 1e5));
  const s = stream(id);
  const female = o.female != null ? !!o.female : s() < 0.5;
  const base = { ...(looks[hashStr(id) % looks.length] || {}) };
  const L = { ...base, female, ...(o.look || {}) };
  if (o.outfit) { L.outfit = o.outfit; L.outfitKey = o.outfit; }
  if (o.hat !== undefined) L.hat = o.hat;
  if (o.role === 'cop') { L.outfit = 'cop'; L.hat = 'copcap'; }
  // 'karen' is the busybody-neighbor role (either gender; generated women are named Karen)
  if (o.role === 'karen') L.outfit = 'coat';
  if (o.role === 'cop' || o.role === 'karen' || o.outfit) { delete L.top; delete L.bottom; if (o.look && o.look.top != null) L.top = o.look.top; }
  L.female = female;
  const job = o.job ? { title: o.job, employer: [o.employer || 'self-employed'] } : pickJob(L, s);
  const nm = o.name || (o.role === 'karen' && L.female ? `Karen ${s.pick(D.lastNames)}` : `${s.pick(L.female ? D.firstNamesF : D.firstNamesM)} ${s.pick(D.lastNames)}`);
  n = newRecord(id, { name: nm, title: o.title || o.job || (o.role === 'cop' ? 'SFPD patrol officer' : o.role === 'karen' ? 'Concerned neighbor' : job.title), female: L.female, look: L, job, role: o.role, raceId: o.raceId, kind: o.wander ? 'walker' : 'post', personality: { traits: [s.pick(D.traits)], style: s.pick(D.styles) }, lines: o.lines, fixed: interiorMode || !!o.fixed });
  n.rs = s; n.temp = true; n.profile = makeProfile(n, s);
  n.district = W.district(x, z) || '';
  n.pos.set(x, y, z); n.heading = o.heading || 0; n.state = o.state || 'stand';
  n.keep = o.keep !== false; n.interior = interiorMode ? o.parent : null;
  n.post = { x, z, heading: n.heading };
  if (o.wander) { n.state = 'walk'; n.cur = nearestSwp(x, z, 60); }
  spawnMesh(n, o.parent);
  n.obj.rotation.y = n.heading;
  if (o.ttl) setTimeout(() => remove(n), o.ttl * 1000);
  return n;
}

// ------------------------------------------------------------------------------------------------ dialogue
function partOfDay() { const h = G.clock.hour; return h >= 5 && h < 11 ? 'morning' : h < 17 ? 'day' : h < 21 ? 'evening' : 'night'; }
function fmtFor(n) {
  const p = n.profile || {};
  return { job: (n.title || 'local').toLowerCase(), employer: p.employer || 'work', district: n.district || (W.district(n.pos.x, n.pos.z) || 'the city'), place: (G.placeName || 'nearby'), time: clockStr(G.clock.hour), food: pick(['tacos', 'ramen', 'dumplings', 'sourdough', 'pho', 'burritos']), interest: (p.interests && p.interests[0]) || 'hiking', name: n.name };
}
const F = (txt, n) => String(txt).replace(/\{(\w+)\}/g, (m, k) => (fmtFor(n)[k] ?? m));

export function greeting(n) {
  const d = n.def;
  if (n.role && DLG.roles && DLG.roles[n.role]) return pick(DLG.roles[n.role].greeting);
  if (d && d.greeting) return n.met ? `${pick(DLG.returning || ['Hi again.'])} ${d.lines ? pick(d.lines) : ''}` : d.greeting;
  const traits = (n.personality && n.personality.traits) || [];
  const tpool = traits.map(t => DLG.greetByTrait && DLG.greetByTrait[t]).filter(Boolean);
  const base = n.met ? pick(DLG.returning || ['Hi again.']) : (tpool.length && rnd() < 0.7 ? pick(pick(tpool)) : (DLG.dayGreet ? pick(DLG.dayGreet[partOfDay()]) : 'Hi.'));
  return base;
}
export function greet(n) { return greeting(n); }

function topicReply(n, text) {
  const t = String(text).toLowerCase();
  const d = n.def;
  if (d && d.topics) for (const k in d.topics) if (t.includes(k)) return d.topics[k];
  if (n.raceId && /race|challenge|compet|beat/.test(t) && d) return d.topics && d.topics.race || null;
  const T = DLG.topics || {};
  let bestK = null, bl = 0;
  for (const k in T) for (const kw of T[k].keywords) { if (kw[0] === '{') continue; if (t.includes(kw) && kw.length > bl) { bl = kw.length; bestK = k; } }
  if (bestK) return F(pick(T[bestK].lines), n);
  if (/who are you|your name|what do you do|job|work/.test(t)) return `I'm ${n.name}, ${n.title.toLowerCase()}${n.profile.employer ? ' at ' + n.profile.employer : ''}.`;
  if (/hello|hi\b|hey|howdy/.test(t)) return greeting(n);
  if (/bye|later|goodbye/.test(t)) return pick(DLG.farewell || ['Bye!']);
  if (/thank/.test(t)) return pick(['Any time.', 'No problem!', 'Of course.']);
  return null;
}

function chatLine(n) {
  const r = rnd();
  if (n.lines && r < 0.55) return pick(n.lines);
  const jl = DLG.jobLines && DLG.jobLines[n.job && n.job.title];
  if (jl && r < 0.35) return pick(jl);
  if (r < 0.5 && n.profile.interests.length) return `I'm really into ${pick(n.profile.interests)} lately. Ever tried it?`;
  return F(pick(DLG.smalltalk || ['Nice day.']), n);
}

function persona(n) {
  const p = n.profile, tr = (n.personality.traits || []).join(', ');
  const wr = G.weather && G.weather.rain > 0.4 ? 'rainy' : 'foggy-clear';
  return `You are ${n.name}, a ${p.age}-year-old ${n.title.toLowerCase()} (${p.employer}) living in a stylised San Francisco in the video game SF3AM. Personality: ${tr || 'friendly'}; you speak ${n.personality.style || 'casually'}. ` +
    `Interests: ${p.interests.join(', ')}. Mood: ${p.mood}. It is ${clockStr(G.clock.hour)} in ${n.district || 'the city'}, ${wr}. ` +
    (n.def && n.def.bio ? n.def.bio + ' ' : '') +
    (n.raceId ? `You challenge players to a street race (${n.raceId}) and can offer it. ` : '') +
    (n.def && n.def.greeting ? `Your usual opener: "${n.def.greeting}". ` : '') +
    `Stay in character. Reply with 1-3 short sentences (under 45 words), no emojis, no markdown, never mention being an AI or a game developer. You may hint at but never reveal your secret.`;
}

async function freeChat(n, text, ctl) {
  n.convo.push({ role: 'user', content: text });
  if (n.convo.length > 8) n.convo.splice(0, n.convo.length - 8);
  const fb = topicReply(n, text);
  if (ai.available) {
    ctl.set('…', [{ label: 'Bye', fn: null }], { free: null });
    const res = await ai.chat({ system: persona(n), messages: n.convo.slice(), max_tokens: 90 });
    if (res && res.text) {
      const reply = res.text.replace(/^["']|["']$/g, '').slice(0, 260);
      n.convo.push({ role: 'assistant', content: reply });
      showMenu(n, ctl, reply, true);
      return;
    }
  }
  const reply = fb || pick(DLG.unknown || ['Hm.']);
  n.convo.push({ role: 'assistant', content: reply });
  showMenu(n, ctl, reply);
}

function showMenu(n, ctl, text, isAi) {
  n.chatTurns = (n.chatTurns || 0) + 1;
  const offer = maybeOfferNumber(n);
  let choices = buildChoices(n, ctl), msg = text;
  if (offer) {
    msg = `${text} ${offer}`;
    choices = [
      { label: '📱 Swap numbers', keep: true, fn: (c) => { const ok = acceptNumber(n); showMenu(n, c, ok ? 'Done — you\'re in my phone now. Text me anytime.' : 'Hm, my phone is acting up. Another time!'); } },
      { label: 'Not now', keep: true, fn: (c) => showMenu(n, c, 'No worries, maybe next time.') },
      ...choices,
    ];
  }
  ctl.set(msg, choices, { free: (t, c) => freeChat(n, t, c), ai: !!isAi });
}

// After a long chat, some people offer to swap numbers; they then show up in the Messages app.
const OFFER_LINES = [
  'This has been fun — want to swap numbers?',
  'You\'re easy to talk to. Give me your number and we can keep in touch?',
  'We should stay in touch. Swap numbers?',
  'Hey, let\'s trade numbers. I\'ll tell you when something good is happening.',
];
function maybeOfferNumber(n) {
  const apps = G.mods && G.mods.apps;
  if (!apps || !apps.canOfferContact || !n.profile || n.role === 'karen') return null;
  if ((n.chatTurns || 0) < 5 || (n.offerTries || 0) >= 2) return null;
  if (!apps.canOfferContact(n.id)) return null;
  if (rnd() > 0.6) return null;
  n.offerTries = (n.offerTries || 0) + 1; n.chatTurns = 0;
  return pick(OFFER_LINES);
}
function acceptNumber(n) {
  const apps = G.mods && G.mods.apps;
  if (!apps || !apps.addContact) return false;
  return !!apps.addContact(contactInfo(n), { greet: true });
}

function buildChoices(n, ctl) {
  const ch = [];
  ch.push({ label: 'Chat', keep: true, fn: (c) => showMenu(n, c, chatLine(n)) });
  ch.push({ label: 'Ask about…', keep: true, fn: (c) => topicMenu(n, c) });
  if (n.raceId) ch.push({ label: '🏁 Race challenge', fn: () => { if (G.mods.races && G.mods.races.offer) G.mods.races.offer(n); else bus.emit('toast', `${n.name}: "Come back when the race circuit opens."`); } });
  const sp = n.def && n.def.special;
  if (sp === 'mascot' && G.mods.apps && G.mods.apps.wolfyTip) ch.push({ label: '📉 Any market tips?', keep: true, fn: (c) => showMenu(n, c, G.mods.apps.wolfyTip()) });
  if (sp === 'cracker') ch.push({ label: 'About that app…', keep: true, fn: (c) => crackerPitch(n, c) });
  if (sp === 'herb' && G.mods.herb && G.mods.herb.dealerMenu) ch.push({ label: '🌿 Got anything on you?', keep: true, fn: (c) => G.mods.herb.dealerMenu(n, c, (t) => showMenu(n, c, t)) });
  if (n.def && n.def.pawn && G.mods.items && G.mods.items.openPawn) ch.push({ label: 'Pawn / sell', fn: () => G.mods.items.openPawn(n.building || (G.world.byKey && G.world.byKey.pawn_1)) });
  if (n.building && n.building.shopKind && G.mods.items && G.mods.items.openShop) ch.push({ label: 'Browse wares', fn: () => G.mods.items.openShop(n.building.shopKind, n.building) });
  if (G.mods.items && G.mods.items.sellToNpc && G.state.inventory && G.state.inventory.length && !n.def) ch.push({ label: 'Sell an item', fn: () => G.mods.items.sellToNpc(n) });
  ch.push({ label: 'Bye', fn: null });
  return ch;
}

function topicMenu(n, ctl) {
  const T = DLG.topics || {};
  const keys = ['weather', 'food', 'city', 'robotaxi', 'night', 'animals', 'money', 'race', 'tech', 'rumor'];
  const ch = [];
  const pool = n.def && n.def.topics ? Object.keys(n.def.topics).slice(0, 2).map(k => ({ label: k[0].toUpperCase() + k.slice(1), keep: true, fn: (c) => showMenu(n, c, n.def.topics[k]) })) : [];
  ch.push(...pool);
  const shuffled = keys.slice().sort(() => rnd() - 0.5).slice(0, 4 - pool.length > 0 ? 4 : 3);
  for (const k of shuffled) if (T[k]) ch.push({ label: T[k].label[0].toUpperCase() + T[k].label.slice(1), keep: true, fn: (c) => showMenu(n, c, F(pick(T[k].lines), n)) });
  ch.push({ label: 'Back', keep: true, fn: (c) => showMenu(n, c, 'Anything else?') });
  ctl.set('What would you like to talk about?', ch);
}

function crackerPitch(n, ctl) {
  const owned = G.state.flags && G.state.flags.crackerOwned;
  if (owned) return showMenu(n, ctl, "You already have Cracker. Don't tell anyone where you got it.");
  ctl.set("Cracker puts a short hex code over everyone's head. Tap a code and you get their whole profile - and you can listen in on their texts. One hundred twenty bucks. Cash only, no questions.", [
    { label: 'Buy Cracker ($120)', keep: true, fn: (c) => {
      if (G.state.player.money < 120) { return showMenu(n, c, "You're short. Come back with $120 and an open mind."); }
      G.addMoney(-120);
      if (G.mods.items && G.mods.items.grantCracker) G.mods.items.grantCracker(); else { G.state.flags.crackerOwned = true; bus.emit('toast', 'Cracker app installed on your phone.'); }
      showMenu(n, c, "Pleasure doing business. Open it on your phone and switch it ON. Remember: you didn't hear it from me.");
    } },
    { label: 'Not now', keep: true, fn: (c) => showMenu(n, c, 'Suit yourself.') },
  ]);
}

export function talk(n) {
  if (!n || (G.mode === 'inside' && !n.interior)) return null;
  const greetText = greeting(n);
  if (!n.met) { n.met = true; G.state.stats.npcsMet = (G.state.stats.npcsMet || 0) + 1; }
  bus.emit('npc:talk', n);
  const prevState = n.state === 'talk' ? n.prevState : n.state;
  n.prevState = prevState; n.lock = true; n.state = 'talk'; n.q.length = 0; n.waitCw = null; n.chat = null; n.script = null;
  const p = G.player.pos; n.heading = Math.atan2(p.x - n.pos.x, p.z - n.pos.z); if (n.obj) n.obj.rotation.y = n.heading;
  applyPose(n);
  if (n.def && n.def.special === 'cracker') { /* flagged for story */ }
  const ctl = say(n.name, greetText, {
    portrait: portraitFor(n), tag: n.title, choices: buildChoices(n), free: (t, c) => freeChat(n, t, c),
    onClose: () => { n.lock = false; if (n.state === 'talk') { n.state = (n.kind === 'post' || n.fixed) ? 'stand' : (n.prevState && n.prevState !== 'talk' ? n.prevState : 'walk'); n.pose = 'stand'; applyPose(n); n.timer = 2; n.q.length = 0; } },
  });
  return ctl;
}

// ------------------------------------------------------------------------------------------------ player <-> NPC text messages
/** Small serialisable snapshot of an NPC, stored with a Messages contact so replies work even after the NPC despawns. */
export function contactInfo(n) {
  const p = n.profile || {};
  return {
    id: n.id, name: n.name, title: n.title || 'local', employer: p.employer || '', age: p.age || 30,
    interests: (p.interests || []).slice(0, 4), mood: p.mood || 'fine', traits: (n.personality && n.personality.traits) || [],
    style: (n.personality && n.personality.style) || 'casual', raceId: n.raceId || null, district: n.district || '',
    topics: (n.def && n.def.topics) || null, lines: (n.def && n.def.lines) || n.lines || null, bio: (n.def && n.def.bio) || '',
  };
}
function pseudoNpc(info) {
  const live = byIdMap.get(info.id);
  if (live) return live;
  return {
    id: info.id, name: info.name, title: info.title, district: info.district, pos: { x: 0, z: 0 }, state: 'walk', role: null,
    profile: { employer: info.employer, age: info.age, interests: info.interests || [], mood: info.mood },
    personality: { traits: info.traits || [], style: info.style }, raceId: info.raceId, lines: info.lines,
    def: info.topics || info.lines ? { topics: info.topics, lines: info.lines } : null, convo: [],
  };
}
function smsPersona(info) {
  const wr = G.weather && G.weather.rain > 0.4 ? 'rainy' : 'foggy-clear';
  return `You are ${info.name}, a ${info.age}-year-old ${String(info.title).toLowerCase()}${info.employer ? ' (' + info.employer + ')' : ''} in a stylised San Francisco in the video game SF3AM, texting with a new friend (the player). ` +
    `Personality: ${(info.traits || []).join(', ') || 'friendly'}; you speak ${info.style || 'casually'}. Interests: ${(info.interests || []).join(', ')}. Mood: ${info.mood}. It is ${clockStr(G.clock.hour)}, ${wr}. ` +
    (info.bio ? info.bio + ' ' : '') +
    (info.raceId ? `You love street racing and may hint at a race (${info.raceId}). ` : '') +
    'Reply as a short casual text message: one or two sentences, under 25 words, no emojis, no markdown, never mention being an AI. Do not make firm plans to meet in person; keep it chatty.';
}
const cleanText = (t) => String(t).replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);
const SMS_FALLBACK = ['haha, fair enough', 'ok ok i hear you', 'tell me more', 'lol yes', 'where are you right now?', 'ha! this city, honestly', 'hold on, a pigeon just stole my lunch', 'same. same.', 'let me think on that', 'you should come by sometime'];

/** textReply(info, history[{me,text}], userText) -> {text, ai} — AI when available, otherwise personality/topic fallbacks. */
export async function textReply(info, history, userText) {
  if (ai.available) {
    const msgs = (history || []).slice(-8).map(m => ({ role: m.me ? 'user' : 'assistant', content: m.text }));
    if (!msgs.length || msgs[msgs.length - 1].role !== 'user') msgs.push({ role: 'user', content: userText });
    const res = await ai.chat({ system: smsPersona(info), messages: msgs, max_tokens: 60 });
    if (res && res.text) return { text: cleanText(res.text), ai: true };
  }
  const n = pseudoNpc(info);
  let t = null; try { t = topicReply(n, userText); } catch { t = null; }
  return { text: t || pick(SMS_FALLBACK), ai: false };
}

/** textOpener(info) -> {text, ai}: an unprompted text from this contact about what they're up to. */
export async function textOpener(info) {
  if (ai.available && rnd() < 0.6) {
    const res = await ai.chat({ system: smsPersona(info), messages: [{ role: 'user', content: '(Text the player first about what you are up to right now, or a plan. One short sentence.)' }], max_tokens: 50 });
    if (res && res.text) return { text: cleanText(res.text), ai: true };
  }
  const n = pseudoNpc(info);
  const f = fmtFor(n), pool = [];
  const act = (DLG.textActivity && DLG.textActivity[n.state] || (DLG.textActivity && DLG.textActivity.walk)) || [];
  act.forEach(a => pool.push(fill(a, { fmt: f })));
  const jl = DLG.jobLines && DLG.jobLines[info.title]; if (jl) pool.push(...jl);
  if (info.interests && info.interests.length) pool.push(`been thinking about ${pick(info.interests)} all day. random, i know`);
  if (info.raceId) pool.push(`race night soon. find me around ${info.district || 'town'} if you're brave`);
  if (info.lines) pool.push(pick(info.lines));
  pool.push('hey, you around today?', 'fog is wild right now');
  return { text: cleanText(pick(pool)), ai: false };
}

// ------------------------------------------------------------------------------------------------ texts
function partnerFor(n) {
  if (n.partner) return n.partner;
  const d = n.def, s = stream(n.id + ':partner');
  let pn = null;
  if (d && d.friend) { const f = byIdMap.get(d.friend); if (f) pn = { id: f.id, name: f.name }; }
  if (!pn) { const fem = s() < 0.5; pn = { id: null, name: `${s.pick(fem ? D.firstNamesF : D.firstNamesM)} ${s.pick(D.lastNames)}` }; }
  n.partner = pn; return pn;
}

function buildExchange(n, themeIdx, s, partner) {
  const themes = DLG.textThemes || [];
  const th = themes[themeIdx % themes.length];
  const me = n.name, other = partner.name;
  const f = fmtFor(n);
  const flip = s() < 0.5;
  const out = [];
  for (const [who, text] of (th ? th.lines : [])) {
    const fromMe = (who === 0) !== flip;
    out.push({ from: fromMe ? me : other, to: fromMe ? other : me, text: fill(text, { fmt: f }) });
  }
  return out;
}

function fallbackThread(n, extra = 0) {
  const s = stream(n.id + ':texts:' + extra), partner = partnerFor(n);
  const f = fmtFor(n);
  const act = (DLG.textActivity && DLG.textActivity[n.state === 'talk' ? 'talk' : n.state === 'wait' ? 'wait' : n.state === 'sit' ? 'sit' : n.state === 'stand' ? 'stand' : 'walk']) || ['out and about'];
  const msgs = [];
  const me = n.name, other = partner.name;
  msgs.push({ from: other, to: me, text: pick2(s, ['where are you right now?', 'what are you up to?', 'you alive?', 'hey. where are you?']) });
  msgs.push({ from: me, to: other, text: fill(pick2(s, act), { fmt: f }) });
  const themes = DLG.textThemes || [];
  const a = Math.floor(s() * themes.length);
  msgs.push(...buildExchange(n, a, s, partner));
  if (n.def && n.def.raceId) msgs.push({ from: other, to: me, text: 'are you racing tonight?' }, { from: me, to: other, text: 'always. bring snacks and a stopwatch.' });
  if (n.def && n.def.special === 'cracker') msgs.push({ from: me, to: other, text: 'another customer for the app. i should charge more' });
  return msgs;
}
function pick2(s, arr) { return arr[Math.floor(s() * arr.length) % arr.length]; }

async function aiThread(n, existing, append) {
  if (!ai.available) return null;
  const p = n.profile, partner = partnerFor(n);
  const sys = `You write realistic short text-message threads between two fictional San Francisco residents in a video game. Return ONLY JSON: {"messages":[{"from":"<name>","text":"<message under 16 words, lowercase casual>"}]}. 5 to 7 messages. Names: A="${n.name}" (${n.title}, ${p.employer}, interests ${p.interests.join(', ')}, mood ${p.mood}), B="${partner.name}". They discuss what they are doing now (${n.state} in ${n.district || 'the city'}, ${clockStr(G.clock.hour)}), plans, work, gossip, the city, or fun game-world rumors (races, robotaxis, sea lions, Foundation nightclub). No slurs, no real brands.`;
  const prior = existing && existing.length ? 'Earlier messages:\n' + existing.slice(-4).map(m => `${m.from}: ${m.text}`).join('\n') + '\nContinue the conversation with new topics.' : 'Start a new thread.';
  const res = await ai.chat({ system: sys, messages: [{ role: 'user', content: prior }], json: true, max_tokens: 280 });
  const j = res && ai.parseJSON(res.text);
  if (!j || !Array.isArray(j.messages)) return null;
  const out = [];
  for (const m of j.messages.slice(0, 8)) {
    if (!m || typeof m.text !== 'string') continue;
    const fromMe = String(m.from || '').toLowerCase().includes(n.name.split(' ')[0].toLowerCase()) || m.from === 'A';
    out.push({ from: fromMe ? n.name : partner.name, to: fromMe ? partner.name : n.name, text: m.text.slice(0, 120), ai: true });
  }
  return out.length >= 3 ? out : null;
}

export async function getTexts(n) {
  if (!n) return [];
  if (n.texts) return n.texts;
  n.texts = fallbackThread(n);
  stampTexts(n.texts);
  const mine = n.texts;
  if (ai.available) {
    const a = await aiThread(n, null, false);
    if (a && n.texts === mine) { n.texts = a; stampTexts(a); }
  }
  return n.texts;
}

export async function nextTexts(n) {
  if (!n) return [];
  if (!n.texts) return getTexts(n);
  n.textSeq = (n.textSeq || 0) + 1;
  let add = null;
  if (ai.available) add = await aiThread(n, n.texts, true);
  if (!add) {
    const s = stream(n.id + ':next:' + n.textSeq), partner = partnerFor(n);
    add = buildExchange(n, Math.floor(s() * (DLG.textThemes || []).length), s, partner);
    if (rnd() < 0.5) add.unshift({ from: n.name, to: partner.name, text: fill(pick(DLG.textActivity[n.state] || DLG.textActivity.walk), { fmt: fmtFor(n) }) });
  }
  stampTexts(add);
  n.texts.push(...add);
  if (n.texts.length > 60) n.texts.splice(0, n.texts.length - 60);
  return n.texts;
}
function stampTexts(arr) { const t = clockStr(G.clock.hour); for (const m of arr) if (!m.time) m.time = t; }

export function debugState() { return { dbg, list: list.length, named: named.length, scale, swp: swp.length, cw: cwLinks.size }; }
