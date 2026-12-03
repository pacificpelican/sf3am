// In-game smartphone shell. Apps register themselves; Settings is one of them (see settings.js).
import { G, $, el, bus } from './core.js';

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

/** True when the element's own text nodes are laid out on one line right now. */
function isSingleLine(o, fontSize) {
  const r = document.createRange(); let top = Infinity, bottom = -Infinity;
  for (const n of o.childNodes) {
    if (n.nodeType !== 3 || !n.textContent.trim()) continue;
    r.selectNodeContents(n);
    for (const q of r.getClientRects()) { top = Math.min(top, q.top); bottom = Math.max(bottom, q.bottom); }
  }
  return bottom > top && bottom - top < fontSize * 2;
}

/** Rasterizes the phone's DOM (SVG foreignObject; computed styles inlined, canvases and scroll offsets baked in) to a canvas. */
async function capturePhone() {
  const phone = $('#phone'), box = phone.getBoundingClientRect(), W = Math.round(box.width), H = Math.round(box.height), scale = 2;
  const clone = phone.cloneNode(true);
  const pairs = [[phone, clone]];
  for (let i = 0; i < pairs.length; i++) for (let k = 0; k < pairs[i][0].children.length; k++) pairs.push([pairs[i][0].children[k], pairs[i][1].children[k]]);
  for (const [o, c] of pairs) {
    const cs = getComputedStyle(o);
    c.style.cssText = Array.from(cs).map(p => `${p}:${cs.getPropertyValue(p)}`).join(';');
    c.style.animation = 'none';
    // Computed value is "auto" on touch browsers, which lets the engine re-inflate text inside the SVG image.
    c.style.setProperty('-webkit-text-size-adjust', 'none'); c.style.setProperty('text-size-adjust', 'none');
    // Boxes are pinned to their live size, so text that fit exactly (emoji metrics differ slightly in the SVG) must not wrap.
    if (cs.whiteSpace === 'normal' && isSingleLine(o, parseFloat(cs.fontSize))) c.style.whiteSpace = 'nowrap';
    if (o instanceof HTMLCanvasElement) {
      const img = document.createElement('img');
      try { img.src = o.toDataURL('image/png'); } catch { continue; }
      img.style.cssText = c.style.cssText; c.replaceWith(img);
    } else if (o instanceof HTMLInputElement) c.setAttribute('value', o.value);
    else if (o instanceof HTMLTextAreaElement) c.textContent = o.value;
    else if ((o.scrollTop || o.scrollLeft) && c.firstElementChild) {
      const wrap = document.createElement('div');
      wrap.style.cssText = `transform:translate(${-o.scrollLeft}px,${-o.scrollTop}px)`;
      while (c.firstChild) wrap.append(c.firstChild);
      c.append(wrap); c.style.overflow = 'hidden';
    }
  }
  clone.style.cssText += `;position:relative;inset:auto;margin:0;transform:none;width:${W}px;height:${H}px;box-shadow:none`;
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><foreignObject width="${W}" height="${H}">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale;
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); // SVG is laid out at the phone's real CSS size, then rasterized at 2x
  return cv;
}

async function phoneScreenshot() {
  if (!G.screenshot) return;
  try { G.screenshot({ canvas: await capturePhone(), title: 'Phone Screenshot' }); }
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
