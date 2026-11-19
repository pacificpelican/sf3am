// In-game smartphone shell. Apps register themselves; Settings is one of them (see settings.js).
import { G, $, el, bus } from './core.js';

const apps = new Map();
let current = null, backFn = null;

/** registerApp({id,name,icon:'emoji',color:'#hex',badge:()=>number,hidden:()=>bool,overlay:bool,render(container, api),onClose})
 *  `overlay` apps dock the phone to a corner (translucent on mobile) and leave the game playable underneath. */
export function registerApp(app) { apps.set(app.id, app); return app; }
export function getApp(id) { return apps.get(id); }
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
    if (a.hidden && a.hidden()) continue;
    const n = a.badge ? a.badge() : 0;
    grid.append(el('button', { class: 'app', onclick: () => openApp(a.id) },
      el('span', { class: 'ico', style: `background:${a.color || '#7a2f8f'};${a.iconStyle || ''}` }, a.icon || '📱'),
      a.name, n ? el('span', { class: 'badge' }, String(n)) : null));
  }
  scr.append(grid);
}

export function openApp(id) {
  const a = apps.get(id); if (!a) return home();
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

export function initPhone() {
  $('#phone-home').addEventListener('click', home);
  $('#phone-back').addEventListener('click', () => { if (backFn) { const f = backFn; backFn = null; f(); } else home(); });
  $('#phone-close').addEventListener('click', closePhone);
  $('#phone-root').addEventListener('pointerdown', e => { if (e.target.id === 'phone-root') closePhone(); });
  $('#btn-phone').addEventListener('click', () => (phoneOpen() ? closePhone() : openPhone()));
}
