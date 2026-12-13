// Unified input: keyboard, on-screen D-pad / action pad, camera orbit + zoom (mouse, touch, wheel, pinch).
// The on-screen controller lives in fixed CSS pixels, so camera zoom never changes its size.
import { G, $, $$, clamp, bus } from './core.js';
import { pointAndShootOpen } from './apps/camera.js';

export const input = {
  axis: { x: 0, y: 0 },      // x: right+, y: forward+ (camera-relative intent)
  run: false,
  auto: null,                // {wx, wz, run}: world-space walking intent injected by the Helper agent
  manual: 0,                 // magnitude of the player's own movement input this frame (keyboard + D-pad)
  held: { stop: false, act: false },
  cam: { yaw: Math.PI, pitch: 0.42, dist: 9, min: 2.5, max: 60, lastDrag: -99 },
  keys: new Set(),
};

const KEYMAP = { '/': 'talk', '.': 'act', ',': 'stop', "'": 'bag', ';': 'dance' };
// Number pad as an 8-way pad, matched by physical key so it works with NumLock on or off.
const NUMPAD = { Numpad7: [-1, 1], Numpad8: [0, 1], Numpad9: [1, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad1: [-1, -1], Numpad2: [0, -1], Numpad3: [1, -1] };
const numpadHeld = new Set();
const touchAxis = { x: 0, y: 0 };
let runToggle = false;

function typing(e) { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
function press(name) { bus.emit('btn', name); }

addEventListener('keydown', e => {
  if (typing(e)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (NUMPAD[e.code]) { e.preventDefault(); numpadHeld.add(e.code); return; }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', '/', "'", 'Tab'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  input.keys.add(k);
  if (k === ',') input.held.stop = true;
  if (KEYMAP[k]) press(KEYMAP[k]);
  else if (k === 'Escape') bus.emit('key:escape');
  else if (k === 'p' || k === 'Tab') bus.emit('key:phone');
  else if (k === 'm') bus.emit('key:mute');
  else if (k === 'f' || (k === 'e' && !e.shiftKey)) press('act');
  else if (k === 'c') bus.emit('key:camreset');
  else if (k === 'Enter') bus.emit('key:enter');
  else if (k === ' ') input.held.stop = true;
  bus.emit('key', k);
});
addEventListener('keyup', e => {
  numpadHeld.delete(e.code);
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  input.keys.delete(k);
  if (k === ',' || k === ' ') input.held.stop = false;
  if (k === ',') bus.emit('btn:release', 'stop');
  if (k === '.') input.held.act = false;
});
addEventListener('blur', () => { input.keys.clear(); numpadHeld.clear(); input.held.stop = false; touchAxis.x = touchAxis.y = 0; bus.emit('btn:cancel', 'stop'); });

// Poll once per frame: merges keyboard + touch axis, handles camera keys.
export function pollInput(dt) {
  const k = input.keys;
  let x = 0, y = 0;
  if (k.has('w') || k.has('ArrowUp')) y += 1;
  if (k.has('s') || k.has('ArrowDown')) y -= 1;
  if (k.has('d') || k.has('ArrowRight')) x += 1;
  if (k.has('a') || k.has('ArrowLeft')) x -= 1;
  for (const c of numpadHeld) { x += NUMPAD[c][0]; y += NUMPAD[c][1]; }
  x += touchAxis.x; y += touchAxis.y;
  input.manual = Math.hypot(x, y);
  const c = input.cam;
  if (input.auto && input.manual < 0.3) {
    const a = input.auto, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    x += a.wz * sy - a.wx * cy; y += a.wx * sy + a.wz * cy; // world direction -> camera-relative axes
  }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  input.axis.x = x; input.axis.y = y;
  input.run = k.has('Shift') || runToggle || !!(input.auto && input.auto.run && input.manual < 0.3);
  if (k.has('q')) { c.yaw += 1.8 * dt; c.lastDrag = G.time; }
  if (k.has('e') && k.has('Shift')) { c.yaw -= 1.8 * dt; c.lastDrag = G.time; }
  if (k.has('=') || k.has('+')) c.dist = clamp(c.dist * (1 - 1.2 * dt), c.min, c.max);
  if (k.has('-') || k.has('_')) c.dist = clamp(c.dist * (1 + 1.2 * dt), c.min, c.max);
  if (k.has(',')) input.held.stop = true;
}

export function initInput() {
  const canvas = $('#game');
  // ---- on-screen D-pad (360° touch vector, hidden diagonals) ----
  const dpad = $('#dpad'), nub = $('#dpad-nub');
  let dpadId = null;
  const setVec = ev => {
    const r = dpad.getBoundingClientRect();
    let dx = (ev.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (ev.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    const dead = 0.18, mm = Math.hypot(dx, dy);
    if (mm < dead) { touchAxis.x = touchAxis.y = 0; } else { const s = (mm - dead) / (1 - dead) / mm; touchAxis.x = dx * s; touchAxis.y = -dy * s; }
    nub.style.transform = `translate(${dx * 42}px,${dy * 42}px)`;
    $$('#dpad button').forEach(b => {
      const d = b.dataset.dir;
      b.classList.toggle('on', (d === 'up' && touchAxis.y > .35) || (d === 'down' && touchAxis.y < -.35) || (d === 'left' && touchAxis.x < -.35) || (d === 'right' && touchAxis.x > .35));
    });
  };
  const endDpad = () => { dpadId = null; touchAxis.x = touchAxis.y = 0; nub.style.transform = ''; $$('#dpad button').forEach(b => b.classList.remove('on')); };
  dpad.addEventListener('pointerdown', e => { dpadId = e.pointerId; dpad.setPointerCapture(e.pointerId); setVec(e); e.preventDefault(); });
  dpad.addEventListener('pointermove', e => { if (e.pointerId === dpadId) setVec(e); });
  dpad.addEventListener('pointerup', e => { if (e.pointerId === dpadId) endDpad(); });
  dpad.addEventListener('pointercancel', endDpad);

  // ---- action pad ----
  $$('.act').forEach(b => {
    const name = b.dataset.act;
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('on'); if (name === 'stop') input.held.stop = true; if (name === 'act') input.held.act = true; press(name); });
    const up = (cancel = false) => { const pressed = b.classList.contains('on'); b.classList.remove('on'); if (name === 'stop') input.held.stop = false; if (name === 'act') input.held.act = false; if (pressed) bus.emit(cancel ? 'btn:cancel' : 'btn:release', name); };
    b.addEventListener('pointerup', () => up()); b.addEventListener('pointerleave', () => up(true)); b.addEventListener('pointercancel', () => up(true));
  });
  $('#btn-run').addEventListener('pointerdown', e => { e.preventDefault(); runToggle = !runToggle; $('#btn-run').classList.toggle('on', runToggle); });

  // ---- camera orbit / zoom ----
  const ptrs = new Map(); let pinch0 = 0, dist0 = 0;
  canvas.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); dist0 = input.cam.dist; }
  });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    const c = input.cam;
    if (ptrs.size === 1) {
      c.yaw += dx * 0.0055; c.pitch = clamp(c.pitch + dy * 0.004, pointAndShootOpen() ? -1.38 : 0.06, 1.38); c.lastDrag = G.time;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch0 > 0) c.dist = clamp(dist0 * pinch0 / d, c.min, c.max);
      c.lastDrag = G.time;
    }
  });
  const up = e => { ptrs.delete(e.pointerId); pinch0 = 0; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); const c = input.cam; c.dist = clamp(c.dist * Math.exp(e.deltaY * 0.0012), c.min, c.max); }, { passive: false });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  ['gesturestart', 'gesturechange'].forEach(t => addEventListener(t, e => e.preventDefault()));
}
