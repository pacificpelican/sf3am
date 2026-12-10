// Bloopy: the cute-monster face used by the LENNY computer at Bloopy Labs and by the Bloopy phone app, which drives the same
// agent loop as Helper (agent/brain.js) with a different personality. A blue text box on top, the monster below, and a word bubble.
import { G, el } from '../core.js';
import { online, run, cancel, running } from '../agent/brain.js';
import { hudText } from './helper.js';

const D = () => G.data.startup?.bloopy || {};
const pick = a => a[Math.floor(Math.random() * a.length)];
const clip = (s, n = 110) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

const MOODS = new Set(['idle', 'listening', 'curious', 'happy', 'proud', 'thinking', 'worried', 'sad', 'dizzy', 'sleep']);
const GAZE = { listening: [0, 5], curious: [4, -3], thinking: [5, -5], worried: [-3, -2], sad: [0, 5] };

const SVG = `<svg viewBox="0 0 160 172" class="bl-svg" aria-hidden="true">
<defs><radialGradient id="blg-body" cx=".38" cy=".28" r=".85"><stop offset="0" stop-color="#b9d3ff"/><stop offset=".55" stop-color="#7aa7ff"/><stop offset="1" stop-color="#5a82e8"/></radialGradient></defs>
<g class="bl-bob">
 <path d="M118 130c24-2 30-22 26-38-5 12-12 20-26 22z" fill="#ff9ec4"/>
 <ellipse cx="56" cy="158" rx="17" ry="9" fill="#5a82e8"/><ellipse cx="104" cy="158" rx="17" ry="9" fill="#5a82e8"/>
 <path d="M46 44L36 12l30 20zM114 44l10-32-30 20z" fill="#ffd36b" stroke="#e8a92c" stroke-width="2" stroke-linejoin="round"/>
 <path d="M30 98C28 54 54 26 80 26s52 28 50 72c-1 34-22 56-50 56S31 132 30 98z" fill="url(#blg-body)" stroke="#4a6fd8" stroke-width="2.5"/>
 <ellipse cx="80" cy="130" rx="30" ry="21" fill="#e3edff" opacity=".85"/>
 <ellipse cx="22" cy="114" rx="9" ry="14" transform="rotate(24 22 114)" fill="#6f98f5" stroke="#4a6fd8" stroke-width="2"/>
 <ellipse cx="138" cy="114" rx="9" ry="14" transform="rotate(-24 138 114)" fill="#6f98f5" stroke="#4a6fd8" stroke-width="2"/>
 <ellipse cx="44" cy="100" rx="9" ry="6" fill="#ff9ec4" opacity=".8"/><ellipse cx="116" cy="100" rx="9" ry="6" fill="#ff9ec4" opacity=".8"/>
 <g class="eye" transform="translate(58 78)">
  <g class="e-open"><ellipse rx="16" ry="19" fill="#fff" stroke="#25205a" stroke-width="2.5"/><g class="pupil"><ellipse rx="9.5" ry="13" fill="#25205a"/><circle cx="-3.5" cy="-5" r="4" fill="#fff"/><circle cx="3" cy="5" r="1.9" fill="#fff"/></g></g>
  <path class="e-happy" d="M-14 5Q0-15 14 5" stroke="#25205a" stroke-width="5.5" fill="none" stroke-linecap="round"/>
  <path class="e-closed" d="M-14 2Q0 10 14 2" stroke="#25205a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path class="e-x" d="M-10-10l20 20M10-10l-20 20" stroke="#25205a" stroke-width="5" stroke-linecap="round"/>
 </g>
 <g class="eye" transform="translate(102 78)">
  <g class="e-open"><ellipse rx="16" ry="19" fill="#fff" stroke="#25205a" stroke-width="2.5"/><g class="pupil"><ellipse rx="9.5" ry="13" fill="#25205a"/><circle cx="-3.5" cy="-5" r="4" fill="#fff"/><circle cx="3" cy="5" r="1.9" fill="#fff"/></g></g>
  <path class="e-happy" d="M-14 5Q0-15 14 5" stroke="#25205a" stroke-width="5.5" fill="none" stroke-linecap="round"/>
  <path class="e-closed" d="M-14 2Q0 10 14 2" stroke="#25205a" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path class="e-x" d="M-10-10l20 20M10-10l-20 20" stroke="#25205a" stroke-width="5" stroke-linecap="round"/>
 </g>
 <g transform="translate(80 110)">
  <path class="m-smile" d="M-13 0Q-6 10 0 3Q6 10 13 0" stroke="#25205a" stroke-width="3.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path class="m-grin" d="M-15-2Q0 22 15-2z" fill="#7a2a55" stroke="#25205a" stroke-width="3.2" stroke-linejoin="round"/>
  <ellipse class="m-o" rx="6.5" ry="8.5" fill="#7a2a55" stroke="#25205a" stroke-width="3.2"/>
  <path class="m-flat" d="M-9 4H9" stroke="#25205a" stroke-width="3.8" stroke-linecap="round"/>
  <path class="m-sad" d="M-12 9Q0-5 12 9" stroke="#25205a" stroke-width="3.8" fill="none" stroke-linecap="round"/>
  <path class="fang" d="M-8 3l3.4 7 3.2-6z" fill="#fff" stroke="#25205a" stroke-width="1.6" stroke-linejoin="round"/>
 </g>
 <path class="x-sweat" d="M132 52q8 12 0 17-8-5 0-17z" fill="#9fd8ff" stroke="#4a8ad8" stroke-width="2"/>
 <g class="x-spark" fill="#ffd36b"><path d="M20 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path d="M142 30l2.4 5.6 5.6 2.4-5.6 2.4-2.4 5.6-2.4-5.6-5.6-2.4 5.6-2.4z"/></g>
 <g class="x-zzz" fill="#25205a" font-family="Trebuchet MS,sans-serif" font-weight="800"><text x="118" y="38" font-size="18">z</text><text x="130" y="22" font-size="14">z</text></g>
 <g class="x-dots" fill="#25205a"><circle cx="64" cy="14" r="3.4"/><circle cx="80" cy="12" r="3.4"/><circle cx="96" cy="14" r="3.4"/></g>
</g></svg>`;

/** A monster with setMood / look / say. The word bubble hides itself after `ms` (0 keeps it up). */
export function makeMonster() {
  const root = el('div', { class: 'bl-mon mood-idle' });
  root.innerHTML = SVG;
  const bub = el('div', { class: 'bl-bub hidden' });
  root.append(bub);
  let mood = 'idle', hide = 0;
  const api = {
    root,
    get mood() { return mood; },
    setMood(m) {
      if (!MOODS.has(m)) m = { excited: 'happy', joy: 'happy', glad: 'happy', confused: 'curious', anxious: 'worried', nervous: 'worried', unhappy: 'sad', sorry: 'sad' }[m] || 'idle';
      root.classList.remove('mood-' + mood); mood = m; root.classList.add('mood-' + m);
      const g = GAZE[m] || [0, 0]; api.look(g[0], g[1]);
    },
    look(x, y) { root.style.setProperty('--px', x); root.style.setProperty('--py', y); },
    say(t, ms = 5500) {
      clearTimeout(hide); bub.textContent = t; bub.classList.remove('hidden');
      if (ms) hide = setTimeout(() => bub.classList.add('hidden'), ms);
    },
    hush() { clearTimeout(hide); bub.classList.add('hidden'); },
    dispose() { clearTimeout(hide); },
  };
  return api;
}

/** How the monster reacts while you type: a mood for the text so far. */
export function typingMood(text, table = D().typing || {}) {
  const t = String(text || '').toLowerCase();
  if (!t.trim()) return 'idle';
  for (const k of Object.keys(table)) if (t.includes(k)) return table[k];
  return 'listening';
}

/** Wire an <input> so the monster's eyes follow the caret and its face reacts to what is typed. */
export function wireTyping(input, mon, { busy = () => false } = {}) {
  const gaze = () => {
    const n = 40, c = Math.min(input.selectionStart ?? input.value.length, n);
    if (!busy()) mon.look((c / n) * 8 - 4, 5);
  };
  input.addEventListener('input', () => { if (busy()) return; mon.setMood(typingMood(input.value)); gaze(); });
  input.addEventListener('keyup', e => { if (e.key !== 'Enter' && input.value) gaze(); });
  input.addEventListener('focus', () => { if (!busy()) mon.setMood(input.value ? typingMood(input.value) : 'listening'); });
  input.addEventListener('blur', () => { if (!busy()) mon.setMood('idle'); });
}

// ---------------------------------------------------------------- the phone app
const sess = { bubble: '', note: '', mood: 'idle', busy: false, spoke: false };   // survives closing the phone mid-request
let view = null, thinkT = 0;

const paint = () => {
  if (!view || !view.root.isConnected) return;
  view.mon.setMood(sess.mood);
  if (sess.bubble) view.mon.say(sess.bubble, 0);
  view.note.textContent = sess.note;
  view.state.textContent = sess.busy ? 'WORKING' : 'ONLINE';
  view.stop.classList.toggle('hidden', !sess.busy);
};

const ui = {
  say: t => { sess.bubble = t; sess.spoke = true; if (view?.root.isConnected) view.mon.say(t, 0); },
  mood: m => { sess.mood = m; if (view?.root.isConnected) view.mon.setMood(m); },
  status: t => { sess.note = clip(t, 60); hudText(`Bloopy: ${t}`); if (view?.root.isConnected) view.note.textContent = sess.note; },
  note: r => {
    sess.note = clip(`${r.ok ? '✓' : '✗'} ${r.do}: ${r.note}`, 60);
    if (!r.ok) sess.mood = 'worried';
    paint();
  },
  end: outcome => {
    clearTimeout(thinkT);
    sess.busy = false; sess.note = '';
    const E = D().end || {};
    if (outcome === 'done') { sess.mood = 'proud'; if (!sess.spoke) sess.bubble = E.done || 'All done, boss!'; }
    else if (outcome === 'confirm') sess.mood = 'thinking';
    else { sess.mood = outcome === 'limit' ? 'dizzy' : outcome === 'cancelled' ? 'worried' : 'sad'; if (!(outcome === 'refused' && sess.spoke)) sess.bubble = E[outcome] || sess.bubble; }
    paint();
  },
};

function submit(text) {
  text = text.trim().slice(0, 200);
  if (!text) return;
  if (sess.busy && /^(stop|cancel|halt)$/i.test(text)) { cancel(); return; }
  sess.busy = true; sess.spoke = false; sess.note = 'thinking…'; sess.bubble = pick(D().ack || ['Right away, boss!']); sess.mood = 'happy';
  paint();
  clearTimeout(thinkT);
  thinkT = setTimeout(() => { if (sess.busy) { sess.mood = 'thinking'; paint(); } }, 900);
  run(text, ui, 'bloopy');
}

export function renderBloopy(root) {
  const scr = root;
  scr.classList.add('bl-screen');
  const mon = makeMonster();
  const state = el('span', { class: 'bl-state' }, 'ONLINE');
  const note = el('div', { class: 'bl-note' });
  if (!online()) {
    mon.setMood('sleep'); mon.say(D().offline || 'zzz…', 0);
    view = null;
    root.append(el('div', { class: 'bl' },
      el('div', { class: 'bl-head' }, el('span', {}, 'BLOOPY'), el('span', { class: 'bl-state off' }, 'ASLEEP')), mon.root,
      el('div', { class: 'bl-hint' }, 'To wake Bloopy, run Ollama locally or add a cloud key in config.local.php (see README → Configuration), then reload the game.')));
    return;
  }
  const input = el('input', { class: 'bl-in', maxlength: 200, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Ask Bloopy to do something…' });
  const stop = el('button', { class: 'bl-btn hidden', type: 'button', title: 'Stop', onclick: () => cancel() }, '■');
  const send = () => { const v = input.value; input.value = ''; submit(v); };
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') send(); else if (e.key === 'Escape') input.blur(); });
  wireTyping(input, mon, { busy: () => sess.busy });
  const rootEl = el('div', { class: 'bl' },
    el('div', { class: 'bl-head' }, el('span', {}, 'BLOOPY'), state),
    el('div', { class: 'bl-box' }, input, stop, el('button', { class: 'bl-btn', type: 'button', title: 'Send', onclick: send }, '➤')),
    mon.root, note,
    el('div', { class: 'bl-hint' }, '"any new texts?", "play some jazz", "take me to my next goal", "is the bakery open?"'));
  root.append(rootEl);
  view = { root: rootEl, mon, note, state, stop, input };
  if (!sess.bubble && !sess.busy) sess.bubble = pick(D().idle || ["I'm ready when you are!"]);
  if (!sess.busy && sess.mood === 'proud') sess.mood = 'idle';
  paint();
  setTimeout(() => input.focus({ preventScroll: true }), 60);
}

export function closeBloopy() {
  clearTimeout(thinkT);
  if (view) { view.mon.dispose(); view = null; }
  const scr = document.getElementById('phone-screen');
  if (scr) scr.classList.remove('bl-screen');
  if (!running()) { sess.busy = false; sess.bubble = ''; if (sess.mood !== 'idle') sess.mood = 'idle'; }
}
