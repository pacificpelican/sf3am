// UI helpers: toasts, dialogue box, modal, interaction prompt, screen fade.
import { G, $, el, esc, bus, clockStr, money } from './core.js';

export function toast(msg, cls = '') {
  const box = $('#toasts');
  const t = el('div', { class: 'toast ' + cls }, msg);
  box.append(t);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => t.classList.add('out'), 3600);
  setTimeout(() => t.remove(), 4000);
}
bus.on('toast', m => toast(m));
bus.on('warn', m => toast(m, 'warn'));

// ---- dialogue -----------------------------------------------------------
let dlg = null;
export function dialogueOpen() { return !!dlg; }
/** Snapshot of the open conversation for the Helper agent: {name, text, options:[labels], free}. */
export function dialogueState() { return dlg ? { name: dlg.name, text: dlg.text, options: dlg.options.map(o => o.label), free: !!dlg.opts.free } : null; }
export const dialogueCtl = () => dlg;
/**
 * say(name, text, {choices:[{label,fn,keep}], portrait:'emoji', tag:'Barista', free:fn(text,ctl), onClose})
 * Update later with ctl.set(text, choices). Choice fn(ctl) runs after the box closes unless keep:true.
 * ctl.choose(option) / ctl.freeText(text) drive the box programmatically (used by the Helper agent).
 */
export function say(name, text, opts = {}) {
  const root = $('#dialogue');
  const ctl = {
    opts, name, text: '', options: [],
    choose(c) { if (c.keep !== true) ctl.close(); c.fn && c.fn(ctl); },
    freeText(v) { if (opts.free && v) opts.free(v, ctl); },
    set(t, choices, extra = {}) {
      const { ai: isAi, ...rest } = extra; // `ai` marks this one line as AI-generated; it is not sticky
      Object.assign(opts, rest);
      ctl.text = t;
      root.innerHTML = '';
      const who = el('div', { class: 'who' }, el('span', { class: 'portrait' }, opts.portrait || '🙂'),
        el('span', {}, name), opts.tag ? el('span', { class: 'tag' }, opts.tag) : null);
      root.append(who, el('div', { class: 'txt' }, t, isAi ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null));
      bus.emit('dialogue:line', { name, text: t, ai: !!isAi });
      const ch = el('div', { class: 'choices' });
      ctl.options = choices || [{ label: 'Bye', fn: null }];
      ctl.options.forEach(c => {
        ch.append(el('button', { onclick: ev => { ev.stopPropagation(); ctl.choose(c); } }, c.label));
      });
      root.append(ch);
      if (opts.free) {
        const inp = el('input', { placeholder: 'Say something…', maxlength: 140 });
        const go = () => { const v = inp.value.trim(); if (!v) return; inp.value = ''; ctl.refocus = true; opts.free(v, ctl); inp.focus({ preventScroll: true }); };
        inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') go(); });
        root.append(el('div', { class: 'free' }, inp, el('button', { class: 'btn small', onclick: go }, 'Send')));
        if (ctl.refocus) inp.focus({ preventScroll: true }); // keep typing after each reply re-renders the box
      }
    },
    close() {
      if (dlg !== ctl) return;
      dlg = null; root.classList.add('hidden'); root.innerHTML = '';
      opts.onClose && opts.onClose();
      bus.emit('dialogue:close', ctl);
    },
  };
  if (dlg) dlg.close();
  dlg = ctl;
  root.classList.remove('hidden');
  ctl.set(text, opts.choices);
  bus.emit('dialogue:open', ctl);
  return ctl;
}
export function closeDialogue() { dlg && dlg.close(); }

// ---- DOM capture (screenshots of UI) ---------------------------------------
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

/** Rasterizes a DOM element (SVG foreignObject; computed styles inlined, canvases and scroll offsets baked in) to a 2x canvas.
 *  Used for phone and bag screenshots; pass them to G.screenshot({canvas}) for the credits bar. opts.skip(el) hides elements. */
export async function captureElement(node, opts = {}) {
  const box = node.getBoundingClientRect(), W = Math.round(box.width), H = Math.round(box.height), scale = 2;
  const skip = opts.skip, clone = node.cloneNode(true);
  const pairs = [[node, clone]];
  for (let i = 0; i < pairs.length; i++) for (let k = 0; k < pairs[i][0].children.length; k++) pairs.push([pairs[i][0].children[k], pairs[i][1].children[k]]);
  for (const [o, c] of pairs) {
    if (skip && skip(o)) { c.style.cssText = 'visibility:hidden'; continue; }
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
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); // SVG is laid out at the element's real CSS size, then rasterized at 2x
  return cv;
}

// ---- modal --------------------------------------------------------------
let modalOnClose = null;
export function modalOpen() { return !$('#modal-root').classList.contains('hidden'); }
/** openModal(title, contentElOrHtml, {buttons:[{label,cls,fn,close}], onClose}) -> body element */
export function openModal(title, content, opts = {}) {
  $('#modal-title').textContent = title;
  const body = $('#modal-body'); body.innerHTML = '';
  if (typeof content === 'string') body.innerHTML = content; else if (content) body.append(content);
  const foot = $('#modal-foot'); foot.innerHTML = '';
  (opts.buttons || []).forEach(b => foot.append(el('button', { class: 'btn small ' + (b.cls || ''), onclick: () => { if (b.fn) b.fn(); if (b.close !== false) closeModal(); } }, b.label)));
  modalOnClose = opts.onClose || null;
  $('#modal-root').classList.remove('hidden');
  bus.emit('modal:open');
  return body;
}
export function closeModal() {
  if (!modalOpen()) return;
  $('#modal-root').classList.add('hidden');
  const f = modalOnClose; modalOnClose = null; f && f();
  bus.emit('modal:close');
}
// Full-screen image viewer that sits above any open modal; any click or key closes it.
export function lightbox(src, caption = '', onClose = null) {
  const box = el('div', { class: 'lightbox', role: 'dialog', 'aria-label': caption || 'Image' },
    el('img', { src, alt: caption }),
    caption ? el('div', { class: 'lightbox-cap' }, caption) : null,
    el('div', { class: 'lightbox-hint fine' }, 'Tap or press any key to close'));
  const close = () => {
    removeEventListener('keydown', onKey, true);
    box.remove(); bus.emit('lightbox:close'); onClose && onClose();
  };
  // Capture phase so the key doesn't also close the bag or reach the game.
  const onKey = e => { e.preventDefault(); e.stopImmediatePropagation(); close(); };
  box.addEventListener('click', close);
  addEventListener('keydown', onKey, true);
  document.body.append(box);
  return close;
}
export function confirmModal(title, text, onYes, yesLabel = 'Confirm', danger = false) {
  openModal(title, el('p', {}, text), { buttons: [{ label: 'Cancel' }, { label: yesLabel, cls: danger ? 'danger' : 'primary', fn: onYes }] });
}

// ---- prompt (interaction hint) ---------------------------------------------
let lastPrompt = '';
export function setPrompt(html) {
  const p = $('#prompt');
  if (html === lastPrompt) return;
  lastPrompt = html;
  if (!html) p.classList.add('hidden'); else { p.innerHTML = html; p.classList.remove('hidden'); }
}

let objKey = null, objDismissed = null;
/**
 * setObjective(text, key = text, hidden = null): shows the tip box with an (x). The player's dismissal sticks for the same key,
 * so a tip whose text keeps changing (distances) passes a stable key. `hidden` true/false forces the state (used to restore it).
 */
export function setObjective(text, key = text, hidden = null) {
  const o = $('#objective');
  if (!text) { objKey = null; objDismissed = null; o.classList.add('hidden'); return; }
  if (hidden === true) objDismissed = key; else if (hidden === false) objDismissed = null;
  objKey = key;
  o.innerHTML = '';
  o.append(el('span', { class: 'obj-txt' }, text), el('button', { class: 'obj-x', type: 'button', 'aria-label': 'Dismiss tip', title: 'Dismiss (find it again in Life Coach)', onclick: () => { objDismissed = objKey; o.classList.add('hidden'); bus.emit('objective:dismiss', objKey); } }, '✕'));
  o.classList.toggle('hidden', objDismissed === key);
}

// ---- fade ------------------------------------------------------------------
export function fade(fn, holdMs = 250) {
  const f = $('#flash');
  f.classList.add('on');
  return new Promise(res => setTimeout(async () => {
    try { await fn(); } catch (e) { console.error(e); }
    setTimeout(() => { f.classList.remove('on'); res(); }, holdMs);
  }, 470));
}

// ---- HUD ---------------------------------------------------------------------
let hudT = 0, lastMoney = null;
export function updateHud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.25;
  const s = G.state; if (!s) return;
  $('#hud-time').textContent = clockStr(G.clock.hour);
  $('#hud-day').textContent = 'Day ' + G.clock.day;
  $('#hud-icon').textContent = G.clock.isNight() ? '🌙' : (G.clock.hour < 8 || G.clock.hour > 17.5 ? '🌇' : '☀');
  const m = Math.round(s.player.money);
  if (m !== lastMoney) { lastMoney = m; $('#hud-money').textContent = money(m); }
  const w = G.weather ? G.weather.rain : 0;
  $('#hud-weather').textContent = w > 0.5 ? '🌧' : w > 0.15 ? '🌦' : (G.clock.isNight() ? '🌫' : '⛅');
  $('#hud-place').textContent = G.placeName || 'San Francisco';
  $('#phone-clock').textContent = clockStr(G.clock.hour).replace(/ [AP]M/, '');
}

export function setBadge(name) { $('#userbadge').textContent = name || 'Player 1'; }

// close button and backdrop tap
$('#modal-x').addEventListener('click', closeModal);
$('#modal-root').addEventListener('pointerdown', e => { if (e.target.id === 'modal-root') closeModal(); });
