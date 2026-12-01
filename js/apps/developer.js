// Developer app: a secret phone app that only exists while the phone is plugged into the LENNY computer at Bloopy Labs.
// It has one box, "Install Bloopy". Putting the phone down, leaving this screen, or walking away disconnects it (and cancels a transfer).
import { G, el } from '../core.js';
import { toast } from '../ui.js';
import { openPhone, phoneOpen } from '../phoneshell.js';

let connected = false, anchor = null, timer = 0, view = null;
const D = () => G.data.startup || {};

export const isConnected = () => connected;

/** Plug the phone into the computer at `anchor` ({x,z} world) and open the Developer app. */
export function connectPhone(at) {
  anchor = at; connected = true;
  openPhone('developer');
  if (!phoneOpen()) { connected = false; anchor = null; return; }
  G.audio?.sfx?.('ui');
  toast('🔌 Phone connected to LENNY-DEV-01.');
}

export function disconnect(silent) {
  clearInterval(timer); timer = 0; view = null;
  if (!connected) return;
  connected = false; anchor = null;
  if (!silent) toast('🔌 Phone disconnected.');
}

/** Per-frame: a connection only lasts while you stand at the computer inside Bloopy Labs. */
export function updateDeveloper() {
  if (!connected) return;
  const P = G.player;
  if (G.mode === 'inside' && anchor && Math.hypot(P.pos.x - anchor.x, P.pos.z - anchor.z) <= 5.5) return;
  const showing = !!view;
  disconnect();
  if (showing && phoneOpen()) openPhone(); // the Developer screen is gone: back to the home screen
}

function finishInstall() {
  clearInterval(timer); timer = 0;
  G.state.flags.bloopyOwned = true;
  G.log?.({ icon: '👾', cat: 'tech', text: 'Installed Bloopy from the Bloopy Labs developer console' });
  toast('👾 Bloopy installed. Find it on your home screen.');
  if (view?.root.isConnected) draw();
}

function draw() {
  const v = view; if (!v) return;
  const owned = !!G.state.flags.bloopyOwned;
  v.btn.disabled = owned || v.busy;
  v.btn.textContent = owned ? 'Installed ✓' : v.busy ? 'Installing…' : 'Install Bloopy app';
  v.bar.parentElement.classList.toggle('hidden', !v.busy);
  v.msg.textContent = owned ? 'Bloopy is on your phone now. Leave this screen and it will be waiting on your home screen. (This console disconnects, too.)' : v.busy ? 'Transferring… keep this screen open.' : 'Ready. Bloopy is an AI helper with a face. It can do everything Helper can.';
}

export function renderDeveloper(root) {
  const co = D().company || {};
  const bar = el('i', { style: 'width:0%' });
  const btn = el('button', { class: 'dv-install', type: 'button' }, 'Install Bloopy app');
  const msg = el('p', { class: 'dv-msg' });
  const card = el('div', { class: 'dv-card' },
    el('div', { class: 'dv-app' }, '👾'),
    el('div', {}, el('b', {}, `${co.product || 'Bloopy'} (beta)`), el('div', { class: 'fine' }, `by ${co.name || 'Bloopy Labs'} · v0.9 · 4.2 MB`)),
  );
  root.append(el('div', { class: 'dv' },
    el('div', { class: 'dv-head' }, el('span', {}, '⚙ DEVELOPER'), el('span', { class: 'dv-on' }, '● CONNECTED')),
    el('div', { class: 'dv-dev' }, 'LENNY-DEV-01 · USB-C · build 0.3.1-alpha'),
    card, btn, el('div', { class: 'dv-prog hidden' }, bar), msg,
    el('p', { class: 'fine' }, 'This console disconnects when you leave this screen, put the phone down, or step away from the computer.')));
  view = { root, bar, btn, msg, busy: false };
  btn.addEventListener('click', () => {
    if (G.state.flags.bloopyOwned || view.busy) return;
    view.busy = true; draw();
    let p = 0;
    timer = setInterval(() => { p += 4 + Math.random() * 7; bar.style.width = Math.min(100, p) + '%'; if (p >= 100) { view.busy = false; finishInstall(); } }, 160);
  });
  draw();
}

export function closeDeveloper() { disconnect(); }
