// Helper app: a green-on-black command console. Type a request and Karl (the AI agent) plays the game for you.
// With no AI engine configured the app shows a cat that has unplugged the service instead.
import { G, el, $ } from '../core.js';
import { overlayOpen } from '../phoneshell.js';
import { AGENT_NAME, online, run, cancel, running, tick } from '../agent/brain.js';

const MAX_LINES = 14;
let lines = [];            // the current request: prompt, replies, action results
let stat = '';             // transient "thinking…" / "walking to …" line
let busy = false;
let view = null;           // {out, input, stop, state} of the open console
let pill = null, pillTxt = null;
let catTimer = null;
const recall = [];         // earlier prompts (arrow-up)

const CAT = [
  ['   /\\_/\\                 .----.', '  ( o.o )~~~~~~~~~~~~~~~[#=|    |', '   > ^ <      tug tug       \'----\''].join('\n'),
  ['   /\\_/\\            .----.', '  ( >.< )~~~~~~~~[#=       |    |  *bzzt*', '   > ^ <   *yoink*   \'----\''].join('\n'),
];

export function initHelper() {
  const hud = $('#hud');
  if (!hud) return;
  pill = el('div', { id: 'agent-hud', class: 'hidden' }, el('span', { class: 'ag-dot' }, '●'), pillTxt = el('span', { class: 'ag-txt' }),
    el('button', { class: 'ag-x', type: 'button', 'aria-label': `Stop ${AGENT_NAME}`, onclick: () => cancel() }, '■'));
  hud.append(pill);
}

/** Per-frame: advances the agent's waits and keeps the little HUD pill honest. */
export function updateHelper(dt) {
  const active = tick(dt);
  if (pill) pill.classList.toggle('hidden', !(busy || active || running()) || overlayOpen());
}

const clip = (s, n = 150) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

/** Lets another agent app (Bloopy) reuse the floating "working…" pill. */
export function hudText(t) { if (pillTxt) pillTxt.textContent = clip(t, 48); }

function draw() {
  if (pillTxt) pillTxt.textContent = clip(stat || `${AGENT_NAME} is working…`, 48);
  if (!view || !view.out.isConnected) return;
  view.out.innerHTML = '';
  for (const l of lines.slice(-MAX_LINES)) view.out.append(el('div', { class: l.c }, l.t));
  if (busy && stat) view.out.append(el('div', { class: 'n' }, `${stat} `, el('span', { class: 'hl-cur' }, '█')));
  view.out.scrollTop = view.out.scrollHeight;
  view.state.textContent = busy ? 'WORKING' : 'ONLINE';
  view.state.classList.toggle('work', busy);
  view.stop.classList.toggle('hidden', !busy);
}

const ui = {
  say: t => { lines.push({ c: 'k', t: `${AGENT_NAME.toLowerCase()}: ${t}` }); draw(); },
  status: t => { stat = t; draw(); },
  note: r => { lines.push({ c: r.ok ? 'n' : 'b', t: clip(`${r.ok ? '+' : '!'} ${r.do}: ${r.note}`) }); draw(); },
  end: outcome => {
    busy = false; stat = '';
    if (outcome === 'offline') lines.push({ c: 'b', t: `[no signal] ${AGENT_NAME} could not reach the AI service.` });
    else if (outcome === 'cancelled') lines.push({ c: 'b', t: '[stopped]' });
    else if (outcome === 'limit') lines.push({ c: 'b', t: `[${AGENT_NAME} gave up after too many steps]` });
    draw();
  },
};

function submit(text) {
  text = text.trim().slice(0, 200);
  if (!text) return;
  if (busy && /^(stop|cancel|halt)$/i.test(text)) { cancel(); return; }
  recall.push(text); if (recall.length > 20) recall.shift();
  lines = [{ c: 'u', t: `> ${text}` }];
  busy = true; stat = 'thinking…';
  draw();
  run(text, ui);
}

export function renderHelper(root) {
  if (!online()) return renderOffline(root);
  const state = el('span', { class: 'hl-state' }, 'ONLINE');
  const out = el('div', { class: 'hl-out' });
  const input = el('input', { class: 'hl-in', maxlength: 200, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'take a robotaxi to Golden Gate Park' });
  const stop = el('button', { class: 'hl-btn hidden', type: 'button', title: 'Stop', onclick: () => cancel() }, '■');
  const send = () => { const v = input.value; input.value = ''; submit(v); };
  let ri = -1;
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { ri = -1; send(); }
    else if (e.key === 'ArrowUp' && recall.length) { ri = Math.min(recall.length - 1, ri + 1); input.value = recall[recall.length - 1 - ri]; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { ri = Math.max(-1, ri - 1); input.value = ri < 0 ? '' : recall[recall.length - 1 - ri]; e.preventDefault(); }
    else if (e.key === 'Escape') input.blur();
  });
  view = { out, input, stop, state };
  root.append(el('div', { class: 'hl' },
    el('div', { class: 'hl-head' }, el('span', {}, `${AGENT_NAME.toUpperCase()} // HELPER`), state),
    out,
    el('div', { class: 'hl-row' }, el('span', { class: 'hl-ps' }, '>'), input, stop, el('button', { class: 'hl-btn', type: 'button', title: 'Send', onclick: send }, '⏎')),
    el('div', { class: 'hl-hint' }, `Ask ${AGENT_NAME} anything about your phone or the city: "any new texts?", "what's my next goal?", "play some jazz", "taxi to the Painted Ladies".`)));
  if (!lines.length) lines = [{ c: 'k', t: `${AGENT_NAME.toLowerCase()}: hi${G.state?.player?.name ? ' ' + G.state.player.name : ''}. what do you need?` }];
  draw();
  setTimeout(() => input.focus({ preventScroll: true }), 60);
}

function renderOffline(root) {
  view = null;
  const art = el('pre', { class: 'hl-cat' }, CAT[0]);
  let f = 0;
  clearInterval(catTimer);
  catTimer = setInterval(() => { f ^= 1; art.textContent = CAT[f]; }, 800);
  root.append(el('div', { class: 'hl' },
    el('div', { class: 'hl-head' }, el('span', {}, `${AGENT_NAME.toUpperCase()} // HELPER`), el('span', { class: 'hl-state off' }, 'OFFLINE')),
    art,
    el('div', { class: 'hl-out' }, el('div', { class: 'b' }, 'SERVICE UNAVAILABLE'), el('div', { class: 'k' }, `${AGENT_NAME} cannot be reached. A cat has pulled the cord out of the AI service.`)),
    el('div', { class: 'hl-hint' }, 'To plug it back in, run Ollama locally or add a cloud key in config.local.php (see README → Configuration), then reload the game.')));
}

export function closeHelper() {
  clearInterval(catTimer); catTimer = null;
  view = null;
}
