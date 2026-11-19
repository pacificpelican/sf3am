// Pet green-cheek conure: perch in the player's apartment, idle animations + chirps, "watch" mode, and walks on your shoulder.
import * as THREE from 'three';
import { G, bus, clamp, damp, lerp, angDiff } from '../core.js';
import { say, toast } from '../ui.js';
import { input } from '../input.js';

const C = {
  it: null, group: null, perch: null, bird: null, perchTop: null, active: false, state: 'perch', t: 2, chirpT: 4, joyAcc: 0, rainT: 0, nightWarned: false,
  watching: false, panel: null, chip: null, fly: null, shoulderT: 0, flightT: 20, interacts: [], lastTreat: -1, camSaved: null, walkT: 0, sleeping: false, hop: 0,
};
const flags = () => (G.state.flags ||= {});
const name = () => flags().dogs_conureName || 'Kiwi';
const joy = () => (flags().dogs_conureJoy ??= 30);
const addJoy = d => { const f = flags(); f.dogs_conureJoy = clamp((f.dogs_conureJoy ?? 30) + d, 0, 100); };
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export function init() {
  injectCss();
  bus.on('interior:enter', onEnter);
  bus.on('interior:exit', onExit);
  bus.on('btn', n => { if (n === 'stop' && C.watching) stopWatch(); });
  bus.on('state:loaded', () => { if (C.watching) stopWatch(); if (C.state === 'shoulder' || C.state === 'flying' || C.state === 'homing') goHome(true); });
}

// ------------------------------------------------------------------------------------------------ apartment hookup
function perchSpot(it) {
  // the apartment builder may suggest a free corner; otherwise tuck the perch near the back-right corner
  const s = it.perch || (it.spots && it.spots.perch) || it.perchSpot || (it.slots && it.slots.perch) || it.conureSpot;
  if (s) return { x: s.x, z: s.z, ry: s.ry || s.rot || 0 };
  const size = it.size || { w: 10, d: 10 };
  return { x: size.w / 2 - 1.1, z: -size.d / 2 + 1.1, ry: -0.6 };
}

export function onBuilt(e) {
  const b = e && e.b, it = e && e.interior;
  if (!b || b.key !== 'player_apartment' || !it) return;
  const group = it.group || it; if (!group || !group.add) return;
  const M = G.models;
  C.it = it; C.group = group;
  if (C.perch && C.perch.parent) C.perch.parent.remove(C.perch);
  const perch = M.makeFurniture('perch'), spot = perchSpot(it);
  perch.position.set(spot.x, it.floorY || 0, spot.z); perch.rotation.y = spot.ry;
  group.add(perch); C.perch = perch;
  if (!C.bird) { C.bird = M.makeAnimal('conure'); C.bird.userData.setPose('idle'); }
  if (C.state === 'perch' || !C.bird.parent) { placeOnPerch(); }
  C.interacts = [];
  const pos = { get x() { return group.position.x + spot.x; }, get z() { return group.position.z + spot.z; } };
  C.pos = pos;
  C.interacts.push({ id: 'dogs_conure', pos, r: 2.6, label: `${name()} · green-cheek conure`, talkLabel: 'Talk to ' + name(), actLabel: 'Watch ' + name(), active: () => C.state === 'perch' && !C.watching && !!C.group, talk: () => menu(), act: () => startWatch() });
}

function placeOnPerch() {
  const bird = C.bird, perch = C.perch; if (!bird || !perch) return;
  const top = (perch.userData.perch) || { x: 0, y: 1.0, z: 0 };
  if (bird.parent) bird.parent.remove(bird);
  perch.add(bird); bird.position.set(top.x + 0.05, top.y, top.z); bird.rotation.set(0, 1.1, 0); bird.scale.setScalar(1.3);
  bird.visible = true; C.state = 'perch'; C.t = 1 + Math.random() * 2;
}

function isApt(it) { return !!it && !!C.group && it.group === C.group; }
function onEnter(it) {
  if (!isApt(it)) { if (C.state === 'perch' && C.watching) stopWatch(); return; }
  C.active = true;
  for (const i of C.interacts) G.interact?.add(i);
  if (C.state === 'shoulder' || C.state === 'flying') { goHome(); toast(`🦜 ${name()} hops home onto the perch.`); }
}
function onExit(it) {
  if (C.watching) stopWatch();
  for (const i of C.interacts) G.interact?.remove(i);
  C.active = false;
}

// ------------------------------------------------------------------------------------------------ menu / watch / walk
function menu() {
  const n = name(), j = Math.round(joy());
  const mood = j > 80 ? 'bursting with joy' : j > 55 ? 'happy' : j > 30 ? 'content' : 'a little lonely';
  chirp(); bobNow();
  const ch = [
    { label: `👀 Watch ${n}`, fn: () => startWatch() },
    { label: `🌿 Take ${n} for a walk`, fn: () => startWalk() },
    { label: '🎵 Whistle a tune', fn: () => { whistle(); addJoy(1.5); toast(`${n} whistles back!`); } },
    { label: '🍓 Offer a berry', fn: () => treat() },
    { label: 'Bye' },
  ];
  say(n, `*${n}, your green-cheek conure, tilts her head and chirps.* She seems ${mood}. (Joy ${j}%)`, { portrait: '🦜', tag: 'Conure', choices: ch });
}
function treat() {
  const f = flags(), key = G.clock.day * 10 + (G.clock.hour > 12 ? 1 : 0);
  if (C.lastTreat === key) { toast(`${name()} is stuffed. Maybe later!`); return; }
  C.lastTreat = key; addJoy(4); toast(`🍓 ${name()} nibbles the berry with delight.`); chirp(); chirp(0.25);
  f.dogs_conureTreats = (f.dogs_conureTreats || 0) + 1;
}

function startWatch() {
  if (C.watching || C.state !== 'perch' || !C.group || G.mode !== 'inside') return;
  const P = G.player, ps = C.perch.position, g = C.group;
  const room = C.it.size || { w: 10, d: 10 };
  // stand about 1.7 m in front of the perch, towards the room centre
  let dx = -ps.x, dz = -ps.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  const wx = g.position.x + ps.x + dx * 1.7, wz = g.position.z + ps.z + dz * 1.7;
  C.watching = true; C.walkT = 0;
  P.teleport(wx, wz, Math.atan2(-dx, -dz));
  P.lock('conure', 'stand');
  C.camSaved = { dist: input.cam.dist, pitch: input.cam.pitch };
  input.cam.yaw = P.heading + 0.95; input.cam.dist = 3.1; input.cam.pitch = 0.2;
  showPanel();
}
function stopWatch() {
  if (!C.watching) return;
  C.watching = false; G.player.unlock?.(); hidePanel();
  if (C.camSaved) { input.cam.dist = Math.max(C.camSaved.dist, 6); input.cam.pitch = C.camSaved.pitch; }
}

function startWalk() {
  const n = name();
  if (C.state !== 'perch' || !C.bird) return;
  if (!G.mode || G.mode !== 'inside') return;
  if ((G.weather && G.weather.rain > 0.25)) { say(n, `*${n} fluffs up and burrows into the perch.* It's raining — she refuses to go out in this!`, { portrait: '🦜', tag: 'Conure' }); return; }
  if (G.clock.isNight()) { say(n, `*${n} tucks her head under a wing.* It's dark out — she'd rather stay in tonight.`, { portrait: '🦜', tag: 'Conure' }); return; }
  stopWatch();
  const hero = G.player.obj; if (!hero) return;
  C.bird.userData.setPose('idle');
  hero.add(C.bird); shoulderPose(); C.bird.visible = true;
  C.state = 'shoulder'; C.flightT = 18 + Math.random() * 12; C.walkT = 0; C.joyAcc = 0; C.rainT = 0; C.nightWarned = false; C.chirpT = 3;
  showChip();
  toast(`🦜 ${n} hops onto your shoulder. Let's go out! (Rest button at the top-left sends her home.)`);
  chirp();
}
function shoulderPose() {
  const hero = G.player.obj, h = (hero.userData && hero.userData.height) || 1.65, b = C.bird;
  b.position.set(0.14, h * 0.8, 0.03); b.rotation.set(0, 0.55, 0); b.scale.setScalar(1.25);
}

// send the conure back to her perch (snaps if she's out of sight)
function goHome(silent) {
  if (!C.bird) return;
  hideChip(); C.fly = null;
  if (C.perch && C.perch.parent) placeOnPerch(); else { if (C.bird.parent) C.bird.parent.remove(C.bird); C.state = 'perch'; }
  if (!silent) { addJoy(4); chirp(); }
}
export function restConure() {
  if (C.state === 'perch') return;
  const n = name();
  if (G.mode === 'inside' && C.group && C.perch.parent) { goHome(); toast(`🦜 ${n} flutters back to her perch.`); return; }
  // outside: she flies up and back home on her own
  if (C.bird) { const b = C.bird; C.state = 'homing'; C.fly = { t: 0, dur: 1.8, home: true }; G.scene.attach(b); b.userData.setPose('fly'); toast(`🦜 ${n} flaps up over the rooftops and heads home.`); }
}
export function walkConure() { return startWalk(); }
export function flyNow() { if (C.state === 'shoulder' && !G.player.vehicle && G.mode === 'outside') startFlight(); else toast('She needs open sky to stretch her wings.'); }
export function isWalking() { return C.state === 'shoulder' || C.state === 'flying'; }
/** For the Bird Monitor app: her name, joy, and whether she is away from the perch (on your shoulder, flying or heading home). */
export function petInfo() { return { name: name(), joy: Math.round(joy()), out: C.state !== 'perch' }; }

// ------------------------------------------------------------------------------------------------ per-frame
export function update(dt) {
  const b = C.bird; if (!b) return;
  const t = G.time || 0;
  if (C.state === 'perch') perchFrame(dt);
  else if (C.state === 'shoulder' || C.state === 'flying') walkFrame(dt);
  else if (C.state === 'homing') homingFrame(dt);
  if (C.watching) watchFrame(dt);
}

export function chirp(vol = 1) {
  const a = G.audio; if (!a || !a.ready || a.muted) return;
  const base = 2300 + Math.random() * 900, n = 2 + ((Math.random() * 2) | 0);
  for (let i = 0; i < n; i++) setTimeout(() => { a.tone(base * (1 + i * 0.12), 0.07, 'triangle', 0.045 * vol + 0.01, 0.004); a.tone(base * (1.5 + i * 0.1), 0.05, 'sine', 0.025 * vol, 0.004); }, i * 85);
}
function whistle() {
  const a = G.audio; if (!a || !a.ready || a.muted) return;
  [0, 4, 7, 12, 7, 4].forEach((s, i) => setTimeout(() => a.tone(1568 * Math.pow(2, s / 12), 0.11, 'sine', 0.06, 0.01), i * 130));
}

function perchFrame(dt) {
  const b = C.bird, u = b.userData, inApt = C.active && G.mode === 'inside';
  const hr = G.clock.hour, night = hr >= 22 || hr < 6.5;
  C.t -= dt; C.chirpT -= dt;
  if (night !== C.sleeping) { C.sleeping = night; u.setPose(night ? 'sleep' : 'idle'); C.t = 2; }
  if (!night && C.t <= 0) {
    const r = Math.random(), j = joy();
    if (r < 0.3) { u.setPose('idle'); C.t = 3 + Math.random() * 4; }
    else if (r < 0.55) { u.setPose('eat'); C.t = 2 + Math.random() * 1.5; }           // preening
    else if (r < 0.7 + j * 0.001) { u.setPose('fly'); C.t = 0.9; }                      // wing flutter
    else { u.setPose('idle'); C.hop = 0.4; C.t = 2 + Math.random() * 3; }
    if (r > 0.9 && inApt) { chirp(); }
  }
  if (!night && inApt && C.chirpT <= 0) { C.chirpT = (10 - joy() * 0.05) * (0.6 + Math.random() * 0.9); chirp(); bobNow(); }
  // wing-flutter lift: keeps her on the bar
  C.hop = Math.max(0, C.hop - dt * 2);
  const top = C.perch.userData.perch || { y: 1.0 };
  b.position.y = top.y + Math.sin(C.hop * Math.PI) * 0.05;
  // look toward the player when close and awake
  if (inApt && !night) {
    const P = G.player, g = C.group, px = P.pos.x - g.position.x - C.perch.position.x, pz = P.pos.z - g.position.z - C.perch.position.z;
    const want = Math.atan2(px, pz) - C.perch.rotation.y;
    if (Math.hypot(px, pz) < 4) b.rotation.y += angDiff(b.rotation.y, want) * Math.min(1, 2 * dt);
  }
  u.animate(dt, 0);
}
function bobNow() { C.hop = 0.5; }

function watchFrame(dt) {
  const P = G.player; C.walkT += dt;
  if (C.walkT > 10) { C.walkT = 0; addJoy(2); }
  if (C.panel) {
    const j = Math.round(joy());
    C.panel.bar.style.width = j + '%'; C.panel.txt.textContent = `${name()} · joy ${j}% · ${C.sleeping ? 'asleep' : (C.bird.userData.pose === 'eat' ? 'preening' : C.bird.userData.pose === 'fly' ? 'fluttering' : 'perched')}`;
  }
  void P;
}

function walkFrame(dt) {
  const b = C.bird, u = b.userData, P = G.player, f = flags();
  C.walkT += dt; C.chirpT -= dt;
  // rain / night: she gets restless and eventually flies home
  const bad = (G.weather && G.weather.rain > 0.5) || G.clock.isNight();
  if (bad) { C.rainT += dt; if (!C.nightWarned) { C.nightWarned = true; toast(`🦜 ${name()} shivers — better head home soon, or press Rest.`); } if (C.rainT > 45) { restConure(); return; } } else C.rainT = Math.max(0, C.rainT - dt);
  if (C.state === 'shoulder') {
    shoulderPose();
    u.setPose(P.speed > 3 ? 'idle' : 'idle');
    // moving head bob for walking
    b.position.y += Math.sin(G.time * 9) * (P.speed > 0.4 ? 0.006 : 0);
    C.flightT -= dt * (P.speed < 0.6 ? 1.6 : 1);
    if (C.flightT <= 0 && G.mode === 'outside' && !P.vehicle && !G.uiBusy()) startFlight();
  } else if (C.state === 'flying') flightFrame(dt);
  if (C.chirpT <= 0) { C.chirpT = 7 + Math.random() * 9; chirp(); }
  // happiness grows while you stroll together outside
  if (G.mode === 'outside' && P.speed > 0.5) { C.joyAcc += dt; if (C.joyAcc > 8) { C.joyAcc = 0; addJoy(1); if (Math.round(joy()) % 25 === 0) toast(`🦜 ${name()} is having a wonderful time! (joy ${Math.round(joy())}%)`); } }
  u.animate(dt, 0);
  if (C.chip) C.chip.txt.textContent = `🦜 ${name()} · joy ${Math.round(joy())}%${C.state === 'flying' ? ' · flying' : ''}`;
  void f;
}

function startFlight() {
  const b = C.bird, P = G.player;
  C.flightT = 22 + Math.random() * 16;
  b.getWorldPosition(_v); G.scene.attach(b);
  C.fly = { t: 0, dur: 5 + Math.random() * 2, ph: Math.random() * 6.28, r: 1.4 + Math.random() * 1.0 };
  C.state = 'flying'; b.userData.setPose('fly'); chirp();
}
function flightFrame(dt) {
  const b = C.bird, P = G.player, F = C.fly; if (!F) { C.state = 'shoulder'; return; }
  F.t += dt;
  const k = F.t / F.dur, hero = P.obj;
  // tethered orbit around the player, then glide down to the shoulder
  const hgt = ((hero.userData && hero.userData.height) || 1.65);
  const orb = Math.sin(clamp(k, 0, 1) * Math.PI);                // 0 -> 1 -> 0
  const a = F.ph + F.t * 1.9, r = F.r * (0.35 + 0.65 * orb) + 0.15;
  const cx = P.pos.x, cz = P.pos.z, cy = P.pos.y;
  let tx = cx + Math.cos(a) * r, tz = cz + Math.sin(a) * r, ty = cy + hgt * 0.85 + orb * 1.4 + Math.sin(F.t * 3) * 0.12;
  if (k > 0.82) { // land: blend to the shoulder point
    hero.localToWorld(_w.set(0.13, hgt * 0.8, 0.02)); const m = smooth((k - 0.82) / 0.18);
    tx = lerp(tx, _w.x, m); ty = lerp(ty, _w.y, m); tz = lerp(tz, _w.z, m);
  }
  const dx = tx - b.position.x, dz = tz - b.position.z;
  if (dx * dx + dz * dz > 1e-4) b.rotation.y += angDiff(b.rotation.y, Math.atan2(dx, dz)) * Math.min(1, 10 * dt);
  b.position.set(tx, ty, tz);
  b.userData.setPose('fly');
  if (F.t >= F.dur) {
    hero.attach(b); shoulderPose(); b.userData.setPose('idle'); C.state = 'shoulder'; C.fly = null; chirp(0.7);
  }
}
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

function homingFrame(dt) {
  const b = C.bird, F = C.fly; if (!F) { goHome(true); return; }
  F.t += dt; b.position.y += dt * 3; b.position.x += dt * 2.5; b.userData.animate(dt, 0);
  if (F.t >= F.dur) { goHome(); }
}

// ------------------------------------------------------------------------------------------------ DOM bits
function injectCss() {
  if (document.getElementById('conure-css')) return;
  const s = document.createElement('style'); s.id = 'conure-css';
  s.textContent = `
#conure-panel,#conure-chip{position:fixed;z-index:21;background:rgba(27,16,51,.88);border:1px solid rgba(154,217,74,.7);border-radius:14px;color:#fbf3e6;padding:8px 12px;pointer-events:auto;box-shadow:0 6px 22px rgba(0,0,0,.5);font-size:13px;touch-action:manipulation}
#conure-panel{top:calc(62px + var(--safe-t,0px));left:50%;transform:translateX(-50%);width:min(92vw,360px);text-align:center}
#conure-panel .cbar{height:8px;border-radius:99px;background:rgba(255,255,255,.15);margin:6px 0;overflow:hidden}
#conure-panel .cbar i{display:block;height:100%;width:30%;background:linear-gradient(90deg,#9ad94a,#ffe27a);transition:width .4s}
#conure-chip{top:calc(110px + var(--safe-t,0px));left:calc(10px + var(--safe-l,0px));display:flex;align-items:center;gap:8px}
#conure-panel button,#conure-chip button{min-height:34px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:#4b2188;color:#fff;font-weight:700;cursor:pointer}`;
  document.head.appendChild(s);
}
function mk(tag, id, html) { const e = document.createElement(tag); if (id) e.id = id; if (html) e.innerHTML = html; return e; }
function showPanel() {
  hidePanel();
  const root = mk('div', 'conure-panel'), txt = mk('div'), bar = mk('div'); bar.className = 'cbar'; bar.appendChild(document.createElement('i'));
  const btn = mk('button'); btn.textContent = 'Done watching ( , )'; btn.onclick = stopWatch;
  root.append(txt, bar, btn); document.body.appendChild(root);
  C.panel = { root, txt, bar: bar.firstChild };
}
function hidePanel() { if (C.panel) { C.panel.root.remove(); C.panel = null; } }
function showChip() {
  hideChip();
  const root = mk('div', 'conure-chip'), txt = mk('span'); const btn = mk('button'); btn.textContent = 'Rest'; btn.title = 'Send her home'; btn.onclick = restConure;
  const fly = mk('button'); fly.textContent = 'Fly'; fly.title = 'Let her stretch her wings'; fly.onclick = flyNow;
  root.append(txt, fly, btn); document.body.appendChild(root); C.chip = { root, txt };
}
function hideChip() { if (C.chip) { C.chip.root.remove(); C.chip = null; } }
