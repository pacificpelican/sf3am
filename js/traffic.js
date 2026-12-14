// SF3AM traffic: parked cars (instanced), moving NPC cars on the road graph (signals, yielding), robotaxi, rentals,
// streetcar (F-line), race vehicles. API (G.mods.traffic): vehicles, count, spawnVehicle, remove, pathfind, routeBetween,
// rentCar, callRobotaxi, robotaxiTo, makeRaceVehicle, movingNear, nearestVehicle, streetcars.
import * as THREE from 'three';
import { G, bus, clamp, damp, hashStr, money } from './core.js';
import { say, toast } from './ui.js';
import { h3, stream, Grid, turnToward, wrapAng, d2p, inView, projT, TAU } from './entities/common.js';
import { input } from './input.js';
import { followCrossSlope } from './entities/vehicle-ground.js';
import { boxPenetration } from './world/collide.js';

export const vehicles = [];
export const streetcars = [];
let W = null, ready = false;
let parkedShown = 0;
export const count = () => vehicles.length + parkedShown;

const DEFS = {
  sedan: { maxSpeed: 24, accel: 9, brake: 18, turn: 1.9, reverse: 6, len: 4.6, radius: 1.5, wheelR: 0.33 },
  taxi: { maxSpeed: 24, accel: 9, brake: 18, turn: 1.9, reverse: 6, len: 4.6, radius: 1.5, wheelR: 0.33 },
  hatch: { maxSpeed: 22, accel: 9.5, brake: 18, turn: 2.1, reverse: 6, len: 3.9, radius: 1.4, wheelR: 0.31 },
  suv: { maxSpeed: 23, accel: 8.5, brake: 17, turn: 1.8, reverse: 6, len: 4.8, radius: 1.55, wheelR: 0.39 },
  van: { maxSpeed: 21, accel: 7, brake: 16, turn: 1.6, reverse: 5, len: 5.2, radius: 1.6, wheelR: 0.36 },
  robotaxi: { maxSpeed: 22, accel: 8, brake: 17, turn: 1.9, reverse: 5, len: 4.4, radius: 1.5, wheelR: 0.33 },
  pickup: { maxSpeed: 23, accel: 8, brake: 16, turn: 1.6, reverse: 5, len: 6.0, radius: 1.65, wheelR: 0.42 },
  truck: { maxSpeed: 18, accel: 5, brake: 14, turn: 1.3, reverse: 4, len: 8, radius: 2.0, wheelR: 0.46 },
  bus: { maxSpeed: 17, accel: 4.5, brake: 13, turn: 1.2, reverse: 4, len: 11, radius: 2.4, wheelR: 0.5 },
  scooter: { maxSpeed: 16, accel: 7, brake: 14, turn: 2.8, reverse: 2, len: 1.8, radius: 0.8, wheelR: 0.21 },
  bike: { maxSpeed: 9, accel: 3.5, brake: 9, turn: 2.8, reverse: 1.5, len: 1.8, radius: 0.7, wheelR: 0.34 },
  hotrod: { maxSpeed: 34, accel: 12, brake: 22, turn: 2.0, reverse: 6, len: 4.2, radius: 1.5, boost: 42, wheelR: 0.45 },
  racer: { maxSpeed: 40, accel: 15, brake: 26, turn: 2.2, reverse: 5, len: 4.3, radius: 1.5, boost: 50, wheelR: 0.34 },
  cart: { maxSpeed: 12, accel: 5, brake: 10, turn: 2.2, reverse: 3, len: 2.4, radius: 1.1, wheelR: 0.26 },
  streetcar: { maxSpeed: 9, accel: 1.2, brake: 1.6, turn: 0, reverse: 0, len: 14.4, radius: 3, wheelR: 0.42 },
};
const PALETTE = [0x7b3fd0, 0xff8a2a, 0x2f5f6b, 0xd8d2c4, 0x3a3a48, 0x8a8f9c, 0x5b7fb5, 0xe8e4dc, 0xb9a3e3, 0x2f7f86, 0x9a3b2a, 0x1f1b26];
const PARK_KINDS = ['sedan', 'sedan', 'sedan', 'hatch', 'hatch', 'suv', 'suv', 'van'];
const rnd = Math.random;
const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
let idSeq = 0;

// ------------------------------------------------------------------------------------------------ road helpers
let nodes, edges, adj;
const nodeInfo = [];   // per node: {stop, tin, owner}
const edgeGrid = new Grid(110);
const edgeSamples = [];
const _s = [];
let streetStands = [];

const axisOf = (e) => e.axis || (Math.abs(e.dx) > Math.abs(e.dz) ? 'ew' : 'ns');
const laneOff = (e) => (e.type === 'alley' ? 1.5 : clamp(e.width * 0.2, 1.8, 4.2));
const edgeKerb = (e) => e.width / 2 - 1.1;

function prepRoads() {
  nodes = W.roads.nodes; edges = W.roads.edges; adj = W.roads.adj;
  for (const n of nodes) {
    let mw = 6; for (const eid of adj.get(n.id)) mw = Math.max(mw, edges[eid].width);
    nodeInfo[n.id] = { stop: mw / 2 + 6.0, tin: Math.max(4.5, mw / 2 + 0.5), owner: null };
  }
  for (const e of edges) {
    for (let t = 8; t < e.len; t += 36) {
      const A = nodes[e.a], smp = { e, t, x: A.x + e.dx * t, z: A.z + e.dz * t };
      edgeSamples.push(smp); edgeGrid.add(smp, smp.x, smp.z);
    }
  }
  streetStands = (W.spawn && W.spawn.robotaxiStands) || [];
}

function nearestEdge(x, z, R, out) {
  edgeGrid.query(x, z, R, _s);
  let best = null, bd = R * R;
  for (let i = 0; i < _s.length; i++) {
    const e = _s[i].e, A = nodes[e.a], B = nodes[e.b];
    const t = projT(x, z, A.x, A.z, B.x, B.z), px = A.x + (B.x - A.x) * t, pz = A.z + (B.z - A.z) * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) { bd = d; best = e; out.t = t * e.len; out.px = px; out.pz = pz; out.d = Math.sqrt(d); }
  }
  out.e = best; return best;
}
const _ne = { e: null, t: 0, px: 0, pz: 0, d: 0 };

export function pathfind(fx, fz, tx, tz) {
  const a = W.roads.nearestNode(fx, fz), b = W.roads.nearestNode(tx, tz);
  const ids = W.roads.findPath(a.id, b.id);
  const out = [{ x: fx, z: fz }];
  if (ids) for (const id of ids) out.push({ x: nodes[id].x, z: nodes[id].z });
  out.push({ x: tx, z: tz });
  return out;
}
export const routeBetween = pathfind;

// ------------------------------------------------------------------------------------------------ init
export async function init(g) {
  W = g.world;
  prepRoads();
  buildParkedSlots();
  initStreetcars();
  bus.on('state:loaded', () => { if (rental) removeVeh(rental); rental = null; });
  ready = true;
}

// ------------------------------------------------------------------------------------------------ parked cars (instanced)
const slot = { x: [], z: [], h: [], k: [], c: [], y: [], p: [], n: 0, grid: new Grid(48) };
const tmpl = new Map();
let parkedAcc = 0, lastPX = 1e9, lastPZ = 1e9;
const nearParked = [];
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e1 = new THREE.Euler(0, 0, 0, 'YXZ'), _p1 = new THREE.Vector3(), _sc1 = new THREE.Vector3(1, 1, 1);
const PARK_R = 130, MAXI = 28;
let parkedGroup = null;

function buildParkedSlots() {
  parkedGroup = new THREE.Group(); parkedGroup.name = 'parkedCars'; G.worldGroup.add(parkedGroup);
  const stands = streetStands;
  for (const e of edges) {
    if (e.type === 'alley' || e.width < 11.5 || e.len < 52) continue;
    const A = nodes[e.a], mx = A.x + e.dx * e.len * 0.5, mz = A.z + e.dz * e.len * 0.5;
    const d = W.district(mx, mz);
    const dens = (d === 'The Presidio' || d === 'Golden Gate Park') ? 0.05 : (d === 'Twin Peaks' ? 0.1 : d === 'Inner Richmond' ? 0.2 : 0.27);
    const kerb = edgeKerb(e);
    for (const side of [1, -1]) {
      for (let t = 20 + h3(e.id, side, 1) * 3; t < e.len - 20; t += 7.6) {
        if (h3(e.id, Math.floor(t), side + 7) > dens) continue;
        const nx = -e.dz * side, nz = e.dx * side;
        const x = A.x + e.dx * t + nx * kerb, z = A.z + e.dz * t + nz * kerb;
        let blocked = false;
        for (let i = 0; i < stands.length; i++) if ((stands[i].x - x) ** 2 + (stands[i].z - z) ** 2 < 100) { blocked = true; break; }
        if (blocked) continue;
        const i = slot.n++;
        slot.x.push(x); slot.z.push(z);
        // park with traffic direction on that side: right-hand side of travel
        slot.h.push(Math.atan2(e.dx * side, e.dz * side) + (h3(i, 3, 3) - 0.5) * 0.06);
        slot.k.push(Math.floor(h3(i, 5, 9) * PARK_KINDS.length));
        slot.c.push(Math.floor(h3(i, 6, 2) * PALETTE.length));
        slot.y.push(NaN); slot.p.push(0);
        slot.grid.add(i, x, z);
      }
    }
  }
  // used-car-lot stock on the derelict Market strip
  for (const [x, z, h] of (W.derelict && W.derelict.cars) || []) {
    const i = slot.n++;
    slot.x.push(x); slot.z.push(z); slot.h.push(h);
    slot.k.push(Math.floor(h3(i, 5, 9) * PARK_KINDS.length));
    slot.c.push(Math.floor(h3(i, 6, 2) * PALETTE.length));
    slot.y.push(NaN); slot.p.push(0);
    slot.grid.add(i, x, z);
  }
}

function getTemplate(kind, ci) {
  const key = kind + '|' + ci;
  let t = tmpl.get(key); if (t) return t;
  const v = G.models.makeVehicle(kind, { color: PALETTE[ci] });
  v.updateMatrixWorld(true);
  const parts = [];
  v.traverse(o => { if (o.isMesh) parts.push({ geo: o.geometry, mat: o.material, local: o.matrixWorld.clone(), cast: o.castShadow }); });
  t = { n: 0, meshes: [] };
  for (const p of parts) {
    const im = new THREE.InstancedMesh(p.geo, p.mat, MAXI);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.count = 0; im.visible = false;
    parkedGroup.add(im); t.meshes.push({ im, local: p.local });
  }
  tmpl.set(key, t);
  return t;
}

function slotPose(i) {
  if (!Number.isNaN(slot.y[i])) return;
  const h = slot.h[i], sh = Math.sin(h), ch = Math.cos(h), x = slot.x[i], z = slot.z[i];
  const gf = W.groundAt(x + sh * 2, z + ch * 2), gb = W.groundAt(x - sh * 2, z - ch * 2);
  slot.y[i] = (gf + gb) * 0.5; slot.p[i] = -Math.atan2(gf - gb, 4);
}

function refreshParked() {
  const pp = G.player.pos;
  for (const t of tmpl.values()) t.n = 0;
  nearParked.length = 0;
  const near = slot.grid.query(pp.x, pp.z, PARK_R, _s);
  let shown = 0;
  for (let k = 0; k < near.length; k++) {
    const i = near[k], x = slot.x[i], z = slot.z[i];
    const dx = x - pp.x, dz = z - pp.z, d2 = dx * dx + dz * dz;
    if (d2 > PARK_R * PARK_R) continue;
    let occ = false;
    for (let v = 0; v < vehicles.length; v++) { const o = vehicles[v]; if ((o.parked || o.rental || o.robotaxi) && o.obj && (o.obj.position.x - x) ** 2 + (o.obj.position.z - z) ** 2 < 12) { occ = true; break; } }
    if (occ) continue;
    slotPose(i);
    const kind = PARK_KINDS[slot.k[i]];
    const t = getTemplate(kind, slot.c[i]);
    if (t.n >= MAXI) continue;
    _e1.set(slot.p[i], slot.h[i], 0); _q.setFromEuler(_e1); _p1.set(x, slot.y[i], z);
    _m1.compose(_p1, _q, _sc1);
    for (let m = 0; m < t.meshes.length; m++) { _m2.multiplyMatrices(_m1, t.meshes[m].local); t.meshes[m].im.setMatrixAt(t.n, _m2); }
    t.n++; shown++;
    if (d2 < 55 * 55) nearParked.push(i);
  }
  for (const t of tmpl.values()) for (const m of t.meshes) { m.im.count = t.n; m.im.visible = t.n > 0; m.im.instanceMatrix.needsUpdate = true; }
  parkedShown = shown;
}

const _pc = { x: 0, z: 0 };
/** Pushes (x,z) out of any nearby parked car; returns penetration depth (0 if clear). Writes _pc. */
function parkedPush(x, z, r) {
  _pc.x = x; _pc.z = z; let worst = 0;
  for (let k = 0; k < nearParked.length; k++) {
    const i = nearParked[k], dx = _pc.x - slot.x[i], dz = _pc.z - slot.z[i];
    if (dx * dx + dz * dz > 16) continue;
    const h = slot.h[i], sh = Math.sin(h), ch = Math.cos(h);
    const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch;   // local: x = right, z = forward
    const hx = 0.95 + r, hz = 2.3 + r;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
      let ox, oz;
      if (px < pz) { ox = Math.sign(lx || 1) * px; oz = 0; } else { ox = 0; oz = Math.sign(lz || 1) * pz; }
      _pc.x += ox * ch + oz * sh; _pc.z += -ox * sh + oz * ch;
      worst = Math.max(worst, Math.min(px, pz));
    }
  }
  return worst;
}

// ------------------------------------------------------------------------------------------------ vehicle records
function makeRecord(kind, opts = {}) {
  const obj = G.models.makeVehicle(kind, { color: opts.color, paint2: opts.paint2, plate: opts.plate });
  const base = DEFS[kind] || DEFS.sedan;
  const { w, l, h } = obj.userData.dims, hw = w * 0.5, hl = l * 0.5;
  const v = {
    id: (opts.idPrefix || 'veh') + (++idSeq), kind, obj, heading: 0, speed: 0, def: { ...base }, driver: opts.driver || null, hasPlayer: false,
    body: { hw, hl, h, r: Math.hypot(hw, hl) }, bodyBlocked: false,
    noControl: false, ai: false, parked: false, enterable: false, interact: null, keep: !!opts.keep, lightsOn: false, t: rnd() * 10,
    onBoard(drv) { if (v.onBoardHook) v.onBoardHook(drv); },
    onExit() { if (v.onExitHook) v.onExitHook(); },
    canExit() { return v.canExitHook ? v.canExitHook() : true; },
    noExitMsg: '',
  };
  obj.userData.veh = v;
  vehicles.push(v);
  G.worldGroup.add(obj);
  return v;
}

function placeVeh(v, x, z, heading) {
  v.heading = heading; const o = v.obj;
  o.position.set(x, 0, z);
  const sh = Math.sin(heading), ch = Math.cos(heading), half = (v.def.len || 4) * 0.5;
  const gf = W.groundAt(x + sh * half, z + ch * half), gb = W.groundAt(x - sh * half, z - ch * half);
  o.position.y = (gf + gb) * 0.5;
  o.rotation.order = 'YXZ'; o.rotation.set(-Math.atan2(gf - gb, half * 2), heading, 0);
}

export function remove(v) { removeVeh(v); }
function removeVeh(v) {
  if (!v) return;
  releaseJunction(v);
  if (v.hasPlayer && G.player.vehicle === v) G.player.dismount(true);
  if (v.interact) { G.interact.remove(v.interact); v.interact = null; }
  if (v.obj && v.obj.parent) v.obj.parent.remove(v.obj);
  const k = vehicles.indexOf(v); if (k >= 0) { vehicles[k] = vehicles[vehicles.length - 1]; vehicles.pop(); }
  const s = streetcars.indexOf(v); if (s >= 0) streetcars.splice(s, 1);
  if (v === rental) rental = null;
  if (v === robo) robo = null;
  v.dead = true;
}

function addBoardable(v, label, passenger, seat) {
  v.enterable = true;
  const robotaxi = v.kind === 'robotaxi';
  v.interact = G.interact.add({
    id: 'veh:' + v.id, pos: v.obj.position, r: v.kind === 'streetcar' ? 9 : 8, label,
    priority: robotaxi ? 8 : 0,
    talkLabel: robotaxi ? null : (passenger ? 'Ride' : 'Get in'),
    actLabel: robotaxi ? 'Ride taxi' : (passenger ? 'Ride' : 'Get in'),
    talk: robotaxi ? null : () => boardVeh(v, passenger, seat), act: () => boardVeh(v, passenger, seat),
    active: () => !v.dead && !G.player.vehicle && G.mode !== 'inside' && !G.uiBusy() && (v.kind !== 'robotaxi' || v.state === 'wait'),
  });
}

function boardVeh(v, passenger, seat) {
  const P = G.player;
  if (P.vehicle || v.dead) return;
  if (v.kind === 'robotaxi' && v.state === 'wait') { v.state = 'boarding'; P.board(v, { driver: false, seat: 1 }); askDestination(v); return; }
  if (passenger) { P.board(v, { driver: false, seat: seat != null ? seat : 1 + Math.floor(rnd() * 4) }); return; }
  v.parked = false; v.ai = false; v.driver = 'player';
  P.board(v, { driver: true, seat: 0 }); setLights(v, G.clock.daylight() < 0.5 || (G.weather && G.weather.rain > 0.5));
}

function setLights(v, on) { if (v.lightsOn === on) return; v.lightsOn = on; const u = v.obj.userData; if (u.setLights) u.setLights(on); }

/** spawnVehicle(kind,x,z,heading,opts{driver:'npc'|'player'|null, color, ai, enterable, keep, plate}) */
export function spawnVehicle(kind, x, z, heading = 0, opts = {}) {
  if (!DEFS[kind]) kind = 'sedan';
  const v = makeRecord(kind, opts);
  placeVeh(v, x, z, heading);
  v.driver = opts.driver === undefined ? null : opts.driver;
  if (opts.ai && v.driver === 'npc') { if (!attachToRoad(v, x, z, heading)) v.ai = false; else v.ai = true; }
  else v.parked = v.driver !== 'player';
  if (v.driver === 'npc') ensureDriver(v);
  if (opts.enterable) addBoardable(v, opts.label || (kind[0].toUpperCase() + kind.slice(1)), false);
  if (opts.driver === 'player') { v.parked = false; G.player.board(v, { driver: true, seat: 0 }); }
  return v;
}

export function makeRaceVehicle(kind, x, z, heading = 0, opts = {}) {
  if (kind !== 'racer' && kind !== 'hotrod' && !DEFS[kind]) kind = 'racer';
  const v = makeRecord(kind, { color: opts.color, plate: opts.plate !== undefined ? opts.plate : 'RACE', keep: true, driver: null, idPrefix: 'race' });
  placeVeh(v, x, z, heading);
  if (opts.def) Object.assign(v.def, opts.def);
  v.race = true; v.keep = true; v.parked = false; v.driver = opts.driver || null;
  if (opts.lights !== false) setLights(v, true);
  return v;
}

// ------------------------------------------------------------------------------------------------ AI driving on the road graph
function ensureDriver(v) {
  if (v.driverObj || !v.obj.userData.seats || v.kind === 'robotaxi') return;
  const seats = v.obj.userData.seats; if (!seats[0]) return;
  const sd = Math.floor(rnd() * 8);
  const p = G.models.makePerson({ seed: 300 + sd, female: sd % 2 === 0, outfit: ['casual', 'hoodie', 'suit', 'coat'][sd % 4] });
  const two = v.kind === 'bike' || v.kind === 'scooter';
  p.userData.setPose(v.kind === 'bike' ? 'cycle' : (two ? 'ride' : 'drive'));
  for (let i = 0; i < 18; i++) p.userData.animate(0.06, 0);
  p.position.set(seats[0].x, seats[0].y, seats[0].z); p.traverse(o => { o.castShadow = false; });
  v.obj.add(p); v.driverObj = p;
}

function attachToRoad(v, x, z, heading) {
  if (!nearestEdge(x, z, 40, _ne)) return false;
  const e = _ne.e, d = (Math.sin(heading) * e.dx + Math.cos(heading) * e.dz) >= 0 ? 1 : -1;
  enterEdge(v, e, d, clamp(d > 0 ? _ne.t : e.len - _ne.t, 1, e.len - 1), false);
  v.lat = laneOff(e);
  return true;
}

function tIn(e, node) { const n = nodeInfo[node]; return Math.min(n.tin, e.len * 0.33); }

function releaseJunction(c) {
  const junction = nodeInfo[c.en];
  if (junction?.owner === c) junction.owner = null;
}

function enterEdge(c, e, dir, s, planNext = true) {
  releaseJunction(c);
  c.e = e; c.dir = dir; c.seg = 0; c.bypass = null; c.u = null;
  const sn = dir > 0 ? e.a : e.b, en = dir > 0 ? e.b : e.a, A = nodes[sn];
  c.sn = sn; c.en = en; c.ax = A.x; c.az = A.z; c.ux = e.dx * dir; c.uz = e.dz * dir; c.rx = -c.uz; c.rz = c.ux;
  c.s0 = tIn(e, sn); c.s1 = e.len - tIn(e, en);
  c.sStop = Math.max(c.s0 + 1, e.len - Math.min(nodeInfo[en].stop, e.len * 0.45));
  c.laneOff = laneOff(e);
  c.s = Math.max(s, 0);
  c.vlim = (e.type === 'alley' ? 4.5 : e.type === 'avenue' || e.type === 'blvd' ? 12.5 : e.special ? 10.5 : 9.5) * (c.drv || 1);
  if (c.robotaxi) { c.vlim = Math.min(c.vlim, 8.5); c.vclear = e.type === 'alley' ? 4.5 : e.type === 'avenue' || e.type === 'blvd' ? 15 : 13; }
  if (c.kind === 'bike') c.vlim = Math.min(c.vlim, 5.5); if (c.kind === 'scooter') c.vlim = Math.min(c.vlim, 7.5);
  if (c.stop && c.stop.e === e && c.stop.dir === dir) { c.s1 = Math.min(c.s1, c.stop.s); c.sStop = 1e9; c.stopHere = true; } else c.stopHere = false;
  if (planNext) pickNext(c);
  else pickNext(c);
}

function pickNext(c) {
  const e = c.e, node = c.en, list = adj.get(node);
  let ne = null, nd = 1;
  if (c.route && c.routeI < c.route.length) {
    // route[routeI] is the node we're approaching
    if (c.route[c.routeI] === node) {
      if (c.routeI === c.route.length - 1) {
        if (c.goal && c.goal.entry === node) { ne = c.goal.e; nd = c.goal.dir; }
      } else {
        const nx = c.route[c.routeI + 1];
        for (const eid of list) { const o = edges[eid]; if ((o.a === node && o.b === nx) || (o.b === node && o.a === nx)) { ne = o; nd = o.a === node ? 1 : -1; break; } }
      }
      c.routeI++;
    }
  }
  if (!ne) {
    const opts = []; let tot = 0;
    for (const eid of list) {
      const o = edges[eid]; if (o === e && list.length > 1) continue;
      if (o.type === 'alley' && (c.kind === 'bus' || c.kind === 'truck' || c.kind === 'van' || c.kind === 'pickup')) continue;
      const dir = o.a === node ? 1 : -1, dot = o.dx * dir * c.ux + o.dz * dir * c.uz;
      let w = dot > 0.8 ? 0.55 : dot > -0.3 ? 0.35 : 0.1;
      if (o.type === 'alley') w *= 0.25;
      if (c.kind === 'bus' && o.width < 12) w *= 0.1;
      opts.push([o, dir, w]); tot += w;
    }
    let r = rnd() * tot;
    for (const [o, d, w] of opts) { r -= w; if (r <= 0) { ne = o; nd = d; break; } }
    if (!ne && opts.length) { ne = opts[0][0]; nd = opts[0][1]; }
    if (!ne) { ne = e; nd = -c.dir; }
  }
  c.ne = ne; c.ndir = nd;
}

function startTurn(c) {
  const ne = c.ne, nd = c.ndir;
  const A = nodes[c.en];
  const p0x = c.ax + c.ux * c.s1 + c.rx * c.lat, p0z = c.az + c.uz * c.s1 + c.rz * c.lat;
  const nsn = nd > 0 ? ne.a : ne.b, N = nodes[nsn];
  const nux = ne.dx * nd, nuz = ne.dz * nd, nrx = -nuz, nrz = nux;
  const noff = laneOff(ne), s0n = tIn(ne, nsn);
  const p1x = N.x + nux * s0n + nrx * noff, p1z = N.z + nuz * s0n + nrz * noff;
  const cr = c.ux * nuz - c.uz * nux, dot = c.ux * nux + c.uz * nuz;
  let cx, cz;
  if (dot < -0.85) { cx = (p0x + p1x) / 2 + c.ux * 5; cz = (p0z + p1z) / 2 + c.uz * 5; }
  else if (Math.abs(cr) < 0.06) { cx = (p0x + p1x) / 2; cz = (p0z + p1z) / 2; }
  else { const t = ((p1x - p0x) * nuz - (p1z - p0z) * nux) / cr; cx = p0x + c.ux * t; cz = p0z + c.uz * t; }
  c.b0x = p0x; c.b0z = p0z; c.b1x = cx; c.b1z = cz; c.b2x = p1x; c.b2z = p1z;
  const chord = Math.hypot(p1x - p0x, p1z - p0z), poly = Math.hypot(cx - p0x, cz - p0z) + Math.hypot(p1x - cx, p1z - cz);
  c.tlen = Math.max(2, (2 * chord + poly) / 3); c.tu = 0; c.seg = 1;
}

const _pos = { x: 0, z: 0, hx: 0, hz: 1 };
function carPose(c, s = c.s, lat = c.lat, tu = c.tu) {
  if (c.seg === 0) {
    _pos.x = c.ax + c.ux * s + c.rx * lat; _pos.z = c.az + c.uz * s + c.rz * lat; _pos.hx = c.ux; _pos.hz = c.uz;
  } else if (c.seg === 2) { // U-turn: half-ellipse from the lane into the opposite lane, ending pointed the other way
    const u = c.u, a = Math.PI * tu, sA = u.s0 + u.k * Math.sin(a), lt = u.l0 + (u.l2 - u.l0) * (1 - Math.cos(a)) * 0.5;
    const ds = u.k * Math.cos(a), dl = (u.l2 - u.l0) * Math.sin(a) * 0.5;
    _pos.x = c.ax + c.ux * sA + c.rx * lt; _pos.z = c.az + c.uz * sA + c.rz * lt;
    _pos.hx = c.ux * ds + c.rx * dl; _pos.hz = c.uz * ds + c.rz * dl;
    if (Math.abs(_pos.hx) + Math.abs(_pos.hz) < 1e-4) { _pos.hx = -c.ux; _pos.hz = -c.uz; }
  } else {
    const u = tu, iu = 1 - u;
    _pos.x = iu * iu * c.b0x + 2 * iu * u * c.b1x + u * u * c.b2x; _pos.z = iu * iu * c.b0z + 2 * iu * u * c.b1z + u * u * c.b2z;
    _pos.hx = 2 * iu * (c.b1x - c.b0x) + 2 * u * (c.b2x - c.b1x); _pos.hz = 2 * iu * (c.b1z - c.b0z) + 2 * u * (c.b2z - c.b1z);
  }
}

const bodyCandidates = [];
function frontGap(c, look, ignoreAhead) {
  let gap = 1e9;
  bodyCandidates.length = 0;
  const fx = Math.sin(c.heading), fz = Math.cos(c.heading), px = c.obj.position.x, pz = c.obj.position.z;
  const turning = c.seg !== 0, weaving = c.bypass && c.bypass.kind === 'weave';
  const halfLat = c.bypass ? 2.15 : turning ? 2.0 : 1.55, len = c.def.len;
  const reach = c.body.r + 2; // pad the broad phase for a 50 ms driving step, including turns and lane shifts
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i]; if (o === c || !o.obj || o.dead) continue;
    if (o.parked && !o.obj.visible) continue;
    const dx = o.obj.position.x - px, dz = o.obj.position.z - pz;
    const r = reach + o.body.r;
    if (Math.abs(dx) < r && Math.abs(dz) < r) bodyCandidates.push(o);
    if (ignoreAhead) continue;
    const fwd = dx * fx + dz * fz; if (fwd < 0.2 || fwd > look + 8) continue;
    const lat = Math.abs(dx * fz - dz * fx);
    const w = halfLat + ((o.def.len || 4) > 6 ? 0.5 : 0);
    if (lat > w) continue;
    if (!o.parked && !o.hasPlayer && Math.abs(o.speed) > 0.5 && !weaving) { const oh = o.heading; if (Math.sin(oh) * fx + Math.cos(oh) * fz < -0.6 && lat > 0.9) continue; }
    const g = fwd - (len + (o.def.len || 4)) * 0.5;
    if (g < gap) gap = g;
  }
  if (ignoreAhead) return gap;
  // the player on foot / on a horse / in a vehicle that is not in the list
  const pl = G.player;
  if (pl && pl.pos && !(pl.vehicle && vehicles.indexOf(pl.vehicle) >= 0)) {
    const dx = pl.pos.x - px, dz = pl.pos.z - pz, fwd = dx * fx + dz * fz;
    if (fwd > 0.2 && fwd < look + 4 && Math.abs(dx * fz - dz * fx) < 1.6) gap = Math.min(gap, fwd - len * 0.5 - 0.6);
  }
  const npcs = G.mods.npcs;
  if (npcs && npcs.anyNear && look > 1) {
    const la = 2.6 + c.speed * 0.8;
    if (npcs.anyNear(px + fx * la, pz + fz * la, 1.9)) gap = Math.min(gap, la - len * 0.5);
  }
  return gap;
}

function bodyDepth(a, dx, dz, ch, sh, other, push) {
  const b = other.body;
  return boxPenetration(dx, dz, ch, sh, a.hw, a.hl, Math.cos(other.heading), Math.sin(other.heading), b.hw, b.hl, 0, push);
}

function bodyBlocks(c, x, z, heading) {
  if (!bodyCandidates.length) return false;
  const p = c.obj.position, ch = Math.cos(heading), sh = Math.sin(heading);
  for (const other of bodyCandidates) {
    const q = other.obj.position, dy = q.y - p.y;
    if (dy > c.body.h + 2 || dy < -other.body.h - 2) continue;
    const dx = q.x - x, dz = q.z - z;
    const depth = bodyDepth(c.body, dx, dz, ch, sh, other);
    if (depth <= 0.001) continue;
    // Cars that spawned or were pushed into contact must still be able to move apart.
    const ox = q.x - p.x, oz = q.z - p.z;
    const before = bodyDepth(c.body, ox, oz, Math.cos(c.heading), Math.sin(c.heading), other);
    if (depth > before + 0.001 || (depth >= before - 0.001 && dx * dx + dz * dz <= ox * ox + oz * oz)) return true;
  }
  return false;
}

function advanceCar(c, dt, junction, line) {
  const adv = c.speed * dt;
  let s = c.s, lat = c.lat, tu = c.tu, bypass = c.bypass, rejoin = c.rejoin, latV = c.latV || 0;
  let until;
  if (c.seg === 0) {
    s = c.stopHere ? s + adv : Math.min(s + adv, c.s1);
    if (junction?.owner && junction.owner !== c) s = Math.min(s, Math.max(c.s, line));
    if (bypass && s >= bypass.until) {
      if (s >= bypass.hardEnd || homeLaneClear(c, s)) bypass = null;
      else until = Math.min(bypass.until + 6, bypass.hardEnd);
    }
    if (bypass || rejoin) {
      const want = bypass ? bypass.lat : c.laneOff, step = 2.3 * dt;
      lat += clamp(want - lat, -step, step);
      rejoin = !bypass && Math.abs(c.laneOff - lat) > 0.05;
    } else {
      const want = c.stopHere && c.stop && c.s1 - s < 28 ? edgeKerb(c.e) : c.laneOff;
      lat += (want - lat) * Math.min(1, dt * 1.5);
    }
    latV = damp(latV, dt > 0 ? (lat - c.lat) / dt : 0, 8, dt);
  } else tu = Math.min(1, tu + adv / c.tlen);

  carPose(c, s, lat, tu);
  let heading = Math.atan2(_pos.hx, _pos.hz);
  if (c.seg === 0 && (bypass || rejoin) && Math.abs(latV) > 0.05) heading -= clamp(Math.atan2(latV, Math.max(c.speed, 2.2)), -0.55, 0.55);
  const p = c.obj.position;
  c.bodyBlocked = (p.x !== _pos.x || p.z !== _pos.z || c.heading !== heading) && bodyBlocks(c, _pos.x, _pos.z, heading);
  if (c.bodyBlocked) { c.speed = 0; return; }

  p.x = _pos.x; p.z = _pos.z; c.heading = heading;
  if (c.seg === 0) {
    c.s = s; c.lat = lat; c.latV = latV; c.bypass = bypass; c.rejoin = rejoin;
    if (until !== undefined) bypass.until = until;
    if (junction && !junction.owner && s > line) junction.owner = c;
    if (s >= c.s1 && !c.stopHere && (!junction?.owner || junction.owner === c)) { c.bypass = null; startTurn(c); }
    else if (c.stopHere && s >= c.s1 - 0.8 && c.speed < 0.4) arrive(c);
  } else {
    c.tu = tu;
    if (tu < 1) return;
    if (c.seg === 2) finishUturn(c);
    else { const ne = c.ne, nd = c.ndir; enterEdge(c, ne, nd, tIn(ne, nd > 0 ? ne.a : ne.b), true); c.lat = c.laneOff; }
  }
}

let honkT = 0;
function updateCar(c, dt, d2, frame) {
  const near = d2 < 110 * 110;
  c.t += dt;
  if (c.patience === undefined) initTemper(c);
  // ---- decide target speed
  const smoothTaxi = !!c.robotaxi && (c.state === 'approach' || c.state === 'trip' || c.state === 'arrived');
  // a robotaxi on a trip rolls faster along open road (c.clear eases 0..1 with how empty the way ahead is)
  const fastTaxi = smoothTaxi && c.state === 'trip' && c.vclear > c.vlim;
  const cruise = fastTaxi ? c.vlim + (c.vclear - c.vlim) * (c.clear || 0) : c.vlim;
  let target = c.seg === 0 ? cruise : Math.min(c.vlim, c.seg === 2 ? (smoothTaxi ? 5 : 3.2) : (smoothTaxi ? 7 : 5.2));
  if (c.hold > 0) { c.hold -= dt; target = 0; }
  let stopDist = 1e9, redStop = false;
  const junction = c.seg === 0 && !c.stopHere ? nodeInfo[c.en] : null, line = c.s1 - c.body.hl - 0.5;
  const yielding = junction?.owner && junction.owner !== c;
  if (c.seg === 0) {
    if (c.stopHere) stopDist = c.s1 - c.s;
    else if (c.s < c.sStop) {
      const nn = nodes[c.en];
      if (nn.signal) {
        const st = W.signals.state(nn, axisOf(c.e)), dstop = c.sStop - c.s - c.def.len * 0.5 - 0.5;
        if (st === 'red' || (st === 'yellow' && dstop > c.speed * 1.1 + 1.5)) { stopDist = dstop; redStop = true; }
        else if (st === 'green' && c.sStop - c.s < 25 && nodeCrowded(c)) stopDist = dstop;
      }
    }
    // slow for the upcoming corner
    const toTurn = c.s1 - c.s;
    const turnWin = 26 + (fastTaxi ? Math.max(0, c.speed - 8) * 3 : 0);
    if (toTurn < turnWin && c.ne && (c.ne !== c.e)) {
      const dot = c.ne.dx * c.ndir * c.ux + c.ne.dz * c.ndir * c.uz;
      if (dot < 0.85) target = Math.min(target, (smoothTaxi ? 7 : 4.5) + toTurn * (smoothTaxi ? 0.12 : 0.25));
    }
  }
  // Keep the nose out of a junction that another car is crossing, rather than breaking jams by clipping through.
  if (yielding) stopDist = Math.min(stopDist, line - c.s);
  const look = 6 + c.speed * (fastTaxi ? 2.4 : 1.8);
  let gap = frontGap(c, look, c.seg === 2 && c.tu < 0.6); // the first part of a U-turn swings clear of whoever is blocking
  if (fastTaxi) c.clear = damp(c.clear || 0, gap > 1e8 && stopDist > look + 15 ? 1 : 0, gap > 1e8 ? 0.8 : 3, dt);
  if (c.push > 0) { c.push -= dt; gap = 1e9; target = Math.min(target, 3.5); } // creep past a deadlock if the actual bodies clear
  let lim = target;
  const gs = Math.min(gap - 2.2, stopDist);
  const cruiseBrake = smoothTaxi ? 4.5 : 6;
  if (gs < 1e8) lim = Math.min(lim, Math.sqrt(Math.max(0, 2 * cruiseBrake * Math.max(0, gs))) * 0.95);
  if (gap < 3.2 || (stopDist < 0.4 && !c.stopHere)) lim = 0;
  // blocked horn / patience
  if (c.speed < 0.3 && lim === 0 && gap < 6) { c.blockT = (c.blockT || 0) + dt; if (c.blockT > 3.5 && G.audio && d2 < 40 * 40 && G.time - honkT > 1.6 && gap < 4) { honkT = G.time; G.audio.sfx('honk'); c.blockT = 0; } } else c.blockT = 0;
  // ---- deadlock breaker: cars frozen mid-junction (turning) block each other forever, and the weave/kerb/U-turn escapes below only
  // run on straight road. After a few seconds boxed in, let the car creep past the following buffer, not through another body.
  if (c.seg !== 0 && (lim === 0 || c.bodyBlocked) && c.speed < 0.4 && !(c.push > 0)) {
    c.jamT = (c.jamT || 0) + dt;
    if (c.jamT > 4 + (c.temper || 1) * 3.5) { c.push = 5; c.jamT = 0; PUSHED++; }
  } else if (c.seg === 0 || c.speed > 1) c.jamT = 0;
  // ---- growing impatience: after a personal amount of time stuck, try to weave / mount the kerb / turn around
  if (c.seg === 0 && c.speed < 0.4 && (lim === 0 || c.bodyBlocked) && !redStop && !yielding && !(c.hold > 0) && !(c.stopHere && c.s1 - c.s < 1.2)) c.stuckT += dt;
  else if (c.speed > 1) c.stuckT = Math.max(0, c.stuckT - dt * 3);
  if (c.manCool > 0) c.manCool -= dt;
  if (!c.bypass && c.seg === 0 && c.stuckT > c.patience && c.manCool <= 0) {
    c.tryT -= dt;
    if (c.tryT <= 0) { c.tryT = 0.7 + rnd() * 1.2; tryManeuver(c, c.stuckT - c.patience, d2); }
  }
  const a = lim > c.speed ? c.def.accel * 0.4 : (smoothTaxi && lim > 0 ? 4.5 : 9);
  c.speed += clamp(lim - c.speed, -a * dt, a * dt);
  if (c.speed < 0.02 && lim === 0) c.speed = 0;
  advanceCar(c, dt, junction, line);
  const o = c.obj;
  if (near || frame % 4 === 0) {
    const sh = Math.sin(c.heading), ch = Math.cos(c.heading), half = c.def.len * 0.5;
    const { x, z } = o.position;
    const gf = W.groundAt(x + sh * half, z + ch * half), gb = W.groundAt(x - sh * half, z - ch * half);
    o.rotation.x = damp(o.rotation.x, -Math.atan2(gf - gb, half * 2), 8, dt);
    let gy = (gf + gb) * 0.5;
    if (d2 < 55 * 55 || c.hasPlayer) gy = followCrossSlope(c, W, gy, dt);
    else o.rotation.z = damp(o.rotation.z, 0, 10, dt);
    o.position.y = damp(o.position.y, gy, 14, dt);
  }
  o.rotation.y = c.heading;
  if (near) { const u = o.userData; if (u.animate) u.animate(dt, c.speed); }
  if (c.driverObj) c.driverObj.visible = d2 < 75 * 75;
  if (frame % 30 === 0) { const dark = G.clock.daylight() < 0.55 || (G.weather && G.weather.rain > 0.5); if (near) setLights(c, dark); }
}

// ------------------------------------------------------------------------------------------------ impatience (stuck-in-traffic behaviour)
// Every AI car has its own patience. A jam is allowed to play out; once a car has been stuck behind another car for its
// personal time (~14-36 s) it becomes more and more likely to weave around the queue in the opposite lane, mount the kerb /
// lawn beside the road, or turn around. Nothing here changes how many cars exist.
const MAN = { weave: 0, kerb: 0, uturn: 0 };
let PUSHED = 0;
function initTemper(c) {
  c.patience = (14 + rnd() * 22) * (c.robotaxi ? 0.75 : 1);   // seconds stuck before getting restless
  c.temper = 0.55 + rnd() * 0.9;                              // how quickly restlessness turns into action
  c.kerbAt = 3 + rnd() * 9; c.uturnAt = 6 + rnd() * 14;       // extra seconds before the bolder moves are on the table
  c.wWeave = 0.5 + rnd(); c.wKerb = 0.3 + rnd(); c.wUturn = 0.3 + rnd();
  c.stuckT = 0; c.tryT = 1 + rnd(); c.manCool = 0; c.bypass = null; c.rejoin = false; c.latV = 0;
}

// any vehicle in a band of the road: `along` = metres from the edge start, `lat` = right of the centreline
function bandBlocked(c, lat, a0, a1, movingOnly, half = 2.1) {
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i]; if (o === c || !o.obj || o.dead) continue;
    const dx = o.obj.position.x - c.ax, dz = o.obj.position.z - c.az;
    const al = dx * c.ux + dz * c.uz, lt = dx * c.rx + dz * c.rz, hl = (o.def.len || 4) * 0.5;
    if (al + hl < a0 || al - hl > a1) continue;
    if (Math.abs(lt - lat) < half && (!movingOnly || Math.abs(o.speed) > 1.5)) return true;
  }
  return false;
}
const homeLaneClear = (c, s) => !bandBlocked(c, c.laneOff, s - 5, s + 9, false);

// would the path (lane shift over ~8 m, then straight on) hit parked cars, walls, trees or pedestrians?
function bypassPathOK(c, lat, len, offRoad) {
  const l0 = c.lat, npcs = G.mods.npcs;
  for (let d = 2; d <= len; d += 3) {
    const k = clamp((d - 2) / 8, 0, 1), lt = l0 + (lat - l0) * (k * k * (3 - 2 * k));
    const s = c.s + d, x = c.ax + c.ux * s + c.rx * lt, z = c.az + c.uz * s + c.rz * lt;
    if (nearParked.length && parkedPush(x, z, 0.95) > 0.02) return false;
    if (offRoad) {
      const cc = W.collide(x, z, 1.3); if (Math.hypot(cc.x - x, cc.z - z) > 0.15) return false;
      const sf = W.surfaceAt(x, z); if (sf === 'water' || sf === 'building' || sf === 'bridge' || sf === 'pier') return false;
      if (npcs && npcs.anyNear && npcs.anyNear(x, z, 2.4)) return false;
    }
  }
  return true;
}
function weaveClear(c, L) {
  const lat = -c.laneOff;
  return bypassPathOK(c, lat, L, false) && !bandBlocked(c, lat, c.s - 6, c.s + L + 12, false, 2.3) && !bandBlocked(c, lat, c.s + L + 12, c.s + L + 75, true, 2.5);
}
function uturnClear(c) {
  const lat = -c.laneOff;
  return !bandBlocked(c, lat, c.s - 12, c.s + 12, false, 2.4) && !bandBlocked(c, lat, c.s + 12, c.s + 55, true, 2.5);
}
const canReroute = (c) => (!c.route && !c.goal) || !!c.tripDest;

function tryManeuver(c, over, d2) {
  const e = c.e; if (!e) return;
  if (rnd() > Math.min(0.9, 0.2 + over * 0.04) * c.temper) return;   // the longer it has gone on, the likelier
  const room = c.s1 - c.s, big = c.def.len > 5.4 || c.kind === 'bus' || c.kind === 'truck';
  const opts = [];
  if (room > 22 && e.width >= 8.5 && weaveClear(c, 26)) opts.push(['weave', c.wWeave]);
  if (over > c.kerbAt && room > 24 && !big && e.type !== 'alley' && e.width >= 8.5 && bypassPathOK(c, e.width * 0.5 + 1.7, 20, true)) opts.push(['kerb', c.wKerb]);
  if (over > c.uturnAt && room > 12 && c.s - c.s0 > 4 && !big && e.type !== 'alley' && e.width >= 9.5 && canReroute(c) && uturnClear(c)) opts.push(['uturn', c.wUturn]);
  if (!opts.length) return;
  let r = rnd() * opts.reduce((a, o) => a + o[1], 0), pick = opts[0][0];
  for (const o of opts) { r -= o[1]; if (r <= 0) { pick = o[0]; break; } }
  if (G.audio && d2 < 45 * 45 && G.time - honkT > 1.2) { honkT = G.time; G.audio.sfx('honk'); }
  c.stuckT = 0; c.manCool = pick === 'uturn' ? 25 : 12; MAN[pick]++;
  if (pick === 'uturn') startUturn(c);
  else {
    const kerb = pick === 'kerb', hard = c.s1 - (kerb ? 14 : 10);
    c.bypass = { kind: pick, lat: kerb ? e.width * 0.5 + 1.7 : -c.laneOff, until: Math.max(c.s + 8, Math.min(c.s + (kerb ? 20 : 26), hard)), hardEnd: hard };
  }
}

function startUturn(c) {
  releaseJunction(c);
  const l0 = c.lat, l2 = -c.laneOff, k = 2.0 + Math.max(0, c.def.len - 4) * 0.3, b = Math.abs(l2 - l0) * 0.5;
  c.u = { s0: c.s, l0, l2, k };
  c.tlen = Math.max(4, Math.PI * Math.sqrt((k * k + b * b) / 2)); c.tu = 0; c.seg = 2;
}
function finishUturn(c) {
  const e = c.e, s = e.len - c.u.s0;
  c.route = null; c.goal = null; c.stop = null; c.stopHere = false;
  enterEdge(c, e, -c.dir, s, true);
  c.lat = c.laneOff; c.stuckT = 0; c.manCool = 25;
  if (c.tripDest && (c.state === 'trip' || c.state === 'approach')) planStop(c, c.tripDest.x, c.tripDest.z);
}

// do not enter the junction if the exit lane of the next edge is occupied (stops gridlock in boxes)
function nodeCrowded(c) {
  const N = nodes[c.en];
  let n = 0;
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i]; if (o === c || o.parked || !o.obj) continue;
    const dx = o.obj.position.x - N.x, dz = o.obj.position.z - N.z;
    if (dx * dx + dz * dz < 36 && Math.abs(o.speed) < 0.5) n++;
  }
  return n >= 2;
}

function arrive(c) {
  c.speed = 0; c.stopHere = false;
  if (c.onArrive) { const f = c.onArrive; c.onArrive = null; f(c); }
}

// ------------------------------------------------------------------------------------------------ routing to a curb point
function planStop(c, x, z) {
  if (!nearestEdge(x, z, 120, _ne)) return false;
  const eg = _ne.e, sg = _ne.t;
  const cur = c.en;  // node we're approaching
  const sA = clamp(sg, tIn(eg, eg.a) + 1.5, eg.len - tIn(eg, eg.b) - 1.5);
  // option A: enter via a, drive dir +1 to s=sA ; option B: enter via b, dir -1 to s=len-sA
  const pa = cur === eg.a ? [cur] : W.roads.findPath(cur, eg.a), pb = cur === eg.b ? [cur] : W.roads.findPath(cur, eg.b);
  const plen = (p) => { if (!p) return 1e12; let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(nodes[p[i]].x - nodes[p[i - 1]].x, nodes[p[i]].z - nodes[p[i - 1]].z); return L; };
  const ca = plen(pa) + sA, cb = plen(pb) + (eg.len - sA);
  if (ca >= 1e11 && cb >= 1e11) return false;
  const useA = ca <= cb;
  c.route = useA ? pa : pb; c.routeI = 0;
  c.goal = { e: eg, dir: useA ? 1 : -1, entry: useA ? eg.a : eg.b };
  c.stop = { e: eg, dir: c.goal.dir, s: useA ? sA : eg.len - sA };
  c.routeLen = (useA ? ca : cb);
  // if we are on the goal edge already, heading the right way
  if (c.e === eg && c.dir === c.stop.dir && c.s < c.stop.s - 3) { releaseJunction(c); c.route = null; c.routeI = 0; c.s1 = Math.min(c.s1, c.stop.s); c.stopHere = true; c.sStop = 1e9; }
  else if (c.ne === eg && c.ndir === c.goal.dir && c.route && c.route.length === 1 && c.route[0] === c.en) { /* pickNext handles it */ }
  else if (c.route && c.route[0] === c.en) { /* approaching first route node */ }
  pickNext(c);
  return true;
}

// ------------------------------------------------------------------------------------------------ robotaxi
let robo = null;
export function callRobotaxi() {
  if (robo && !robo.dead && !robo.hasPlayer) { toast(`Your robotaxi is already on its way (ETA ${Math.max(5, Math.round(robo.eta || 20))}s).`); return robo; }
  if (robo && !robo.dead) return robo;
  const pp = G.player.pos;
  if (G.mode === 'inside') { toast('Step outside first - robotaxis cannot reach you in there.'); return null; }
  if (!nearestEdge(pp.x, pp.z, 150, _ne)) { toast('No robotaxi service here.'); return null; }
  // spawn 150-260 m away along the roads
  let best = null;
  edgeGrid.query(pp.x, pp.z, 280, _s);
  for (let tries = 0; tries < 50 && _s.length; tries++) {
    const smp = _s[Math.floor(rnd() * _s.length)], d = Math.hypot(smp.x - pp.x, smp.z - pp.z);
    if (d > 130 && d < 270 && smp.e.type !== 'alley' && !inView(smp.x, smp.z)) { best = smp; break; }
    if (!best && d > 90 && smp.e.type !== 'alley') best = smp;
  }
  const v = makeRecord('robotaxi', { plate: 'ROBO' + (10 + Math.floor(rnd() * 89)), keep: true });
  v.robotaxi = true; v.driver = 'npc'; v.ai = true; v.state = 'approach'; v.noControl = true; v.keep = true;
  const e = best ? best.e : _ne.e, s = best ? best.t : _ne.t, dir = !best || rnd() < 0.5 ? 1 : -1;
  v.drv = 1.05; v.lat = laneOff(e);
  enterEdge(v, e, dir, clamp(dir > 0 ? s : e.len - s, 6, e.len - 6), true);
  carPose(v);
  placeVeh(v, _pos.x, _pos.z, Math.atan2(_pos.hx, _pos.hz));
  pickNextSafe(v);
  if (!planStop(v, pp.x, pp.z)) { removeVeh(v); toast('No robotaxi available right now.'); return null; }
  v.tripDest = { x: pp.x, z: pp.z };
  v.eta = (v.routeLen || 200) / 8.5;
  v.onArrive = () => {
    v.state = 'wait'; v.noControl = true; v.waitT = 0;
    bus.emit('toast', 'Your robotaxi has arrived. Press . to ride.');
    if (G.audio) { G.audio.sfx('honk'); setTimeout(() => G.audio && G.audio.sfx('honk'), 350); }
    v.flash = 2.2;
  };
  v.canExitHook = () => v.state === 'arrived' || v.state === 'wait' || v.state === 'boarding' || (v.state === 'trip' && Math.abs(v.speed) < 1.2);
  v.noExitMsg = 'Wait until the robotaxi has stopped, then get out.';
  // bailing out: before a destination is chosen the taxi just waits; mid-ride you pay for the distance so far and it drives off
  v.onExitHook = () => {
    if (v.state === 'boarding') { v.state = 'wait'; v.waitT = 0; return; }
    if (v.state !== 'trip') return;
    const fare = Math.round(5 + (v.tripDist || 0) * 0.012);
    G.addMoney(-fare);
    v.bailed = true;
    toast(`You got out early. Fare ${money(fare)} for the ride so far.`);
    leaveService(v);
  };
  addBoardable(v, 'Robotaxi', true);
  robo = v;
  toast(`Robotaxi called - ETA ${Math.round(v.eta)}s.`);
  bus.emit('news', { title: 'Robotaxi dispatched', body: 'A driverless white car is heading to your location.' });
  return v;
}
function pickNextSafe(v) { if (!v.ne) pickNext(v); }

function askDestination(v) {
  const here = G.player.pos;
  const stands = (streetStands || []).filter(s => Math.hypot(s.x - here.x, s.z - here.z) > 160);
  const picks = stands.slice(0, 9);
  const choices = picks.map(s => ({ label: s.name, fn: () => robotaxiTo({ x: s.x, z: s.z, name: s.name }) }));
  if (G.state.flags.collieJob === 'escort' && G.mods.dogs?.debugWalk()?.vehicle === v) {
    const home = W.byKey.daphne_home;
    choices.unshift({ label: `${home.name} (Pip’s stop)`, fn: () => robotaxiTo({ ...home.door, name: home.name }) });
  }
  choices.push({ label: 'Surprise me', fn: () => { const p = pick(W.pois.filter(q => q.kind !== 'landmark' || true)); robotaxiTo({ x: p.x, z: p.z, name: p.name }); } });
  choices.push({ label: 'Never mind', fn: () => { v.state = 'wait'; G.player.dismount(true); } });
  say('Robotaxi', 'Welcome aboard. Where to? Fare is $5 plus about a cent per meter.', { portrait: '🚕', tag: 'Autonomous', choices });
}

export function robotaxiTo(dest) {
  const v = (G.player.vehicle && G.player.vehicle.robotaxi) ? G.player.vehicle : robo;
  if (!v || v.dead) { toast('Call a robotaxi first.'); return false; }
  if (!G.player.vehicle || G.player.vehicle !== v) { toast('Get in the robotaxi first.'); return false; }
  const x = dest.x, z = dest.z;
  v.state = 'trip'; v.destName = dest.name || 'your destination'; v.tripDist = 0; v.noControl = true; v.speed = 0; v.tripDest = { x, z };
  if (!v.e) { toast('The robotaxi is stuck.'); return false; }
  resumeDriving(v);
  if (!planStop(v, x, z)) { toast('No route found.'); return false; }
  const eta = (v.routeLen || 300) / 11;
  v.onArrive = () => {
    const fare = Math.round(5 + (v.tripDist || v.routeLen || 0) * 0.012);
    G.addMoney(-fare);
    bus.emit('toast', `Arrived at ${v.destName}. Fare ${money(fare)}.`);
    v.state = 'arrived'; v.speed = 0;
    setTimeout(() => { if (v.dead) return; if (G.player.vehicle === v) G.player.dismount(true); leaveService(v); }, 1400);
  };
  toast(`Heading to ${v.destName}. ETA ~${Math.round(eta)}s.`);
  return true;
}

/** Clear a stop/route and resume the current edge (restores the stop-truncated lane segment). */
function resumeDriving(v) {
  v.stop = null; v.route = null; v.goal = null; v.stopHere = false; v.onArrive = null;
  enterEdge(v, v.e, v.dir, v.s, true);
}
function leaveService(v) {
  v.state = 'leave'; v.robotaxi = false; v.enterable = false; v.keep = false; v.ai = true; v.noControl = true; v.driver = 'npc';
  if (v.interact) { G.interact.remove(v.interact); v.interact = null; }
  if (v.e) resumeDriving(v);
}

function updateRobotaxiStates(v, dt) {
  if (v.state === 'wait') {
    v.waitT += dt; v.speed = 0;
    if (v.flash > 0) { v.flash -= dt; setLights(v, Math.floor(v.flash * 3.5) % 2 === 0); }
    else if (!v.lightsOn) setLights(v, true);
    if (v.waitT > 150 && !v.hasPlayer) { leaveService(v); toast('Your robotaxi left.'); }
  }
  if (v.state === 'approach') v.eta = Math.max(0, (v.eta || 0) - dt);
}

// ------------------------------------------------------------------------------------------------ rentals
let rental = null;
export function rentCar(kind = 'sedan') {
  const allowed = ['sedan', 'suv', 'hatch', 'scooter', 'bike', 'hotrod'];
  if (!allowed.includes(kind)) kind = 'sedan';
  if (G.mode === 'inside') { toast('Step outside first.'); return null; }
  if (rental) { if (rental.hasPlayer) G.player.dismount(true); removeVeh(rental); rental = null; }
  const P = G.player, pp = P.pos;
  let x = pp.x + Math.sin(P.heading) * 5, z = pp.z + Math.cos(P.heading) * 5, heading = P.heading;
  if (nearestEdge(pp.x, pp.z, 45, _ne) && _ne.e) {
    const e = _ne.e, t = clamp(_ne.t + 6, 12, e.len - 12), A = nodes[e.a];
    const nx = -e.dz, nz = e.dx, side = (pp.x - _ne.px) * nx + (pp.z - _ne.pz) * nz >= 0 ? 1 : -1;
    x = A.x + e.dx * t + nx * side * (e.width / 2 - 1.7); z = A.z + e.dz * t + nz * side * (e.width / 2 - 1.7);
    heading = Math.atan2(e.dx * side, e.dz * side);
  }
  const c = W.collide(x, z, 0.6); if (Math.hypot(c.x - x, c.z - z) > 0.2) { x = pp.x + Math.sin(P.heading) * 4; z = pp.z + Math.cos(P.heading) * 4; heading = P.heading; }
  const v = makeRecord(kind, { plate: 'SF3AM1', keep: true, idPrefix: 'rent' });
  placeVeh(v, x, z, heading);
  v.rental = true; v.parked = false; v.driver = null; v.keep = true; v.idleT = 0; v.flash = 2.4;
  rental = v;
  setLights(v, true);
  addBoardable(v, kind === 'bike' ? 'Rental bike' : kind === 'scooter' ? 'Rental scooter' : 'Rental ' + kind, false);
  G.state.flags.traffic_rentalKind = kind;
  bus.emit('toast', 'Your rental is ready - hop in!');
  return v;
}

// ------------------------------------------------------------------------------------------------ streetcar
function initStreetcars() {
  const tr = W.landmarks.streetcar_track || [];
  if (tr.length < 2) return;
  const x0 = tr[0].x + 20, x1 = tr[tr.length - 1].x - 20, z = tr[0].z;
  const stops = []; for (let x = x0 + 140; x < x1 - 60; x += 300) stops.push(x);
  const span = x1 - x0;
  for (let i = 0; i < 3; i++) {
    const v = makeRecord('streetcar', { keep: true, idPrefix: 'tram' });
    v.driver = 'npc'; v.noControl = true; v.ai = false; v.sc = { x: x0 + span * (0.15 + 0.3 * i), dir: i % 2 ? -1 : 1, state: 'run', dwell: 0, lat: 0, x0, x1, z, stops, nextStop: -1 };
    v.sc.lat = v.sc.dir * 1.35 * -1;
    v.def.maxSpeed = 8.5;
    v.canExitHook = () => Math.abs(v.speed) < 1.2;
    v.noExitMsg = 'Wait until the streetcar stops.';
    placeVeh(v, v.sc.x, z + v.sc.lat, v.sc.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    addBoardable(v, 'F-line streetcar', true);
    streetcars.push(v);
    setLights(v, false);
  }
}

function updateStreetcar(v, dt, d2) {
  const s = v.sc; const dir = s.dir;
  let target = 8.5;
  if (s.state === 'dwell') {
    s.dwell -= dt; target = 0; v.speed = Math.max(0, v.speed - 1.8 * dt);
    if (s.dwell <= 0) { s.state = 'run'; s.nextStop = -1; if (s.endTurn) { s.dir *= -1; s.endTurn = false; } }
  } else {
    // next stop in the direction of travel
    let sx = dir > 0 ? s.x1 : s.x0, isEnd = true;
    for (const st of s.stops) { const ahead = (st - s.x) * dir; if (ahead > -0.4 && ahead < (sx - s.x) * dir && st !== s.lastStop) { sx = st; isEnd = false; } }
    const dist = (sx - s.x) * dir;
    const brakeD = v.speed * v.speed / (2 * 1.1) + 2;
    if (dist < brakeD) target = Math.max(0.5, Math.sqrt(2 * 1.1 * Math.max(0, dist)));
    if (dist < 0.8 && v.speed < 1.2) { s.state = 'dwell'; s.dwell = isEnd ? 9 : 5.5; s.endTurn = isEnd; s.lastStop = isEnd ? null : sx; v.speed = 0; if (d2 < 120 * 120 && G.audio) G.audio.sfx('bell'); }
  }
  // other vehicles ahead
  const gap = streetcarGap(v);
  if (gap < 12) target = Math.min(target, Math.max(0, (gap - 5) * 0.8));
  // never sit blocked for long: after ~10 s of being held up mid-line, creep on (cars give way / impatience clears the rest)
  if (target < 0.3 && s.state === 'run' && gap < 12) { s.blockT = (s.blockT || 0) + dt; if (s.blockT > 10 && gap > 0.5) target = 1.4; } else s.blockT = 0;
  v.speed += clamp(target - v.speed, -2.2 * dt, 1.1 * dt);
  s.x += dir * v.speed * dt;
  const wantLat = s.dir * -1.35;
  s.lat += (wantLat - s.lat) * Math.min(1, dt * 0.8);
  const o = v.obj, zz = s.z + s.lat;
  o.position.x = s.x; o.position.z = zz;
  v.heading = s.dir > 0 ? Math.PI / 2 : -Math.PI / 2; o.rotation.order = 'YXZ'; o.rotation.y = v.heading;
  // follow the hill: pitch to the slope under the car's ends and sit on the highest of ends-average / middle so neither end digs in
  const half = (v.def.len || 14.4) * 0.5 - 1.2, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const gf = W.groundAt(s.x + sh * half, zz + ch * half), gb = W.groundAt(s.x - sh * half, zz - ch * half), gm = W.groundAt(s.x, zz);
  const ty = Math.max((gf + gb) * 0.5, gm) + 0.02, tp = -Math.atan2(gf - gb, half * 2);
  o.position.y = d2 < 250 * 250 ? damp(o.position.y, ty, 10, dt) : ty;
  o.rotation.x = d2 < 250 * 250 ? damp(o.rotation.x, tp, 6, dt) : tp;
  if (d2 < 150 * 150) o.userData.animate && o.userData.animate(dt, v.speed);
}
// Cars crossing the line are the ones that give way to a streetcar, so only vehicles on the track's own line count as "ahead"
// (otherwise a tram and cross traffic can wait for each other forever).
function streetcarGap(v) {
  const s = v.sc; let gap = 1e9;
  for (let i = 0; i < vehicles.length; i++) {
    const o = vehicles[i]; if (o === v || !o.obj || o.dead) continue;
    const dx = (o.obj.position.x - v.obj.position.x) * s.dir, dz = Math.abs(o.obj.position.z - v.obj.position.z);
    if (dx > 0 && dx < 40 && dz < 2.3) {
      const oh = o.heading || 0;
      if (Math.abs(Math.sin(oh)) < 0.6 && (o.def.len || 4) < 9) continue; // crossing perpendicular: it yields to us
      gap = Math.min(gap, dx - 8.4 - (o.def.len || 4) * 0.5);
    }
  }
  const p = G.player.pos; const dx = (p.x - v.obj.position.x) * s.dir;
  if (!G.player.vehicle && dx > 0 && dx < 25 && Math.abs(p.z - v.obj.position.z) < 1.8) gap = Math.min(gap, dx - 7.5);
  return gap;
}

// ------------------------------------------------------------------------------------------------ spawning moving traffic
let spawnT = 0, nextSpawnId = 0;
function targetCars() {
  const hr = G.clock.hour; let n = 20;
  if (hr >= 23 || hr < 5) n = 7; else if (hr < 7) n = 11; else if ((hr >= 7.5 && hr < 9.5) || (hr >= 16.5 && hr < 19)) n = 26;
  if (G.weather && G.weather.rain > 0.5) n *= 0.85;
  return Math.round(n * (G.trafficScale || 1));
}
function pickKind(e) {
  const r = rnd();
  if (e.type === 'alley') return r < 0.6 ? 'hatch' : 'sedan';
  const big = e.width >= 13;
  if (r < 0.27) return 'sedan'; if (r < 0.3) return 'pickup'; if (r < 0.46) return 'suv'; if (r < 0.58) return 'hatch';
  if (r < 0.7) return 'robotaxi'; if (r < 0.78) return 'taxi'; if (r < 0.86) return 'van';
  if (r < 0.9 && big) return 'bus'; if (r < 0.93) return 'truck'; if (r < 0.96) return 'scooter'; if (r < 0.98) return 'bike';
  return 'sedan';
}

function spawnMoving() {
  const pp = G.player.pos;
  edgeGrid.query(pp.x, pp.z, 175, _s);
  if (!_s.length) return false;
  for (let tries = 0; tries < 12; tries++) {
    const smp = _s[Math.floor(rnd() * _s.length)], e = smp.e;
    if (e.type === 'alley' && rnd() < 0.8) continue;
    const d = Math.hypot(smp.x - pp.x, smp.z - pp.z);
    if (d < 70 || d > 168) continue;
    if (d < 120 && inView(smp.x, smp.z)) continue;
    const dir = rnd() < 0.5 ? 1 : -1;
    const kind = pickKind(e);
    if (e.type === 'alley' && DEFS[kind].len > 5) continue;
    const s = clamp(dir > 0 ? smp.t : e.len - smp.t, tIn(e, dir > 0 ? e.a : e.b) + 2, e.len - tIn(e, dir > 0 ? e.b : e.a) - 6);
    const A = nodes[dir > 0 ? e.a : e.b], off = laneOff(e);
    // lane position (right of travel)
    const lx = A.x + e.dx * dir * s + (-e.dz * dir) * off, lz = A.z + e.dz * dir * s + (e.dx * dir) * off;
    let clear = true;
    for (let i = 0; i < vehicles.length; i++) { const o = vehicles[i]; if (o.obj && (o.obj.position.x - lx) ** 2 + (o.obj.position.z - lz) ** 2 < 144) { clear = false; break; } }
    if (!clear) continue;
    const col = rnd() < 0.2 ? undefined : PALETTE[Math.floor(rnd() * PALETTE.length)];
    const v = makeRecord(kind, { driver: 'npc', color: (kind === 'taxi' || kind === 'robotaxi' || kind === 'bus' || kind === 'truck') ? undefined : col });
    v.driver = 'npc'; v.ai = true; v.drv = 0.85 + rnd() * 0.3; v.lat = off;
    placeVeh(v, lx, lz, Math.atan2(e.dx * dir, e.dz * dir));
    enterEdge(v, e, dir, s, true);
    v.speed = Math.min(v.vlim, 6);
    ensureDriver(v);
    return true;
  }
  return false;
}

function manageTraffic() {
  const pp = G.player.pos;
  let moving = 0;
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i];
    if (!(v.ai && !v.keep && !v.hasPlayer && !v.robotaxi)) continue;
    moving++;
    const d2 = d2p(v.obj.position.x, v.obj.position.z);
    if (d2 > 215 * 215 || (d2 > 140 * 140 && !inView(v.obj.position.x, v.obj.position.z))) { removeVeh(v); moving--; }
  }
  const tgt = targetCars();
  if (moving < tgt) { let n = 0; while (n++ < 2 && moving < tgt) { if (spawnMoving()) moving++; else break; } }
  // rental housekeeping
  if (rental && !rental.hasPlayer) {
    const d2 = d2p(rental.obj.position.x, rental.obj.position.z);
    rental.idleT += 0.25;
    if (d2 > 700 * 700 || (rental.idleT > 240 && d2 > 150 * 150)) { toast('Your rental was returned.'); removeVeh(rental); }
  } else if (rental) rental.idleT = 0;
}

// ------------------------------------------------------------------------------------------------ player interplay
let crashCool = 0;
function playerVehicleInterplay(v, dt) {
  const o = v.obj;
  // parked cars
  const r = v.def.radius || 1.4;
  if (nearParked.length) {
    const depth = parkedPush(o.position.x, o.position.z, r * 0.7);
    if (depth > 0.02) {
      const sp = Math.abs(v.speed);
      o.position.x = _pc.x; o.position.z = _pc.z;
      v.speed *= 0.45;
      if (sp > 5 && crashCool <= 0) { crashCool = 1.2; bus.emit('crash', v); if (G.audio) G.audio.tone(90, 0.25, 'sawtooth', 0.12); }
    }
  }
  // Robotaxis keep their road pose; other traffic retains the lightweight push response.
  for (let i = 0; i < vehicles.length; i++) {
    const c = vehicles[i]; if (c === v || !c.obj || c.dead || c.hasPlayer) continue;
    const dx = c.obj.position.x - o.position.x, dz = c.obj.position.z - o.position.z;
    const sp = Math.abs(v.speed);
    if (c.kind === 'robotaxi') {
      const reach = v.body.r + c.body.r;
      if (dx * dx + dz * dz >= reach * reach ||
          bodyDepth(v.body, dx, dz, Math.cos(v.heading), Math.sin(v.heading), c, _pc) <= 0.001) continue;
      o.position.x += _pc.x; o.position.z += _pc.z; v.speed *= 0.6;
      if (c.ai) { c.hold = 1.5; c.speed *= 0.3; }
    } else {
      const rr = (r + (c.def.radius || 1.4)) * 0.8;
      if (dx * dx + dz * dz >= rr * rr) continue;
      const d = Math.hypot(dx, dz) || 0.01, push = rr - d;
      if (c.kind === 'streetcar') { o.position.x -= dx / d * push; o.position.z -= dz / d * push; v.speed *= 0.4; }
      else { c.obj.position.x += dx / d * push * 0.6; c.obj.position.z += dz / d * push * 0.6; o.position.x -= dx / d * push * 0.4; o.position.z -= dz / d * push * 0.4; if (c.ai) { c.hold = 1.5; c.speed *= 0.3; } v.speed *= 0.6; }
    }
    if (sp > 4 && crashCool <= 0) { crashCool = 1.2; bus.emit('crash', v); if (G.audio) G.audio.tone(110, 0.2, 'square', 0.1); }
  }
  const npcs = G.mods.npcs;
  if (npcs && npcs.bump && Math.abs(v.speed) > 1.5) npcs.bump(o.position.x, o.position.z, r * 0.8, Math.abs(v.speed));
}

// ------------------------------------------------------------------------------------------------ queries
const _bo = { x: 0, z: 0 };
/**
 * resolveBodies(out{x,z}, r) — pushes a circle (a pedestrian or the player on foot) out of parked cars and moving vehicles.
 * Writes into `out`; returns true if it moved. Used by the player controller (below) and by npcs.js.
 */
export function resolveBodies(out, r) {
  let moved = false;
  if (nearParked.length && parkedPush(out.x, out.z, r) > 0.01) { out.x = _pc.x; out.z = _pc.z; moved = true; }
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i]; if (!v || !v.obj || v.dead || v.hasPlayer || !v.obj.visible) continue;
    const o = v.obj, dm = o.userData && o.userData.dims;
    const hl = ((dm && dm.l) || v.def.len || 4.4) * 0.5, hw = ((dm && dm.w) || 1.9) * 0.5;
    const dx = out.x - o.position.x, dz = out.z - o.position.z, R = hl + r + 0.6;
    if (dx * dx + dz * dz > R * R) continue;
    const h = v.heading != null ? v.heading : o.rotation.y, sh = Math.sin(h), ch = Math.cos(h);
    const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch, ex = hw + r, ez = hl + r;
    if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
      const px = ex - Math.abs(lx), pz = ez - Math.abs(lz);
      let ox = 0, oz = 0;
      if (px < pz) ox = (lx >= 0 ? 1 : -1) * px; else oz = (lz >= 0 ? 1 : -1) * pz;
      out.x += ox * ch + oz * sh; out.z += -ox * sh + oz * ch; moved = true;
    }
  }
  return moved;
}

export function movingNear(x, z, r) {
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i]; if (!v.obj || v.parked || Math.abs(v.speed) < 1.5) continue;
    if ((v.obj.position.x - x) ** 2 + (v.obj.position.z - z) ** 2 < r * r) return true;
  }
  return false;
}
export function nearestVehicle(x, z, r = 8) {
  let best = null, bd = r * r;
  for (const v of vehicles) { if (!v.obj) continue; const d = (v.obj.position.x - x) ** 2 + (v.obj.position.z - z) ** 2; if (d < bd) { bd = d; best = v; } }
  return best;
}

// ------------------------------------------------------------------------------------------------ update
let frameNo = 0;
/** On-screen robotaxi pickup guidance and "Get out" control. */
let exitBtn = null, exitTxt = '', taxiGuide = null;
function updateTaxiGuide() {
  const v = robo;
  const on = !!(v && !v.dead && !v.hasPlayer && (v.state === 'approach' || v.state === 'wait') && G.mode === 'outside' && !G.paused && !G.mods.races?.isRacing?.());
  if (!on && !taxiGuide) return;
  if (!taxiGuide) {
    taxiGuide = document.createElement('div'); taxiGuide.id = 'taxi-guide'; taxiGuide.className = 'hidden';
    taxiGuide.innerHTML = '<span class="taxi-arrow">➤</span><span class="taxi-guide-text"></span>';
    (document.getElementById('hud') || document.body).append(taxiGuide);
  }
  taxiGuide.classList.toggle('hidden', !on);
  if (!on) return;
  const dx = v.obj.position.x - G.player.pos.x, dz = v.obj.position.z - G.player.pos.z, d = Math.hypot(dx, dz);
  const status = v.state === 'wait'
    ? (d < 8 ? 'Robotaxi waiting here · press . to ride' : `Robotaxi waiting · ${Math.round(d)} m · follow the arrow`)
    : `Robotaxi arriving · ${Math.round(d)} m · ETA ${Math.max(5, Math.round(v.eta || d / 8.5))} s`;
  taxiGuide.querySelector('.taxi-guide-text').textContent = status;
  taxiGuide.querySelector('.taxi-arrow').style.transform = `rotate(${((input.cam.yaw - Math.atan2(dx, dz)) * 180 / Math.PI).toFixed(0)}deg)`;
}

function updateTaxiExit() {
  const v = G.player.vehicle, on = !!(v && v.robotaxi && v.state === 'trip');
  if (!on && !exitBtn) return;
  if (!exitBtn) {
    exitBtn = document.createElement('button'); exitBtn.id = 'taxi-exit'; exitBtn.type = 'button'; exitBtn.className = 'hidden';
    exitBtn.addEventListener('click', () => G.player.dismount());
    (document.getElementById('hud') || document.body).append(exitBtn);
  }
  exitBtn.classList.toggle('hidden', !on);
  if (!on) return;
  const still = Math.abs(v.speed || 0) < 1.2, txt = still ? '🚪 Get out here' : '🚕 Get out when stopped';
  exitBtn.disabled = !still;
  if (txt !== exitTxt) { exitTxt = txt; exitBtn.textContent = txt; }
}

export function update(dt) {
  if (!ready || !G.player || !G.world) return;
  frameNo++;
  updateTaxiGuide();
  updateTaxiExit();
  if (crashCool > 0) crashCool -= dt;
  const inside = G.mode === 'inside';
  const pp = G.player.pos;
  if (!inside) {
    // parked cars: refresh when the player has moved or periodically
    parkedAcc += dt;
    const moved = (pp.x - lastPX) ** 2 + (pp.z - lastPZ) ** 2;
    if (parkedAcc > 0.5 || moved > 100) { parkedAcc = 0; lastPX = pp.x; lastPZ = pp.z; refreshParked(); }
    spawnT -= dt; if (spawnT <= 0) { spawnT = 0.25; manageTraffic(); }
    // walking player vs parked and moving vehicles
    if (G.player.state === 'walk') { _bo.x = pp.x; _bo.z = pp.z; if (resolveBodies(_bo, 0.4)) { pp.x = _bo.x; pp.z = _bo.z; if (G.player.obj) G.player.obj.position.copy(pp); } }
  }
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i]; if (!v || !v.obj || v.dead) continue;
    const o = v.obj, d2 = d2p(o.position.x, o.position.z);
    if (v.hasPlayer && v.driver === 'player') { if (!inside) playerVehicleInterplay(v, dt); continue; }
    if (inside) continue;
    if (v.kind === 'streetcar') { updateStreetcar(v, dt, d2); continue; }
    if (v.robotaxi || v.state) updateRobotaxiStates(v, dt);
    if (v.ai) {
      if (v.hasPlayer) { // robotaxi with the player aboard
        if (v.state === 'trip' || v.state === 'arrived') { updateCar(v, dt, d2, frameNo + i); if (v.state === 'trip') v.tripDist = (v.tripDist || 0) + v.speed * dt; }
        continue;
      }
      if (v.state === 'wait' || v.state === 'boarding') { v.speed = 0; continue; }
      updateCar(v, dt, d2, frameNo + i);
    } else if (v.rental && v.flash > 0) { v.flash -= dt; setLights(v, Math.floor(v.flash * 4) % 2 === 0); if (v.flash <= 0) setLights(v, G.clock.daylight() < 0.5); }
    else if (v.parked && v.driverObj) v.driverObj.visible = d2 < 60 * 60;
  }
}

export function debugState() { return { vehicles: vehicles.length, parked: parkedShown, slots: slot.n, tmpl: tmpl.size, robo: !!robo, rental: !!rental, streetcars: streetcars.length, maneuvers: { ...MAN, pushed: PUSHED } }; }
