// Coder's Challenge: finish the missing character(s) in a small HTML element.
// Right answer -> the rendered element melts and you earn points. Wrong -> it goes up in flames.
import { G, rng, el, bus } from '../core.js';
import { ai } from '../ai.js';
import { CODER_TIER1, CODER_TIER2 } from './coderdata.js';

const ROUND = 5;
const ALLOWED = new Set(['h1', 'h2', 'h3', 'p', 'a', 'span', 'em', 'strong', 'b', 'mark', 'small', 'button', 'ul', 'ol', 'li', 'section', 'q']);
let run = null, aiPool = [], aiFetching = false, timers = [];

function parse(raw) {
  const m = /^(.*?)\[\[(.{1,2}?)\]\](.*)$/.exec(raw.code);
  return m ? { before: m[1], answer: m[2], after: m[3], full: m[1] + m[2] + m[3], hue: raw.hue ?? 210, tier: m[2].length } : null;
}

/** Rebuild the element from an allow-list so generated markup can never inject anything. */
function safeElement(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const copy = node => {
    if (node.nodeType === 3) return document.createTextNode(node.textContent);
    if (node.nodeType !== 1) return null;
    const tag = node.tagName.toLowerCase();
    if (!ALLOWED.has(tag)) return document.createTextNode(node.textContent);
    const out = document.createElement(tag === 'button' ? 'span' : tag);
    if (tag === 'button') out.className = 'cc-btn';
    for (const c of node.childNodes) { const k = copy(c); if (k) out.append(k); }
    return out;
  };
  const box = document.createElement('div');
  for (const c of doc.body.childNodes) { const k = copy(c); if (k) box.append(k); }
  return box;
}

function validateAI(j) {
  if (!j || typeof j.code !== 'string' || typeof j.hide !== 'string') return null;
  const code = j.code.trim(), hide = j.hide;
  if (code.length < 12 || code.length > 80 || hide.length < 1 || hide.length > 2 || !code.startsWith('<')) return null;
  const at = code.indexOf(hide);
  if (at < 0 || at !== code.lastIndexOf(hide) || /^\s+$/.test(hide)) return null;
  const head = code.slice(0, at);
  const inTag = hide.includes('<') || hide.includes('>') || head.lastIndexOf('<') > head.lastIndexOf('>');
  if (!inTag || /<\s*(script|style|iframe|img|svg|link|meta)/i.test(code) || /\bon\w+\s*=\s*["'][^"']*(fetch|eval|document|window)/i.test(code)) return null;
  const root = /^<([a-z0-9]+)/i.exec(code); if (!root || !ALLOWED.has(root[1].toLowerCase())) return null;
  const hue = Number.isFinite(+j.hue) ? Math.max(0, Math.min(360, Math.round(+j.hue))) : rng.int(0, 360);
  return parse({ code: code.slice(0, at) + '[[' + hide + ']]' + code.slice(at + hide.length), hue });
}

async function fetchAIChallenges() {
  if (aiFetching || aiPool.length >= 4 || !ai.available) return;
  aiFetching = true;
  try {
    const res = await ai.chat({
      system: 'You write tiny HTML puzzles for a San Francisco phone game. Reply with JSON only.',
      messages: [{ role: 'user', content: 'Give 4 puzzles as {"items":[{"code":"...","hide":"...","hue":0-360}]}. "code" is ONE short, valid, complete HTML element (max 60 chars) using only h1,h2,h3,p,a,span,em,strong,mark,small,li, about San Francisco places, food, fog or transit. Real words only. "hide" is 1 or 2 consecutive characters of markup (a tag name, closing tag, or attribute name letter) that appear exactly once in "code".' }],
      json: true, max_tokens: 420, timeout: 9000,
    });
    const j = res && ai.parseJSON(res.text);
    for (const it of (j && Array.isArray(j.items) ? j.items : [])) { const c = validateAI(it); if (c) aiPool.push(c); }
  } catch { /* the built-in puzzles still work */ }
  aiFetching = false;
}

function buildRound() {
  const used = new Set((G.state.flags.coder?.recent) || []);
  const take = (list, n) => {
    const pool = list.filter(c => !used.has(c.code)); const src = (pool.length >= n ? pool : list).slice(), out = [];
    while (out.length < n && src.length) out.push(parse(src.splice(rng.int(0, src.length - 1), 1)[0]));
    return out;
  };
  const picks = [...take(CODER_TIER1, 3), ...take(CODER_TIER2, 2)];
  for (let i = 0; i < 2 && aiPool.length; i++) picks[rng.int(0, picks.length - 1)] = aiPool.shift();
  return picks.sort((a, b) => a.tier - b.tier);
}

function save() { return (G.state.flags.coder ||= { best: 0, bestStreak: 0, solved: 0, missed: 0, rounds: 0, recent: [] }); }
function addPoints(n) { G.state.stats.points = (G.state.stats.points || 0) + n; }
function sfx(n) { G.audio?.sfx?.(n); }
function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
function clearTimers() { timers.forEach(clearTimeout); timers = []; }

export function renderCoder(root) {
  injectCss(); clearTimers(); fetchAIChallenges();
  if (!run || run.done) run = { queue: buildRound(), i: 0, score: 0, streak: 0, right: 0 };
  draw(root);
}

export function closeCoder() { clearTimers(); }

function draw(root) {
  root.innerHTML = '';
  const s = save();
  const c = run.queue[run.i];
  if (!c) return summary(root);

  root.append(
    el('div', { class: 'row sp' },
      el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '💻 Coder\u2019s Challenge'),
      ai.available ? el('span', { class: 'tag', style: 'background:#2f8f5a' }, '✨ AI-enhanced') : null),
    el('p', { class: 'fine', style: 'margin:0 0 6px' }, `Type the missing ${c.tier === 1 ? 'character' : 'characters'} to finish the element.`),
    el('div', { class: 'cc-stats' },
      el('span', {}, `Puzzle ${run.i + 1}/${ROUND}`), el('span', {}, `Score ${run.score}`),
      el('span', {}, `🔥 Streak ${run.streak}`), el('span', {}, `Best ${s.best}`)));

  const hueCss = `--hue:${c.hue}`;
  const elem = el('div', { class: 'cc-elem', style: hueCss }, safeElement(c.full));
  const goo = el('div', { class: 'cc-goo' }, elem);
  const stage = el('div', { class: 'cc-stage', style: hueCss }, goo);
  root.append(stage);

  const input = el('input', { class: 'cc-gap', maxlength: c.answer.length, size: c.answer.length, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Missing characters', style: `width:${c.answer.length * 1.1 + 0.9}ch` });
  const code = el('div', { class: 'cc-code' }, c.before, input, c.after);
  const msg = el('div', { class: 'cc-msg' });
  const check = el('button', { class: 'btn primary' }, 'Run it ▶');
  const next = el('button', { class: 'btn hidden' }, run.i + 1 >= ROUND ? 'See results' : 'Next puzzle ▶');
  root.append(code, msg, check, next);

  const started = performance.now();
  let locked = false;
  const submit = () => {
    if (locked) return;
    const guess = input.value.trim();
    if (!guess) { msg.textContent = 'Type something first.'; return; }
    locked = true; input.disabled = true; check.classList.add('hidden');
    const ok = guess === c.answer;
    const rec = save();
    rec.recent = [...(rec.recent || []), c.full.replace(/\s+/g, ' ')].slice(-24);
    if (ok) {
      run.streak++; run.right++;
      const secs = (performance.now() - started) / 1000;
      const pts = 10 * c.tier + Math.min(run.streak - 1, 5) * 2 + (secs < 8 ? 5 : 0);
      run.score += pts; addPoints(pts); rec.solved++; rec.bestStreak = Math.max(rec.bestStreak, run.streak);
      msg.className = 'cc-msg good'; msg.textContent = `Compiled! +${pts} points${run.streak > 1 ? ` · streak ×${run.streak}` : ''}`;
      sfx('win'); melt(stage, elem, goo);
    } else {
      run.streak = 0; rec.missed++;
      msg.className = 'cc-msg bad'; msg.textContent = `Syntax error — it needed "${c.answer}".`;
      input.value = c.answer; input.classList.add('wrong');
      sfx('lose'); burn(stage, elem);
    }
    later(() => next.classList.remove('hidden'), ok ? 900 : 700);
  };
  check.addEventListener('click', submit);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  next.addEventListener('click', () => { run.i++; draw(root); });
  setTimeout(() => input.focus({ preventScroll: true }), 50);
}

function summary(root) {
  const s = save();
  if (!run.done) { run.done = true; s.rounds++; if (run.score > s.best) s.best = run.score; bus.emit('log', { icon: '💻', cat: 'tech', text: `Coder\u2019s Challenge: ${run.right} of ${ROUND} compiled`, pts: run.score }); }
  const perfect = run.right === ROUND;
  if (perfect && !run.bonus) { run.bonus = 25; run.score += 25; addPoints(25); }
  root.innerHTML = '';
  root.append(
    el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '💻 Round complete'),
    el('div', { class: 'card', style: 'text-align:center' },
      el('div', { style: 'font-size:34px;font-weight:800;color:var(--lime)' }, `${run.score} pts`),
      el('div', {}, `${run.right} of ${ROUND} compiled`),
      perfect ? el('div', { class: 'fine' }, 'Flawless round: +25 bonus points') : el('div', { class: 'fine' }, 'Clean build next time.')),
    el('p', { class: 'fine' }, `Best round ${s.best} · ${s.solved} solved · ${s.missed} burned · best streak ${s.bestStreak}`),
    el('button', { class: 'btn primary', onclick: () => { run = null; renderCoder(root); } }, 'Play again'));
}

function melt(stage, elem, goo) {
  goo.classList.add('melting');
  elem.classList.add('melt');
  const w = stage.clientWidth || 300, left = elem.offsetLeft, ew = elem.offsetWidth, top = elem.offsetTop + elem.offsetHeight;
  const n = Math.max(6, Math.round(ew / 28));
  for (let i = 0; i < n; i++) {
    const d = el('i', { class: 'cc-drip' });
    d.style.cssText = `left:${left + (i + 0.5) * ew / n - 5}px;top:${top - 10}px;--len:${30 + rng.int(0, 70)}px;--dl:${(0.25 + rng.next() * 0.9).toFixed(2)}s;--w:${8 + rng.int(0, 6)}px`;
    goo.append(d);
  }
  const pud = el('i', { class: 'cc-puddle' });
  pud.style.cssText = `left:${Math.max(4, left - 10)}px;width:${Math.min(w - 8, ew + 20)}px;bottom:8px`;
  goo.append(pud);
}

function burn(stage, elem) {
  stage.classList.add('burning');
  elem.classList.add('charred');
  const left = elem.offsetLeft, ew = elem.offsetWidth, bottom = elem.offsetTop + elem.offsetHeight;
  const n = Math.max(8, Math.round(ew / 16));
  for (let i = 0; i < n; i++) {
    const f = el('i', { class: 'cc-flame' });
    const fw = 24 + rng.int(0, 16);
    f.style.cssText = `left:${left + i * ew / n - 6}px;bottom:${-6 + rng.int(0, 22)}px;--fw:${fw}px;--fh:${70 + rng.int(0, 70)}px;--dl:${(rng.next() * 0.6).toFixed(2)}s;--sp:${(0.35 + rng.next() * 0.35).toFixed(2)}s`;
    stage.append(f);
  }
  for (let i = 0; i < 12; i++) {
    const e = el('i', { class: 'cc-ember' });
    e.style.cssText = `left:${left + rng.next() * ew}px;top:${bottom - 20}px;--dx:${rng.int(-30, 30)}px;--dl:${(rng.next() * 1.4).toFixed(2)}s`;
    stage.append(e);
  }
  later(() => stage.classList.add('burnt'), 2400);
}

function injectCss() {
  if (document.getElementById('coder-css')) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
  svg.innerHTML = '<defs><filter id="cc-goo-f" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur in="SourceGraphic" stdDeviation="4" result="b"/><feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8"/></filter></defs>';
  document.body.append(svg);
  const s = document.createElement('style'); s.id = 'coder-css';
  s.textContent = `
.cc-stats{display:grid;grid-template-columns:repeat(4,auto);gap:4px;font-size:11px;margin:4px 0 8px}
.cc-stats span{background:rgba(255,255,255,.08);border-radius:8px;padding:3px 6px;text-align:center;white-space:nowrap}
.cc-stage{position:relative;height:190px;border-radius:14px;background:radial-gradient(ellipse at 50% 100%,rgba(255,255,255,.07),rgba(0,0,0,.35));border:1px solid rgba(255,255,255,.12);overflow:hidden;contain:paint;pointer-events:none}
.cc-goo{position:absolute;inset:0;display:grid;place-items:center}
.cc-goo.melting{filter:url(#cc-goo-f)}
.cc-elem{position:relative;max-width:88%;padding:16px 20px;border-radius:12px;color:#fff;text-align:center;background:linear-gradient(160deg,hsl(var(--hue) 75% 52%),hsl(calc(var(--hue) + 30) 70% 38%));box-shadow:0 8px 24px rgba(0,0,0,.4);transform-origin:50% 100%;font-size:15px;line-height:1.35}
.cc-elem h1{font-size:22px;margin:0}.cc-elem h2{font-size:19px;margin:0}.cc-elem h3{font-size:17px;margin:0}.cc-elem p{margin:0}
.cc-elem a{color:#fff;text-decoration:underline}.cc-elem mark{background:rgba(255,255,255,.28);color:#fff;padding:0 4px;border-radius:4px}
.cc-elem ul,.cc-elem ol{margin:0;padding-left:20px;text-align:left}
.cc-elem .cc-btn{display:inline-block;padding:7px 16px;border-radius:99px;border:1px solid rgba(255,255,255,.6);background:rgba(255,255,255,.18);font-weight:700}
.cc-elem.melt{animation:cc-melt 1.7s cubic-bezier(.5,0,.8,.6) forwards}
@keyframes cc-melt{0%{transform:translateY(0) scale(1,1) skewX(0)}25%{transform:translateY(2px) scale(1.03,.93) skewX(1.5deg)}60%{transform:translateY(14px) scale(1.07,.5) skewX(-2deg)}100%{transform:translateY(44px) scale(1.14,.07) skewX(0);opacity:.9}}
.cc-drip{position:absolute;width:var(--w);height:0;border-radius:0 0 99px 99px;background:hsl(var(--hue) 72% 44%);animation:cc-drip 1.5s ease-in var(--dl) forwards}
@keyframes cc-drip{0%{height:0;transform:translateY(0)}60%{height:var(--len);transform:translateY(8px)}100%{height:calc(var(--len) * .6);transform:translateY(60px);opacity:.9}}
.cc-puddle{position:absolute;height:14px;border-radius:50%;background:hsl(var(--hue) 72% 42%);transform:scaleX(.1);opacity:0;animation:cc-pud 1.4s ease-out .8s forwards}
@keyframes cc-pud{to{transform:scaleX(1);opacity:1}}
.cc-stage.burning .cc-elem.charred{animation:cc-char 2.4s ease-in forwards}
@keyframes cc-char{0%{filter:none;transform:none}15%{transform:translateX(-3px)}30%{transform:translateX(3px)}100%{filter:brightness(.22) sepia(1) saturate(2);transform:scale(.97)}}
.cc-flame{position:absolute;width:var(--fw);height:var(--fh);border-radius:50% 50% 45% 45%/70% 70% 30% 30%;background:linear-gradient(to top,#ff2d00 0%,#ff8a1a 45%,#ffd84a 78%,rgba(255,240,150,0) 100%);transform-origin:50% 100%;opacity:0;mix-blend-mode:screen;filter:blur(.6px);animation:cc-lick var(--sp) ease-in-out var(--dl) infinite alternate,cc-fadein .3s var(--dl) forwards}
@keyframes cc-lick{0%{transform:scale(.8,.75) skewX(-8deg)}100%{transform:scale(1.1,1.2) skewX(8deg)}}
@keyframes cc-fadein{to{opacity:.92}}
.cc-stage.burnt .cc-flame{animation:cc-lick var(--sp) ease-in-out infinite alternate,cc-out 1.2s forwards}
@keyframes cc-out{to{opacity:0;height:10px}}
.cc-ember{position:absolute;width:4px;height:4px;border-radius:50%;background:#ffb347;box-shadow:0 0 6px #ff7a1a;opacity:0;animation:cc-ember 1.8s ease-out var(--dl) forwards}
@keyframes cc-ember{0%{opacity:1;transform:translate(0,0)}100%{opacity:0;transform:translate(var(--dx),-120px)}}
.cc-code{margin:10px 0 4px;padding:10px;border-radius:10px;background:#0a0414;border:1px solid rgba(255,255,255,.14);font:600 14px/1.6 Consolas,Menlo,monospace;color:#cfe7ff;white-space:pre-wrap;word-break:break-all}
.cc-gap{font:inherit;color:#ffd277;background:rgba(255,200,80,.12);border:0;border-bottom:2px solid var(--amber,#ffb347);border-radius:3px;text-align:center;padding:0 2px;outline:none}
.cc-gap:focus{background:rgba(255,200,80,.25)}
.cc-gap.wrong{color:#ff7a6a;border-bottom-color:#ff4d3d}
.cc-msg{min-height:20px;font-size:13px;margin:2px 0 4px}
.cc-msg.good{color:var(--lime,#9ad94a)}.cc-msg.bad{color:#ff7a6a}
.hidden.btn{display:none}`;
  document.head.append(s);
}
