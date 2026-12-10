// Actions the Helper agent can perform. Each one drives the game the way a player would (walking via input.auto, buttons, the
// robotaxi, dialogue boxes) and resolves to {ok, note}; the note is fed back to the language model as the action's result.
import { G, bus, clockStr, money } from '../core.js';
import { closeDialogue, dialogueState, dialogueCtl } from '../ui.js';
import { setWaypoint } from '../apps/waypoint.js';
import { resolvePlace } from './places.js';
import { findPath, pathLength, follower, stopWalking } from './walker.js';
import { PHONE_ACTIONS, PHONE_ALIAS } from './phone.js';
import { weekday } from '../parties/plan.js';

// ------------------------------------------------------------------------------------------------ per-frame jobs
// Waiting is frame-driven so it freezes with the game (pause) and never outlives it.
const jobs = new Set();
export function tick(dt) {
  for (const j of [...jobs]) {
    j.t += dt;
    let r;
    try { r = j.fn(dt, j.t); } catch (e) { console.error('[agent]', e); r = 'error'; }
    if (r === undefined) r = j.ctx.cancelled ? 'cancel' : j.t > j.timeout ? 'timeout' : undefined;
    if (r !== undefined) { jobs.delete(j); j.res(r); }
  }
  return jobs.size > 0;
}
const drive = (ctx, fn, timeout = 60) => new Promise(res => jobs.add({ ctx, fn, timeout, t: 0, res }));
const until = (ctx, cond, timeout) => drive(ctx, () => (cond() ? 'ok' : undefined), timeout);
const sleep = (ctx, sec) => drive(ctx, (dt, t) => (t >= sec ? 'ok' : undefined), sec + 2);

const ok = note => ({ ok: true, note });
const fail = note => ({ ok: false, note });
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const P = () => G.player;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// ------------------------------------------------------------------------------------------------ observing the world
const itKind = it => (String(it.id).startsWith('npc:') ? 'person' : String(it.id).startsWith('door_') ? 'door' : String(it.id).startsWith('veh:') ? 'vehicle' : 'object');
function nearbyIts(radius) {
  const p = P().pos, out = [];
  for (const it of G.interact.list) {
    if (!it.pos || !it.label || (it.active && !it.active())) continue;
    const d = Math.hypot(it.pos.x - p.x, it.pos.z - p.z);
    if (d <= radius) out.push({ it, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/** Compact snapshot of the game for the model. */
export function observe() {
  const p = P(), s = G.state, d = dialogueState();
  const near = nearbyIts(25).slice(0, 8).map(({ it, d: m }) => `${it.label} (${itKind(it)}, ${Math.round(m)}m)`);
  const v = p.vehicle, w = G.weather || {};
  return {
    where: G.mode === 'inside' ? `inside ${G.interior?.name || 'a building'}` : `outside in ${G.placeName || 'San Francisco'}`,
    position: [Math.round(p.pos.x), Math.round(p.pos.z)],
    time: `${clockStr(G.clock.hour)}, ${weekday(G.clock.day)}, day ${G.clock.day}`,
    weather: w.rain > 0.15 ? 'raining' : w.target > 0.15 ? 'rain on the way' : 'dry',
    money: money(s.player.money),
    transport: v ? (v.kind === 'robotaxi' ? 'riding a robotaxi' : `in a ${v.kind || 'vehicle'}`) : 'on foot',
    nearby: near,
    dialogue: d ? { with: d.name, said: d.text.slice(0, 220), options: d.options.slice(0, 8), canType: d.free } : null,
    waypoint: G.waypoint ? G.waypoint.name : null,
  };
}

// ------------------------------------------------------------------------------------------------ helpers
function findIt(q, radius = 150, pred = () => true) {
  const nq = norm(q); if (!nq) return null;
  const qt = nq.split(' ').filter(t => t.length > 2);
  let best = null, bs = 0;
  for (const { it, d } of nearbyIts(radius)) {
    if (!pred(it)) continue;
    const l = norm(it.label), lt = l.split(' ');
    const hit = qt.filter(t => lt.some(u => u === t || u.startsWith(t) || t.startsWith(u))).length;
    const s = (l === nq ? 2 : 0) + (l.includes(nq) || nq.includes(l) ? 1 : 0) + hit / Math.max(1, qt.length) - d / 5000;
    if (hit && s > bs) { bs = s; best = it; }
  }
  return best;
}
const nameOf = x => x.label || x.name || 'there';

/** Where a request points: a nearby person/object first, otherwise a place on the map. */
function resolveTarget(q) {
  const it = findIt(q, 120, i => !/^(door_|veh:)/.test(String(i.id)));
  if (it) return { x: it.pos.x, z: it.pos.z, name: nameOf(it), it, live: () => it.pos };
  const p = resolvePlace(q);
  return p ? { ...p } : null;
}

const argPlace = a => a.place ?? a.destination ?? a.to ?? a.where ?? a.location ?? a.target ?? a.name ?? '';

async function goto(ctx, dest, { stop = 1.8, live = null } = {}) {
  const me = P();
  if (me.vehicle) return fail('the player is in a vehicle; they cannot walk until they get out');
  closeDialogue();
  await until(ctx, () => !me.locked, 6);
  if (G.mode === 'inside' && dist(me.pos, dest) > 120) { // the target is out in the city: use the door first
    const r = await ACTIONS.leave({}, ctx);
    if (!r.ok) return r;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    if (ctx.cancelled) return fail('cancelled');
    const from = { x: me.pos.x, z: me.pos.z };
    if (dist(from, live ? live() : dest) <= stop) return ok('already there');
    let path;
    if (G.mode === 'inside') path = [from, { x: dest.x, z: dest.z }];
    else {
      ctx.status(`planning a route to ${nameOf(dest)}…`);
      path = await findPath(from.x, from.z, dest.x, dest.z, () => ctx.cancelled);
      if (ctx.cancelled) return fail('cancelled');
      if (!path) return fail(`there is no walkable route to ${nameOf(dest)}`);
    }
    const len = pathLength(path), run = len > 120;
    ctx.status(`walking to ${nameOf(dest)} (${Math.round(len)} m)`);
    const step = follower(path, { stop, run, live });
    const r = await drive(ctx, dt => step(dt), len / (run ? 5.5 : 3) + 30);
    stopWalking();
    if (r === 'ok') return ok(`reached ${nameOf(dest)}`);
    if (r === 'taken') return fail('the player took over the controls');
    if (r === 'cancel') return fail('cancelled');
    if (r === 'timeout') return fail(`took too long to reach ${nameOf(dest)}`);
    // 'stuck': replan once from wherever we ended up
  }
  return fail(`got stuck on the way to ${nameOf(dest)}`);
}

const stopFor = d => (d.kind === 'park' || d.kind === 'district' || d.kind === 'landmark' ? 8 : 1.8);
const describeDialogue = () => { const d = dialogueState(); return d ? ` ${d.name} says: "${d.text.slice(0, 200)}" Options: ${d.options.map((o, i) => `${i + 1}) ${o}`).join(' ')}${d.free ? ' (you can also type a line)' : ''}` : ''; };

// ------------------------------------------------------------------------------------------------ actions
export const ACTIONS = {
  async walk_to(a, ctx) {
    const q = argPlace(a), d = resolveTarget(q);
    if (!d) return fail(`"${q}" is not a place or person in this game's San Francisco; it is out of scope`);
    const r = await goto(ctx, d, { stop: d.it ? 2 : stopFor(d), live: d.live });
    return r;
  },

  async enter(a, ctx) {
    const W = G.world, q = argPlace(a);
    if (G.mode === 'inside') return ok(`already inside ${G.interior?.name || 'a building'}`);
    if (P().vehicle) return fail('get out of the vehicle first');
    let door, name;
    if (q) {
      const p = resolvePlace(q);
      if (!p) return fail(`"${q}" is not a place in this game; it is out of scope`);
      if (p.building == null) return fail(`${p.name} is not a building you can go inside`);
      door = G.interact.list.find(i => i.id === 'door_' + p.building); name = p.name;
    } else {
      door = nearbyIts(200).find(({ it }) => String(it.id).startsWith('door_'))?.it; name = door && door.label;
    }
    if (!door) return fail('could not find a door to go through');
    const r = await goto(ctx, { x: door.pos.x, z: door.pos.z, name }, { stop: 1.8 });
    if (!r.ok) return r;
    if (door.active && !door.active()) return fail(`${name} cannot be entered right now`);
    door.act();
    const e = await until(ctx, () => G.mode === 'inside', 8);
    if (e !== 'ok') return fail(`${name} did not let the player in (it may be closed right now)`);
    await until(ctx, () => !P().locked, 4);
    return ok(`now inside ${G.interior?.name || name}`);
  },

  async leave(a, ctx) {
    const me = P();
    if (G.mode === 'inside') {
      const door = G.interact.list.find(i => i.id === 'exit_door');
      if (!door) return fail('cannot find the way out');
      const r = await goto(ctx, { x: door.pos.x, z: door.pos.z, name: 'the exit' }, { stop: Math.max(1, (door.r || 1.5) * 0.6) });
      if (!r.ok) return r;
      door.act();
      const e = await until(ctx, () => G.mode === 'outside', 6);
      if (e !== 'ok') return fail('could not get out');
      await until(ctx, () => !me.locked, 4);
      return ok('now outside');
    }
    if (me.vehicle) return me.dismount() ? ok('got out of the vehicle') : fail(me.vehicle.kind === 'robotaxi' ? 'the robotaxi is still moving; try again once it has stopped' : 'could not get out right now');
    return ok('already on foot, outside');
  },

  async taxi_to(a, ctx) {
    const q = argPlace(a), dest = resolvePlace(q);
    if (!dest) return fail(`"${q}" is not a place in this game's San Francisco; it is out of scope`);
    const T = G.mods.traffic, me = P();
    if (!T?.callRobotaxi || !T.robotaxiTo) return fail('robotaxis are offline');
    if (dist(me.pos, dest) < 70 && !me.vehicle) return ACTIONS.walk_to({ place: q }, ctx);
    if (G.mode === 'inside') { const r = await ACTIONS.leave({}, ctx); if (!r.ok) return r; }
    let v = me.vehicle;
    if (v && v.kind !== 'robotaxi') return fail('the player is in another vehicle; get out first');
    if (!v) {
      ctx.status('calling a robotaxi…');
      v = T.callRobotaxi();
      if (!v) return fail('no robotaxi service here');
      const w = await until(ctx, () => v.dead || v.state === 'wait', 180);
      if (w !== 'ok' || v.dead) return fail('the robotaxi never arrived');
      const r = await goto(ctx, { x: v.obj.position.x, z: v.obj.position.z, name: 'the robotaxi' }, { stop: 4, live: () => v.obj.position });
      if (!r.ok) return r;
      if (v.dead || v.state !== 'wait' || !v.interact) return fail('the robotaxi left before the player got in');
      v.interact.act();
      if (me.vehicle !== v) return fail('could not get into the robotaxi');
    }
    closeDialogue();
    if (!T.robotaxiTo({ x: dest.x, z: dest.z, name: dest.name })) return fail('the robotaxi could not route there');
    ctx.status(`riding to ${dest.name}…`);
    const e = await until(ctx, () => P().vehicle !== v, 600);
    if (v.bailed) return fail('the player got out of the robotaxi before it arrived');
    return e === 'ok' ? ok(`arrived at ${dest.name} by robotaxi`) : fail('the ride was interrupted');
  },

  async use(a, ctx) {
    const q = a.target ?? a.place ?? a.object ?? '';
    const it = q ? findIt(q, 150) : P().candidate;
    if (!it) return fail(q ? `nothing called "${q}" is nearby` : 'there is nothing to interact with here');
    const r = await goto(ctx, { x: it.pos.x, z: it.pos.z, name: nameOf(it) }, { stop: Math.max(1.2, (it.r || 2.5) * 0.6), live: () => it.pos });
    if (!r.ok) return r;
    if (it.active && !it.active()) return fail(`${nameOf(it)} is not available right now`);
    (it.act || it.talk)?.call(it);
    await sleep(ctx, 0.8);
    return ok(`used ${nameOf(it)}.${describeDialogue()}`);
  },

  async talk(a, ctx) {
    const q = a.target ?? a.person ?? a.place ?? '';
    const isNpc = i => String(i.id).startsWith('npc:');
    const it = q ? findIt(q, 150, isNpc) : nearbyIts(40).find(({ it: i }) => isNpc(i))?.it;
    if (!it) return fail(q ? `no one called "${q}" is nearby` : 'there is nobody nearby to talk to');
    const r = await goto(ctx, { x: it.pos.x, z: it.pos.z, name: nameOf(it) }, { stop: 2, live: () => it.pos });
    if (!r.ok) return r;
    if (!it.talk) return fail(`${nameOf(it)} does not want to talk`);
    it.talk();
    await sleep(ctx, 0.6);
    return ok(`talking with ${nameOf(it)}.${describeDialogue()}`);
  },

  async say(a, ctx) {
    const dlg = dialogueCtl(), text = String(a.text ?? a.message ?? a.line ?? '').slice(0, 140);
    if (!dlg) return fail('the player is not in a conversation');
    if (!dlg.opts.free || !text) return fail('this conversation has no text box; use choose with one of the options');
    const before = dlg.text;
    dlg.freeText(text);
    await until(ctx, () => dialogueCtl() !== dlg || dlg.text !== before, 20);
    return ok(`said "${text}".${describeDialogue()}`);
  },

  async choose(a, ctx) {
    const dlg = dialogueCtl(), opt = a.option ?? a.choice ?? a.index ?? a.label;
    if (!dlg) return fail('there is no conversation open');
    const list = dlg.options;
    let c = null;
    const n = Number(opt);
    if (Number.isInteger(n) && n >= 1 && n <= list.length) c = list[n - 1];
    else { const q = norm(opt); c = list.find(o => norm(o.label) === q) || list.find(o => norm(o.label).includes(q) || (q && q.includes(norm(o.label)))); }
    if (!c) return fail(`no such option. Options: ${list.map((o, i) => `${i + 1}) ${o.label}`).join(' ')}`);
    dlg.choose(c);
    await sleep(ctx, 0.8);
    return ok(`chose "${c.label}".${describeDialogue() || ' The conversation ended.'}`);
  },

  async end_dialogue() { closeDialogue(); return ok('conversation closed'); },

  async press(a) {
    const b = String(a.button ?? a.key ?? '').toLowerCase();
    if (!['talk', 'act', 'stop', 'bag'].includes(b)) return fail('button must be talk, act, stop or bag');
    bus.emit('btn', b);
    return ok(`pressed ${b}`);
  },

  async wait(a, ctx) {
    const s = Math.max(1, Math.min(20, Number(a.seconds ?? a.secs ?? 3) || 3));
    ctx.status(`waiting ${s}s…`);
    await sleep(ctx, s);
    return ok(`waited ${s}s`);
  },

  async waypoint(a) {
    const q = argPlace(a), d = resolveTarget(q);
    if (!d) return fail(`"${q}" is not a place in this game; it is out of scope`);
    setWaypoint(d.x, d.z, d.name);
    return ok(`waypoint set to ${d.name}`);
  },
};

const ALIAS = {
  go_to: 'walk_to', goto: 'walk_to', walk: 'walk_to', go: 'walk_to', run_to: 'walk_to', taxi: 'taxi_to', robotaxi: 'taxi_to', robotaxi_to: 'taxi_to', call_taxi: 'taxi_to',
  go_inside: 'enter', enter_building: 'enter', exit: 'leave', get_out: 'leave', exit_building: 'leave', interact: 'use', talk_to: 'talk', speak: 'say', reply: 'say',
  select: 'choose', pick: 'choose', option: 'choose', close_dialogue: 'end_dialogue', set_waypoint: 'waypoint', navigate: 'waypoint', press_button: 'press', sleep: 'wait',
  ...PHONE_ALIAS,
};
Object.assign(ACTIONS, PHONE_ACTIONS);
export const ACTION_NAMES = Object.keys(ACTIONS);
export const isAction = k => typeof k === 'string' && !!(ACTIONS[k.toLowerCase()] || ALIAS[k.toLowerCase()]);
const helpers = { until, sleep };

/** Runs one action object from the model. Never throws. ctx.confirmed lets a risky action (send_text) go through. */
export async function runAction(a, ctx) {
  const raw = String(a?.do ?? a?.action ?? a?.type ?? a?.name ?? '').toLowerCase().replace(/[\s-]+/g, '_');
  const name = ACTIONS[raw] ? raw : ALIAS[raw];
  if (!name) return { do: raw || '?', ...fail('unknown action; use only the listed actions') };
  try { return { do: name, ...(await ACTIONS[name](a, ctx, helpers)) }; }
  catch (e) { console.error('[agent]', name, e); return { do: name, ...fail('something went wrong') }; }
}

export function halt() { stopWalking(); }
