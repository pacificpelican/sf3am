// In-game smartphone shell. Apps register themselves; Settings is one of them (see settings.js).
import { G, $, el, bus } from './core.js';
import { captureElement } from './ui.js';

const apps = new Map();
let current = null, backFn = null;

/** registerApp({id,name,icon:'emoji',color:'#hex',badge:()=>number,hidden:()=>bool,overlay:bool,render(container, api),onClose})
 *  `overlay` apps dock the phone to a corner (translucent on mobile) and leave the game playable underneath. */
export function registerApp(app) { apps.set(app.id, app); return app; }
export function unregisterApp(id) {
  if (current === id && phoneOpen()) home();
  apps.delete(id);
}
/** Installed-check (the SF3AM Store): apps it rejects are left off the home screen and cannot be opened. */
let installedGate = null;
export function setInstalledGate(fn) { installedGate = fn; }
const installed = a => !installedGate || installedGate(a.id);
export function getApp(id) { return apps.get(id); }
/** Apps on the home screen right now (registered, installed and not hidden). */
export function homeApps() { return [...apps.values()].filter(a => !(a.hidden && a.hidden()) && installed(a)); }
export function phoneOpen() { return !$('#phone-root').classList.contains('hidden'); }
export function overlayOpen() { return phoneOpen() && !!(current && apps.get(current)?.overlay); }
/** True while the phone covers the game and should block movement/interaction (not for overlay apps). */
export function phoneBlocksGame() { return phoneOpen() && !overlayOpen(); }

export function openPhone(appId) {
  const lost = G.phoneBlocked && G.phoneBlocked();
  if (lost) { bus.emit('toast', '📱 ' + lost); return; }
  $('#phone-root').classList.remove('hidden');
  bus.emit('phone:open');
  if (appId && apps.has(appId)) openApp(appId); else home();
}
export function closePhone() {
  if (!phoneOpen()) return;
  if (current && apps.get(current)?.onClose) apps.get(current).onClose();
  current = null; backFn = null;
  $('#phone-root').classList.add('hidden');
  $('#phone-root').classList.remove('phone-overlay');
  bus.emit('phone:close');
}

function home() {
  if (current && apps.get(current)?.onClose) apps.get(current).onClose();
  current = null; backFn = null;
  $('#phone-root').classList.remove('phone-overlay');
  const scr = $('#phone-screen'); scr.innerHTML = '';
  scr.append(el('div', { class: 'phone-wall' }, 'SF3AM'));
  const grid = el('div', { class: 'apps' });
  for (const a of apps.values()) {
    if ((a.hidden && a.hidden()) || !installed(a)) continue;
    const n = a.badge ? a.badge() : 0;
    grid.append(el('button', { class: 'app', onclick: () => openApp(a.id) },
      el('span', { class: 'ico', style: `background:${a.color || '#7a2f8f'};${a.iconStyle || ''}` }, a.icon || '📱'),
      a.name, n ? el('span', { class: 'badge' }, String(n)) : null));
  }
  scr.append(grid);
}

export function openApp(id) {
  const a = apps.get(id); if (!a) return home();
  if (!installed(a)) { bus.emit('toast', `${a.name} is not installed. Get it from the SF3AM Store.`); return home(); }
  if (current && apps.get(current)?.onClose) apps.get(current).onClose();
  current = id; backFn = null;
  $('#phone-root').classList.toggle('phone-overlay', !!a.overlay);
  const scr = $('#phone-screen'); scr.innerHTML = '';
  scr.scrollTop = 0;
  const api = {
    setBack(fn) { backFn = fn; },
    refresh() { if (current === id) openApp(id); },
    home,
  };
  a.render(scr, api);
}

async function phoneScreenshot() {
  if (!G.screenshot) return;
  try { G.screenshot({ canvas: await captureElement($('#phone')), title: 'Phone Screenshot' }); }
  catch { bus.emit('toast', 'Could not capture the phone screen.'); }
}

export function initPhone() {
  // Long-press on the home button screenshots what is on the phone screen (credits bar included, like the other screenshots).
  const homeBtn = $('#phone-home');
  let hold = 0, held = false;
  const cancelHold = () => { clearTimeout(hold); hold = 0; };
  homeBtn.addEventListener('pointerdown', () => {
    held = false; cancelHold();
    hold = setTimeout(() => {
      hold = 0; held = true;
      if (navigator.vibrate) navigator.vibrate(25);
      phoneScreenshot();
      const scr = $('#phone-screen'); scr.classList.add('shutter'); setTimeout(() => scr.classList.remove('shutter'), 220);
    }, 650);
  });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) homeBtn.addEventListener(t, cancelHold);
  homeBtn.addEventListener('contextmenu', e => e.preventDefault());
  homeBtn.addEventListener('click', () => { if (held) { held = false; return; } home(); });
  $('#phone-back').addEventListener('click', () => { if (backFn) { const f = backFn; backFn = null; f(); } else home(); });
  $('#phone-close').addEventListener('click', closePhone);
  $('#phone-root').addEventListener('pointerdown', e => { if (e.target.id === 'phone-root') closePhone(); });
  $('#btn-phone').addEventListener('click', () => (phoneOpen() ? closePhone() : openPhone()));
}
