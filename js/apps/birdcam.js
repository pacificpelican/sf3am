// Bird Monitor app: a wi-fi pet cam aimed at the conure's perch in the player's flat. The flat only exists in the scene while the player is
// inside it, so the feed is a small separate scene (own renderer + canvas, alive only while the app is open) rebuilt from the same room style.
// When the conure is out with you (shoulder / flying / heading home) the feed shows an empty perch.
import * as THREE from 'three';
import { G, el, clockStr } from '../core.js';
import { makeRoom } from '../interiors/room.js';
import { APARTMENT } from '../interiors/types.js';

const PERCH = { x: 0.2, z: -3.5 };       // same spot as the real perch (interiors/types.js)
const CAM_POS = [0.95, 1.3, -2.3], CAM_LOOK = [0.2, 1.0, -3.5];
let cam = null;

export function renderBirdCam(root) {
  injectCss();
  const screen = el('div', { class: 'bc-screen' });
  const canvas = el('canvas', { class: 'bc-canvas' });
  const live = el('div', { class: 'bc-live' }, '● LIVE'), clock = el('div', { class: 'bc-clock' }), where = el('div', { class: 'bc-where' }, 'LIVING ROOM'), sig = el('div', { class: 'bc-sig' }, '📶');
  const note = el('div', { class: 'bc-note hidden' });
  screen.append(canvas, el('div', { class: 'bc-scan' }), live, clock, where, sig, note);
  const status = el('p', { class: 'fine', style: 'text-align:center;margin:6px 0 0' });
  root.append(el('h3', { style: 'margin:4px 0 8px;color:var(--amber)' }, '🦜 Bird Monitor'), screen, status);
  try { start(canvas, screen, { clock, note, status }); } catch (e) {
    console.warn('[birdcam] camera unavailable:', e);
    screen.classList.add('off'); note.classList.remove('hidden'); note.textContent = 'No signal. The camera cannot connect right now.';
  }
}

export function closeBirdCam() { if (cam) stop(); }

const pet = () => G.mods.dogs?.conure?.petInfo?.() || { name: 'Kiwi', joy: 30, out: false };
const sleepTime = () => G.clock.hour >= 22 || G.clock.hour < 6.5;

function start(canvas, screen, ui) {
  if (cam) stop();
  const W = Math.max(240, Math.min(420, canvas.parentElement.clientWidth || 340)), H = Math.round(W * 0.78);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(APARTMENT.mood.bg);
  const camera = new THREE.PerspectiveCamera(58, W / H, 0.1, 40);
  camera.position.set(...CAM_POS); camera.lookAt(...CAM_LOOK);

  const room = makeRoom(APARTMENT.w, APARTMENT.d, { name: 'birdcam', seed: 7, ...APARTMENT.room });
  room.addWindow('back', -2.6, { curtain: 0x8a3a6a }); room.addWindow('back', 2.6, { curtain: 0x8a3a6a });
  room.addStringLights(-5.2, -4.35, 5.2, -4.35, 2.65, { count: 18, sag: 0.4 });
  room.place('bed', 4.2, -3.3, 0); room.place('lamp', 2.9, -3.9, 0, { scale: 0.7 });
  room.place('plant', 0.7, 3.9, 0); room.place('sofa', -3.1, -0.4, Math.PI);
  scene.add(room.group);

  const M = G.models, perch = M.makeFurniture('perch'), top = perch.userData.perch || { x: 0, y: 1.0, z: 0 };
  perch.position.set(PERCH.x, 0, PERCH.z); room.group.add(perch);
  const bird = M.makeAnimal('conure'); bird.scale.setScalar(1.3); bird.position.set(top.x + 0.05, top.y, top.z); perch.add(bird);

  const hemi = new THREE.HemisphereLight(0xffe4c8, 0x5a3a6a, 1), dir = new THREE.DirectionalLight(0xffd0a0, 1);
  dir.position.set(2, 8, 4); scene.add(hemi, dir);
  const lamps = [
    new THREE.PointLight(0xff9a6a, 9, 6, 2), new THREE.PointLight(0xffc27a, 12, 10, 2),
  ];
  lamps[0].position.set(2.9, 1.1, -3.9); lamps[1].position.set(0.5, 2.3, -0.5); scene.add(...lamps);

  cam = { renderer, scene, camera, room, bird, perch, canvas, screen, ui, hemi, dir, raf: 0, last: performance.now(), t: 1, chirpT: 4, hop: 0, sleeping: null, out: null, clockTxt: '' };
  const loop = now => {
    if (!cam || cam.canvas !== canvas) return;
    if (!canvas.isConnected) { stop(); return; }
    cam.raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - cam.last) / 1000); cam.last = now;
    frame(dt);
  };
  cam.raf = requestAnimationFrame(loop);
  frame(0.016);
}

function frame(dt) {
  const c = cam, info = pet(), day = G.clock.daylight();
  const night = day < 0.18;
  // the camera switches to infrared in the dark
  c.screen.classList.toggle('ir', night);
  c.hemi.intensity = 1.2 * (night ? 0.55 : 0.4 + 0.8 * day); c.dir.intensity = 0.9 * (0.3 + 0.7 * day);
  c.room.update(dt);

  const txt = `DAY ${G.clock.day} · ${clockStr(G.clock.hour)}`;
  if (txt !== c.clockTxt) { c.clockTxt = txt; c.ui.clock.textContent = txt; }
  if (info.out !== c.out) {
    c.out = info.out; c.bird.visible = !info.out;
    c.ui.note.classList.toggle('hidden', !info.out);
    c.ui.note.textContent = `${info.name} is out with you. The perch is empty.`;
    c.sleeping = null; c.t = 1;
  }
  if (!info.out) birdFrame(dt);
  c.ui.status.textContent = `${info.name} · ${info.out ? 'out with you' : c.sleeping ? 'asleep' : poseLabel(c.bird.userData.pose)} · joy ${info.joy}%`;
  c.renderer.render(c.scene, c.camera);
}

const poseLabel = p => (p === 'eat' ? 'preening' : p === 'fly' ? 'fluttering' : 'perched');

// same idle behaviour as the real perch (dogs/conure.js), but self-contained so it also runs when the flat is not loaded
function birdFrame(dt) {
  const c = cam, b = c.bird, u = b.userData, night = sleepTime();
  c.t -= dt; c.chirpT -= dt;
  if (night !== c.sleeping) { c.sleeping = night; u.setPose(night ? 'sleep' : 'idle'); c.t = 2; }
  if (!night && c.t <= 0) {
    const r = Math.random();
    if (r < 0.3) { u.setPose('idle'); c.t = 3 + Math.random() * 4; }
    else if (r < 0.55) { u.setPose('eat'); c.t = 2 + Math.random() * 1.5; }
    else if (r < 0.72) { u.setPose('fly'); c.t = 0.9; }
    else { u.setPose('idle'); c.hop = 0.4; c.t = 2 + Math.random() * 3; }
  }
  if (!night && c.chirpT <= 0) { c.chirpT = 9 + Math.random() * 12; G.mods.dogs?.conure?.chirp?.(0.7); c.hop = 0.5; }
  c.hop = Math.max(0, c.hop - dt * 2);
  const top = c.perch.userData.perch || { y: 1.0 };
  b.position.y = top.y + Math.sin(c.hop * Math.PI) * 0.05;
  // she watches the camera when awake
  const want = Math.atan2(CAM_POS[0] - PERCH.x, CAM_POS[2] - PERCH.z);
  b.rotation.y += (night ? 1.1 - b.rotation.y : want - b.rotation.y) * Math.min(1, 1.5 * dt);
  u.animate(dt, 0);
}

function stop() {
  const c = cam; cam = null;
  if (!c) return;
  cancelAnimationFrame(c.raf);
  try { c.room.dispose(); } catch { /* ignore */ }
  try { c.renderer.dispose(); c.renderer.forceContextLoss(); } catch { /* ignore */ }
}

function injectCss() {
  if (document.getElementById('birdcam-css')) return;
  const s = document.createElement('style'); s.id = 'birdcam-css';
  s.textContent = `
.bc-screen{position:relative;border-radius:14px;overflow:hidden;background:#000;border:2px solid #2b1a47;box-shadow:0 0 0 1px rgba(255,255,255,.08)}
.bc-canvas{display:block;width:100%;height:auto;aspect-ratio:1/.78}
.bc-screen.off{aspect-ratio:1/.78}
.bc-scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(0,0,0,.16) 0 1px,transparent 1px 3px);mix-blend-mode:multiply}
.bc-screen.ir .bc-canvas{filter:grayscale(1) brightness(1.35) contrast(1.1)}
.bc-screen.ir::after{content:'';position:absolute;inset:0;pointer-events:none;background:rgba(60,255,110,.32);mix-blend-mode:multiply}
.bc-live,.bc-clock,.bc-where,.bc-sig{position:absolute;z-index:2;font:700 11px Consolas,monospace;color:#fff;text-shadow:0 1px 3px #000;letter-spacing:.5px}
.bc-live{top:7px;left:9px;color:#ff5a5a;animation:bcblink 1.4s steps(2,jump-none) infinite}
.bc-clock{top:7px;right:9px}.bc-where{bottom:7px;left:9px}.bc-sig{bottom:5px;right:9px;font-size:13px}
.bc-note{position:absolute;z-index:2;left:10px;right:10px;bottom:30px;text-align:center;padding:6px 10px;border-radius:10px;background:rgba(14,7,32,.78);font-size:13px}
.bc-screen.off{display:flex;align-items:center;justify-content:center;min-height:200px}.bc-screen.off .bc-note{position:static}
@keyframes bcblink{50%{opacity:.25}}`;
  document.head.append(s);
}
