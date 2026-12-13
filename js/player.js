// Player controller: walking, driving/riding/passenger, interaction targeting, orbit camera.
import * as THREE from 'three';
import { G, clamp, damp, angDiff, TAU, bus, dist2 } from './core.js';
import { input } from './input.js';
import { setPrompt, closeDialogue, dialogueOpen, toast } from './ui.js';
import { updatePointAndShoot } from './apps/camera.js';
import { followCrossSlope, followSandJump } from './entities/vehicle-ground.js';

const WALK = 4, RUN = 7.2;
const _col = { x: 0, z: 0 };
const _tmp = new THREE.Vector3(), _fpos = new THREE.Vector3(), _flook = new THREE.Vector3();
let scanT = 0, cand = null, camPos = null, camTarget = null, camInit = false, focusOn = false;
let danceButton = null, danceUiVisible = null, danceUiOn = null;

// Interactable registry. Modules add objects:
// {id, pos:{x,z}(live), r, label, talkLabel, actLabel, talk(), act(), active():bool}
G.interact = {
  list: [],
  add(i) { this.list.push(i); return i; },
  remove(i) { const k = this.list.indexOf(i); if (k >= 0) { this.list[k] = this.list[this.list.length - 1]; this.list.pop(); } },
};

export const player = G.player = {
  pos: new THREE.Vector3(), heading: 0, speed: 0, vx: 0, vz: 0, obj: null,
  state: 'walk', vehicle: null, locked: false, lockReason: '', held: null, dancing: false, danceRate: 1,
  space() { return G.mode === 'inside' && G.interior ? G.interior : G.world; },
  teleport(x, z, heading, y) {
    const sp = this.space(); this.pos.set(x, y ?? (sp.groundAt ? sp.groundAt(x, z) : 0), z);
    if (heading != null) this.heading = heading; this.vx = this.vz = 0; this.speed = 0;
    if (this.obj) { this.obj.position.copy(this.pos); this.obj.rotation.y = this.heading; }
    camInit = false;
  },
  setPose(p) { const u = this.obj && this.obj.userData; if (u && u.setPose) u.setPose(p); },
  lock(reason, pose) { this.locked = true; this.lockReason = reason || ''; if (pose) this.setPose(pose); },
  unlock() { this.locked = false; this.lockReason = ''; if (this.state === 'walk' || this.state === 'inside') this.setPose('stand'); },

  /** board(veh, {driver:true, seat:0, kind:'vehicle'|'horse'}) */
  board(veh, o = {}) {
    if (this.vehicle || !veh || !veh.obj) return false;
    const driver = o.driver !== false;
    const isHorse = o.kind === 'horse' || veh.kind === 'horse';
    const isSkateboard = veh.kind === 'skateboard';
    const u = veh.obj.userData || {};
    const seat = isHorse ? (u.saddle || { x: 0, y: 1.4, z: 0 }) : ((u.seats && (u.seats[o.seat ?? (driver ? 0 : 1)] || u.seats[0])) || { x: 0, y: 0.6, z: 0 });
    veh.obj.add(this.obj); this.obj.position.set(seat.x, seat.y, seat.z); this.obj.rotation.set(0, 0, 0);
    this.setPose(isSkateboard ? 'skateboard' : isHorse ? 'ride' : (driver ? (veh.kind === 'bike' ? 'cycle' : 'drive') : 'sit'));
    this.vehicle = veh; this.state = isHorse ? 'ride' : (driver ? 'drive' : 'passenger');
    if (isSkateboard) this.state = 'ride';
    if (driver) veh.driver = 'player'; veh.hasPlayer = true;
    input.cam.dist = Math.max(input.cam.dist, isSkateboard ? 8 : isHorse ? 7 : 11);
    veh.onBoard && veh.onBoard(driver);
    if (isSkateboard) G.mods.skateboard?.onBoard?.(veh);
    bus.emit('player:board', veh);
    return true;
  },
  canDismount() { const v = this.vehicle; return !v || !v.canExit || v.canExit() ; },
  dismount(force) {
    const v = this.vehicle; if (!v) return;
    if (!force && Math.abs(v.speed || 0) > 4) { toast('Slow down first!'); return false; }
    if (!force && v.canExit && !v.canExit()) { toast(v.noExitMsg || "You can't get out right now."); return false; }
    const h = v.heading ?? 0, rx = -Math.cos(h), rz = Math.sin(h);
    const w = G.world;
    let ex = v.obj.position.x + rx * 2.4, ez = v.obj.position.z + rz * 2.4;
    if (w && (w.isWater(ex, ez))) { ex = v.obj.position.x - rx * 2.4; ez = v.obj.position.z - rz * 2.4; }
    (G.mode === 'inside' && G.interior ? G.interior.group : G.worldGroup).add(this.obj);
    this.obj.rotation.set(0, h, 0);
    const sp = this.space(); this.pos.set(ex, sp.groundAt ? sp.groundAt(ex, ez) : 0, ez); this.heading = h;
    if (v.driver === 'player') v.driver = null; v.hasPlayer = false;
    this.vehicle = null; this.state = G.mode === 'inside' ? 'inside' : 'walk'; this.speed = 0; this.vx = this.vz = 0;
    this.setPose('stand');
    v.onExit && v.onExit();
    if (v.kind === 'skateboard') G.mods.skateboard?.onExit?.(v);
    bus.emit('player:dismount', v);
    return true;
  },
  get candidate() { return cand; },
};

export function initPlayer() {
  const hero = G.models.makeHero();
  player.obj = hero;
  G.worldGroup.add(hero);
  bus.on('btn', onBtn);
  bus.on('btn:release', name => { if (name === 'stop') finishItemStop(false); });
  bus.on('btn:cancel', name => { if (name === 'stop') cancelItemStop(); });
  bus.on('state:loaded', cancelItemStop);
  bus.on('game:start', cancelItemStop);
  bus.on('key:camreset', () => { input.cam.pitch = 0.42; input.cam.dist = 9; });
}

function onBtn(name) {
  if (!G.started || G.paused) return;
  const open = dialogueOpen();
  if (G.uiBusy() && !open) return;
  if (name === 'stop') {
    if (G.mods.skateboard?.handleButton(name)) return;
    if (open) return closeDialogue();
    if (player.vehicle) return void player.dismount();
    if (G.mods.apps && G.mods.apps.arActive && G.mods.apps.arActive()) return void G.mods.apps.removeHeadset();
    if (!player.locked && G.mods.items?.heldItem?.()) {
      if (!input.held.stop) return void G.mods.items.putAway();
      cancelItemStop();
      itemStop = { uid: G.mods.items.heldItem().uid, timer: setTimeout(() => finishItemStop(true), 600) };
      return;
    }
    bus.emit('player:no');
    return;
  }
  if (player.locked) { bus.emit('locked:btn', name); return; }
  if (open) return;
  const m = G.mods;
  if (name === 'dance') { toggleDance(); return; }
  if (m.skateboard?.handleButton(name)) return;
  if (name === 'bag') { return m.items && m.items.openBag ? m.items.openBag() : toast('Your bag is empty.'); }
  const driving = player.state === 'drive' || player.state === 'ride';
  if (name === 'talk') {
    // while driving a lit vehicle the top button is always the headlight switch; talk-only targets fall through to the right button
    if (driving && m.headlights && m.headlights.toggle && m.headlights.toggle()) return;
    if (cand && cand.talk) return void cand.talk();
    if (driving) bus.emit('player:honk'); else bus.emit('player:hello');
    return;
  }
  if (name === 'act') {
    if (cand && cand.act) return void cand.act();
    if (cand && cand.talk) return void cand.talk();
    if (driving) { bus.emit('player:honk'); return; }
    if (m.items && m.items.useHeld) m.items.useHeld();
  }
}

export function danceVenue() {
  if (G.mode !== 'inside') return null;
  if (G.interior?.party) return 'party';
  return G.mods.club?.api?.danceVenue?.() ? 'club' : null;
}

export function toggleDance() {
  const venue = danceVenue();
  if (!venue || player.locked || player.vehicle) return false;
  if (venue === 'club') {
    if (G.mods.club?.api?.tryDance?.()) return true;
    toast(G.interior?.b?.key === 'pinner_club' ? 'Step closer to the dance floor to dance.' : 'Nowhere to dance here.');
    return false;
  }
  if (player.dancing) {
    player.dancing = false; player.danceRate = 1;
    return true;
  }
  player.dancing = true;
  player.danceRate = 1;
  if (!G.interior.party.danced) {
    G.interior.party.danced = true;
    toast('💃 You start dancing! Press ; or walk to stop.');
    bus.emit('log', { icon: '💃', cat: 'party', text: 'Danced at a party' });
  }
  return true;
}

function syncDanceButton() {
  if (!danceButton) danceButton = document.getElementById('a-dance');
  if (!danceButton) return;
  const visible = !!danceVenue(), on = visible && player.dancing;
  if (visible !== danceUiVisible) {
    danceButton.classList.toggle('hidden', !visible);
    danceUiVisible = visible;
  }
  if (on !== danceUiOn) {
    danceButton.classList.toggle('on', on);
    danceUiOn = on;
  }
}

let itemStop = null;
function cancelItemStop() {
  if (itemStop) clearTimeout(itemStop.timer);
  itemStop = null;
}
function finishItemStop(drop) {
  const pending = itemStop;
  cancelItemStop();
  if (!pending || !G.started || G.paused || G.uiBusy() || player.locked || player.vehicle) return;
  const items = G.mods.items;
  if (items.heldItem()?.uid !== pending.uid) return;
  if (!drop) { items.putAway(); return; }
  if (G.mode === 'inside') { toast('Better not litter in here.'); return; }
  items.drop(pending.uid);
}

function scan() {
  const sp = player.pos; let best = null, bd = 1e9;
  const list = G.interact.list;
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (it.active && !it.active()) continue;
    const p = it.pos; const dx = p.x - sp.x, dz = p.z - sp.z;
    const d2 = dx * dx + dz * dz, r = it.r || 2.5;
    if (d2 > r * r) continue;
    let d = Math.sqrt(d2);
    if (d > 0.01) d -= ((dx * fx + dz * fz) / d) * 0.6; // prefer what you're facing
    d -= it.priority || 0;
    if (d < bd) { bd = d; best = it; }
  }
  cand = best;
}

function promptHtml() {
  if (!cand || player.locked || G.uiBusy()) return '';
  const parts = [], hl = G.mods.headlights, lamps = !!(hl && hl.available && hl.available());
  // a talk that duplicates the act (e.g. Get in / Get in) still works but isn't advertised twice
  const dup = cand.act && cand.talkLabel && cand.talkLabel === cand.actLabel;
  if (cand.talk && !lamps && !dup) parts.push(`<kbd>/</kbd> ${cand.talkLabel || 'Talk'}`);
  if (cand.act) parts.push(`<kbd>.</kbd> ${cand.actLabel || 'Use'}`);
  else if (cand.talk && lamps) parts.push(`<kbd>.</kbd> ${cand.talkLabel || 'Talk'}`);
  const head = cand.label ? `<div><b>${cand.label}</b></div>` : '';
  return head + parts.join(' &nbsp; ');
}

let placeT = 0, distAcc = 0;
export function updatePlayer(dt) {
  const P = player, busy = G.uiBusy();
  syncDanceButton();
  let ax = 0, ay = 0;
  if (!busy && !P.locked) { ax = input.axis.x; ay = input.axis.y; }
  const sp = P.space();

  if (P.state === 'walk' || P.state === 'inside') {
    const c = input.cam, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    // camera-relative: forward = (sin,cos), right = (-cos, sin)
    const dx = sy * ay - cy * ax, dz = cy * ay + sy * ax;
    const mag = Math.min(1, Math.hypot(ax, ay));
    const top = (input.run ? RUN : WALK) * (G.mode === 'inside' ? 0.85 : 1);
    const tvx = mag > 0.01 ? (dx / Math.hypot(dx, dz)) * top * mag : 0, tvz = mag > 0.01 ? (dz / Math.hypot(dx, dz)) * top * mag : 0;
    P.vx = damp(P.vx, tvx, 12, dt); P.vz = damp(P.vz, tvz, 12, dt);
    let nx = P.pos.x + P.vx * dt, nz = P.pos.z + P.vz * dt;
    if (sp.collide) { const r = sp.collide(nx, nz, 0.45); nx = r.x; nz = r.z; }
    const moved = Math.hypot(nx - P.pos.x, nz - P.pos.z);
    P.speed = moved / Math.max(dt, 1e-4);
    P.pos.x = nx; P.pos.z = nz;
    let gy = sp.groundAt ? sp.groundAt(nx, nz) : 0;
    if (sp.groundAt && P.speed > 0.4) gy = Math.max(gy, sp.groundAt(nx + Math.sin(P.heading) * 0.3, nz + Math.cos(P.heading) * 0.3)); // lead foot on a slope
    // smooth stepping down, but never sink below the ground when climbing
    P.pos.y = Math.abs(P.pos.y - gy) > 3 ? gy : Math.max(gy, damp(P.pos.y, gy, 18, dt));
    if (mag > 0.05 && P.speed > 0.3) P.heading += angDiff(P.heading, Math.atan2(P.vx, P.vz)) * Math.min(1, 14 * dt);
    if (!P.locked) {
      if (P.dancing && input.manual > 0.2) P.dancing = false;
      const u = P.obj.userData; if (u.setPose) u.setPose(P.dancing ? 'dance' : P.speed > 0.4 ? 'walk' : G.mods.kites?.flying?.() ? 'kite' : 'stand');
    }
    distAcc += moved;
    P.obj.position.copy(P.pos); P.obj.rotation.y = P.heading;
    if (P.obj.userData.animate) P.obj.userData.animate(P.dancing ? dt * P.danceRate : dt, P.speed);
  } else if (P.vehicle) {
    P.dancing = false;
    const v = P.vehicle;
    if (P.state === 'drive' || P.state === 'ride') {
      if (v.kind === 'skateboard' && G.mods.skateboard?.drive) G.mods.skateboard.drive(v, dt, ax, ay);
      else driveVehicle(v, dt, ax, ay);
    }
    P.pos.copy(v.obj.position); P.heading = v.heading; P.speed = Math.abs(v.speed || 0);
    const u = P.obj.userData; if (u.animate) u.animate(dt, P.state === 'ride' ? P.speed : 0);
    if (P.state === 'ride' && v.obj.userData.animate) v.obj.userData.animate(dt, P.speed);
  }

  if (distAcc > 5) { G.state.stats.distance += distAcc; distAcc = 0; }
  scanT -= dt; if (scanT <= 0) { scanT = 0.08; scan(); }
  setPrompt(promptHtml());
  placeT -= dt; if (placeT <= 0) { placeT = 0.6; G.placeName = G.mode === 'inside' && G.interior ? (G.interior.name || 'Inside') : (G.world.district(P.pos.x, P.pos.z) || 'San Francisco'); }
}

function driveVehicle(v, dt, steer, throttle) {
  const d = v.def || (v.def = { maxSpeed: 22, accel: 9, brake: 18, turn: 1.9, reverse: 6, len: 4 });
  if (v.kind === 'horse') {
    v.steer = damp(v.steer || 0, steer, 8, dt);
    steer = v.steer;
  }
  let s = v.speed || 0;
  if (v.noControl) { throttle = 0; steer = 0; }
  if (throttle > 0.05) s += (s < 0 ? d.brake : d.accel) * throttle * dt;
  else if (throttle < -0.05) s -= (s > 0.5 ? d.brake : d.accel * 0.6) * -throttle * dt;
  else s -= Math.sign(s) * Math.min(Math.abs(s), 3.5 * dt);
  if (input.held.stop && !v.noControl) s -= Math.sign(s) * Math.min(Math.abs(s), d.brake * 1.3 * dt);
  const lim = (input.run && d.boost ? d.boost : d.maxSpeed);
  s = clamp(s, -d.reverse, lim);
  const grip = clamp(Math.abs(s) / 5, 0, 1);
  v.heading = (v.heading || 0) - steer * d.turn * grip * Math.sign(s || 1) * dt * (1 - Math.abs(s) / (d.maxSpeed * 2.2));
  const o = v.obj;
  let nx = o.position.x + Math.sin(v.heading) * s * dt, nz = o.position.z + Math.cos(v.heading) * s * dt;
  const w = G.world;
  if (w.collide) { const r = w.collide(nx, nz, d.radius || 1.4); const pushed = Math.hypot(r.x - nx, r.z - nz); if (pushed > 0.02) { s *= 0.55; if (pushed > 0.3 && Math.abs(s) > 6) bus.emit('crash', v); } nx = r.x; nz = r.z; }
  v.speed = s;
  o.position.x = nx; o.position.z = nz;
  const half = (d.len || 4) * 0.5, sh = Math.sin(v.heading), ch = Math.cos(v.heading);
  const gf = w.groundAt(nx + sh * half, nz + ch * half), gb = w.groundAt(nx - sh * half, nz - ch * half), gc = w.groundAt(nx, nz);
  o.rotation.order = 'YXZ';
  o.rotation.y = v.heading;
  const pitch = o.rotation.x, roll = o.rotation.z;
  let gy = (gf + gb) * 0.5 * 0.5 + gc * 0.5;
  if (!v.sandAirborne) {
    o.rotation.x = damp(o.rotation.x, -Math.atan2(gf - gb, half * 2), 10, dt);
    gy = followCrossSlope(v, w, gy, dt);
  }
  if (followSandJump(v, w, gy, dt)) { o.rotation.x = pitch; o.rotation.z = roll; }
  const ud = o.userData;
  if (ud.wheels) for (let i = 0; i < ud.wheels.length; i++) ud.wheels[i].rotation.x += s * dt / (d.wheelR || 0.35);
  if (ud.steerWheels) for (let i = 0; i < ud.steerWheels.length; i++) ud.steerWheels[i].rotation.y = -steer * 0.4;
}

// ---- camera ---------------------------------------------------------------------
export function updateCamera(dt) {
  if (updatePointAndShoot()) return;
  const cam = G.camera, c = input.cam, P = player;
  const mounted = !!P.vehicle;
  if (mounted && P.vehicle.heading != null && G.time - c.lastDrag > 2.2 && !G.uiBusy()) {
    c.yaw += angDiff(c.yaw, P.vehicle.heading) * Math.min(1, 2.2 * dt);
  }
  const inside = G.mode === 'inside';
  c.max = inside ? 14 : (mounted ? 70 : 90); c.min = mounted ? 5 : 2.2;
  const dist = clamp(c.dist, c.min, c.max);
  const pitch = inside ? clamp(c.pitch, 0.7, 1.3) : c.pitch;
  const th = mounted ? 1.4 : 1.5;
  if (!camTarget) { camTarget = new THREE.Vector3(); camPos = new THREE.Vector3(); }
  _tmp.set(P.pos.x, P.pos.y + th, P.pos.z);
  if (!camInit) { camTarget.copy(_tmp); camInit = true; }
  camTarget.x = damp(camTarget.x, _tmp.x, 14, dt); camTarget.y = damp(camTarget.y, _tmp.y, 8, dt); camTarget.z = damp(camTarget.z, _tmp.z, 14, dt);
  const cp = Math.cos(pitch);
  let cx = camTarget.x - Math.sin(c.yaw) * cp * dist, cy = camTarget.y + Math.sin(pitch) * dist, cz = camTarget.z - Math.cos(c.yaw) * cp * dist;
  const sp = P.space();
  const gy = sp.groundAt ? sp.groundAt(cx, cz) : 0;
  if (cy < gy + 0.9) cy = gy + 0.9;
  const F = G.camFocus;
  if (F && inside) {
    // seated shot: just behind the player's head, looking at F; the owning module narrows the field of view
    const ex = P.pos.x, ey = P.pos.y + (F.eye ?? 1.0), ez = P.pos.z;
    let dx = F.x - ex, dz = F.z - ez; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const back = F.back ?? 1.2, side = F.side ?? 0.3;
    if (!focusOn) { focusOn = true; _fpos.copy(cam.position); _flook.copy(camTarget); }
    _fpos.x = damp(_fpos.x, ex - dx * back - dz * side, 4.5, dt); _fpos.y = damp(_fpos.y, ey + (F.up ?? 0.3), 4.5, dt); _fpos.z = damp(_fpos.z, ez - dz * back + dx * side, 4.5, dt);
    _flook.x = damp(_flook.x, F.x, 6, dt); _flook.y = damp(_flook.y, F.y, 6, dt); _flook.z = damp(_flook.z, F.z, 6, dt);
    cam.position.copy(_fpos); cam.lookAt(_flook);
    return;
  }
  focusOn = false;
  cam.position.set(cx, cy, cz);
  cam.lookAt(camTarget);
}

export function titleCamera(t) {
  const cam = G.camera, w = G.world; if (!w) return;
  const a = t * 0.05, cx = -150, cz = 150, r = 520;
  const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
  cam.position.set(x, Math.max(w.heightAt(x, z) + 70, 110), z);
  cam.lookAt(cx, 20, cz);
}
