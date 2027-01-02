// SF3AM — boot, game loop, state, pause/title flow. Feature modules are loaded defensively so one failing module never kills the game.
import * as THREE from 'three';
import { G, $, el, bus, smoothstep } from './core.js';
import * as models from './models.js';
import { initInput, pollInput, input } from './input.js';
import { initPhone, openPhone, closePhone, phoneOpen, phoneBlocksGame } from './phoneshell.js';
import { openSettings, openSettingsInfo, takeScreenshot } from './settings.js';
import { toast, openModal, modalOpen, closeModal, dialogueOpen, closeDialogue, updateHud, setBadge } from './ui.js';
import { storage, probe, saveGame, loadGame, loadAccountSave, hasSave, checkServerSave, logout } from './storage.js';
import { audio } from './audio.js';
import { initPlayer, updatePlayer, updateCamera, titleCamera, player } from './player.js';
import { pointAndShootOpen, closePointAndShoot } from './apps/camera.js';

G.models = models;
G.mods = {};
G.bootMetrics = { modules: {}, phases: {} };
G.weather = { rain: 0, target: 0 };
G.clock = {
  hour: 9.5, day: 1, secPerDay: 600,
  isNight() { return this.hour < 6 || this.hour >= 19.5; },
  daylight() { const h = this.hour; return smoothstep(5.2, 7.6, h) * (1 - smoothstep(17.8, 20.2, h)); },
};
const MODULES = ['npcs', 'traffic', 'animals', 'items', 'interiors', 'apps', 'skateboard', 'races', 'club', 'dogs', 'story', 'herb', 'meadow', 'comedy', 'headlights', 'gallery', 'parties', 'taggers', 'noodle', 'icecream', 'kites'];
const DATA = ['world', 'npcs', 'items', 'dialogue', 'news', 'comedy', 'comedy_channels', 'startup', 'appstore', 'parties', 'conference'];

// ---------------------------------------------------------------- state
function defaultState() {
  return {
    v: 1, player: { name: 'Player 1', x: 0, z: 0, heading: 0, money: 250 }, clock: { hour: 9.5, day: 1 },
    inventory: [], held: null, flags: {}, log: [],
    stats: { playedSec: 0, points: 0, dogsWalked: 0, racesWon: 0, npcsMet: 0, distance: 0, itemsSold: 0, itemsBought: 0, nightsSlept: 0, drinks: 0 },
  };
}
G.state = defaultState();
G.addMoney = (d) => { G.state.player.money = Math.max(0, G.state.player.money + d); bus.emit('money', d); };
G.advanceTime = (hours) => {
  const c = G.clock; c.hour += hours;
  while (c.hour >= 24) { c.hour -= 24; c.day++; bus.emit('newday', c.day); }
};
G.uiBusy = () => !G.started || G.paused || modalOpen() || phoneBlocksGame() || dialogueOpen() || pointAndShootOpen();

G.actions = {
  async save(silent) {
    const s = G.state, p = G.player;
    if (G.mode !== 'inside' && !p.vehicle) { s.player.x = p.pos.x; s.player.z = p.pos.z; s.player.heading = p.heading; }
    s.clock.hour = G.clock.hour; s.clock.day = G.clock.day;
    bus.emit('state:saving', s);
    const r = await saveGame(s);
    if (r.blocked) { if (!silent) toast(r.error); }
    else if (r.error) toast(`Server save failed: ${r.error} Browser save attempted; stay on this device and retry.`);
    else if (!silent) toast(r.server ? 'Game saved (server + browser).' : 'Game saved.');
    return r;
  },
  async load() {
    if (storage.accountPending) {
      const r = await G.actions.loadAccount();
      return r.ok && !!r.state;
    }
    const st = await loadGame(); if (!st) return false;
    applyState(st); return true;
  },
  async loadAccount() {
    const r = await loadAccountSave();
    if (!r.ok) { toast(r.error + ' Saving is paused; retry in Settings > Account or log out.'); return r; }
    if (r.state) applyState(r.state);
    storage.accountPending = false;
    storage.lastSaved = r.state?.savedAt || 0;
    bus.emit('account:changed');
    $('#title-continue').classList.toggle('hidden', !r.state);
    $('#title-name').value = storage.user || '';
    toast(r.state ? 'Account saved game loaded.' : 'No account save found. Your current game will be saved to this account.');
    return r;
  },
  async reset() {
    G.state = defaultState(); G.state.player.name = storage.user || 'Player 1';
    startPosition(); bus.emit('state:loaded', G.state);
    setBadge(storage.user || 'Player 1');
  },
};

function applyState(st) {
  const d = defaultState();
  G.state = { ...d, ...st, player: { ...d.player, ...st.player }, stats: { ...d.stats, ...st.stats }, flags: st.flags || {}, inventory: st.inventory || [], log: st.log || [] };
  G.clock.hour = G.state.clock.hour; G.clock.day = G.state.clock.day;
  if (G.mode === 'inside' && G.mods.interiors && G.mods.interiors.exit) G.mods.interiors.exit(true);
  if (player.vehicle) player.dismount(true);
  player.teleport(G.state.player.x, G.state.player.z, G.state.player.heading);
  setBadge(storage.user || 'Player 1');
  bus.emit('state:loaded', G.state);
}
function startPosition() {
  const sp = G.world.spawn.player;
  G.state.player.x = sp.x; G.state.player.z = sp.z; G.state.player.heading = sp.heading || 0;
  G.clock.hour = 9.5; G.clock.day = 1;
  if (player.vehicle) player.dismount(true);
  player.teleport(sp.x, sp.z, sp.heading || 0);
  input.cam.yaw = sp.heading || 0; input.cam.pitch = 0.55; input.cam.dist = 9;
}

bus.on('dialogue:line', ({ name, text, ai }) => {
  const log = G.state.log; log.push({ who: name, text, ai: !!ai, t: Date.now() }); if (log.length > 400) log.splice(0, log.length - 400);
});
bus.on('account:changed', () => { setBadge(storage.user || 'Player 1'); if (G.started && storage.user) G.state.player.name = storage.user; });

// ---------------------------------------------------------------- renderer
const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
let pr = Math.min(window.devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(pr);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, 1, 0.3, 2200);
const worldGroup = new THREE.Group(); worldGroup.name = 'worldGroup'; scene.add(worldGroup);
Object.assign(G, { renderer, scene, camera, worldGroup });
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- boot
const bar = $('#title-bar span'), status = $('#title-status');
const step = (p, msg) => { bar.style.width = (p * 100) + '%'; status.textContent = msg; };
const paint = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const bootMark = (key, fn) => {
  const started = performance.now();
  return Promise.resolve(fn()).finally(() => { G.bootMetrics.phases[key] = performance.now() - started; });
};

async function boot() {
  initInput(); initPhone();
  step(0.05, 'Checking server…');
  await bootMark('probe', probe);
  const savedGame = hasSave();
  setBadge(storage.user || 'Player 1');
  step(0.12, 'Reading city plans…');
  await bootMark('data', () => Promise.all(DATA.map(async n => { try { const r = await fetch(`data/${n}.json`); G.data[n] = r.ok ? await r.json() : {}; } catch { G.data[n] = {}; } })));
  step(0.25, 'Pouring concrete and hills…');
  await new Promise(r => setTimeout(r, 30));
  const { buildWorld } = await import('./world.js');
  G.world = await bootMark('world', () => buildWorld(G));
  G.mods.world = G.world;
  initPlayer();
  startPosition();
  let i = 0;
  for (const name of MODULES) {
    step(0.4 + 0.55 * (i++ / MODULES.length), `Waking up ${name}…`);
    await new Promise(r => setTimeout(r, 10));
    const started = performance.now();
    try {
      const mod = await import(/* @vite-ignore */ `./${name}.js`);
      if (mod.init) await mod.init(G);
      G.mods[name] = mod;
    } catch (e) { console.warn(`[sf3am] module ${name} unavailable:`, e); }
    finally { G.bootMetrics.modules[name] = performance.now() - started; }
  }
  step(0.96, 'Preparing city view…');
  await paint();
  titleCamera(G.time);
  if (G.world.update) G.world.update(0);
  await bootMark('shaderCompile', () => renderer.compileAsync(scene, camera));
  const firstRender = performance.now();
  renderer.render(scene, camera);
  G.bootMetrics.phases.firstRender = performance.now() - firstRender;
  await paint();
  G.bootMetrics.phases.firstPresentation = performance.now() - firstRender;
  step(0.99, 'Checking saved game…');
  $('#title-continue').classList.toggle('hidden', !(await savedGame));
  $('#title-name').value = storage.user || '';
  G.booted = true;
  G.bootMetrics.readyAt = performance.now();
  step(1, 'Ready');
  $('#title-load').classList.add('hidden'); $('#title-menu').classList.remove('hidden');
}

function confirmNewGame() {
  const launch = (cont, opts) => { closeModal(); startGame(cont, opts); };
  const keepSave = () => {
    openModal('Keep your saved game', el('p', {}, 'Log out and start a new guest game, or load your saved game? Your account save will be kept.'), {
      buttons: [
        { label: 'Load saved game', close: false, fn: () => launch(true) },
        { label: 'Log out and start new game', close: false, fn: () => launch(false, { guest: true }) },
      ],
      onClose: () => $('#title-new').focus(),
    });
    $('#modal-foot button').focus();
  };
  openModal('Replace your saved game?', el('p', {}, 'Starting a new game while signed in will replace your existing account save when the game saves. Do you want to replace it?'), {
    buttons: [
      { label: 'No, keep my save', close: false, fn: keepSave },
      { label: 'Yes, replace my save', cls: 'danger', close: false, fn: () => launch(false, { replace: true }) },
    ],
    onClose: () => $('#title-new').focus(),
  });
  $('#modal-foot button').focus();
}

let starting = false;
async function startGame(cont, { replace = false, guest = false } = {}) {
  if (!G.booted || G.started || starting || modalOpen()) return;
  starting = true;
  const buttons = ['#title-new', '#title-continue', '#title-settings'].map(id => $(id));
  buttons.forEach(b => { b.disabled = true; });
  audio.init(); audio.resume();
  try {
    if (storage.accountPending && !(await G.actions.loadAccount()).ok) return;
    if (guest) {
      const r = await logout();
      if (!r.ok) { toast(r.error); return; }
      $('#title-name').value = '';
      bus.emit('account:changed');
    } else if (!cont && !replace) {
      const r = await checkServerSave();
      if (!r.ok) { toast(r.error); return; }
      if (r.exists) { confirmNewGame(); return; }
    }
    if (cont) {
      if (!(await G.actions.load())) { toast('Could not load a saved game. No new game was started. Please retry.'); return; }
    } else {
      await G.actions.reset();
      const n = $('#title-name').value.trim(); G.state.player.name = n ? n.slice(0, 24) : (storage.user || 'Player 1');
    }
    if (storage.user) G.state.player.name = storage.user;
    setBadge(storage.user || G.state.player.name);
    $('#title').classList.add('hidden'); $('#hud').classList.remove('hidden');
    G.started = true; G.paused = false;
    input.cam.lastDrag = -99;
    bus.emit('game:start', { cont });
    if (!cont) { toast('Welcome to SF3AM! Walk with WASD or the D-pad.'); setTimeout(() => toast("Press ' for your bag, P for your phone."), 2500); }
  } finally {
    starting = false;
    buttons.forEach(b => { b.disabled = false; });
  }
}

$('#title-continue').addEventListener('click', () => startGame(true));
$('#title-new').addEventListener('click', () => startGame(false));
$('#title-settings').addEventListener('click', () => { audio.init(); openSettings('Account'); });
document.querySelectorAll('#title [data-settings-info]').forEach(link => {
  link.addEventListener('click', e => { e.preventDefault(); openSettingsInfo(link.dataset.settingsInfo); });
});

// ---------------------------------------------------------------- pause
function setPaused(p) {
  if (!G.started) return; G.paused = p;
  $('#pause').classList.toggle('hidden', !p);
  if (p) { closePhone(); closePointAndShoot(); }
}
$('#btn-pause').addEventListener('click', () => setPaused(true));
$('#pause-resume').addEventListener('click', () => setPaused(false));
$('#pause-shot').addEventListener('click', () => takeScreenshot());
$('#pause-settings').addEventListener('click', () => openSettings());
$('#pause-exit').addEventListener('click', async () => {
  await G.actions.save(true); setPaused(false);
  if (G.mode === 'inside' && G.mods.interiors) G.mods.interiors.exit(true);
  if (player.vehicle) player.dismount(true);
  G.started = false; $('#hud').classList.add('hidden'); $('#title').classList.remove('hidden');
  $('#title-continue').classList.remove('hidden');
});
$('#btn-mute').addEventListener('click', () => { audio.init(); const m = !audio.muted; audio.setMuted(m); $('#btn-mute').textContent = m ? '🔇' : '🔊'; });
bus.on('key:mute', () => $('#btn-mute').click());
bus.on('key:phone', () => { if (!G.started || G.paused) return; if (phoneOpen()) closePhone(); else openPhone(); });
bus.on('key:escape', () => {
  if (modalOpen()) return closeModal();
  if (pointAndShootOpen()) return closePointAndShoot();
  if (phoneOpen()) return closePhone();
  if (dialogueOpen()) return closeDialogue();
  if (G.started) setPaused(!G.paused);
});
addEventListener('pointerdown', () => { audio.init(); audio.resume(); }, { passive: true });

// ---------------------------------------------------------------- loop
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 60, slowT = 0, saveT = 0;
G.debugInfo = () => {
  const r = renderer.info.render, ents = [G.mods.npcs, G.mods.traffic, G.mods.animals].map(m => (m && m.count ? m.count() : 0)).join(' / ');
  return { fps: Math.round(fps), calls: r.calls, tris: r.triangles, ents };
};
const errs = new Map();
function runMods(dt) {
  for (const name in G.mods) {
    const m = G.mods[name]; if (!m || name === 'world' || !m.update || (errs.get(name) || 0) > 8) continue;
    try { m.update(dt); } catch (e) { errs.set(name, (errs.get(name) || 0) + 1); console.error(`[sf3am] ${name}.update`, e); }
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = fpsN = 0; adapt(); }
  if (!G.world) { renderer.render(scene, camera); return; }
  G.dt = dt;
  if (!G.started) {
    G.time += dt;
    G.clock.hour = (G.clock.hour + dt / G.clock.secPerDay * 24 * 3) % 24; // faster cycle behind the title
    if (G.world.update) G.world.update(dt);
    titleCamera(G.time);
    renderer.render(scene, camera);
    return;
  }
  if (!G.paused) {
    G.time += dt;
    G.state.stats.playedSec += dt;
    G.advanceTime(dt / G.clock.secPerDay * 24);
    pollInput(dt);
    updatePlayer(dt);
    if (G.world.update) G.world.update(dt);
    runMods(dt);
    audio.update(dt);
    saveT += dt; if (saveT > 60) { saveT = 0; if (!player.locked && G.mode !== 'race') G.actions.save(true); }
  }
  updateCamera(G.paused ? 0 : dt);
  updateHud(dt);
  renderer.render(scene, camera);
}

// adaptive resolution keeps the frame rate smooth on weaker GPUs
function adapt() {
  if (fps < 38) slowT += 0.5; else if (fps > 55) slowT = Math.max(0, slowT - 0.25);
  if (slowT >= 2 && pr > 0.7) { pr = Math.max(0.7, pr - 0.15); renderer.setPixelRatio(pr); resize(); slowT = 0; }
}

addEventListener('beforeunload', () => { if (G.started) { try { G.actions.save(true); } catch { /* ignore */ } } });
window.SF3AM = G; // handy for debugging

boot().then(() => requestAnimationFrame(frame)).catch(e => {
  console.error(e); status.textContent = 'Failed to start: ' + e.message; requestAnimationFrame(frame);
});
