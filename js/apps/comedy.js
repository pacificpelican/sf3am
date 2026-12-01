// Comedy Decentralized: a phone app that streams comedy clubs. Giggles Comedy Club streams the live show (js/comedy.js keeps running it
// whether or not you are in the room) and plays reruns of old sets while the club is closed. A few clubs abroad stream scripted sets from
// data/comedy_channels.json. The "camera" is a stylised 2D stage drawn on a canvas, so no second 3D scene is needed.
import { G, el, rng, clamp, clockStr, hashStr } from '../core.js';
import { show as S, makeLogView, watch, archive, tierLabel, tierNow, isOpenNow } from '../comedy.js';
import { CLUB } from '../interiors/comedy.js';
import { setWaypoint } from './waypoint.js';
import { toast } from '../ui.js';

const CW = 340, CH = 200, CPS = 30;
const ST = CLUB.stage, STAGE_L = ST.x - ST.w / 2;
const GIGGLES_THEME = { id: 'giggles', wall: 'brick', base: '#9a5238', neon: 'GIGGLES', neonColor: '#ffd23c', curtain: '#6a1f2a', floor: '#8a5a38' };
const LAUGH = { big: 1, medium: 0.7, small: 0.35, groan: 0.5, flat: 0 };
const css = n => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
const pick = a => a[Math.floor(rng.next() * a.length) % a.length];
const shuffle = a => a.slice().sort(() => rng.next() - 0.5);
const shortName = n => { const p = n.split(' '); return p[0] === 'Dr.' ? 'Dr. ' + p[p.length - 1] : p[0]; };

let view = null;      // the open app instance
let watching = false;
const playbacks = new Map();

// ------------------------------------------------------------------------------------------------ scripted playback (reruns and other clubs)
class Playback {
  /** pick() -> {perf:{name,style,look,skill}, items:[{text,react?,ai?}], label, host?} */
  constructor(pick) { this.pick = pick; this.log = []; this.nid = 0; this.reset(1.2); }
  reset(wait = 2.5) { Object.assign(this, { state: 'gap', t: wait, script: null, items: [], line: null, beat: 0, x01: 1.12, pose: 'stand', speed: 0, laugh: 0, visible: false, perf: null, label: '' }); this.log.length = 0; }
  post(kind, who, text, typed = false, ai = false) { const e = { id: ++this.nid, kind, who, full: text, shown: typed ? 0 : text.length, ai, local: false }; this.log.push(e); if (this.log.length > 40) this.log.shift(); return e; }
  react(item) {
    const R = G.data.comedy?.reactions || {}, p = this.perf;
    let cat = item.react;
    if (!cat) { const s = (p.skill ?? 0.6) + (rng.next() - 0.5) * 0.5; cat = s > 0.82 ? 'big' : s > 0.6 ? 'medium' : s > 0.4 ? 'small' : 'flat'; }
    const lines = R[cat]; if (lines && lines.length) this.post('aud', '', (cat === 'flat' ? '🦗 ' : cat === 'groan' ? '😩 ' : '😂 ') + pick(lines));
    this.laugh = Math.max(this.laugh, LAUGH[cat] ?? 0.5);
  }
  update(dt) {
    this.laugh = Math.max(0, this.laugh - dt * 0.45);
    const HOME = 0.5;
    switch (this.state) {
      case 'gap':
        this.t -= dt; if (this.t > 0) return;
        this.script = this.pick(); this.perf = this.script.perf; this.label = this.script.label || ''; this.items = this.script.items.slice();
        this.post('host', 'Host', this.script.host || `Please welcome ${this.perf.name}!`);
        this.x01 = 1.12; this.visible = true; this.state = 'walkOn'; return;
      case 'walkOn': this.x01 -= 0.3 * dt; this.pose = 'walk'; this.speed = 1.6; if (this.x01 <= HOME) { this.x01 = HOME; this.pose = 'stand'; this.speed = 0; this.state = 'set'; this.beat = 0.8; } return;
      case 'bow': this.t -= dt; if (this.t <= 0) { this.state = 'walkOff'; } return;
      case 'walkOff': this.x01 -= 0.3 * dt; this.pose = 'walk'; this.speed = 1.6; if (this.x01 < -0.12) { this.visible = false; this.pose = 'stand'; this.speed = 0; this.state = 'gap'; this.t = 4; } return;
    }
    // performing
    const L = this.line;
    if (L) {
      if (!L.done) {
        L.shown += CPS * dt; const n = Math.min(L.item.text.length, Math.floor(L.shown)); L.entry.shown = n; this.pose = 'talk';
        if (n >= L.item.text.length) { L.done = true; L.hold = clamp(L.item.text.length * 0.028, 1.2, 3.2); }
      } else { this.pose = 'stand'; L.hold -= dt; if (L.hold <= 0) { this.react(L.item); this.line = null; this.beat = 0.9 + rng.next() * 0.8; } }
      return;
    }
    this.pose = 'stand';
    if (this.beat > 0) { this.beat -= dt; return; }
    const next = this.items.shift();
    if (next) { const e = this.post('perf', shortName(this.perf.name), next.text, true, !!next.ai); this.line = { item: next, entry: e, shown: 0, done: false, hold: 0 }; }
    else { this.post('aud', '', '👏 Big applause as ' + this.perf.name + ' takes a bow.'); this.laugh = 0.8; this.pose = 'wave'; this.state = 'bow'; this.t = 2.4; }
  }
  stageView() {
    return { visible: this.visible, perf: this.perf, x01: this.x01, pose: this.pose, speed: this.speed, laugh: this.laugh, gap: this.state === 'gap', caption: this.line ? this.line.entry.full.slice(0, this.line.entry.shown) : '', next: '' };
  }
}

const setOf = (perf, bits, n = 5) => {
  const mid = shuffle(bits.slice(1, -1)).slice(0, Math.max(1, n - 2));
  return [bits[0], ...mid, bits[bits.length - 1]];
};

function channelPlayback(ch) {
  let i = Math.floor(rng.next() * ch.comedians.length);
  return new Playback(() => {
    const c = ch.comedians[i++ % ch.comedians.length];
    return { perf: c, items: setOf(c, c.bits).map(text => ({ text })), label: ch.subs, host: pick(G.data.comedy?.hosts || ['Please welcome {name}!']).replace('{name}', c.name) };
  });
}

/** Reruns for Giggles: saved sets from your own game first (newest first), then "classics" built from the comedians' written material. */
function rerunPlayback() {
  const D = G.data.comedy || {}, byId = new Map((D.comedians || []).map(c => [c.id, c]));
  const list = [];
  for (const a of archive().slice().reverse()) {
    const c = byId.get(a.perfId); if (!c) continue;
    list.push({ perf: c, items: a.items.map(x => ({ text: x.text, react: x.react, ai: x.ai })), label: `RERUN · Day ${a.day}`, host: `From the archive: ${c.name}, ${tierLabel(a.tier).toLowerCase()}, Day ${a.day}.` });
  }
  const classics = shuffle(D.comedians || []).map(c => ({ perf: c, items: setOf(c, c.bits).map(text => ({ text })), label: 'RERUN · Giggles Classics', host: `Giggles Classics: ${c.name}!` }));
  list.push(...classics);
  let i = 0;
  return new Playback(() => list[i++ % list.length]);
}

// ------------------------------------------------------------------------------------------------ stage drawing
const bgCache = new Map();
function wallImage(th) {
  const key = th.id + th.base;
  if (bgCache.has(key)) return bgCache.get(key);
  const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
  const base = th.base;
  let seed = hashStr(key) || 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const shade = (hex, f) => { const n = parseInt(hex.slice(1), 16); const q = v => clamp(Math.round(v * f), 0, 255); return `rgb(${q(n >> 16)},${q((n >> 8) & 255)},${q(n & 255)})`; };
  if (th.wall === 'brick') {
    g.fillStyle = '#2e1812'; g.fillRect(0, 0, CW, CH);
    for (let y = 0, row = 0; y < CH; y += 9, row++) for (let x = -(row % 2) * 11; x < CW; x += 22) { g.fillStyle = shade(base, 0.8 + rnd() * 0.4); g.fillRect(x + 1, y + 1, 20, 7); }
  } else if (th.wall === 'concrete') {
    g.fillStyle = base; g.fillRect(0, 0, CW, CH);
    for (let i = 0; i < 1400; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.09)'; g.fillRect(rnd() * CW, rnd() * CH, 1 + rnd() * 3, 1 + rnd() * 2); }
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; for (let x = 34; x < CW; x += 68) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, CH); g.stroke(); } for (let y = 44; y < CH; y += 66) { g.beginPath(); g.moveTo(0, y); g.lineTo(CW, y); g.stroke(); }
    g.strokeStyle = 'rgba(255,90,90,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, 140); g.quadraticCurveTo(40, 118, 66, 144); g.quadraticCurveTo(86, 160, 108, 132); g.stroke(); // a scrawl of graffiti
  } else {
    g.fillStyle = base; g.fillRect(0, 0, CW, CH);
    for (let x = 0; x < CW; x += 14) { g.fillStyle = shade(base, 0.85 + rnd() * 0.3); g.fillRect(x, 0, 13, CH); g.strokeStyle = 'rgba(0,0,0,.14)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + 2 + rnd() * 9, 0); g.lineTo(x + 2 + rnd() * 9, CH); g.stroke(); } }
  }
  bgCache.set(key, c); return c;
}

let scan = null, vig = null;
function overlays() {
  if (scan) return;
  scan = document.createElement('canvas'); scan.width = CW; scan.height = CH; const s = scan.getContext('2d');
  s.fillStyle = 'rgba(0,0,0,.09)'; for (let y = 0; y < CH; y += 3) s.fillRect(0, y, CW, 1);
  vig = document.createElement('canvas'); vig.width = CW; vig.height = CH; const v = vig.getContext('2d');
  const gr = v.createRadialGradient(CW / 2, CH / 2, CH * 0.35, CW / 2, CH / 2, CW * 0.62); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.6)');
  v.fillStyle = gr; v.fillRect(0, 0, CW, CH);
}

function drawStage(g, th, v, t) {
  overlays();
  const floorY = CH * 0.74;
  g.drawImage(wallImage(th), 0, 0);
  // curtains
  for (const [x0, w] of [[0, 30], [CW - 30, 30]]) {
    const gr = g.createLinearGradient(x0, 0, x0 + w, 0); gr.addColorStop(0, th.curtain); gr.addColorStop(0.5, 'rgba(0,0,0,.35)'); gr.addColorStop(1, th.curtain);
    g.fillStyle = th.curtain; g.fillRect(x0, 0, w, floorY); g.fillStyle = gr; g.globalAlpha = 0.55; g.fillRect(x0, 0, w, floorY); g.globalAlpha = 1;
  }
  g.fillStyle = th.curtain; g.fillRect(0, 0, CW, 14);
  // neon
  g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 26px "Trebuchet MS",system-ui,sans-serif';
  g.shadowColor = th.neonColor; g.shadowBlur = 16; g.fillStyle = '#fff'; g.fillText(th.neon, CW / 2, 36); g.shadowBlur = 8; g.fillStyle = th.neonColor; g.globalAlpha = 0.55; g.fillText(th.neon, CW / 2, 36); g.restore();
  // stage floor
  const fg = g.createLinearGradient(0, floorY, 0, CH); fg.addColorStop(0, th.floor); fg.addColorStop(1, '#1a1020');
  g.fillStyle = fg; g.fillRect(0, floorY, CW, CH - floorY);
  g.fillStyle = '#ffb347'; g.fillRect(0, floorY + 24, CW, 2);
  g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 1; for (let x = 0; x < CW; x += 26) { g.beginPath(); g.moveTo(x, floorY); g.lineTo(x - 10, floorY + 24); g.stroke(); }
  // mic stand
  const mx = ((CLUB.mic.x - STAGE_L) / ST.w) * (CW - 80) + 40;
  g.strokeStyle = '#1a1a22'; g.lineWidth = 2; g.beginPath(); g.moveTo(mx, floorY + 14); g.lineTo(mx, floorY - 62); g.stroke();
  g.fillStyle = '#1a1a22'; g.beginPath(); g.ellipse(mx, floorY + 14, 9, 3, 0, 0, 6.3); g.fill(); g.fillStyle = '#555560'; g.beginPath(); g.arc(mx, floorY - 66, 4, 0, 6.3); g.fill();
  // spotlight
  const sx = v.visible && v.perf ? clamp(v.x01, 0.1, 0.9) * (CW - 60) + 30 : CW * 0.5;
  g.save(); g.globalCompositeOperation = 'lighter';
  const sg = g.createRadialGradient(sx, 0, 6, sx, floorY, CW * 0.42); const a = v.visible ? 0.32 : 0.1;
  sg.addColorStop(0, `rgba(255,240,200,${a})`); sg.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = sg; g.beginPath(); g.moveTo(sx - 12, 0); g.lineTo(sx + 12, 0); g.lineTo(sx + CW * 0.3, CH); g.lineTo(sx - CW * 0.3, CH); g.closePath(); g.fill(); g.restore();
  if (v.visible && v.perf) drawComic(g, v, floorY + 16, t);
  else { g.fillStyle = 'rgba(255,255,255,.85)'; g.textAlign = 'center'; g.font = '700 15px "Trebuchet MS",sans-serif'; g.fillText('INTERMISSION', CW / 2, floorY - 40); if (v.next) { g.font = '600 12px "Trebuchet MS",sans-serif'; g.fillStyle = 'rgba(255,255,255,.65)'; g.fillText('Up next: ' + v.next, CW / 2, floorY - 22); } }
  // audience silhouettes
  for (let i = 0; i < 10; i++) {
    const x = 18 + i * 34 + ((i * 7) % 5), k = v.laugh * (0.6 + 0.4 * Math.sin(i * 1.7)), y = CH - 4 - Math.abs(Math.sin(t * 12 + i * 2.1)) * 5 * k - (i % 3) * 3;
    g.fillStyle = '#150c22'; g.beginPath(); g.ellipse(x, y + 16, 17, 15, 0, Math.PI, 0); g.fill(); g.beginPath(); g.arc(x, y - 3, 9, 0, 6.3); g.fill();
    g.strokeStyle = 'rgba(255,200,140,.25)'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y - 3, 9, 3.6, 5.9); g.stroke();
  }
  if (v.laugh > 0.5) { g.fillStyle = `rgba(255,220,150,${(v.laugh - 0.5) * 0.12})`; g.fillRect(0, 0, CW, CH); }
  g.drawImage(vig, 0, 0); g.drawImage(scan, 0, 0);
}

function drawComic(g, v, baseY, t) {
  const L = v.perf.look || {}, fh = CH * 0.56, cx = clamp(v.x01, -0.2, 1.2) * (CW - 60) + 30;
  const skin = css(L.skin ?? 0xd9a47c), top = css(L.top ?? 0x4b3a6b), bot = css(L.bottom ?? 0x24242e), hair = css(L.hair ?? 0x2e1d14);
  const hr = fh * 0.095, legH = fh * 0.42, torsoH = fh * 0.33, torsoW = fh * 0.21;
  const walk = v.pose === 'walk', talk = v.pose === 'talk', wave = v.pose === 'wave';
  const bob = talk ? Math.sin(t * 9) * 1.2 : wave ? Math.sin(t * 5) * 1.5 : 0, sw = walk ? Math.sin(t * 9) : 0;
  const hipY = baseY - legH + bob, shY = hipY - torsoH, headY = shY - hr * 1.15;
  g.lineCap = 'round';
  g.strokeStyle = bot; g.lineWidth = fh * 0.075;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * torsoW * 0.28, hipY); g.lineTo(cx + s * torsoW * 0.3 + (walk ? sw * s * 9 : 0), baseY - 2); g.stroke(); }
  g.fillStyle = '#1a1020'; for (const s of [-1, 1]) g.fillRect(cx + s * torsoW * 0.3 - 4 + (walk ? sw * s * 9 : 0), baseY - 4, 9, 4);
  g.fillStyle = top; g.beginPath(); g.roundRect(cx - torsoW / 2, shY, torsoW, torsoH, 6); g.fill();
  // arms
  g.strokeStyle = top; g.lineWidth = fh * 0.062;
  const armL = [cx - torsoW / 2 + 2, shY + 5], armR = [cx + torsoW / 2 - 2, shY + 5];
  const handL = [armL[0] - 5 + (walk ? sw * 6 : 0), armL[1] + torsoH * 0.78];
  let handR = [armR[0] + 5 - (walk ? sw * 6 : 0), armR[1] + torsoH * 0.78];
  if (talk) handR = [armR[0] + 12 + Math.sin(t * 7) * 6, armR[1] + torsoH * 0.35 + Math.sin(t * 5.3) * 6];
  if (wave) handR = [armR[0] + 10 + Math.sin(t * 9) * 8, armR[1] - torsoH * 0.55];
  g.beginPath(); g.moveTo(...armL); g.lineTo(...handL); g.moveTo(...armR); g.lineTo(...handR); g.stroke();
  g.fillStyle = skin; for (const h of [handL, handR]) { g.beginPath(); g.arc(h[0], h[1], 3.4, 0, 6.3); g.fill(); }
  g.fillStyle = '#2a2a32'; if (!wave) g.fillRect(handR[0] - 1.5, handR[1] - 9, 3, 9); g.fillStyle = '#6a6a74'; if (!wave) { g.beginPath(); g.arc(handR[0], handR[1] - 10, 3, 0, 6.3); g.fill(); }
  // head + hair
  g.fillStyle = skin; g.fillRect(cx - 3, shY - 3, 6, 5); g.beginPath(); g.arc(cx, headY, hr, 0, 6.3); g.fill();
  g.fillStyle = hair;
  if (L.hairStyle !== 'bald') { g.beginPath(); g.arc(cx, headY - 1, hr + 0.8, Math.PI * 1.02, Math.PI * 1.98); g.fill(); if (L.hairStyle === 'long' || L.hairStyle === 'curly') { g.fillRect(cx - hr - 1, headY - 2, 4, hr * 1.7); g.fillRect(cx + hr - 3, headY - 2, 4, hr * 1.7); } if (L.hairStyle === 'ponytail') { g.beginPath(); g.ellipse(cx + hr + 3, headY + 2, 3, hr * 0.8, 0.3, 0, 6.3); g.fill(); } }
  g.fillStyle = '#1a1020'; g.fillRect(cx - hr * 0.5, headY - 1, 2, 2); g.fillRect(cx + hr * 0.5 - 2, headY - 1, 2, 2);
  g.strokeStyle = '#1a1020'; g.lineWidth = 1; g.beginPath(); g.arc(cx, headY + 3, hr * 0.4, 0.15, Math.PI - 0.15); if (talk && Math.sin(t * 12) > 0) g.fillStyle = '#7a2a2a'; g.stroke();
  if ((L.accessories || []).includes('glasses')) { g.strokeStyle = '#111'; g.strokeRect(cx - hr * 0.8, headY - 3, hr * 0.7, 5); g.strokeRect(cx + hr * 0.1, headY - 3, hr * 0.7, 5); }
}

// ------------------------------------------------------------------------------------------------ the app
function channels() {
  const list = [{ id: 'giggles', name: 'Giggles', full: 'Giggles Comedy Club', place: 'Van Ness, San Francisco', flag: '🇺🇸', tz: 0, theme: GIGGLES_THEME, giggles: true }];
  for (const c of (G.data.comedy_channels?.channels || [])) list.push({ ...c, full: c.name, theme: { id: c.id, ...c.theme } });
  return list;
}

const localHour = ch => (G.clock.hour + (ch.tz || 0)) % 24;
const isLiveElsewhere = ch => { const h = localHour(ch); return h >= 18 || h < 2; };

export function renderComedyApp(root) {
  injectCss();
  const chans = channels();
  const tabs = el('div', { class: 'cd-tabs' });
  const screen = el('div', { class: 'cd-screen' });
  const canvas = el('canvas', { class: 'cd-canvas', width: CW, height: CH });
  const badge = el('div', { class: 'cd-badge' }), viewers = el('div', { class: 'cd-viewers' }), cap = el('div', { class: 'cd-cap hidden' });
  screen.append(canvas, badge, viewers, cap);
  const title = el('div', { class: 'cd-title' }), sub = el('div', { class: 'cd-sub fine' });
  const chat = el('div', { class: 'cd-chat' });
  const foot = el('div', { class: 'cd-foot' });
  root.append(el('h3', { class: 'cd-h' }, '🎭 Comedy Decentralized'), tabs, screen, title, sub, chat, foot);
  view = { chans, cur: null, mode: null, canvas, badge, viewers, cap, title, sub, chat, foot, tabs, g: canvas.getContext('2d'), logView: null, pb: null, t: 0 };
  chans.forEach(c => tabs.append(el('button', { class: 'cd-tab', 'data-id': c.id, onclick: () => select(c.id) }, `${c.flag} ${c.name}`)));
  select(view.cur || 'giggles');
}

export function closeComedyApp() { view = null; setWatching(false); }

function setWatching(on) { if (on !== watching) { watching = on; watch(on ? 1 : -1); } }

function select(id) {
  const v = view; if (!v) return;
  v.cur = v.chans.find(c => c.id === id) || v.chans[0]; v.mode = null;
  v.tabs.querySelectorAll('.cd-tab').forEach(b => b.classList.toggle('on', b.dataset.id === v.cur.id));
  v.foot.textContent = '';
  if (v.cur.giggles) {
    const b = G.world.byKey.giggles_comedy_club;
    v.foot.append(el('button', { class: 'btn small', onclick: () => { if (b) { setWaypoint(b.door.x, b.door.z, 'Giggles Comedy Club'); toast('📍 Waypoint set to Giggles Comedy Club.'); } } }, '📍 Directions to Giggles'),
      el('span', { class: 'fine' }, ' Open 10 AM–2 AM. Open mic until 5 PM, headliners after.'));
  } else v.foot.append(el('span', { class: 'fine' }, `Streaming from ${v.cur.place}. ${v.cur.subs}.`));
}

function setMode(v, mode) {
  if (v.mode === mode) return;
  v.mode = mode;
  v.pb = null;
  if (mode === 'live') { setWatching(true); v.logSrc = () => S.log; }
  else {
    setWatching(false);
    const ch = v.cur, key = ch.id + ':' + mode;
    if (!playbacks.has(key)) playbacks.set(key, ch.giggles ? rerunPlayback() : channelPlayback(ch));
    v.pb = playbacks.get(key); v.logSrc = () => v.pb.log;
  }
  v.chat.textContent = ''; v.logView = makeLogView(v.chat, () => v.logSrc(), { max: 9, app: true });
}

/** Called every frame by apps.js. */
export function updateComedyApp(dt) {
  const v = view; if (!v) return;
  if (!v.canvas.isConnected) { closeComedyApp(); return; }
  v.t += dt;
  const ch = v.cur, open = ch.giggles ? isOpenNow() : false;
  const live = ch.giggles ? open : isLiveElsewhere(ch);
  setMode(v, ch.giggles ? (open ? 'live' : 'rerun') : 'stream');
  let sv;
  if (v.mode === 'live') {
    const gap = !S.perf || S.state === 'gap';
    sv = { visible: S.visible, perf: S.perf, x01: (S.pos.x - STAGE_L) / ST.w, pose: S.pose, speed: S.speed, laugh: S.laugh, gap, next: S.nextPerf && S.nextPerf.name, caption: S.line ? S.line.entry.full.slice(0, S.line.entry.shown) : '' };
  } else { v.pb.update(dt); sv = v.pb.stageView(); }
  drawStage(v.g, ch.theme, sv, v.t);
  v.logView.update();

  const perf = sv.perf;
  const rerun = v.mode === 'rerun' || (v.mode === 'stream' && !live);
  v.badge.className = 'cd-badge ' + (rerun ? 'rerun' : 'live'); v.badge.textContent = rerun ? '⟲ RERUN' : '● LIVE';
  const base = v.mode === 'live' ? (tierNow() === 'pro' ? 220 : 40) : 60 + (hashStr(ch.id) % 90);
  v.viewers.textContent = rerun ? '👁 ' + Math.round(base * 0.35 + 3) : '👁 ' + Math.round(base * (1 + 0.06 * Math.sin(v.t * 0.3)) + sv.laugh * 14);
  v.cap.classList.toggle('hidden', !sv.caption); v.cap.textContent = sv.caption ? sv.caption.slice(-170) : '';
  v.title.textContent = perf && !sv.gap ? `${perf.name} · ${perf.style}` : (sv.gap ? 'Intermission' : ch.full);
  const t = `${ch.flag} ${ch.full} · ${ch.place} · ${clockStr(localHour(ch))} local`;
  v.sub.textContent = v.mode === 'rerun' ? `${t} · Giggles is closed: ${v.pb.label || 'reruns'}` : (v.mode === 'live' ? `${t} · ${tierLabel(S.perf ? S.tier : tierNow())}` : t);
}

function injectCss() {
  if (document.getElementById('cd-css')) return;
  const s = document.createElement('style'); s.id = 'cd-css';
  s.textContent = `
.cd-h{margin:4px 0 6px;color:var(--amber)}
.cd-tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;scrollbar-width:thin}
.cd-tab{flex:none;font-size:12px;padding:4px 10px;border-radius:99px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);color:inherit;white-space:nowrap}
.cd-tab.on{background:var(--orange);color:#1b1033;border-color:transparent;font-weight:700}
.cd-screen{position:relative;border-radius:12px;overflow:hidden;border:1px solid rgba(255,255,255,.2);background:#000;line-height:0}
.cd-canvas{width:100%;height:auto;display:block}
.cd-badge{position:absolute;top:8px;left:8px;font:700 11px/1 system-ui,sans-serif;padding:4px 8px;border-radius:6px;background:#d8242a;color:#fff;letter-spacing:.5px}
.cd-badge.live{animation:cdp 1.6s ease-in-out infinite}.cd-badge.rerun{background:#7a5a1a}
@keyframes cdp{50%{opacity:.65}}
.cd-viewers{position:absolute;top:8px;right:8px;font:600 11px/1 system-ui,sans-serif;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.55);color:#fff}
.cd-cap{position:absolute;left:6px;right:6px;bottom:30px;font:600 12px/1.35 system-ui,sans-serif;text-align:center;color:#fff;background:rgba(0,0,0,.62);padding:4px 8px;border-radius:8px}
.cd-title{margin-top:8px;font-weight:800;color:var(--amber)}
.cd-sub{margin:2px 0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cd-chat{display:flex;flex-direction:column;gap:4px;max-height:100px;overflow:hidden;padding:6px 8px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:12px}
.cd-foot{margin-top:8px;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
`;
  document.head.append(s);
}
