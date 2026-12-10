// SF3AM races: framework for the vehicle + horse races (route flares, checkpoints, rival AI, HUD, rewards).
// API: init, update, list(), get(id), offer(npc), start(id, opts), abandon(), isRacing(), unlocked(id), previewRoute(id), `active` (live binding).
import { G, bus, clamp, damp, angDiff, esc, money, rng, hashStr, $ } from './core.js';
import { toast, say, fade, closeDialogue } from './ui.js';
import { input } from './input.js';
import { buildRoute, sampleRoute, speedProfile, wrapIdx, auditRoute } from './races/route.js';
import { buildVisuals } from './races/visuals.js';
import { acceptRaceChallenge, reconcileRaceUnlocks, raceReward } from './races/progress.js';

export let active = null;
const defs = new Map();
const routes = new Map();
let VEH = {
  racer: { maxSpeed: 31, boost: 39, accel: 13, brake: 26, turn: 2.2, reverse: 7, len: 4.3, radius: 1.5, wheelR: 0.34, lift: 0 },
  hotrod: { maxSpeed: 27, boost: 35, accel: 11, brake: 22, turn: 2.0, reverse: 7, len: 4.2, radius: 1.4, wheelR: 0.45, lift: 0 },
  horse: { maxSpeed: 15, boost: 21, accel: 7.5, brake: 14, turn: 2.15, reverse: 2, len: 2.4, radius: 1.0, wheelR: 0.35, lift: 0 },
  bike: { maxSpeed: 12.5, boost: 16, accel: 5.5, brake: 12, turn: 2.6, reverse: 1.5, len: 1.8, radius: 0.7, wheelR: 0.34, lift: 0 },
};
let CROWD = ['Go go go!'];
let hudEl = null, countEl = null, quitArm = 0, starting = false, lastEnd = 0;
const _s = { x: 0, z: 0, tx: 0, tz: 0, y: 0, h: 0 }, _t = { x: 0, z: 0, tx: 0, tz: 0, y: 0, h: 0 };

const ord = n => (['', '1st', '2nd', '3rd', '4th', '5th'][n] || n + 'th');
const hexNum = c => (typeof c === 'number' ? c : parseInt(String(c || '#7a2f8f').replace('#', ''), 16));
const fmtT = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const RS = () => {
  const rs = (G.state.flags.races ||= {});
  rs.won ||= {}; rs.done ||= {}; rs.best ||= {};
  return rs;
};

// ------------------------------------------------------------------ module lifecycle
export async function init() {
  let data = G.data.races;
  if (!data || !data.races) { try { const r = await fetch('data/races.json'); data = r.ok ? await r.json() : null; } catch { data = null; } }
  if (data) {
    G.data.races = data;
    if (data.vehicles) VEH = { ...VEH, ...data.vehicles };
    if (data.crowdLines) CROWD = data.crowdLines;
    for (const d of data.races || []) defs.set(d.id, d);
    buildRegistrationStands();
  }
  injectCss();
  reconcileRaceUnlocks(G.state.flags);
  hudEl = $('#race-hud');
  const hud = $('#hud');
  if (hud) {
    countEl = document.createElement('div'); countEl.id = 'race-count'; countEl.className = 'hidden'; hud.append(countEl);
  }
  bus.on('state:loaded', () => {
    reconcileRaceUnlocks(G.state.flags);
    if (active) cleanup(true);
  });
  bus.on('game:start', () => { if (active) cleanup(true); });
}

function injectCss() {
  if (document.getElementById('races-css')) return;
  const s = document.createElement('style'); s.id = 'races-css';
  s.textContent = `
#race-hud{min-width:250px;max-width:94vw;line-height:1.25;border:1px solid rgba(255,255,255,.18)}
#race-hud .rh-top{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:13px;letter-spacing:.5px;opacity:.72;transition:opacity .12s}
#race-hud .rh-top:has(.rh-quit:hover){opacity:.95}
#race-hud .rh-main{font-size:22px;margin:2px 0;opacity:.76}#race-hud .rh-main small{font-size:13px;opacity:.9;margin-left:6px;font-weight:700}
#race-hud .rh-sub{font-size:12px;opacity:.72;display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap}
#race-hud .rh-quit{pointer-events:auto;background:rgba(10,4,20,.26);border:1px solid rgba(255,255,255,.32);border-radius:99px;padding:2px 10px;font-size:11px;font-weight:700}
#race-hud .rh-arrow{display:inline-block;color:#bff0ff;font-size:16px;transition:transform .08s;text-shadow:0 0 6px rgba(79,195,255,.65)}
#race-hud .rh-bar{display:inline-block;width:46px;height:6px;border-radius:9px;background:rgba(0,0,0,.3);overflow:hidden;vertical-align:middle}
#race-hud .rh-bar i{display:block;height:100%;background:linear-gradient(90deg,#7fdcff,#ffe27a)}
#race-count{position:absolute;top:34%;left:50%;transform:translate(-50%,-50%);font-size:min(30vw,120px);font-weight:900;color:#fff;text-shadow:0 0 24px #4fc3ff,0 4px 0 rgba(75,33,136,.9);pointer-events:none;letter-spacing:2px;text-align:center;line-height:1}
#race-count small{display:block;font-size:min(7vw,26px);letter-spacing:1px;margin-top:6px;color:#ffe27a}
#race-count.pop{animation:racepop .5s ease-out}
@keyframes racepop{0%{transform:translate(-50%,-50%) scale(1.6);opacity:0}100%{transform:translate(-50%,-50%) scale(1);opacity:1}}`;
  document.head.append(s);
}

// ------------------------------------------------------------------ public queries
export const get = id => defs.get(id) || null;
export function isRacing() { return !!active; }
export function unlocked(idOrDef) {
  const d = typeof idOrDef === 'string' ? defs.get(idOrDef) : idOrDef;
  if (!d) return false;
  return !d.unlock || !!G.state.flags[d.unlock];
}
function routeFor(def) {
  if (!routes.has(def.id)) {
    let r = null;
    try { r = buildRoute(def); } catch (e) { console.warn('[races] route build failed', def.id, e); }
    routes.set(def.id, r);
  }
  return routes.get(def.id);
}
export function previewRoute(id) { const d = defs.get(id), r = d && routeFor(d); return r ? { ...auditRoute(r), laps: d.laps || 1, closed: r.closed, start: { x: r.X[0], z: r.Z[0] } } : null; }
function hostFor(def) {
  return G.mods.npcs?.named?.find(n => n.raceId === def.id) || G.mods.npcs?.byName?.(def.npcName) || null;
}

function buildRegistrationStands() {
  if (!G.models?.makeFurniture) return;
  for (const def of defs.values()) {
    if (def.stand === false) continue;
    const host = hostFor(def), post = host?.post;
    if (!post) continue;
    const h = post.heading || 0, sh = Math.sin(h), ch = Math.cos(h);
    const place = (kind, side, fwd) => {
      const o = G.models.makeFurniture(kind);
      o.position.set(post.x + ch * side + sh * fwd, G.world.groundAt(post.x, post.z) + 0.02, post.z - sh * side + ch * fwd);
      o.rotation.y = h;
      o.scale.setScalar(0.9);
      G.worldGroup.add(o);
    };
    try {
      place('table', 2.7, -0.15);
      place('cooler', 2.0, 1.5);
      place('bake_sign', 3.5, 1.8);
    } catch (e) { console.warn('[races] registration stand unavailable', def.id, e); }
  }
}

/** [{id,name,npcName,vehicle,district,reward,unlocked,won,best,x,z,startX,startZ}] for UI (Map app etc). */
export function list() {
  const rs = RS();
  return [...defs.values()].map(d => {
    const r = routeFor(d);
    const host = hostFor(d), post = host?.post || host?.pos;
    return {
      id: d.id, name: d.name, npcName: d.npcName, vehicle: d.vehicle, district: d.district,
      reward: d.reward?.money || 0, unlocked: unlocked(d), won: rs.won[d.id] || 0, best: rs.best[d.id] || null,
      x: post?.x ?? (r ? r.X[0] : 0), z: post?.z ?? (r ? r.Z[0] : 0),
      startX: r ? r.X[0] : 0, startZ: r ? r.Z[0] : 0,
    };
  });
}

// ------------------------------------------------------------------ NPC offer dialogue
export function offer(npc) {
  const def = defs.get(npc && npc.raceId);
  const name = (npc && npc.name) || 'Racer';
  if (!def) { say(name, "I don't have a race for you right now.", { portrait: '🏁' }); return; }
  if (active) { say(name, "You're in the middle of a race!", { portrait: '🏁' }); return; }
  if (!unlocked(def)) { say(name, def.lockedLine || 'Come back a bit later, rookie.', { portrait: '🏁', tag: 'Locked' }); return; }
  const rs = RS(), won = rs.won[def.id] || 0, best = rs.best[def.id];
  const r = routeFor(def);
  const laps = def.laps > 1 ? ` ${def.laps} laps.` : '';
  const dist = r ? ` About ${(r.len * (def.laps || 1) / 1000).toFixed(1)} km.${laps}` : '';
  const txt = (won ? `Back for more? ${def.intro}` : def.intro) + dist + (best ? ` Your best: ${fmtT(best)}.` : '');
  const veh = ['horse', 'bike', 'skateboard'].includes(def.vehicle) ? 'ride' : 'drive';
  say(name, txt, {
    portrait: '🏁', tag: def.name,
    choices: [
      { label: `Race! (${veh}, win ${money(def.reward?.money || 0)})`, fn: () => { start(def.id, { npc }); } },
      { label: 'Maybe later' },
    ],
  });
}

// ------------------------------------------------------------------ vehicles
function makeRaceVehicle(kind, x, z, heading, o = {}) {
  const T = G.mods.traffic, A = G.mods.animals;
  let v = null;
  try {
    v = kind === 'skateboard'
      ? null
      : kind === 'horse'
      ? A?.spawnHorse?.(x, z, { coat: o.coat || 'bay', rentable: false, race: true })
      : T?.makeRaceVehicle?.(kind, x, z, heading, { color: hexNum(o.color), race: true, ai: false, driver: null });
  } catch (e) { console.warn('[races] external vehicle failed', e); v = null; }
  if (!v || !v.obj) {
    v = null;
    try {
      const obj = kind === 'horse' ? G.models.makeAnimal('horse', { coat: o.coat || 'bay' }) : G.models.makeVehicle(kind, { color: hexNum(o.color), plate: 'SF3AM' });
      G.worldGroup.add(obj);
      v = { id: 'race_' + kind + '_' + (o.tag || 0), kind, obj, heading: 0, speed: 0, driver: null, hasPlayer: false, own: true, onBoard() { }, onExit() { } };
    } catch (e) { console.warn('[races] could not build vehicle', e); return null; }
  }
  v.race = true; v.noAI = true; v.ai = false;
  v.def = { ...(v.def || {}), ...VEH[kind] };
  v.heading = heading; v.speed = 0; v.noControl = true; v.noExitMsg = 'Hold , for two seconds (or tap Quit) to abandon the race.';
  v.canExit = () => false;
  const gy = G.world.groundAt(x, z);
  v.obj.position.set(x, gy + (v.def.lift || 0), z); v.obj.rotation.set(0, heading, 0); v.obj.rotation.order = 'YXZ';
  if (v.obj.userData.setLights) v.obj.userData.setLights(G.clock.isNight() || G.weather.rain > 0.4);
  if (v.obj.userData.setPose && kind === 'horse') v.obj.userData.setPose('idle');
  return v;
}

function addRider(v, kind, seed, color, look) {
  try {
    const p = G.models.makePerson({ female: seed % 2 === 0, seed, outfit: kind === 'horse' ? 'casual' : kind === 'bike' ? 'hoodie' : 'dj', top: hexNum(color), hat: kind === 'horse' ? 'cap' : null, hair: [0x2b1d16, 0x6b3b1e, 0xc9a35a, 0x111111][seed % 4], skin: [0xf0c8a0, 0xc68642, 0x8d5524, 0xe0ac69][seed % 4], ...(look || {}) });
    const u = v.obj.userData, seat = kind === 'horse' ? (u.saddle || { x: 0, y: 1.4, z: 0 }) : ((u.seats && u.seats[0]) || { x: 0, y: 0.6, z: 0 });
    p.position.set(seat.x, seat.y, seat.z); v.obj.add(p);
    p.userData.setPose && p.userData.setPose(kind === 'skateboard' ? 'skateboard' : kind === 'horse' || kind === 'bike' ? 'ride' : 'drive');
    v.rider = p;
  } catch { /* rider is optional */ }
}

// Rivals are scripted along the route, so hide them from traffic's player-vs-vehicle collision (it would pin the player's car in place).
function detachFromTraffic(v) {
  const list = G.mods.traffic?.vehicles;
  if (!list || v.own) return;
  const i = list.indexOf(v);
  if (i >= 0) { list[i] = list[list.length - 1]; list.pop(); }
}

// NPC traffic that would block the racing line is quietly removed (the traffic module respawns it elsewhere).
function clearCorridor(R, minDist) {
  const T = G.mods.traffic, list = T && T.vehicles; if (!list) return;
  const r = R.route, P = G.player.pos, lim = r.hw + 3.5;
  for (let i = list.length - 1; i >= 0; i--) {
    const v = list[i];
    if (!v || !v.obj || v.race || v.keep || v.hasPlayer || v.kind === 'streetcar' || v === R.veh) continue;
    const x = v.obj.position.x, z = v.obj.position.z;
    if (minDist && (x - P.x) * (x - P.x) + (z - P.z) * (z - P.z) < minDist * minDist) continue;
    let hit = !minDist && (x - P.x) * (x - P.x) + (z - P.z) * (z - P.z) < 400;
    for (let k = -4; k <= 44 && !hit; k += 2) {
      const j = wrapIdx(r, R.U + k), dx = r.X[j] - x, dz = r.Z[j] - z;
      if (dx * dx + dz * dz < lim * lim) hit = true;
    }
    if (hit) { try { T.remove(v); } catch { /* ignore */ } }
  }
}

function bumpPlayer(R) {
  const pv = R.veh, o = pv.obj;
  for (const rv of R.rivals) {
    const q = rv.v.obj, dx = o.position.x - q.position.x, dz = o.position.z - q.position.z, rr2 = R.kind === 'bike' ? 1.5 : 2.7, d2 = dx * dx + dz * dz;
    if (d2 >= rr2 * rr2) continue;
    const d = Math.sqrt(d2) || 0.01, push = (rr2 - d) * 0.5;
    o.position.x += dx / d * push; o.position.z += dz / d * push;
    if (Math.abs(pv.speed) > 6) { pv.speed *= 0.985; if (R.bumpT <= 0) { R.bumpT = 0.8; G.audio?.tone?.(120, 0.12, 'square', 0.08); } }
  }
}

function removeRaceVehicle(v) {
  if (!v) return;
  try {
    if (v.rider) { v.rider.parent && v.rider.parent.remove(v.rider); v.rider = null; }
    if (v.kind === 'horse' && !v.own) G.mods.animals?.releaseHorse?.(v);
    else if (!v.own) G.mods.traffic?.remove?.(v);
    if (v.obj && v.obj.parent) v.obj.parent.remove(v.obj);
  } catch (e) { console.warn('[races] vehicle cleanup', e); }
}

// ------------------------------------------------------------------ start
export async function start(id, opts = {}) {
  const def = defs.get(id);
  if (!def) { toast('Unknown race.'); return false; }
  if (active || starting) { toast('Finish or abandon your current race first.'); return false; }
  if (!G.started || G.mode === 'inside') { toast('Head outside to race.'); return false; }
  if (!opts.force && !unlocked(def)) { toast(def.lockedLine || 'This race is still locked.'); return false; }
  const P = G.player;
  if (P.state === 'passenger') { toast('Get out of your ride first.'); return false; }
  if (P.locked && !opts.force) { toast("You're busy right now."); return false; }
  const route = routeFor(def);
  if (!route) { toast('That race route is unavailable.'); return false; }
  starting = true;
  const ret = { x: P.pos.x, z: P.pos.z, heading: P.heading };
  closeDialogue();
  try {
    await fade(() => {
      try { setup(def, route, ret, opts); } catch (e) { console.error('[races] setup failed', e); cleanup(true); P.teleport(ret.x, ret.z, ret.heading); }
    });
  } catch (e) { console.error('[races] start failed', e); cleanup(true); starting = false; return false; }
  starting = false;
  return !!active;
}

function slot(route, row, lane) {
  sampleRoute(route, -5 - row * 8.5, _s);
  const rx = -_s.tz, rz = _s.tx;
  return { x: _s.x + rx * lane, z: _s.z + rz * lane, h: _s.h, s: -5 - row * 8.5 };
}

function setup(def, route, ret, opts) {
  const P = G.player, w = G.world;
  if (P.vehicle) P.dismount(true);
  const kind = def.vehicle || 'racer', laps = Math.max(1, def.laps || 1), L = route.len, D = L * laps;
  const R = { id: def.id, def, route, kind, ret, laps, L, D, st: 'countdown', cd: 3.9, t: 0, U: 0, sP: 0, sRank: 0, lat: 0, rivals: [], nitro: 1, depleted: false, hudT: 0, reactT: 3, crowdT: 8, tauntT: 12, holdT: 0, offT: 0, cp: 0, finishedAt: 0, graceT: 0, opts, endT: 0, jumpHit: 0, news: false, bumpT: 0, clearT: 0 };
  const lapCp = Math.max(2, Math.round(L / (def.cpEvery || 120)));
  R.spacing = L / lapCp; R.ncp = lapCp * laps; R.lapCp = lapCp;
  R.cpS = new Float32Array(R.ncp); R.cpX = new Float32Array(R.ncp); R.cpZ = new Float32Array(R.ncp);
  for (let k = 0; k < R.ncp; k++) { R.cpS[k] = (k + 1) * R.spacing; sampleRoute(route, R.cpS[k], _t); R.cpX[k] = _t.x; R.cpZ[k] = _t.z; }
  R.cpRad = route.hw + (kind === 'horse' ? 7 : 8);
  active = R;
  const lapCpPos = []; for (let k = 0; k < lapCp; k++) lapCpPos.push((k + 1) * R.spacing);
  R.jumpS = [];
  if (def.jumps) { const { count, from = 0.1, to = 0.92 } = def.jumps; for (let i = 0; i < count; i++) R.jumpS.push(L * (from + (to - from) * (count === 1 ? 0.5 : i / (count - 1)))); }
  R.vis = buildVisuals(route, { cpPos: lapCpPos, finishS: D, jumpS: R.jumpS, flareEvery: def.flareEvery });
  w.addDynamic ? w.addDynamic(R.vis.group) : G.worldGroup.add(R.vis.group);

  // player vehicle
  const LANE = kind === 'skateboard' ? 0.8 : kind === 'bike' ? 1.3 : 2.4;
  const ps = slot(route, 0, -LANE);
  const veh = makeRaceVehicle(kind, ps.x, ps.z, ps.h, { color: '#7a2f8f', coat: 'bay', tag: 'player' });
  if (!veh) throw new Error('no vehicle');
  P.teleport(ps.x, ps.z, ps.h);
  P.board(veh, { driver: true, kind: kind === 'horse' ? 'horse' : 'vehicle' });
  veh.speed = 0; veh.noControl = true;
  R.veh = veh; R.vBase = { boost: veh.def.boost };
  R.U = route.closed ? Math.round(ps.s / route.step) : 0;
  clearCorridor(R, 0);
  input.cam.yaw = ps.h; input.cam.pitch = 0.3; input.cam.dist = Math.max(input.cam.dist, kind === 'skateboard' ? 8 : kind === 'horse' || kind === 'bike' ? 7 : 11);

  // rivals
  const rivalDefs = [def.rival, ...(def.field || [])].filter(Boolean);
  rivalDefs.forEach((rd, i) => {
    const row = [0, 1, 1, 2][i] ?? 2, lane = i % 2 === 0 ? LANE : -LANE;
    const sl2 = slot(route, row, lane);
    const rk = rd.vehicle || kind;
    const v = makeRaceVehicle(rk, sl2.x, sl2.z, sl2.h, { color: rd.color, coat: rd.coat, tag: 'rival' + i });
    if (!v) return;
    detachFromTraffic(v);
    addRider(v, rk, hashStr(rd.name || 'r' + i), rd.color, rd.look);
    const skill = clamp(rd.skill ?? 0.7, 0.3, 1);
    const top = v.def.maxSpeed * (0.7 + 0.3 * skill);
    const aLat = (rk === 'horse' ? 9 : rk === 'bike' ? 7 : 10) + 8 * skill;
    R.rivals.push({
      name: rd.name || 'Rival', v, skill, top, s: sl2.s, vel: 0, lane, heading: sl2.h, finished: false, finishT: 0, main: i === 0,
      prof: speedProfile(route, { vmax: top, vmin: Math.min(8, top * 0.5), aLat, decel: v.def.brake * 0.6 }),
    });
  });
  setHud(true);
  countdownText('', '');
  acceptRaceChallenge(G.state.flags, def.id);
  bus.emit('race:start', { id: def.id });
  G.mods.npcs?.reactTo?.(ps.x, ps.z, 60, 'race');
  toast(`🏁 ${def.name}: ${kind === 'horse' ? 'mount up' : kind === 'bike' ? 'clip in' : kind === 'skateboard' ? 'helmet on, wheels ready' : 'start your engines'}!`);
}

// ------------------------------------------------------------------ HUD
function setHud(on) {
  if (!hudEl) return;
  if (!on) { hudEl.classList.add('hidden'); hudEl.innerHTML = ''; hudEl._built = false; if (countEl) countEl.classList.add('hidden'); return; }
  const R = active;
  hudEl.innerHTML = `<div class="rh-top"><span class="rh-name">🏁 ${esc(R.def.name)}</span><button class="rh-quit" type="button">Quit</button></div>
<div class="rh-main"><b class="rh-pos">1st</b><small class="rh-of"></small><small class="rh-lap"></small><small class="rh-time">0:00.0</small></div>
<div class="rh-sub"><span class="rh-gap"></span><span class="rh-arrow">➤</span><span class="rh-cp"></span><span class="rh-boost"></span></div>`;
  hudEl.classList.remove('hidden'); hudEl._built = true;
  const q = hudEl.querySelector('.rh-quit');
  q.addEventListener('click', () => {
    if (quitArm > 0) { quitArm = 0; abandon('quit'); } else { quitArm = 2.6; q.textContent = 'Tap again to quit'; }
  });
}
function countdownText(big, small) {
  if (!countEl) return;
  if (!big) { countEl.classList.add('hidden'); return; }
  countEl.innerHTML = big + (small ? `<small>${esc(small)}</small>` : '');
  countEl.classList.remove('hidden', 'pop'); void countEl.offsetWidth; countEl.classList.add('pop');
}
function updateHud(R) {
  const q = s => hudEl.querySelector(s);
  const total = R.rivals.length + 1;
  q('.rh-pos').textContent = ord(R.place);
  q('.rh-of').textContent = '/' + total;
  const lap = R.route.closed || R.laps > 1 ? Math.min(R.laps, Math.floor(Math.max(0, R.sRank) / R.L) + 1) : 1;
  q('.rh-lap').textContent = R.laps > 1 ? `Lap ${lap}/${R.laps}` : '';
  q('.rh-time').textContent = fmtT(R.st === 'countdown' ? 0 : R.t);
  const rv = R.rivals[0];
  let gap = '';
  if (rv) { const g = R.sRank - rv.s; gap = `${esc(rv.name)} ${g >= 0 ? Math.round(g) + ' m behind' : Math.round(-g) + ' m ahead'}`; }
  if (R.lat > 30 && R.st === 'racing') gap = '⚠ Off route! Follow the blue lights';
  if (R.holdT > 0.15) gap = 'Abandoning…';
  q('.rh-gap').textContent = gap;
  q('.rh-cp').textContent = `CP ${Math.min(R.cp + 1, R.ncp)}/${R.ncp}`;
  const bst = q('.rh-boost'); bst.innerHTML = `⚡<span class="rh-bar"><i style="width:${Math.round(R.nitro * 100)}%"></i></span>`;
  const ar = q('.rh-arrow');
  if (R.cp < R.ncp) {
    const P = G.player.pos, th = Math.atan2(R.cpX[R.cp] - P.x, R.cpZ[R.cp] - P.z);
    ar.style.transform = `rotate(${((input.cam.yaw - th) * 180 / Math.PI).toFixed(0)}deg)`;
  }
}

// ------------------------------------------------------------------ update
export function update(dt) {
  if (quitArm > 0) { quitArm -= dt; if (quitArm <= 0) { const q = hudEl && hudEl.querySelector('.rh-quit'); if (q) q.textContent = 'Quit'; } }
  const R = active; if (!R) return;
  R.vis.update(G.time);
  if (R.st === 'closing') return;
  if (R.st === 'countdown') {
    R.cd -= dt;
    const n = Math.ceil(R.cd);
    if (R.cd > 0) {
      if (n <= 3 && n !== R.shown) { R.shown = n; countdownText(String(n), R.def.name); G.audio?.sfx('beep'); }
    } else {
      R.st = 'racing'; R.veh.noControl = false; countdownText('GO!', ''); G.audio?.sfx('go');
      setTimeout(() => { if (active === R && R.st === 'racing') countdownText('', ''); }, 900);
    }
    placeRivals(R, dt, false);
    trackPlayer(R); computeRank(R);
    R.hudT -= dt; if (R.hudT <= 0) { R.hudT = 0.12; updateHud(R); }
    return;
  }
  if (!G.world) return;
  R.t += R.st === 'racing' || R.st === 'finishing' ? dt : 0;
  if (R.st === 'racing') {
    stamina(R, dt);
    trackPlayer(R);
    assistPlayer(R, dt);
    passCheckpoints(R);
    computeRank(R);
    placeRivals(R, dt, true);
    R.bumpT -= dt; bumpPlayer(R);
    R.clearT -= dt; if (R.clearT <= 0) { R.clearT = 0.4; clearCorridor(R, 24); }
    ambience(R, dt);
    // hold ',' to abandon
    if (input.held.stop && G.player.vehicle) { R.holdT += dt; if (R.holdT > 1.7) { abandon('hold'); return; } } else R.holdT = Math.max(0, R.holdT - dt * 2);
    if (R.cp >= R.ncp) { finishRace(R, false); return; }
    // all rivals done and player lagging: end after a grace period
    if (R.rivals.length && R.rivals.every(r => r.finished)) { R.graceT += dt; if (R.graceT > 45) { finishRace(R, true); return; } }
  } else if (R.st === 'finishing') {
    placeRivals(R, dt, true);
    const v = R.veh; v.speed *= Math.max(0, 1 - 1.4 * dt);
    R.endT -= dt;
    if (R.endT <= 0) { R.st = 'closing'; closeOut(R); }
  }
  jumpPlayer(R);
  R.hudT -= dt; if (R.hudT <= 0) { R.hudT = 0.12; updateHud(R); }
}

function assistPlayer(R, dt) {
  const v = R.veh, r = R.route;
  if (!v?.obj || v.noControl || R.lat >= 24) return;
  sampleRoute(r, R.sP, _s);
  const dx = _s.x - v.obj.position.x, dz = _s.z - v.obj.position.z, lateral = Math.hypot(dx, dz);
  if (lateral < 1) return;
  const targetHeading = _s.h;
  if (R.kind === 'horse') {
    const strength = clamp((lateral - 1.2) / 8, 0, 0.55);
    v.heading += angDiff(v.heading, targetHeading) * Math.min(1, dt * 2.8 * strength);
  } else if (Math.abs(v.speed) < 5 && input.axis.y > 0.1 && lateral > r.hw * 0.45) {
    const step = Math.min(lateral, dt * 6);
    v.obj.position.x += dx / lateral * step;
    v.obj.position.z += dz / lateral * step;
    v.heading += angDiff(v.heading, targetHeading) * Math.min(1, dt * 2.4);
    v.speed = Math.max(v.speed, 3.5);
  }
}

function stamina(R, dt) {
  const v = R.veh, d = v.def;
  const wantsBoost = input.run && Math.abs(v.speed) > 3 && !v.noControl;
  if (wantsBoost && !R.depleted) { R.nitro -= (R.kind === 'horse' ? 0.2 : 0.17) * dt; if (R.nitro <= 0.02) { R.depleted = true; R.nitro = 0.02; toast(R.kind === 'horse' ? '🐎 Your horse is winded' : R.kind === 'bike' ? '🦵 Your legs are burning' : '⚡ Boost empty'); } }
  else R.nitro = Math.min(1, R.nitro + (wantsBoost ? 0 : 0.08) * dt);
  if (R.depleted && R.nitro > 0.3) R.depleted = false;
  d.boost = R.depleted ? 0 : R.vBase.boost;
}

function trackPlayer(R) {
  const r = R.route, P = G.player.pos;
  let best = 1e18, bk = 0;
  for (let k = -6; k <= 38; k++) {
    const j = wrapIdx(r, R.U + k), dx = r.X[j] - P.x, dz = r.Z[j] - P.z, d = dx * dx + dz * dz + Math.abs(k) * 0.02;
    if (d < best) { best = d; bk = k; }
  }
  R.lat = Math.sqrt(best);
  if (R.lat < 45) { R.U += bk; if (!r.closed) R.U = clamp(R.U, 0, r.n - 1); }
  R.sP = R.U * r.step;
}

function passCheckpoints(R) {
  const P = G.player.pos;
  while (R.cp < R.ncp) {
    const dx = R.cpX[R.cp] - P.x, dz = R.cpZ[R.cp] - P.z;
    if (dx * dx + dz * dz > R.cpRad * R.cpRad) break;
    R.cp++;
    if (R.cp < R.ncp) G.audio?.sfx('ui');
    const lapIdx = R.cp % R.lapCp;
    if (R.laps > 1 && lapIdx === 0 && R.cp < R.ncp) toast(`Lap ${R.cp / R.lapCp + 1}/${R.laps}`);
  }
  const lapIdx = R.cp < R.ncp ? R.cp % R.lapCp : -1;
  R.vis.setNext(lapIdx, R.cp < R.ncp ? { x: R.cpX[R.cp], z: R.cpZ[R.cp] } : null);
}

function computeRank(R) {
  R.sRank = R.cp < R.ncp ? Math.min(R.sP, R.cpS[R.cp] + R.spacing * 0.6) : R.D;
  let ahead = 0;
  for (const rv of R.rivals) if (rv.finished || rv.s > R.sRank) ahead++;
  R.place = ahead + 1;
  if (R.st === 'countdown') { R.vis.setNext(0, { x: R.cpX[0], z: R.cpZ[0] }); }
}

function placeRivals(R, dt, go) {
  const r = R.route;
  for (const rv of R.rivals) {
    const v = rv.v, d = v.def;
    if (go) {
      if (rv.finished) { rv.vel = Math.max(0, rv.vel - 10 * dt); }
      else {
        const idx = wrapIdx(r, Math.floor(rv.s / r.step));
        let vt = rv.prof[idx];
        const gap = rv.s - R.sRank;
        vt *= clamp(1 - gap * 0.0011, 0.86, 1.06);
        if (R.st === 'finishing') vt *= 0.8;
        rv.vel += clamp(vt - rv.vel, -d.brake * 0.7 * dt, d.accel * 0.85 * dt);
      }
      rv.s += rv.vel * dt;
      if (!rv.finished && rv.s >= R.D) { rv.finished = true; rv.finishT = R.t; if (R.st === 'racing') toast(`🏁 ${rv.name} crossed the line!`); }
    }
    sampleRoute(r, rv.s + rv.vel * 0.15, _s);
    const rx = -_s.tz, rz = _s.tx, x = _s.x + rx * rv.lane, z = _s.z + rz * rv.lane;
    rv.heading += angDiff(rv.heading, _s.h) * Math.min(1, 8 * dt);
    const o = v.obj, w = G.world;
    o.position.x = x; o.position.z = z;
    const half = (d.len || 4) * 0.5, sh = Math.sin(rv.heading), ch = Math.cos(rv.heading);
    const gf = w.groundAt(x + sh * half, z + ch * half), gb = w.groundAt(x - sh * half, z - ch * half), gc = w.groundAt(x, z);
    let ty = (d.lift || 0) + (gf + gb) * 0.25 + gc * 0.5, pitch = -Math.atan2(gf - gb, half * 2);
    // hurdle arcs
    if (R.jumpS.length && rv.vel > 2) {
      const sm = ((rv.s % r.len) + r.len) % r.len;
      for (let i = 0; i < R.jumpS.length; i++) { const u = (sm - (R.jumpS[i] - 3.6)) / 7.2; if (u > 0 && u < 1) { ty = gc + 1.25 * Math.sin(Math.PI * u); pitch -= 0.25 * Math.cos(Math.PI * u); break; } }
    }
    o.position.y = damp(o.position.y, ty, 24, dt);
    o.rotation.y = rv.heading; o.rotation.x = damp(o.rotation.x, pitch, 12, dt);
    v.heading = rv.heading; v.speed = rv.vel;
    const ud = o.userData;
    if (ud.wheels) for (let i = 0; i < ud.wheels.length; i++) ud.wheels[i].rotation.x += rv.vel * dt / (d.wheelR || 0.35);
    if (ud.animate) ud.animate(dt, rv.vel);
    if (rv.v.rider && rv.v.rider.userData.animate) rv.v.rider.userData.animate(dt, 0);
  }
}

function jumpPlayer(R) {
  if (!R.jumpS.length || R.kind !== 'horse' || R.st !== 'racing') return;
  const v = R.veh, o = v.obj, sm = ((R.sP % R.L) + R.L) % R.L;
  if (R.lat > R.route.hw + 4 || Math.abs(v.speed) < 3) return;
  for (let i = 0; i < R.jumpS.length; i++) {
    const u = (sm - (R.jumpS[i] - 3.6)) / 7.2;
    if (u > 0 && u < 1) {
      o.position.y = G.world.groundAt(o.position.x, o.position.z) + 1.25 * Math.sin(Math.PI * u);
      o.rotation.x = -0.18 * Math.cos(Math.PI * u) - 0.1;
      if (u > 0.5 && R.jumpHit !== i + 1) { R.jumpHit = i + 1; G.audio?.sfx('pop'); }
      return;
    }
  }
}

function ambience(R, dt) {
  const P = G.player.pos;
  R.reactT -= dt;
  if (R.reactT <= 0) { R.reactT = 5; G.mods.npcs?.reactTo?.(P.x, P.z, 45, 'race'); }
  R.crowdT -= dt;
  if (R.crowdT <= 0) {
    R.crowdT = 9 + rng.range(0, 9);
    const line = rng.pick(CROWD), n = G.mods.npcs?.nearest?.(P.x, P.z, 50);
    if (n && n.name) toast(`${n.name}: "${line}"`); else if (rng.chance(0.5)) toast(`A passer-by shouts: "${line}"`);
  }
  R.tauntT -= dt;
  if (R.tauntT <= 0 && R.rivals[0]) {
    R.tauntT = 20 + rng.range(0, 10);
    const rv = R.rivals[0], gap = R.sRank - rv.s;
    if (gap > 60) toast(`${rv.name}: "Catch up, if you can handle it!"`); else if (gap < -60) toast(`${rv.name}: "Eat my dust!"`);
    else if (Math.abs(gap) < 15) toast(`${rv.name}: "Neck and neck!"`);
  }
}

// ------------------------------------------------------------------ finish / abandon
function finishRace(R, dnf) {
  if (R.st !== 'racing') return;
  const rivalsDone = R.rivals.filter(r => r.finished).length;
  R.placeFinal = dnf ? R.rivals.length + 1 : rivalsDone + 1;
  R.completed = !dnf; R.time = R.t; R.st = 'finishing'; R.endT = 2.6;
  R.won = !dnf && R.placeFinal === 1;
  const total = R.rivals.length + 1;
  countdownText(R.won ? '🏆' : ord(R.placeFinal), R.won ? 'You win!' : (dnf ? 'Did not finish' : `${ord(R.placeFinal)} of ${total}`));
  G.audio?.sfx(R.won ? 'win' : 'lose');
  R.veh.noControl = true;
  G.mods.npcs?.reactTo?.(G.player.pos.x, G.player.pos.z, 60, 'race');
}

export function abandon(why) {
  const R = active; if (!R || R.st === 'closing' || R.st === 'finishing') return false;
  R.st = 'closing'; R.won = false; R.completed = false; R.abandoned = true;
  closeOut(R);
  return true;
}

async function closeOut(R) {
  if (R.closing) return; R.closing = true;
  const def = R.def, P = G.player;
  let rewardMoney = 0;
  if (R.completed) {
    const rs = RS(), first = !(rs.won[def.id]);
    rs.done[def.id] = (rs.done[def.id] || 0) + 1;
    G.state.flags.races_firstRaceDone = true;
    if (def.vehicle === 'horse') G.state.flags.races_firstHorseRaceDone = true;
    if (def.vehicle === 'bike') G.state.flags.races_firstBikeRaceDone = true;
    if (!rs.best[def.id] || R.time < rs.best[def.id]) rs.best[def.id] = Math.round(R.time * 10) / 10;
    if (R.won) {
      rs.won[def.id] = (rs.won[def.id] || 0) + 1;
      const reward = raceReward(def, first ? 0 : 1);
      rewardMoney = reward.money;
      if (rewardMoney) G.addMoney(rewardMoney);
      G.state.stats.points = (G.state.stats.points || 0) + reward.points;
      G.state.stats.racesWon = (G.state.stats.racesWon || 0) + 1;
    }
    reconcileRaceUnlocks(G.state.flags);
    const saving = G.actions?.save?.(true);
    if (saving?.catch) saving.catch(e => console.warn('[races] progress save failed', e));
    bus.emit('news', { title: R.won ? `${def.name}: victory!` : `${def.name} results`, body: (R.won ? def.newsWin : def.newsLose) || '' });
    const pl = R.placeFinal, tm = R.time ? ` in ${Math.floor(R.time / 60)}:${(R.time % 60).toFixed(1).padStart(4, '0')}` : '';
    bus.emit('log', {
      icon: R.won ? '🏁' : '🚦', cat: 'race', text: `Race: ${def.name} — ${R.won ? 'finished first' : pl ? `finished ${pl}${pl === 2 ? 'nd' : pl === 3 ? 'rd' : 'th'}` : 'did not win'}${tm}`,
      pts: R.won ? raceReward(def, first ? 0 : 1).points : 0, money: rewardMoney,
    });
  } else if (R.abandoned) bus.emit('log', { icon: '🚧', cat: 'race', text: `Race: ${def.name} — abandoned` });
  const res = { id: def.id, won: !!R.won, place: R.placeFinal || 0, time: R.time || 0, completed: !!R.completed };
  const ret = R.ret;
  await fade(() => {
    teardown(R, true);
    if (G.mode !== 'inside') P.teleport(ret.x, ret.z, ret.heading);
  });
  active = null;
  bus.emit('race:end', res);
  lastEnd = G.time;
  if (R.abandoned) { toast('Race abandoned.'); return; }
  const line = R.won ? def.win : def.lose;
  const sub = R.won ? ` (+${money(rewardMoney)})` : '';
  say(def.npcName || 'Race', (line || '') + sub, {
    portrait: R.won ? '🏆' : '🏁', tag: `${ord(res.place)} · ${fmtT(res.time)}`,
    choices: [{ label: R.won ? 'Thanks!' : 'Next time' }, ...(def.npcName ? [{ label: 'Rematch', fn: () => { start(def.id); } }] : [])],
  });
}

function teardown(R, keepPlayerPos) {
  setHud(false);
  const P = G.player;
  if (P.vehicle && P.vehicle === R.veh) P.dismount(true);
  if (R.vis) R.vis.dispose();
  removeRaceVehicle(R.veh);
  for (const rv of R.rivals) removeRaceVehicle(rv.v);
  R.veh = null; R.rivals = [];
}

function cleanup(silent) {
  const R = active; if (!R) return;
  try { teardown(R); } catch (e) { console.warn(e); }
  active = null; starting = false;
}
