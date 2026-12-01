// AR Headset: an app that is more than an app. Launching it puts the headset on (and closes the phone): the world turns light and
// tropical, holographic dinosaurs roam the streets and can be scanned with "." (a dino-dex of 5 species), and passers-by comment on
// the headset ("whatever, tech bro" most of the time, "that's edge tech, yo!" some of the time). Take it off with "," or the on-screen button.
import * as THREE from 'three';
import { G, bus, el, rng, clamp } from '../core.js';
import { ai } from '../ai.js';
import { toast } from '../ui.js';
import { closePhone } from '../phoneshell.js';
import { input } from '../input.js';
import { DINOS, disposeDino } from '../models/dinos.js';
import { makeHeadset } from '../models/headset.js';

const A = { on: false, tint: 0, dinos: [], seq: 0, spawnT: 1, commentT: 7, cool: new Map(), hud: null, labels: [], chips: {}, bootT: 0, pendingAI: 0, filterOn: false, gear: null, gearPop: 0 };
const flags = () => (G.state.flags.ar ||= { seen: {}, scans: 0, sessions: 0, complete: false });
const _v = new THREE.Vector3();
const SPECIES = Object.keys(DINOS);
export const isWearing = () => A.on;

// ------------------------------------------------------------------ put on / take off
export function wearHeadset() {
  if (A.on) return;
  if (G.player.locked) { toast('🥽 Not right now.'); return; }
  A.on = true; A.bootT = 1.6; A.commentT = 6 + Math.random() * 4;
  ensureHud(); A.hud.root.classList.add('on', 'booting'); A.hud.root.classList.remove('off'); gearOn();
  setTimeout(() => A.hud && A.hud.root.classList.remove('booting'), 1700);
  flags().sessions++; drawChips();
  const ahead = spotAhead(); if (ahead) spawn(Math.random() < 0.5 ? 'rex' : 'trike', ahead);
  G.audio && G.audio.sfx && G.audio.sfx('go');
  toast('🥽 Headset on. Press , (or tap ⏏) to take it off.');
  bus.emit('ar:on');
  bus.emit('log', { icon: '🥽', cat: 'tech', text: 'Put on the AR headset', key: 'ar:on', gap: 1 });
}
export function removeHeadset() {
  if (!A.on) return;
  A.on = false;
  if (A.hud) A.hud.root.classList.add('off');
  setTimeout(() => { if (A.hud && !A.on) A.hud.root.classList.remove('on', 'off'); }, 900);
  for (const d of A.dinos) d.leaving = Math.min(d.leaving || 9, 0.8);
  G.audio && G.audio.sfx && G.audio.sfx('pop');
  toast('🥽 Headset off. Back to regular San Francisco.');
  bus.emit('ar:off');
}
export function toggleHeadset() { if (A.on) removeHeadset(); else wearHeadset(); }

// ------------------------------------------------------------------ the silly headset on the player's head
function gearOn() {
  const u = G.player.obj && G.player.obj.userData;
  if (!u || !u.head) return;
  if (!A.gear) A.gear = makeHeadset(u.faceY);
  if (A.gear.parent !== u.head) u.head.add(A.gear);
}
function gearOff() { if (A.gear && A.gear.parent) A.gear.parent.remove(A.gear); A.gearPop = 0; }
function updateGear(dt) {
  if (!A.gear || !A.gear.parent) return;
  A.gearPop = clamp(A.gearPop + (A.on ? dt : -dt) / 0.45, 0, 1);
  if (!A.on && A.gearPop <= 0) { gearOff(); return; }
  const p = A.gearPop - 1, s = Math.max(0.001, 1 + 2.70158 * p * p * p + 1.70158 * p * p), fy = A.gear.userData.faceY;
  A.gear.scale.setScalar(s); A.gear.position.set(0, fy * (1 - s), 0.1 * (1 - s));
  A.gear.userData.update(G.time);
}

export function initAR() {
  const reset = () => { if (A.on) { A.on = false; A.tint = 0; applyTint(0); if (A.hud) A.hud.root.classList.remove('on', 'off', 'booting'); } gearOff(); clearDinos(); };
  bus.on('state:loaded', reset);
  bus.on('game:start', reset);
}

// ------------------------------------------------------------------ dinosaurs
function pickType() {
  const f = flags(), counts = {};
  for (const d of A.dinos) if (!d.leaving) counts[d.type] = (counts[d.type] || 0) + 1;
  const cap = { rex: 1, trike: 2, brachio: 1, raptor: 3, ptero: 2 };
  const wts = SPECIES.map(t => ((counts[t] || 0) >= cap[t] ? 0 : DINOS[t].weight * (f.seen[t] ? 1 : 2.5)));
  const tot = wts.reduce((a, b) => a + b, 0); if (tot <= 0) return null;
  let r = Math.random() * tot;
  for (let i = 0; i < SPECIES.length; i++) { r -= wts[i]; if (r <= 0) return SPECIES[i]; }
  return SPECIES[0];
}

function findSpot(flyer) {
  const W = G.world, P = G.player.pos;
  for (let k = 0; k < 16; k++) {
    const a = Math.random() * Math.PI * 2, r = flyer ? rng.range(20, 60) : rng.range(26, 72), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
    if (flyer) return { x, z };
    const s = W.surfaceAt(x, z);
    if (s !== 'water' && s !== 'building' && s !== 'pier' && s !== 'bridge') return { x, z };
  }
  return null;
}

function spotAhead() {
  if (G.mode === 'inside') return null;
  const P = G.player.pos, W = G.world, yaw = input.cam.yaw;
  for (const dist of [20, 26, 16, 32]) {
    for (const side of [0, 7, -7]) {
      const x = P.x + Math.sin(yaw) * dist + Math.cos(yaw) * side, z = P.z + Math.cos(yaw) * dist - Math.sin(yaw) * side, s = W.surfaceAt(x, z);
      if (s !== 'water' && s !== 'building' && s !== 'pier' && s !== 'bridge') return { x, z };
    }
  }
  return null;
}

function spawn(type, at, leader) {
  const spec = DINOS[type], W = G.world, flyer = type === 'ptero';
  const spot = at || findSpot(flyer); if (!spot) return null;
  const obj = spec.make(), scale = rng.range(0.92, 1.12);
  obj.scale.setScalar(0.01); obj.visible = G.mode !== 'inside';
  G.worldGroup.add(obj);
  const d = {
    id: ++A.seq, type, spec, obj, x: spot.x, z: spot.z, y: W.groundAt(spot.x, spot.z), heading: Math.random() * Math.PI * 2, speed: 0, tgt: 0, turnT: 0, t: Math.random() * 20, appear: 0, scale,
    scanned: false, leaving: 0, roar: 0, leader: leader || null, flyer, size: obj.userData.size * scale,
    cx: spot.x, cz: spot.z, ang: Math.random() * Math.PI * 2, R: rng.range(18, 34), base: rng.range(20, 32), dir: Math.random() < 0.5 ? 1 : -1, shown: 0,
  };
  d.i = G.interact.add({
    id: 'ar-' + d.id, pos: { get x() { return d.x; }, get z() { return d.z; } }, r: clamp(6 + d.size * 0.9, 8, 22), priority: 2, label: `${spec.emoji} ${spec.name}`, actLabel: 'Scan',
    act: () => scan(d), active: () => A.on && G.mode !== 'inside' && d.appear > 0.6 && !d.scanned && !d.leaving,
  });
  A.dinos.push(d);
  return d;
}

function removeDino(d) {
  const k = A.dinos.indexOf(d); if (k >= 0) A.dinos.splice(k, 1);
  if (d.i) G.interact.remove(d.i);
  if (d.obj.parent) d.obj.parent.remove(d.obj);
  disposeDino(d.obj);
}
function clearDinos() { for (const d of A.dinos.slice()) removeDino(d); if (A.hud) for (const l of A.labels) l.style.display = 'none'; }

function spawnPack() {
  const lead = spawn('raptor'); if (!lead) return;
  for (let i = 0; i < 2; i++) spawn('raptor', { x: lead.x + rng.range(-3, 3), z: lead.z + rng.range(-3, 3) }, lead);
}

function scan(d) {
  if (d.scanned || !A.on) return;
  d.scanned = true; d.roar = 1; d.leaving = 7;
  const f = flags(), first = !f.seen[d.type];
  f.seen[d.type] = (f.seen[d.type] || 0) + 1; f.scans++;
  const pts = 5 + (first ? 25 : 0);
  G.state.stats.points = (G.state.stats.points || 0) + pts;
  toast(`📡 Tagged a ${d.spec.name}! +${pts}${first ? ' · new species!' : ''}`);
  bus.emit('log', { icon: '📡', cat: 'tech', text: `AR Safari: scanned a ${d.spec.name}${first ? ' (new species)' : ''}`, pts });
  const a = G.audio;
  if (a && a.sfx) { a.sfx('win'); if (a.tone) { a.tone(70, 0.7, 'sawtooth', 0.14, 0.05); setTimeout(() => a.tone(52, 0.8, 'sawtooth', 0.12, 0.05), 220); } }
  drawChips();
  if (!f.complete && SPECIES.every(t => f.seen[t])) {
    f.complete = true; G.state.stats.points += 100;
    setTimeout(() => { toast('🏆 AR Safari complete! All 5 species tagged. +100'); bus.emit('news', { title: 'Local resident completes the AR Safari', body: 'Someone in a headset has tagged every holographic dinosaur in the city. Pedestrians remain unimpressed.' }); }, 1500);
  }
}

function moveDino(d, dt, P, W) {
  d.t += dt;
  if (d.appear < 1) d.appear = Math.min(1, d.appear + dt / 1.2);
  if (d.leaving > 0) { d.leaving -= dt; if (d.leaving <= 0) { d.dead = true; return; } }
  d.roar = Math.max(0, d.roar - dt * 0.5);
  if (d.flyer) {
    d.cx += (P.x - d.cx) * Math.min(1, dt * 0.15); d.cz += (P.z - d.cz) * Math.min(1, dt * 0.15);
    d.ang += d.dir * dt * (d.spec.speed / d.R);
    d.x = d.cx + Math.cos(d.ang) * d.R; d.z = d.cz + Math.sin(d.ang) * d.R;
    d.heading = Math.atan2(-Math.sin(d.ang) * d.dir, Math.cos(d.ang) * d.dir);
    d.y = (W.groundAt(d.x, d.z) || 0) + d.base + Math.sin(d.t * 0.5) * 2.5;
    d.speed = d.spec.speed;
  } else {
    d.turnT -= dt;
    if (d.leader && !d.leader.dead) {
      const dx = d.leader.x - d.x, dz = d.leader.z - d.z, dist = Math.hypot(dx, dz);
      if (dist > 5) { d.heading += angDiff(d.heading, Math.atan2(dx, dz)) * Math.min(1, dt * 3); d.tgt = d.spec.speed; }
      else if (d.turnT <= 0) { d.turnT = rng.range(2, 5); d.heading += rng.range(-1.5, 1.5); d.tgt = d.leader.speed > 0.5 ? d.spec.speed * 0.8 : 0; }
    } else if (d.turnT <= 0) {
      d.turnT = rng.range(3, 8); d.heading += rng.range(-1.2, 1.2); d.tgt = Math.random() < 0.25 ? 0 : d.spec.speed * rng.range(0.5, 1);
    }
    if (d.scanned) d.tgt = 0;
    d.speed += (d.tgt - d.speed) * Math.min(1, dt * 1.5);
    const nx = d.x + Math.sin(d.heading) * d.speed * dt, nz = d.z + Math.cos(d.heading) * d.speed * dt;
    const s = W.surfaceAt(nx, nz);
    if (s === 'water' || s === 'building') { d.heading += Math.PI * 0.6 + Math.random(); d.speed *= 0.3; }
    else { d.x = nx; d.z = nz; }
    d.y += (W.groundAt(d.x, d.z) - d.y) * Math.min(1, dt * 6);
  }
  const k = d.appear * d.appear * (3 - 2 * d.appear) * d.scale * (d.leaving > 0 && d.leaving < 1 ? d.leaving : 1);
  const o = d.obj;
  o.scale.setScalar(Math.max(0.01, k));
  o.position.set(d.x, d.y, d.z);
  o.rotation.y += angDiff(o.rotation.y, d.heading) * Math.min(1, dt * 4);
  if (d.flyer) o.rotation.z = angDiff(o.rotation.y, d.heading) * -0.6 + d.dir * -0.35;
  const roar = d.roar > 0 ? Math.sin(Math.PI * clamp(1 - d.roar, 0, 1)) : 0;
  o.userData.animate(d.t, d.flyer ? 1 : clamp(d.speed / d.spec.speed, 0, 1) * (d.speed > 0.15 ? 1 : 0), roar);
  o.position.y += d.y; // animate() sets a small bob in position.y; add the ground height back
}
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// ------------------------------------------------------------------ passers-by
const DIS = ['Whatever, tech bro.', 'Cool goggles. Touch grass.', 'Sir, this is a sidewalk.', 'Nice $3,000 face brick.', 'Startup guy, called it.', 'The fog is real. Try it, bro.', 'Pivot to reality, bro.', 'Oh great, "the metaverse".', 'Lanyard energy. Just lanyard.', 'Very expensive blindfold.', 'Vibing with nothing, bro.', 'Tech bro alert. Move along.', 'Eyes up, goggle guy.', 'Bet you say "synergy" a lot.', 'Ugh. Another headset person.'];
const ENT = ["Yooo, that's edge tech!", 'Is that the new AR rig?! Sick!', 'Spatial computing, baby!', "That's bleeding edge, yo!", 'Whoa, seeing dinosaurs yet??', 'Can I try it?? Please??', 'That is next-level, no cap!', 'Respect the goggles!', 'AR in the wild! Legend.', 'Future vibes! Love it!', 'Dope headset, friend!', 'Edge tech, edge tech, yo!'];
const HYPE = /cheerful|curious|nerdy|chatty|dreamy|earnest|friendly|enthusiastic|bouncy|radiant/i, GRUMP = /grumpy|sarcastic|stoic|witty|gruff|blunt|dry|indignant|cool|calculating|by-the-book/i;

function enthusiasm(n) {
  const traits = ((n.personality && n.personality.traits) || []).join(' '), style = (n.personality && n.personality.style) || '';
  let p = 0.28;
  if (HYPE.test(traits) || /bouncy/.test(style)) p += 0.3;
  if (GRUMP.test(traits) || /dry/.test(style)) p -= 0.18;
  return clamp(p, 0.08, 0.75);
}

async function aiReaction(n, enthusiastic) {
  if (!ai.available || A.pendingAI >= 1 || Math.random() > 0.5) return null;
  A.pendingAI++;
  try {
    const tr = ((n.personality && n.personality.traits) || []).join(', ') || 'regular';
    const res = await ai.chat({
      system: `You are ${n.name}, a ${String(n.title || 'local').toLowerCase()} in a stylised San Francisco video game. Personality: ${tr}. Write ONE very short street reaction (max 6 words, no quotes, at most one emoji) to someone wearing a clunky augmented-reality headset in public. Never mention being an AI.`,
      messages: [{ role: 'user', content: enthusiastic ? 'Be gushing and enthusiastic, like "that\'s edge tech, yo!"' : 'Be dismissive and sarcastic, like "whatever, tech bro."' }],
      max_tokens: 24, timeout: 4000,
    });
    const t = res && res.text ? res.text.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ') : '';
    return t.length >= 4 && t.length <= 40 ? t : null;
  } catch { return null; } finally { A.pendingAI--; }
}

async function comment() {
  const N = G.mods.npcs; if (!N || !N.bubble || !N.list || G.mode === 'inside') return;
  const P = G.player.pos, now = G.time, pool = [];
  for (const n of N.list) {
    if (!n.spawned || !n.obj || n.lock || n.state === 'talk' || n.interior) continue;
    if ((A.cool.get(n.id) || 0) > now) continue;
    const d = Math.hypot(n.pos.x - P.x, n.pos.z - P.z);
    if (d <= 15) pool.push({ n, d });
  }
  if (!pool.length) return;
  pool.sort((a, b) => a.d - b.d);
  const { n } = pool[Math.min(pool.length - 1, Math.floor(Math.random() * 3))];
  A.cool.set(n.id, now + 70);
  const enth = Math.random() < enthusiasm(n);
  const t = await aiReaction(n, enth);
  if (!A.on) return;
  N.bubble(n, t || (enth ? ENT : DIS)[Math.floor(Math.random() * (enth ? ENT : DIS).length)], 3.6);
}

// ------------------------------------------------------------------ per-frame
function applyTint(t) {
  G.arTint = t;
  const c = G.renderer && G.renderer.domElement;
  if (!c) return;
  if (t > 0.002) { c.style.filter = `saturate(${(1 + 0.5 * t).toFixed(3)}) hue-rotate(${(-9 * t).toFixed(2)}deg) brightness(${(1 + 0.07 * t).toFixed(3)}) contrast(${(1 + 0.04 * t).toFixed(3)})`; A.filterOn = true; }
  else if (A.filterOn) { c.style.filter = ''; A.filterOn = false; }
}

export function updateAR(dt) {
  if (!G.started || !G.world) return;
  updateGear(dt);
  const target = A.on ? 1 : 0, prev = A.tint;
  A.tint += clamp(target - A.tint, -dt / 1.1, dt / 1.8);
  if (A.tint !== prev || A.filterOn) applyTint(A.tint);
  if (!A.on && A.tint <= 0.002 && A.dinos.length) clearDinos();
  if (!A.dinos.length && !A.on) return;
  const inside = G.mode === 'inside', P = G.player.pos, W = G.world;
  for (const d of A.dinos) d.obj.visible = !inside;
  if (A.on && !inside) {
    A.spawnT -= dt;
    if (A.spawnT <= 0) {
      A.spawnT = 2 + Math.random() * 2;
      const live = A.dinos.filter(d => !d.leaving).length;
      if (live < 6 && A.bootT <= 0.8) { const t = pickType(); if (t === 'raptor') spawnPack(); else if (t) spawn(t); }
    }
    A.commentT -= dt;
    if (A.commentT <= 0) { A.commentT = 8 + Math.random() * 7; comment(); }
  }
  A.bootT = Math.max(0, A.bootT - dt);
  for (const d of A.dinos.slice()) {
    if (Math.hypot(d.x - P.x, d.z - P.z) > 115 && !d.leaving) d.leaving = 0.5;
    moveDino(d, dt, P, W);
    if (d.dead) removeDino(d);
  }
  if (A.hud && A.on) drawLabels(inside);
}

// ------------------------------------------------------------------ HUD
function ensureHud() {
  if (A.hud) return;
  injectCss();
  const root = el('div', { id: 'ar-hud' });
  const chips = el('div', { class: 'ar-dex' });
  const off = el('button', { class: 'ar-off', onclick: () => removeHeadset(), 'aria-label': 'Take off headset' }, '⏏ Take off headset ', el('kbd', {}, ','));
  root.append(
    el('div', { class: 'ar-lens' }), el('div', { class: 'ar-corners' }, el('i'), el('i'), el('i'), el('i')),
    el('div', { class: 'ar-reticle' }), el('div', { class: 'ar-tag' }, '🥽 AR SAFARI'), chips, off,
    el('div', { class: 'ar-boot' }, el('b', {}, 'AR-1'), el('span', {}, 'calibrating…')));
  document.body.append(root);
  A.hud = { root, chips, off };
  for (let i = 0; i < 6; i++) { const l = el('div', { class: 'ar-label' }); l.style.display = 'none'; root.append(l); A.labels.push(l); }
  drawChips();
}
function drawChips() {
  if (!A.hud) return;
  const f = flags();
  A.hud.chips.replaceChildren(...SPECIES.map(t => el('div', { class: 'ar-chip' + (f.seen[t] ? ' got' : ''), title: DINOS[t].name }, DINOS[t].emoji, f.seen[t] ? el('b', {}, '✓') : null)));
}
function drawLabels(inside) {
  const cam = G.camera, P = G.player.pos, W = innerWidth, H = innerHeight;
  if (inside) { for (const l of A.labels) l.style.display = 'none'; return; }
  const near = A.dinos.filter(d => d.appear > 0.5 && !(d.leaving && d.leaving < 1)).map(d => ({ d, dist: Math.hypot(d.x - P.x, d.z - P.z) })).sort((a, b) => a.dist - b.dist).slice(0, A.labels.length);
  near.forEach(({ d, dist }, i) => {
    const l = A.labels[i];
    _v.set(d.x, d.y + (d.obj.userData.height || 2) * d.scale + 0.9, d.z).project(cam);
    if (_v.z > 1 || Math.abs(_v.x) > 1.05 || Math.abs(_v.y) > 1.05 || dist > 110) { l.style.display = 'none'; return; }
    const inRange = dist <= clamp(6 + d.size * 0.9, 8, 22);
    const txt = `${d.spec.emoji} ${d.spec.name} · ${Math.round(dist)} m${d.scanned ? ' · ✓ tagged' : inRange ? ' · press .' : ''}`;
    if (l.textContent !== txt) l.textContent = txt;
    l.className = 'ar-label' + (d.scanned ? ' done' : inRange ? ' near' : '');
    l.style.display = '';
    l.style.transform = `translate(${((_v.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-_v.y * 0.5 + 0.5) * H).toFixed(1)}px) translate(-50%,-100%)`;
  });
  for (let i = near.length; i < A.labels.length; i++) A.labels[i].style.display = 'none';
}

/** Phone app entry: puts the headset on (or takes it off when it is already on). */
export function renderAR(root) {
  root.append(el('p', { class: 'fine', style: 'text-align:center;margin-top:40px' }, A.on ? 'Taking the headset off…' : 'Putting on the headset…'));
  setTimeout(() => { closePhone(); toggleHeadset(); }, 60);
}

function injectCss() {
  if (document.getElementById('ar-css')) return;
  const s = document.createElement('style'); s.id = 'ar-css';
  s.textContent = `
#ar-hud{position:fixed;inset:0;pointer-events:none;z-index:9;opacity:0;visibility:hidden;transition:opacity .6s}
#ar-hud.on{opacity:1;visibility:visible}#ar-hud.off{opacity:0}
.ar-lens{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,rgba(0,255,225,.05) 0,rgba(0,255,225,.08) 55%,rgba(10,30,60,.55) 100%),linear-gradient(135deg,rgba(0,255,220,.10),rgba(255,120,200,.10));box-shadow:inset 0 0 90px 24px rgba(0,20,40,.55)}
.ar-corners i{position:absolute;width:34px;height:34px;border:3px solid #6ff3ff;opacity:.85;filter:drop-shadow(0 0 6px #2fe6ff)}
.ar-corners i:nth-child(1){left:14px;top:calc(52px + var(--safe-t));border-right:0;border-bottom:0;border-radius:10px 0 0 0}
.ar-corners i:nth-child(2){right:14px;top:calc(52px + var(--safe-t));border-left:0;border-bottom:0;border-radius:0 10px 0 0}
.ar-corners i:nth-child(3){left:14px;bottom:14px;border-right:0;border-top:0;border-radius:0 0 0 10px}
.ar-corners i:nth-child(4){right:14px;bottom:14px;border-left:0;border-top:0;border-radius:0 0 10px 0}
.ar-reticle{position:absolute;left:50%;top:46%;width:26px;height:26px;margin:-13px 0 0 -13px;border:2px solid rgba(111,243,255,.8);border-radius:50%;box-shadow:0 0 8px #2fe6ff}
.ar-reticle::after{content:'';position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;background:#6ff3ff;border-radius:50%}
.ar-tag{position:absolute;left:50%;bottom:calc(52px + var(--safe-b));transform:translateX(-50%);font:800 11px/1 system-ui,sans-serif;letter-spacing:.2em;color:#6ff3ff;text-shadow:0 0 8px #2fe6ff;opacity:.9}
.ar-dex{position:absolute;left:10px;top:calc(160px + var(--safe-t));display:flex;flex-direction:column;gap:5px}
.ar-chip{position:relative;width:32px;height:32px;border-radius:10px;display:grid;place-items:center;font-size:17px;background:rgba(8,30,50,.55);border:1px solid rgba(111,243,255,.4);filter:grayscale(1);opacity:.7}
.ar-chip.got{filter:none;opacity:1;border-color:#9dff7a;box-shadow:0 0 10px rgba(157,255,122,.5)}
.ar-chip b{position:absolute;right:-4px;bottom:-4px;font-size:10px;background:#9dff7a;color:#06220f;border-radius:50%;width:14px;height:14px;display:grid;place-items:center}
.ar-off{position:fixed;left:50%;bottom:calc(12px + var(--safe-b));transform:translateX(-50%);pointer-events:auto;z-index:11;background:rgba(8,30,50,.82);color:#d6fbff;border:1px solid #6ff3ff;border-radius:99px;padding:6px 14px;font:700 13px system-ui,sans-serif;box-shadow:0 0 12px rgba(47,230,255,.4);touch-action:manipulation}
.ar-off kbd{background:#6ff3ff;color:#06222a;border-radius:5px;padding:0 6px;margin-left:4px}
.ar-label{position:fixed;left:0;top:0;white-space:nowrap;font:700 12px system-ui,sans-serif;color:#d6fbff;background:rgba(8,30,50,.7);border:1px solid rgba(111,243,255,.7);border-radius:8px;padding:2px 8px;box-shadow:0 0 8px rgba(47,230,255,.35)}
.ar-label.near{border-color:#ffe36b;color:#fff6c2;box-shadow:0 0 12px rgba(255,227,107,.6)}
.ar-label.done{border-color:#9dff7a;color:#d8ffc8;opacity:.8}
.ar-boot{position:absolute;inset:0;display:none;place-items:center;align-content:center;gap:6px;color:#6ff3ff;font-family:Consolas,monospace;text-shadow:0 0 10px #2fe6ff;background:rgba(5,25,40,.85)}
.ar-boot b{font-size:34px;letter-spacing:.3em}.ar-boot span{font-size:14px;letter-spacing:.2em;animation:ar-blink .5s steps(2) infinite}
#ar-hud.booting .ar-boot{display:grid;animation:ar-boot 1.6s ease-out forwards}
@keyframes ar-boot{0%{opacity:1}70%{opacity:1}100%{opacity:0}}
@keyframes ar-blink{50%{opacity:.2}}`;
  document.head.append(s);
}
