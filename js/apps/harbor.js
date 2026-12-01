// Tokyo Harbor: a casual top-down phone game. Steer a small cargo ship from the harbor mouth to the Port of Tokyo without
// hitting the ferries, fishing boats, tugs, sailboats and container ships. A VHF radio lets you text nearby and passing boats
// (written by the AI when it is available, by templates otherwise) and even ask them to give way.
import { G, el, RNG, clamp } from '../core.js';
import { ai } from '../ai.js';

const TAU = Math.PI * 2;
const MISSIONS = [
  { id: 'm1', name: 'Harbor Mouth', sub: 'Easy · morning', len: 2600, density: 0.9, sky: 'day', rocks: 4, bridge: false, fast: false, pts: 20, seed: 11 },
  { id: 'm2', name: 'Rush Hour', sub: 'Medium · golden hour', len: 3400, density: 1.35, sky: 'dusk', rocks: 6, bridge: true, fast: true, pts: 35, seed: 23 },
  { id: 'm3', name: 'Midnight Run', sub: 'Hard · night', len: 4200, density: 1.75, sky: 'night', rocks: 8, bridge: true, fast: true, pts: 50, seed: 37 },
];
const SKY = {
  day: { water: '#35b9ea', water2: '#2a9bd6', foam: 'rgba(255,255,255,.35)', land: '#86d56f', sand: '#f3e2a9', tint: null },
  dusk: { water: '#8a78d8', water2: '#6f62c4', foam: 'rgba(255,220,190,.35)', land: '#98b85f', sand: '#f0cf9c', tint: 'rgba(255,130,60,.16)' },
  night: { water: '#17306b', water2: '#102552', foam: 'rgba(160,190,255,.22)', land: '#28513f', sand: '#7a7f68', tint: 'rgba(8,12,48,.38)' },
};
const TYPES = {
  cargo: { len: 170, w: 40, spd: [26, 36], cols: ['#e8505b', '#3a6ea5', '#f2a93b'], kind: 'Container ship', lane: true, w8: 1.2 },
  tanker: { len: 140, w: 34, spd: [22, 30], cols: ['#4a5568', '#7b5ea7'], kind: 'Tanker', lane: true, w8: 0.7 },
  ferry: { len: 84, w: 26, spd: [44, 58], cols: ['#ffffff'], kind: 'Passenger ferry', cross: true, w8: 1.3 },
  tug: { len: 40, w: 17, spd: [34, 46], cols: ['#ff9f1c'], kind: 'Tugboat', wander: true, w8: 0.9 },
  fisher: { len: 30, w: 13, spd: [10, 24], cols: ['#2ec4b6', '#ffbf69'], kind: 'Fishing boat', wander: true, w8: 1.6 },
  sail: { len: 26, w: 13, spd: [12, 26], cols: ['#ffffff'], kind: 'Sailboat', wander: true, w8: 1.0 },
  speed: { len: 22, w: 10, spd: [70, 95], cols: ['#ff3d7f'], kind: 'Speedboat', erratic: true, w8: 0.8 },
};
const NAMES = {
  cargo: ['Fuji Maru', 'Sakura Container', 'Nippon Star', 'Kaiyo Express', 'Tokyo Bay Trader', 'Hayate Maru'],
  tanker: ['Aoi Tanker', 'Ryujin Maru'],
  ferry: ['Bay Ferry Tsubame', 'Kisarazu Liner', 'Enoshima Ferry', 'Odaiba Shuttle'],
  tug: ['Hayabusa Tug', 'Kuma Tug 3', 'Tsunami Tug'],
  fisher: ['Tora Maru', 'Daikichi', 'Umi no Tomo', 'Kaede Maru', 'Hiro Maru', 'Shio Maru'],
  sail: ['Blue Sparrow', 'Momo', 'Kaze no Uta', 'Lazy Daisy'],
  speed: ['Jet Kitsune', 'Neon Ray'],
};
const PERSONAS = ['friendly', 'gruff', 'chatty', 'formal'];
const YIELD_CHANCE = { friendly: 0.85, chatty: 0.7, formal: 0.65, gruff: 0.3 };
const GEARS = [0, 38, 62, 86], GEAR_NAMES = ['STOP', 'SLOW', 'HALF', 'FULL'];
const PLAYER = { len: 58, w: 22, name: 'MV Sea Pelican' };
const flagsH = () => (G.state.flags.harbor ||= { best: {} });

// ------------------------------------------------------------------ channel geometry
const cx = y => 70 * Math.sin(y / 650);
const lerp = (a, b, t) => a + (b - a) * t;
function hw(y, L) {
  let h = 285 + 45 * Math.sin(y / 410 + 1);
  if (y > -300) h = lerp(190, h, clamp(-y / 300, 0, 1));
  if (y > 120) h = lerp(190, 430, clamp((y - 120) / 220, 0, 1));
  if (y < -L + 400) h = lerp(h, 170, clamp((-L + 400 - y) / 400, 0, 1));
  return h;
}

let run = null, ui = null, raf = 0, lastT = 0;
const keys = { l: false, r: false };

// ------------------------------------------------------------------ run setup
function newRun(mi) {
  const m = MISSIONS[mi], rn = new RNG(m.seed * 1013 + Math.floor(Math.random() * 1e6));
  const r = {
    mi, m, rn, t: 0, over: false, won: false, seq: 0, vessels: [], statics: [], parts: [], pops: [], threads: new Map(), unread: 0, banner: null,
    ship: { x: cx(260), y: 260, a: 0, spd: 0, w: 0, gear: 2, hull: 3, inv: 0, shake: 0 },
    score: 0, near: 0, hits: 0, combo: 0, comboT: 0, spawnT: 1, hailT: 14, wakeT: 0, bestY: 260, horn: 0, slow: false, honk: 0,
  };
  for (let i = 0; i < m.rocks; i++) {
    const y = -rn.range(450, m.len - 500), c = cx(y), h = hw(y, m.len);
    r.statics.push({ x: c + rn.range(-h + 60, h - 60), y, r: rn.range(14, 24), kind: 'rock' });
  }
  for (let y = -300; y > -m.len + 300; y -= rn.range(260, 420)) {
    const c = cx(y), h = hw(y, m.len), side = rn.chance(0.5) ? -1 : 1;
    r.statics.push({ x: c + side * (h - 26), y, r: 8, kind: 'buoy', col: side < 0 ? '#e63946' : '#2ec4b6' });
  }
  if (m.bridge) { const y = -m.len * 0.55, c = cx(y); r.bridgeY = y; r.statics.push({ x: c - 105, y, r: 17, kind: 'pillar' }, { x: c + 105, y, r: 17, kind: 'pillar' }); }
  return r;
}

function pickType(m) {
  const pool = Object.keys(TYPES).filter(t => t !== 'speed' || m.fast);
  let tot = 0; for (const t of pool) tot += TYPES[t].w8;
  let x = run.rn.next() * tot;
  for (const t of pool) { x -= TYPES[t].w8; if (x <= 0) return t; }
  return pool[0];
}

function makeVessel(type, x, y, a) {
  const T = TYPES[type], rn = run.rn;
  const v = {
    id: ++run.seq, type, T, x, y, a, spd: rn.range(T.spd[0], T.spd[1]), name: rn.pick(NAMES[type]) + (rn.chance(0.2) ? ' ' + rn.int(2, 9) : ''), persona: rn.pick(PERSONAS),
    col: rn.pick(T.cols), slowT: 0, near: false, hailedAt: -99, turnT: rn.range(1, 4), tgtA: a, up: Math.cos(a) > 0, off: rn.range(40, 110) * (rn.chance(0.5) ? 1 : -1), dead: false, intent: '',
  };
  v.base = v.spd;
  return v;
}

function spawnVessel(initial) {
  const r = run, s = r.ship, rn = r.rn, m = r.m;
  const type = pickType(m), T = TYPES[type];
  let x, y, a;
  y = initial ? -rn.range(-100, 1300) + s.y : s.y - rn.range(420, 700);
  if (y < -m.len + 220 || y > 330) return;
  const c = cx(y), h = hw(y, m.len);
  if (T.cross) {
    const dir = rn.chance(0.5) ? 1 : -1;
    x = c - dir * (h + 50); a = dir > 0 ? Math.PI / 2 + rn.range(-0.35, 0.35) : -Math.PI / 2 + rn.range(-0.35, 0.35);
    if (initial) { x = c + rn.range(-h * 0.8, h * 0.8); }
  } else if (T.lane) {
    const up = rn.chance(0.55); a = up ? 0 : Math.PI; x = c + (up ? 1 : -1) * rn.range(60, h * 0.55);
  } else { x = c + rn.range(-h + 50, h - 50); a = rn.range(0, TAU); }
  const v = makeVessel(type, x, y, a);
  for (const o of r.vessels) if (Math.hypot(o.x - v.x, o.y - v.y) < (o.T.len + T.len) * 0.6 + 30) return; // no stacking
  if (Math.hypot(v.x - s.x, v.y - s.y) < 150) return;
  r.vessels.push(v);
}

// ------------------------------------------------------------------ collision helpers
function circles(o, T) {
  const n = Math.max(1, Math.round(T.len / (T.w * 0.95))), r = T.w * 0.5 * 0.95, out = [], sa = Math.sin(o.a), ca = Math.cos(o.a);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * (T.len - T.w);
    out.push({ x: o.x + sa * t, y: o.y - ca * t, r });
  }
  return out;
}
const bearing = v => {
  const s = run.ship, dx = v.x - s.x, dy = v.y - s.y;
  let rel = Math.atan2(dx, -dy) - s.a; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const d = Math.hypot(dx, dy), deg = Math.abs(rel) * 180 / Math.PI;
  const side = rel > 0 ? 'starboard' : 'port';
  const where = deg < 25 ? 'dead ahead' : deg < 70 ? `ahead to ${side}` : deg < 110 ? `to ${side}` : deg < 155 ? `astern to ${side}` : 'astern';
  return { d, rel, where, arrow: deg < 25 ? '↑' : deg < 70 ? (rel > 0 ? '↗' : '↖') : deg < 110 ? (rel > 0 ? '→' : '←') : deg < 155 ? (rel > 0 ? '↘' : '↙') : '↓' };
};
const intentOf = v => {
  const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const k = Math.round((((v.a % TAU) + TAU) % TAU) / (TAU / 8)) % 8;
  const how = v.T.cross ? 'crossing the channel' : v.T.lane ? (Math.cos(v.a) > 0 ? 'heading up the channel toward the port' : 'heading out to sea') : v.T.erratic ? 'zig-zagging around' : 'meandering slowly';
  return `${how}, course ${dirs[k]} at about ${Math.round(v.spd / 4)} knots${v.slowT > 0 ? ' (slowing down)' : ''}`;
};

// ------------------------------------------------------------------ update
function update(dt) {
  const r = run, s = r.ship, m = r.m;
  const scale = ui.radioOpen ? 0.2 : 1; dt *= scale;
  if (r.over) { updateParts(dt); return; }
  r.t += dt; s.inv = Math.max(0, s.inv - dt); s.shake = Math.max(0, s.shake - dt * 2.5); r.comboT -= dt; if (r.comboT <= 0) r.combo = 0;
  r.horn = Math.max(0, r.horn - dt);
  // player
  const turn = 1.55 * clamp(0.35 + s.spd / 60, 0.35, 1), tw = ((keys.r ? 1 : 0) - (keys.l ? 1 : 0)) * turn;
  s.w += (tw - s.w) * Math.min(1, 5 * dt); s.a += s.w * dt;
  const tg = GEARS[s.gear]; s.spd += clamp(tg - s.spd, -30 * dt, 22 * dt);
  s.x += Math.sin(s.a) * s.spd * dt; s.y -= Math.cos(s.a) * s.spd * dt;
  // channel banks
  const h = hw(s.y, m.len), c = cx(s.y), off = s.x - c, lim = h - 12;
  if (Math.abs(off) > lim) {
    const side = Math.sign(off); s.x = c + side * lim;
    if (s.spd > 30 && s.inv <= 0) { hurt(); s.a -= side * 0.4; } else s.a -= side * 0.1 * Math.min(1, dt * 20);
    s.spd *= 0.6;
  }
  if (s.y > 340) { s.y = 340; s.spd *= 0.7; }
  // progress score
  if (s.y < r.bestY) { r.score += (r.bestY - s.y) * 0.1; r.bestY = s.y; }
  // arrival
  if (s.y < -m.len + 40) { finish(true); return; }
  // wake foam
  r.wakeT -= dt;
  if (r.wakeT <= 0 && s.spd > 5) { r.wakeT = 0.06; const sa = Math.sin(s.a), ca = Math.cos(s.a); r.parts.push({ x: s.x - sa * PLAYER.len * 0.45 + (Math.random() - 0.5) * 8, y: s.y + ca * PLAYER.len * 0.45, r: 4 + Math.random() * 3, life: 1.1, max: 1.1 }); }
  updateParts(dt);
  // traffic
  r.spawnT -= dt;
  const cap = Math.round(9 + 4 * m.density);
  if (r.spawnT <= 0) { r.spawnT = 2.4 / m.density * (0.7 + Math.random() * 0.6); if (r.vessels.length < cap) spawnVessel(false); }
  for (const v of r.vessels) moveVessel(v, dt);
  r.vessels = r.vessels.filter(v => !v.dead);
  // collisions + near misses
  const mine = circles(s, PLAYER);
  for (const v of r.vessels) {
    if (Math.abs(v.y - s.y) > 260 || Math.abs(v.x - s.x) > 260) continue;
    let minGap = 1e9, hitDx = 0, hitDy = 0, hit = false;
    for (const a of mine) for (const b of circles(v, v.T)) {
      const d = Math.hypot(b.x - a.x, b.y - a.y), gap = d - a.r - b.r;
      if (gap < minGap) minGap = gap;
      if (gap < 0) { hit = true; hitDx += a.x - b.x; hitDy += a.y - b.y; }
    }
    if (hit) {
      const l = Math.hypot(hitDx, hitDy) || 1; s.x += hitDx / l * 3; s.y += hitDy / l * 3;
      if (s.inv <= 0) { hurt(v); s.spd *= 0.35; v.spd *= 0.8; }
    } else if (!v.near && minGap < 15 && minGap > 0) {
      v.near = true; r.near++; r.combo = Math.min(5, r.combo + 1); r.comboT = 5;
      const pts = 25 * r.combo; r.score += pts; pop(`Close call! +${pts}`, s.x, s.y - 40, '#ffe36b');
    }
  }
  for (const o of r.statics) {
    if (Math.abs(o.y - s.y) > 120) continue;
    for (const a of mine) {
      const d = Math.hypot(o.x - a.x, o.y - a.y), gap = d - a.r - o.r;
      if (gap < 0) {
        const l = d || 1; s.x += (a.x - o.x) / l * -gap; s.y += (a.y - o.y) / l * -gap;
        if (o.kind !== 'buoy' && s.inv <= 0 && s.spd > 14) { hurt(); s.spd *= 0.35; } else s.spd *= 0.85;
      }
    }
  }
  // radio hails
  r.hailT -= dt;
  if (r.hailT <= 0) { r.hailT = 22 + Math.random() * 16; autoHail(); }
  if (r.banner) { r.banner.t -= dt; if (r.banner.t <= 0) r.banner = null; }
  for (const p of r.pops) { p.t -= dt; p.y -= 18 * dt; }
  r.pops = r.pops.filter(p => p.t > 0);
}
function updateParts(dt) { const r = run; for (const p of r.parts) p.life -= dt; r.parts = r.parts.filter(p => p.life > 0); }
function pop(text, x, y, col) { run.pops.push({ text, x, y, col, t: 1.4 }); }

function hurt(v) {
  const r = run, s = r.ship;
  s.hull--; s.inv = 1.6; s.shake = 1; r.hits++; r.combo = 0;
  honk(true);
  pop(v ? `Collision with ${v.name}!` : 'Ran aground!', s.x, s.y - 40, '#ff6b6b');
  if (s.hull <= 0) finish(false);
}

function moveVessel(v, dt) {
  const r = run, s = r.ship, m = r.m, T = v.T;
  v.slowT = Math.max(0, v.slowT - dt);
  const sp = v.slowT > 0 ? v.base * 0.25 : v.base;
  v.spd += (sp - v.spd) * Math.min(1, dt * 1.2);
  const c = cx(v.y), h = hw(v.y, m.len);
  v.turnT -= dt;
  if (T.lane) {
    const up = Math.cos(v.a) > 0, tx = c + (up ? 1 : -1) * Math.min(h * 0.45, 110), base = up ? 0 : Math.PI;
    v.tgtA = base + clamp((tx - v.x) * 0.006, -0.5, 0.5) * (up ? 1 : -1);
  } else if (T.cross) {
    // straight across
  } else {
    if (v.turnT <= 0) { v.turnT = T.erratic ? rn2(0.8, 2) : rn2(2, 6); v.tgtA = v.a + rn2(-1, 1) * (T.erratic ? 1.6 : 0.9); }
    const off = v.x - c;
    if (Math.abs(off) > h - 70) v.tgtA = off > 0 ? -Math.PI / 2 + 0.2 : Math.PI / 2 - 0.2; // steer back toward the middle
  }
  // small boats try to stay out of the way
  if (!T.lane && !v.T.cross) {
    const dx = v.x - s.x, dy = v.y - s.y, d = Math.hypot(dx, dy);
    if (d < 110 && d > 1) { const away = Math.atan2(dx, -dy); v.tgtA += (angDiff(v.tgtA, away) * 0.04); }
  }
  const da = angDiff(v.a, v.tgtA), rate = T.lane ? 0.2 : T.cross ? 0 : 0.9;
  v.a += clamp(da, -rate * dt, rate * dt);
  v.x += Math.sin(v.a) * v.spd * dt; v.y -= Math.cos(v.a) * v.spd * dt;
  // clamp wanderers inside the channel; despawn far or finished vessels
  if (!T.cross && !T.lane) { const off = v.x - c; if (Math.abs(off) > h - 22) v.x = c + Math.sign(off) * (h - 22); }
  const dist = Math.hypot(v.x - s.x, v.y - s.y);
  if (dist > 900 || v.y < -m.len - 100 || v.y > 700) v.dead = true;
  if (T.cross && Math.abs(v.x - c) > h + 120) v.dead = true;
  if (T.lane && (v.y < -m.len + 150 && Math.cos(v.a) > 0)) v.dead = true;
}
const rn2 = (a, b) => a + Math.random() * (b - a);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

function finish(won) {
  const r = run, s = r.ship, m = r.m;
  if (r.over) return;
  r.over = true; r.won = won;
  let stars = 0, bonus = 0, pts = 0;
  if (won) {
    stars = s.hull >= 3 ? 3 : s.hull === 2 ? 2 : 1;
    const par = m.len / 55;
    bonus = Math.round(500 + s.hull * 200 + Math.max(0, (par * 1.4 - r.t)) * 8);
    r.score += bonus;
    const f = flagsH(), b = f.best[m.id] || { score: 0, stars: 0 }, firstStars = stars > b.stars;
    pts = Math.round(m.pts * stars / 3) + (firstStars ? m.pts : 0);
    if (r.score > b.score || stars > b.stars) f.best[m.id] = { score: Math.max(b.score, Math.round(r.score)), stars: Math.max(b.stars, stars) };
    G.state.stats.points = (G.state.stats.points || 0) + pts;
    G.log && G.log({ icon: '⚓', cat: 'tech', text: `Tokyo Harbor: ${m.name} — ${stars}★, score ${Math.round(r.score)}`, pts });
    G.audio && G.audio.sfx && G.audio.sfx('win');
  } else { G.audio && G.audio.sfx && G.audio.sfx('lose'); }
  r.result = { stars, bonus, pts };
  setTimeout(() => ui && ui.screen === 'play' && showEnd(), 900);
}

function honk(low) {
  const a = G.audio; if (!a || !a.tone) return;
  a.tone(low ? 82 : 98, 0.9, 'sawtooth', 0.12, 0.05); a.tone(low ? 123 : 147, 0.9, 'sawtooth', 0.08, 0.05);
}

// ------------------------------------------------------------------ radio (AI when available)
const FALLBACK = {
  cargo: ['Container ship here. Eleven knots, cannot turn quickly. Stay clear, small one.', 'Roger. Keep well off my bow, please.'],
  tanker: ['Tanker, heavy and slow. Give us room.', 'Copy. Passing is fine, just keep your distance.'],
  ferry: ['Ferry on a schedule. Please keep clear of my bow.', 'Passengers aboard, crossing now. Mind the wake.'],
  tug: ['Tug here, busy day in the bay. Watch my line.', 'Heading to the next job. All good.'],
  fisher: ['Nets are out, friend. Mind the line!', 'Good catch today. Just drifting along.'],
  sail: ['Just drifting, lovely day for it.', 'Wind is light, we are not going anywhere fast.'],
  speed: ['Zoom zoom! Sorry, cannot talk, going fast!', 'Catch me if you can. Kidding. Roger.'],
};
const YES = { friendly: ['Sure thing, slowing down!', 'No problem, I will ease off.'], chatty: ['Of course! Easing off, have a great trip!', 'Happy to! Slowing right now.'], formal: ['Acknowledged. Reducing speed.', 'Understood. I will give way.'], gruff: ['Fine. Easing off. This once.', 'Hmph. Slowing down.'] };
const NO = { friendly: ['Sorry, I cannot slow right now!', 'Wish I could, my hands are full!'], chatty: ['Oh I would love to, but I have a schedule!', 'Cannot do it, so sorry!'], formal: ['Negative. Maintaining course and speed.', 'Unable to comply at this time.'], gruff: ['No. You give way.', 'Not happening. Steer around me.'] };

async function aiRadio(v, userText, outcome) {
  if (!ai.available) return null;
  const b = bearing(v), s = run.ship;
  try {
    const res = await ai.chat({
      system: `You are the captain of ${v.name}, a ${v.T.kind.toLowerCase()} in Tokyo Bay, on VHF radio in a lighthearted casual boat game. You are ${v.persona}. The player is the captain of a small cargo ship, the ${PLAYER.name}. Right now you are ${Math.round(b.d)} meters from the player, ${b.where} of them, ${intentOf(v)}. The player's ship is ${Math.round(s.spd / 4)} knots. Reply as a short radio message (max 22 words), in character, no emojis, never mention being an AI.${outcome ? ` You have decided: ${outcome}.` : ''}`,
      messages: [{ role: 'user', content: userText }], max_tokens: 60, timeout: 6000,
    });
    const t = res && res.text ? res.text.replace(/["“”]/g, '').replace(/^(captain|cap'?n|skipper)\s+[\w'-]+,\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 220) : '';
    return t.length >= 4 ? t : null;
  } catch { return null; }
}

async function radioReply(v, text, kind) {
  let outcome = null, ok = null;
  if (kind === 'yield') {
    ok = Math.random() < (v.T.lane ? YIELD_CHANCE[v.persona] * 0.55 : YIELD_CHANCE[v.persona]);
    outcome = ok ? 'to agree and slow down for a few seconds' : 'to politely or gruffly refuse and keep your speed';
    if (ok) v.slowT = 9;
  }
  const t = await aiRadio(v, text, outcome);
  if (t) return { text: t, ai: true, ok };
  const pool = kind === 'yield' ? (ok ? YES : NO)[v.persona] : kind === 'where' ? [`We are ${intentOf(v)}.`, `${intentOf(v)}, over.`] : FALLBACK[v.type];
  return { text: pool[Math.floor(Math.random() * pool.length)], ai: false, ok };
}

function thread(v) {
  const r = run; let t = r.threads.get(v.id);
  if (!t) { t = { id: v.id, name: v.name, kind: v.T.kind, msgs: [], unread: 0, v }; r.threads.set(v.id, t); }
  t.v = v.dead ? null : v; return t;
}

async function sendRadio(v, text, kind) {
  const t = thread(v);
  t.msgs.push({ me: true, text });
  ui.drawRadio();
  t.typing = true; ui.drawRadio();
  const rep = await radioReply(v, text, kind);
  t.typing = false;
  if (!run || !ui) return;
  t.msgs.push({ me: false, text: rep.text, ai: rep.ai, ok: rep.ok });
  if (ui.radio && ui.radio.id === v.id && ui.radioOpen) { t.unread = 0; } else { t.unread++; run.unread++; }
  ui.drawRadio(); ui.drawBadge();
}

async function autoHail() {
  const r = run, s = r.ship;
  const cands = r.vessels.filter(v => !v.dead && r.t - v.hailedAt > 40).map(v => ({ v, b: bearing(v) })).filter(o => o.b.d > 70 && o.b.d < 300 && Math.abs(o.b.rel) < 1.9);
  if (!cands.length) return;
  const { v, b } = cands[Math.floor(Math.random() * Math.min(3, cands.length))];
  v.hailedAt = r.t;
  const fb = v.T.cross ? `${v.name} to small cargo vessel, I am crossing your bow ${b.where}. Keep clear.` : v.T.lane ? `${v.name} to small cargo vessel, ${intentOf(v)}. Please give us room.` : `${v.name} calling the ${PLAYER.name}. Heads up, I am ${b.where} and ${intentOf(v)}.`;
  const t = await aiRadio(v, `Call the player's ship ("${PLAYER.name}") with a quick heads-up about what you are doing, as a warning.`, null);
  if (!run || run.over) return;
  const th = thread(v);
  th.msgs.push({ me: false, text: t || fb, ai: !!t });
  th.unread++; r.unread++;
  r.banner = { name: v.name, text: t || fb, t: 5.5 };
  honk(false);
  if (ui) { ui.drawBadge(); if (ui.radioOpen) ui.drawRadio(); }
  void s;
}

// ------------------------------------------------------------------ drawing
let waterPat = null, patKey = '';
function makePattern(ctx, sky) {
  const key = sky; if (waterPat && patKey === key) return waterPat;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); g.strokeStyle = SKY[sky].foam; g.lineWidth = 2.2; g.lineCap = 'round';
  for (const [x, y] of [[20, 24], [84, 18], [52, 70], [108, 96], [14, 108]]) { g.beginPath(); g.moveTo(x - 14, y); g.quadraticCurveTo(x - 7, y - 6, x, y); g.quadraticCurveTo(x + 7, y + 6, x + 14, y); g.stroke(); }
  waterPat = ctx.createPattern(c, 'repeat'); patKey = key; return waterPat;
}

function draw() {
  const { ctx, canvas } = ui, W = canvas.width / ui.dpr, H = canvas.height / ui.dpr, r = run, s = r.ship, m = r.m, sky = SKY[m.sky];
  const sc = W / 440;
  ctx.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
  ctx.fillStyle = sky.land; ctx.fillRect(0, 0, W, H);
  // camera: ship sits in the lower third, looking ahead
  const camX = s.x + Math.sin(s.a) * 40, camY = s.y - Math.cos(s.a) * 40 - (H / sc) * 0.08;
  const shake = s.shake > 0 ? (Math.random() - 0.5) * 8 * s.shake : 0;
  ctx.save();
  ctx.translate(W / 2 + shake, H / 2 + shake); ctx.scale(sc, sc); ctx.translate(-camX, -camY);
  const top = camY - H / sc / 2 - 40, bot = camY + H / sc / 2 + 40, left = camX - W / sc / 2, right = camX + W / sc / 2;
  // water polygon between the banks
  ctx.beginPath();
  const step = 24, y0 = Math.floor(top / step) * step, y1 = Math.ceil(bot / step) * step;
  for (let y = y0; y <= y1; y += step) { const x = cx(y) - hw(y, m.len); y === y0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  for (let y = y1; y >= y0; y -= step) ctx.lineTo(cx(y) + hw(y, m.len), y);
  ctx.closePath();
  ctx.fillStyle = sky.water; ctx.fill();
  ctx.save(); ctx.clip();
  const pat = makePattern(ctx, m.sky); pat.setTransform && pat.setTransform(new DOMMatrix().translate(r.t * 5, r.t * 2));
  ctx.fillStyle = pat; ctx.fillRect(left - 20, top, right - left + 40, bot - top + 60);
  ctx.restore();
  ctx.lineWidth = 12; ctx.strokeStyle = sky.sand; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.stroke();
  // port quay
  const portY = -m.len;
  if (portY > top - 400) drawPort(ctx, portY, sky, top, bot);
  // decor on the banks
  drawDecor(ctx, top, bot, m, sky);
  // statics
  for (const o of r.statics) if (o.y > top - 40 && o.y < bot + 40) drawStatic(ctx, o);
  // foam trail
  for (const p of r.parts) { ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1.6 - p.life / p.max * 0.8), 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  // vessels
  const night = m.sky === 'night';
  for (const v of r.vessels) if (v.y > top - 120 && v.y < bot + 120) drawVessel(ctx, v, v.T, v.col, night, false);
  if (!(s.inv > 0 && Math.floor(r.t * 10) % 2 === 0 && !r.over)) drawVessel(ctx, { x: s.x, y: s.y, a: s.a, spd: s.spd }, PLAYER, '#f4d35e', night, true);
  if (r.bridgeY != null && r.bridgeY > top - 60 && r.bridgeY < bot + 60) drawBridge(ctx, r.bridgeY, m);
  for (const p of r.pops) { ctx.globalAlpha = Math.min(1, p.t); ctx.fillStyle = p.col; ctx.font = '800 15px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3; ctx.strokeText(p.text, p.x, p.y); ctx.fillText(p.text, p.x, p.y); }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (sky.tint) { ctx.fillStyle = sky.tint; ctx.fillRect(0, 0, W, H); }
  if (night) { // headlight glow, then darken the edges
    const g = ctx.createRadialGradient(W / 2, H * 0.6, 40, W / 2, H * 0.6, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,5,25,.45)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  drawHud(ctx, W, H);
}

function drawHud(ctx, W, H) {
  const r = run, s = r.ship, m = r.m;
  ctx.textBaseline = 'middle';
  // top bar
  ctx.fillStyle = 'rgba(8,24,48,.62)'; ctx.fillRect(0, 0, W, 40);
  for (let i = 0; i < 3; i++) { ctx.font = '18px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = i < s.hull ? '#ff5d73' : 'rgba(255,255,255,.25)'; ctx.fillText('♥', 10 + i * 20, 14); }
  ctx.fillStyle = '#fff'; ctx.font = '800 13px system-ui,sans-serif'; ctx.textAlign = 'right'; ctx.fillText(`${Math.round(r.score)} pts`, W - 10, 13);
  if (r.combo > 1) { ctx.fillStyle = '#ffe36b'; ctx.fillText(`x${r.combo} combo`, W - 10, 29); }
  // progress track
  const tx = 74, tw = W - 160, prog = clamp((260 - s.y) / (m.len + 260), 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(tx, 12, tw, 6); ctx.fillStyle = '#7fe0a8'; ctx.fillRect(tx, 12, tw * prog, 6);
  ctx.font = '14px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText('🚢', tx + tw * prog, 15); ctx.fillText('🏁', tx + tw + 4, 15);
  ctx.font = '700 10px system-ui,sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.textAlign = 'left';
  ctx.fillText(`${m.name} · ${Math.max(0, Math.round((s.y + m.len) / 10) * 10)} m to port`, tx, 31);
  ctx.textAlign = 'right'; ctx.fillText(`${GEAR_NAMES[s.gear]} · ${Math.round(s.spd / 4)} kn`, W - 10, 44 + 2);
  if (r.banner) {
    const b = r.banner; ctx.fillStyle = 'rgba(8,24,48,.85)'; ctx.fillRect(10, 52, W - 20, 46); ctx.strokeStyle = '#7fe0ff'; ctx.lineWidth = 1.5; ctx.strokeRect(10, 52, W - 20, 46);
    ctx.fillStyle = '#7fe0ff'; ctx.font = '800 11px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.fillText(`📻 ${b.name}`, 18, 64);
    ctx.fillStyle = '#fff'; ctx.font = '12px system-ui,sans-serif'; wrap(ctx, b.text, 18, 80, W - 36, 14, 2);
  }
}
function wrap(ctx, text, x, y, w, lh, maxLines) {
  const words = text.split(' '); let line = '', n = 0;
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (ctx.measureText(t).width > w && line) { ctx.fillText(line, x, y + n * lh); n++; line = wd; if (n >= maxLines) return; } else line = t; }
  if (line && n < maxLines) ctx.fillText(line, x, y + n * lh);
}

function hullPath(ctx, len, w, bow = 0.28) {
  const L = len / 2, W = w / 2;
  ctx.beginPath();
  ctx.moveTo(0, -L); ctx.bezierCurveTo(W * 0.9, -L + len * bow * 0.5, W, -L + len * bow, W, -L + len * (bow + 0.12));
  ctx.lineTo(W, L - 6); ctx.quadraticCurveTo(W, L, W - 6, L); ctx.lineTo(-W + 6, L); ctx.quadraticCurveTo(-W, L, -W, L - 6);
  ctx.lineTo(-W, -L + len * (bow + 0.12)); ctx.bezierCurveTo(-W, -L + len * bow, -W * 0.9, -L + len * bow * 0.5, 0, -L); ctx.closePath();
}
const shadeCol = (hex, f) => { const n = parseInt(hex.slice(1), 16), r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255), g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255), b = clamp(Math.round((n & 255) * f), 0, 255); return `rgb(${r},${g},${b})`; };

function drawVessel(ctx, v, T, col, night, isPlayer) {
  const L = T.len, W = T.w;
  ctx.save(); ctx.translate(v.x, v.y);
  // wake
  if (v.spd > 6) {
    ctx.save(); ctx.rotate(v.a); ctx.fillStyle = 'rgba(255,255,255,.28)'; const k = Math.min(1, v.spd / 60);
    ctx.beginPath(); ctx.moveTo(-W * 0.3, L * 0.5); ctx.lineTo(-W * 0.9 - 8 * k, L * 0.5 + 34 * k + L * 0.25); ctx.lineTo(W * 0.9 + 8 * k, L * 0.5 + 34 * k + L * 0.25); ctx.lineTo(W * 0.3, L * 0.5); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.rotate(v.a);
  ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = '#17263d';
  const type = isPlayer ? 'player' : v.type;
  hullPath(ctx, L, W, type === 'speed' ? 0.4 : 0.26); ctx.fillStyle = col; ctx.fill(); ctx.stroke();
  const kind = type;
  if (kind === 'cargo' || kind === 'player') {
    const cols = kind === 'player' ? ['#e8505b', '#3a6ea5', '#2ec4b6'] : ['#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#f4a261'];
    const rows = Math.max(2, Math.floor((L - 50) / 11)), colsN = Math.max(2, Math.floor(W / 11));
    for (let i = 0; i < rows; i++) for (let j = 0; j < colsN; j++) {
      ctx.fillStyle = cols[(i * 3 + j * 5 + (v.id || 0)) % cols.length]; ctx.fillRect(-W / 2 + 3 + j * ((W - 6) / colsN), -L / 2 + L * 0.22 + i * 11, (W - 6) / colsN - 1.5, 9.5);
    }
    ctx.fillStyle = '#f7f7f7'; ctx.fillRect(-W / 2 + 3, L / 2 - 20, W - 6, 15); ctx.strokeRect(-W / 2 + 3, L / 2 - 20, W - 6, 15);
    ctx.fillStyle = '#2b3a55'; ctx.fillRect(-W / 2 + 5, L / 2 - 17, W - 10, 3);
  } else if (kind === 'tanker') {
    ctx.fillStyle = shadeCol(col, 1.25); for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(0, -L / 2 + L * 0.3 + i * (L * 0.15), W * 0.32, 0, TAU); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = '#f7f7f7'; ctx.fillRect(-W / 2 + 3, L / 2 - 16, W - 6, 12); ctx.strokeRect(-W / 2 + 3, L / 2 - 16, W - 6, 12);
  } else if (kind === 'ferry') {
    ctx.fillStyle = '#4aa3df'; ctx.fillRect(-W / 2 + 3, -L / 2 + 24, W - 6, L - 38); ctx.strokeRect(-W / 2 + 3, -L / 2 + 24, W - 6, L - 38);
    ctx.fillStyle = '#e7f6ff'; ctx.fillRect(-W / 2 + 6, -L / 2 + 30, W - 12, L - 50);
    ctx.fillStyle = '#ff7b3b'; for (let i = 0; i < 5; i++) ctx.fillRect(-W / 2 + 3, -L / 2 + 30 + i * 12, 3, 5), ctx.fillRect(W / 2 - 6, -L / 2 + 30 + i * 12, 3, 5);
    ctx.fillStyle = '#ff7b3b'; ctx.fillRect(-4, L / 2 - 26, 8, 12);
  } else if (kind === 'tug') {
    ctx.fillStyle = '#2b2b33'; ctx.fillRect(-W / 2 + 2, -L / 2 + 8, W - 4, 4); ctx.fillStyle = '#fafafa'; ctx.fillRect(-W / 2 + 3, -2, W - 6, 14); ctx.strokeRect(-W / 2 + 3, -2, W - 6, 14);
    ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(0, L / 2 - 8, 3.5, 0, TAU); ctx.fill();
  } else if (kind === 'fisher') {
    ctx.fillStyle = '#fff3d6'; ctx.fillRect(-W / 2 + 2, 2, W - 4, 11); ctx.strokeRect(-W / 2 + 2, 2, W - 4, 11);
    ctx.strokeStyle = '#7a5a2e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -L / 2 + 6); ctx.lineTo(W * 0.9, -L / 2 - 6); ctx.stroke();
  } else if (kind === 'sail') {
    ctx.fillStyle = '#fefefe'; ctx.beginPath(); ctx.moveTo(0, -L * 0.35); ctx.quadraticCurveTo(W * 1.1, 0, 0, L * 0.35); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#17263d'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(0, -L * 0.1, 2.2, 0, TAU); ctx.fill();
  } else if (kind === 'speed') {
    ctx.fillStyle = '#fff'; ctx.fillRect(-1.5, -L / 2 + 4, 3, L - 8); ctx.fillStyle = '#17263d'; ctx.fillRect(-W / 2 + 2, 0, W - 4, 5);
  }
  if (isPlayer) { // smoke funnel
    ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(0, L / 2 - 26, 4.5, 0, TAU); ctx.fill(); ctx.stroke();
  }
  if (night) { // navigation lights + glow
    for (const [lx, lc] of [[-W / 2 + 1, '#ff3b3b'], [W / 2 - 1, '#38ff7a']]) {
      ctx.fillStyle = lc; ctx.beginPath(); ctx.arc(lx, -L / 2 + L * 0.34, 2.2, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(lx, -L / 2 + L * 0.34, 0, lx, -L / 2 + L * 0.34, 14); g.addColorStop(0, lc + 'aa'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(lx - 14, -L / 2 + L * 0.34 - 14, 28, 28);
    }
    if (isPlayer) { const g = ctx.createLinearGradient(0, -L / 2, 0, -L / 2 - 120); g.addColorStop(0, 'rgba(255,245,180,.45)'); g.addColorStop(1, 'rgba(255,245,180,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-6, -L / 2); ctx.lineTo(-46, -L / 2 - 120); ctx.lineTo(46, -L / 2 - 120); ctx.lineTo(6, -L / 2); ctx.closePath(); ctx.fill(); }
  }
  ctx.restore();
}

function drawStatic(ctx, o) {
  if (o.kind === 'rock') {
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(o.x, o.y, o.r + 6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8b8f99'; ctx.strokeStyle = '#3c4152'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b4b8c2'; ctx.beginPath(); ctx.arc(o.x - o.r * 0.25, o.y - o.r * 0.25, o.r * 0.5, 0, TAU); ctx.fill();
  } else if (o.kind === 'buoy') {
    ctx.fillStyle = o.col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(o.x, o.y, 2.5, 0, TAU); ctx.fill();
  } else if (o.kind === 'pillar') {
    ctx.fillStyle = '#d9dde6'; ctx.strokeStyle = '#4a5166'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill(); ctx.stroke();
  }
}

function drawBridge(ctx, y, m) {
  const c = cx(y), h = hw(y, m.len), x0 = c - h - 70, x1 = c + h + 70;
  ctx.globalAlpha = 0.93;
  ctx.fillStyle = '#d7dbe5'; ctx.strokeStyle = '#444b60'; ctx.lineWidth = 2; ctx.fillRect(x0, y - 12, x1 - x0, 24); ctx.strokeRect(x0, y - 12, x1 - x0, 24);
  ctx.fillStyle = '#ff6b8a'; for (let x = x0 + 10; x < x1 - 10; x += 30) ctx.fillRect(x, y - 2, 14, 4);
  for (const px of [c - 105, c + 105]) { ctx.fillStyle = '#f1f3f8'; ctx.beginPath(); ctx.arc(px, y, 20, 0, TAU); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(px, y, 6, 0, TAU); ctx.fill(); }
  ctx.font = '800 11px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#394058'; ctx.fillText('RAINBOW BRIDGE', c, y - 20);
  ctx.globalAlpha = 1;
}

function drawPort(ctx, portY, sky, top, bot) {
  const m = run.m, c = cx(portY), h = 170;
  ctx.fillStyle = '#9aa3b2'; ctx.fillRect(c - h - 400, portY - 400, 2 * h + 800, 400);
  ctx.fillStyle = '#7d8798'; ctx.fillRect(c - h - 400, portY - 14, 2 * h + 800, 14);
  // finish gate
  ctx.fillStyle = '#e63946'; ctx.fillRect(c - h, portY - 8, 10, 30); ctx.fillRect(c + h - 10, portY - 8, 10, 30);
  ctx.fillStyle = 'rgba(255,255,255,.9)'; for (let x = c - h + 10; x < c + h - 10; x += 20) ctx.fillRect(x, portY + 14, 10, 6);
  // stacks of containers + cranes
  const cols = ['#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#f4a261'];
  for (let i = 0; i < 18; i++) for (let j = 0; j < 4; j++) {
    const x = c - h - 380 + i * 42 + (i > 8 ? 2 * h - 300 : 0), y = portY - 60 - j * 22; if (x > c - h - 40 && x < c + h + 10) continue;
    ctx.fillStyle = cols[(i * 7 + j * 3) % cols.length]; ctx.fillRect(x, y, 36, 18); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, 36, 18);
  }
  for (const dx of [-h - 70, h + 40]) { ctx.fillStyle = '#e8505b'; ctx.fillRect(c + dx, portY - 120, 26, 100); ctx.fillStyle = '#fff'; ctx.fillRect(c + dx + 10, portY - 130, 6, 120); }
  ctx.font = '800 16px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#20314d'; ctx.fillText('PORT OF TOKYO', c, portY - 160);
  // skyline: Tokyo Tower and Skytree
  drawTower(ctx, c - 330, portY - 250, '#e8505b', 'TOKYO TOWER');
  drawTower(ctx, c + 340, portY - 300, '#e9f2ff', 'SKYTREE');
  void sky; void top; void bot; void m;
}
function drawTower(ctx, x, y, col, label) {
  ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.ellipse(x + 16, y + 16, 34, 14, 0.5, 0, TAU); ctx.fill();
  ctx.fillStyle = col; ctx.strokeStyle = '#33405c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.lineTo(x + 30, y + 30); ctx.lineTo(x - 30, y + 30); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.font = '800 10px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#20314d'; ctx.fillText(label, x, y + 46);
}

function drawDecor(ctx, top, bot, m, sky) {
  const seg0 = Math.floor(top / 160) - 1, seg1 = Math.ceil(bot / 160) + 1;
  for (let sg = seg0; sg <= seg1; sg++) {
    const rn = new RNG(sg * 7919 + m.seed * 31);
    for (let k = 0; k < 6; k++) {
      const side = k % 2 ? 1 : -1, y = sg * 160 + rn.range(0, 160), h = hw(y, m.len), off = rn.range(28, 230), x = cx(y) + side * (h + off), kindR = rn.next();
      if (y < -m.len - 10) continue;
      const nearPort = y < -m.len + 900, city = nearPort || y < -m.len * 0.5;
      if (kindR < (city ? 0.35 : 0.7)) { // tree
        ctx.fillStyle = shadeCol(sky.land, 0.75); ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.fill(); ctx.fillStyle = '#3fae52'; ctx.beginPath(); ctx.arc(x - 2, y - 2, 10, 0, TAU); ctx.fill();
      } else if (kindR < 0.8) { // house
        ctx.fillStyle = ['#ffb4a2', '#ffe5a5', '#cde7b0', '#bfd7ff'][Math.floor(rn.next() * 4)]; ctx.strokeStyle = '#4a4f66'; ctx.lineWidth = 1.5; ctx.fillRect(x - 12, y - 10, 24, 20); ctx.strokeRect(x - 12, y - 10, 24, 20);
        ctx.fillStyle = '#e07a5f'; ctx.fillRect(x - 12, y - 10, 24, 8);
      } else { // building block
        const w = rn.range(26, 44), hh = rn.range(26, 60); ctx.fillStyle = ['#a8b4cc', '#c7ccd9', '#9fb2c9'][Math.floor(rn.next() * 3)]; ctx.strokeStyle = '#3c4560'; ctx.lineWidth = 1.5; ctx.fillRect(x - w / 2, y - hh / 2, w, hh); ctx.strokeRect(x - w / 2, y - hh / 2, w, hh);
        ctx.fillStyle = m.sky === 'night' ? '#ffe9a0' : '#e8f0ff'; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) ctx.fillRect(x - w / 2 + 4 + a * (w - 8) / 3, y - hh / 2 + 5 + b * (hh - 10) / 3, 5, 5);
      }
    }
  }
  // lighthouses on the breakwater tips at the harbor mouth
  for (const side of [-1, 1]) {
    const y = 0, x = cx(y) + side * (hw(y, m.len) + 22);
    if (y < top - 40 || y > bot + 40) continue;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#e63946'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, 18, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.fill();
  }
}

// ------------------------------------------------------------------ UI
export function renderHarbor(root, api) {
  closeHarbor();
  root.style.padding = '0'; root.style.position = 'relative'; root.style.overflow = 'hidden';
  injectCss();
  const box = el('div', { class: 'hb-root' });
  const canvas = el('canvas', { class: 'hb-canvas' });
  box.append(canvas); root.append(box);
  ui = { root, api, box, canvas, ctx: canvas.getContext('2d'), dpr: Math.min(2, window.devicePixelRatio || 1), screen: 'menu', radioOpen: false, radio: null, layer: null, ro: null };
  const fit = () => { const w = box.clientWidth || 340, h = box.clientHeight || 520; canvas.width = Math.round(w * ui.dpr); canvas.height = Math.round(h * ui.dpr); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; if (ui.screen !== 'play') drawIdle(); };
  ui.ro = new ResizeObserver(fit); ui.ro.observe(box); fit();
  addEventListener('keydown', onKey); addEventListener('keyup', onKeyUp);
  ui.drawRadio = drawRadio; ui.drawBadge = drawBadge;
  api.setBack(null);
  if (run && !run.over) showMenu(true); else showMenu(false);
}

export function closeHarbor() {
  cancelAnimationFrame(raf); raf = 0;
  removeEventListener('keydown', onKey); removeEventListener('keyup', onKeyUp);
  keys.l = keys.r = false;
  if (ui) { if (ui.ro) ui.ro.disconnect(); if (ui.root) { ui.root.style.padding = ''; ui.root.style.position = ''; ui.root.style.overflow = ''; } }
  ui = null;
}

function drawIdle() {
  if (!ui) return;
  const { ctx, canvas } = ui, W = canvas.width / ui.dpr, H = canvas.height / ui.dpr;
  ctx.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2a9bd6'); g.addColorStop(1, '#0f5f9c'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 14; i++) { const x = (i * 83) % W, y = (i * 61) % H; ctx.beginPath(); ctx.ellipse(x, y, 26, 4, 0, 0, TAU); ctx.fill(); }
}

function showMenu(resume) {
  ui.screen = 'menu'; cancelAnimationFrame(raf); raf = 0; drawIdle();
  clearLayer();
  const f = flagsH(), lay = el('div', { class: 'hb-layer hb-menu' });
  lay.append(el('div', { class: 'hb-title' }, '⚓ TOKYO HARBOR'), el('div', { class: 'hb-sub' }, 'Steer the Sea Pelican to the Port of Tokyo. Dodge the traffic. Radio the other boats.'));
  if (resume) lay.append(el('button', { class: 'hb-btn go', onclick: () => startPlay(true) }, '▶ Resume mission'));
  MISSIONS.forEach((m, i) => {
    const b = f.best[m.id], unlocked = i === 0 || f.best[MISSIONS[i - 1].id];
    lay.append(el('button', { class: 'hb-card' + (unlocked ? '' : ' locked'), disabled: unlocked ? null : 'disabled', onclick: () => { run = newRun(i); startPlay(false); } },
      el('div', { class: 'row sp' }, el('b', {}, `${i + 1}. ${m.name}`), el('span', { class: 'hb-stars' }, unlocked ? '★'.repeat(b ? b.stars : 0) + '☆'.repeat(3 - (b ? b.stars : 0)) : '🔒')),
      el('div', { class: 'fine', style: 'margin:2px 0 0;text-align:left' }, `${m.sub} · ${(m.len / 1000).toFixed(1)} km${b ? ` · best ${b.score}` : ''}`)));
  });
  lay.append(el('div', { class: 'hb-help' }, el('div', {}, '◀ ▶ or A / D: steer'), el('div', {}, '▲ ▼ or W / S: speed'), el('div', {}, 'H: horn · R: radio')));
  ui.box.append(lay); ui.layer = lay;
}
function clearLayer() { if (ui && ui.layer) { ui.layer.remove(); ui.layer = null; } if (ui && ui.hud) { ui.hud.remove(); ui.hud = null; } }

function startPlay(resume) {
  clearLayer();
  ui.screen = 'play'; ui.radioOpen = false; lastT = performance.now();
  const pad = el('div', { class: 'hb-hud' });
  const hold = (b, k) => { const on = e => { e.preventDefault(); keys[k] = true; b.classList.add('on'); }, off = () => { keys[k] = false; b.classList.remove('on'); }; b.addEventListener('pointerdown', on); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, off); };
  const L = el('button', { class: 'hb-pb', 'aria-label': 'Steer left' }, '◀'), R = el('button', { class: 'hb-pb', 'aria-label': 'Steer right' }, '▶');
  hold(L, 'l'); hold(R, 'r');
  const dn = el('button', { class: 'hb-pb sm', onclick: () => gear(-1), 'aria-label': 'Slower' }, '▼'), up = el('button', { class: 'hb-pb sm', onclick: () => gear(1), 'aria-label': 'Faster' }, '▲');
  const hn = el('button', { class: 'hb-pb sm', onclick: () => horn(), 'aria-label': 'Horn' }, '📯');
  const rd = el('button', { class: 'hb-pb sm', onclick: () => toggleRadio(), 'aria-label': 'Radio' }, '📻'), badge = el('i', { class: 'hb-badge hidden' }, '0');
  rd.append(badge); ui.badge = badge;
  pad.append(el('div', { class: 'hb-pad l' }, L, R), el('div', { class: 'hb-pad c' }, dn, up), el('div', { class: 'hb-pad r' }, hn, rd));
  ui.box.append(pad); ui.hud = pad;
  ui.api.setBack(() => showMenu(true));
  drawBadge();
  if (!resume) for (let i = 0; i < 9; i++) spawnVessel(true);
  raf = requestAnimationFrame(loop);
}

function gear(d) { if (!run || run.over) return; run.ship.gear = clamp(run.ship.gear + d, 0, 3); G.audio && G.audio.sfx && G.audio.sfx('ui'); }
function horn() {
  if (!run || run.over || run.horn > 0) return;
  run.horn = 1.2; honk(false);
  const s = run.ship;
  for (const v of run.vessels) { const b = bearing(v); if (b.d < 170 && Math.abs(b.rel) < 1.2 && Math.random() < (v.T.lane ? 0.25 : YIELD_CHANCE[v.persona] * 0.8)) v.slowT = 5; }
  pop('HONK!', s.x, s.y - 38, '#fff');
}
function toggleRadio() {
  if (!ui || ui.screen !== 'play') return;
  ui.radioOpen = !ui.radioOpen;
  if (!ui.radioOpen) { ui.radio = null; if (ui.panel) { ui.panel.remove(); ui.panel = null; } return; }
  ui.radio = null; run.unread = 0; for (const t of run.threads.values()) t.unread = 0;
  const panel = el('div', { class: 'hb-radio' }); ui.panel = panel; ui.box.append(panel); drawRadio(); drawBadge();
}
function drawBadge() {
  if (!ui || !ui.badge || !run) return;
  const n = [...run.threads.values()].reduce((a, t) => a + (t.unread || 0), 0);
  ui.badge.textContent = String(n); ui.badge.classList.toggle('hidden', !n || ui.radioOpen);
}

function drawRadio() {
  if (!ui || !ui.panel || !run) return;
  const p = ui.panel; p.replaceChildren();
  const close = el('button', { class: 'hb-x', onclick: () => toggleRadio(), 'aria-label': 'Close radio' }, '✕');
  if (!ui.radio) {
    p.append(el('div', { class: 'row sp' }, el('b', { style: 'color:#7fe0ff' }, '📻 VHF Radio · Ch 16'), close), el('div', { class: 'fine', style: 'margin:0 0 6px' }, 'Time slows while you talk. Tap a boat to hail it.'));
    const near = run.vessels.filter(v => !v.dead).map(v => ({ v, b: bearing(v) })).filter(o => o.b.d < 330).sort((a, b) => a.b.d - b.b.d);
    const seen = new Set(near.map(o => o.v.id)), list = el('div', { class: 'hb-list' });
    for (const { v, b } of near) { const th = run.threads.get(v.id); list.append(el('button', { class: 'hb-row', onclick: () => { ui.radio = { id: v.id, v }; drawRadio(); } }, el('span', { class: 'hb-arrow' }, b.arrow), el('span', { style: 'flex:1;text-align:left;min-width:0' }, el('b', {}, v.name), el('div', { class: 'fine', style: 'margin:0' }, `${v.T.kind} · ${Math.round(b.d)} m ${b.where}`)), th && th.msgs.length ? el('span', { class: 'tag' }, `${th.msgs.length}`) : null)); }
    for (const th of run.threads.values()) if (!seen.has(th.id) && th.msgs.length) list.append(el('button', { class: 'hb-row dim', onclick: () => { ui.radio = { id: th.id, v: null }; drawRadio(); } }, el('span', { class: 'hb-arrow' }, '·'), el('span', { style: 'flex:1;text-align:left' }, el('b', {}, th.name), el('div', { class: 'fine', style: 'margin:0' }, 'out of range · history')), el('span', { class: 'tag' }, `${th.msgs.length}`)));
    if (!list.children.length) list.append(el('p', { class: 'fine' }, 'No boats within radio range right now.'));
    p.append(list); return;
  }
  const id = ui.radio.id, th = run.threads.get(id) || (ui.radio.v ? thread(ui.radio.v) : null), live = run.vessels.find(v => v.id === id && !v.dead);
  if (!th) { ui.radio = null; return drawRadio(); }
  th.unread = 0;
  const b = live ? bearing(live) : null;
  p.append(el('div', { class: 'row sp' }, el('button', { class: 'hb-x', onclick: () => { ui.radio = null; drawRadio(); } }, '◀'), el('b', { style: 'color:#7fe0ff;flex:1;text-align:center' }, `${th.name}`), close),
    el('div', { class: 'fine', style: 'margin:0 0 4px;text-align:center' }, live ? `${th.kind} · ${Math.round(b.d)} m ${b.where}` : 'Out of radio range'));
  const stream = el('div', { class: 'hb-stream' });
  for (const m of th.msgs) stream.append(el('div', { class: 'hb-msg ' + (m.me ? 'me' : 'them') }, m.text, m.ai ? el('span', { class: 'ai-tag', title: 'AI-generated' }, 'AI') : null));
  if (th.typing) stream.append(el('div', { class: 'hb-msg them dim' }, '…'));
  if (!th.msgs.length) stream.append(el('div', { class: 'fine' }, 'Open channel. Say hello.'));
  p.append(stream);
  if (live) {
    const send = (text, kind) => { if (!text) return; sendRadio(live, text, kind); };
    p.append(el('div', { class: 'hb-quick' },
      el('button', { onclick: () => send('Radio check. Who is that?', 'hail') }, 'Hail'),
      el('button', { onclick: () => send('Which way are you headed?', 'where') }, 'Your course?'),
      el('button', { onclick: () => send('Please slow down and give way.', 'yield') }, 'Please give way')));
    const inp = el('input', { placeholder: 'Type a radio message…', maxlength: 100 });
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') go(); });
    const go = () => { const t = inp.value.trim(); if (!t) return; inp.value = ''; send(t, /yield|slow|stop|give way|hold|wait|ease|back off/i.test(t) ? 'yield' : 'free'); };
    p.append(el('div', { class: 'row', style: 'gap:6px;margin-top:6px' }, inp, el('button', { class: 'hb-send', onclick: go }, 'Send')));
    setTimeout(() => { stream.scrollTop = stream.scrollHeight; }, 0);
  } else p.append(el('div', { class: 'fine' }, 'That boat is out of range now.'));
}

function showEnd() {
  if (!ui || !run) return;
  ui.screen = 'end'; clearLayer(); if (ui.panel) { ui.panel.remove(); ui.panel = null; ui.radioOpen = false; }
  const r = run, m = r.m, res = r.result, lay = el('div', { class: 'hb-layer hb-end' });
  lay.append(el('div', { class: 'hb-title' }, r.won ? '🏁 ARRIVED AT PORT' : '💥 SHIP WRECKED'),
    r.won ? el('div', { class: 'hb-stars big' }, '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars)) : el('div', { class: 'hb-sub' }, 'The Sea Pelican limps back to the shipyard.'),
    el('div', { class: 'card hb-sum' },
      el('div', { class: 'row sp' }, 'Score', el('b', {}, String(Math.round(r.score)))),
      el('div', { class: 'row sp' }, 'Close calls', el('b', {}, String(r.near))), el('div', { class: 'row sp' }, 'Collisions', el('b', {}, String(r.hits))),
      el('div', { class: 'row sp' }, 'Time', el('b', {}, `${Math.floor(r.t / 60)}:${String(Math.floor(r.t % 60)).padStart(2, '0')}`)),
      r.won ? el('div', { class: 'row sp' }, 'Points earned', el('b', { style: 'color:#ffe36b' }, `+${res.pts}`)) : null));
  const i = r.mi;
  if (r.won && i < MISSIONS.length - 1) lay.append(el('button', { class: 'hb-btn go', onclick: () => { run = newRun(i + 1); startPlay(false); } }, `Next: ${MISSIONS[i + 1].name} ▶`));
  lay.append(el('button', { class: 'hb-btn', onclick: () => { run = newRun(i); startPlay(false); } }, '↻ Retry'), el('button', { class: 'hb-btn', onclick: () => { run = null; showMenu(false); } }, 'Missions'));
  ui.box.append(lay); ui.layer = lay;
}

function onKey(e) {
  if (!ui || ui.screen !== 'play') return;
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'a' || k === 'ArrowLeft') keys.l = true;
  else if (k === 'd' || k === 'ArrowRight') keys.r = true;
  else if (!e.repeat && (k === 'w' || k === 'ArrowUp')) gear(1);
  else if (!e.repeat && (k === 's' || k === 'ArrowDown')) gear(-1);
  else if (!e.repeat && k === 'h') horn();
  else if (!e.repeat && k === 'r') toggleRadio();
}
function onKeyUp(e) {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'a' || k === 'ArrowLeft') keys.l = false; else if (k === 'd' || k === 'ArrowRight') keys.r = false;
}

function loop(now) {
  if (!ui || ui.screen !== 'play' || !run) return;
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  update(dt); draw();
  raf = requestAnimationFrame(loop);
}

export const _debug = () => ({ run, ui, keys });

function injectCss() {
  if (document.getElementById('harbor-css')) return;
  const s = document.createElement('style'); s.id = 'harbor-css';
  s.textContent = `
.hb-root{position:absolute;inset:0;background:#0f5f9c;touch-action:none;user-select:none}
.hb-canvas{display:block;width:100%;height:100%}
.hb-layer{position:absolute;inset:0;display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;gap:8px;padding:14px;background:rgba(6,26,52,.55);overflow:auto}
.hb-layer>:first-child{margin-top:auto}.hb-layer>:last-child{margin-bottom:auto}
.hb-title{font:900 22px/1.1 system-ui,sans-serif;text-align:center;color:#fff;text-shadow:0 2px 0 #0b3a66,0 0 14px rgba(120,220,255,.6);letter-spacing:.04em}
.hb-sub{font-size:12px;text-align:center;opacity:.85;margin-bottom:4px}
.hb-card{display:block;width:100%;text-align:left;border:2px solid #7fe0ff;background:rgba(8,40,80,.8);color:#fff;border-radius:14px;padding:10px 12px}
.hb-card.locked{opacity:.45;border-color:#5a6b86}
.hb-stars{color:#ffd34d;letter-spacing:2px;white-space:nowrap}.hb-stars.big{font-size:34px;text-align:center}
.hb-btn{display:block;width:100%;border:2px solid #fff;background:rgba(8,40,80,.8);color:#fff;border-radius:14px;padding:11px;font-weight:800;font-size:15px}
.hb-btn.go{background:linear-gradient(90deg,#ff8a2b,#ff4f8b);border-color:#fff}
.hb-help{font-size:11px;opacity:.8;text-align:center;line-height:1.5;margin-top:4px}
.hb-sum{background:rgba(8,40,80,.75);border-color:#7fe0ff}
.hb-hud{position:absolute;left:0;right:0;bottom:8px;display:flex;justify-content:space-between;align-items:flex-end;padding:0 8px;pointer-events:none}
.hb-pad{display:flex;gap:8px;pointer-events:auto}
.hb-pb{position:relative;width:56px;height:56px;border-radius:50%;border:2px solid #fff;background:rgba(10,40,80,.72);color:#fff;font-size:22px;touch-action:none}
.hb-pb.sm{width:46px;height:46px;font-size:18px}.hb-pb.on{background:#ff8a2b}
.hb-badge{position:absolute;right:-4px;top:-4px;background:#ff3b6b;color:#fff;border-radius:99px;font:800 10px system-ui;padding:1px 6px;font-style:normal}
.hb-radio{position:absolute;left:0;right:0;bottom:0;height:64%;padding:10px 12px;background:#06182f;border-top:2px solid #7fe0ff;display:flex;flex-direction:column;gap:4px;z-index:5;overflow:hidden}
.hb-x{background:none;border:0;color:#fff;font-size:16px;padding:2px 8px}
.hb-list{overflow:auto;display:flex;flex-direction:column;gap:5px}
.hb-row{display:flex;gap:10px;align-items:center;width:100%;border:1px solid rgba(127,224,255,.5);background:rgba(255,255,255,.06);color:#fff;border-radius:12px;padding:7px 10px}.hb-row.dim{opacity:.6}
.hb-arrow{font-size:20px;width:26px;text-align:center;color:#7fe0ff}
.hb-stream{flex:1;overflow:auto;display:flex;flex-direction:column;gap:5px;padding:4px 0}
.hb-msg{max-width:84%;padding:6px 10px;border-radius:12px;font-size:13px;line-height:1.3}
.hb-msg.me{align-self:flex-end;background:#2a7de1;color:#fff}.hb-msg.them{align-self:flex-start;background:#e8eef7;color:#10213a}.hb-msg.dim{opacity:.6}
.hb-quick{display:flex;gap:6px;flex-wrap:wrap}.hb-quick button{border:1px solid #7fe0ff;background:rgba(127,224,255,.12);color:#cfefff;border-radius:99px;padding:4px 10px;font-size:12px}
.hb-send{border:0;background:#ff8a2b;color:#fff;border-radius:10px;padding:0 14px;font-weight:800}`;
  document.head.append(s);
}
