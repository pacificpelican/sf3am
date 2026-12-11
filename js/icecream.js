// Psychedelic Ice Cream (Haight St): classic SF scoops + a weekly AI-invented "psychedelic treat" with its own illustration.
import { G, bus, el, money, RNG, hashStr } from './core.js';
import { ai } from './ai.js';
import { openModal, toast, lightbox } from './ui.js';
import { parseSvgArt } from './gallery.js';
import { rotateWeeklyMenu } from './noodle.js';

export const CLASSICS = [
  { id: 'pic_brittle', name: 'Baker Beach Brittle', price: 6, colors: ['#e9c98a', '#b9792f'], desc: 'Brown-butter ice cream with salty almond brittle shards washed up in every scoop.', useMsg: 'Buttery, salty, crunchy. Tastes like a foggy afternoon on the sand.' },
  { id: 'pic_coit', name: 'Coit Tower Crunch', price: 6, colors: ['#f3ead6', '#6b4a2e'], desc: 'Vanilla bean ice cream stacked with chocolate-covered honeycomb towers.', useMsg: 'Tall, sweet, and it crackles all the way down.' },
  { id: 'pic_fog', name: 'Karl the Fog Earl Grey', price: 6, colors: ['#c9cfd8', '#8a93a3'], desc: 'Bergamot-steeped cream, soft and grey as a July morning.', useMsg: 'Floral and gentle. The fog rolls through your head.' },
  { id: 'pic_sourdough', name: 'Sourdough Cinnamon Swirl', price: 6, colors: ['#f0dcb4', '#a8652a'], desc: 'Tangy sweet cream with toasted sourdough crumbs and a cinnamon-sugar swirl.', useMsg: 'Like French toast at the end of a pier.' },
  { id: 'pic_mission', name: 'Mission Mexican Chocolate', price: 6, colors: ['#5a2e1c', '#c0472b'], desc: 'Dark chocolate with cinnamon and a slow chili-pepper finish.', useMsg: 'Rich, warm, and the chili sneaks up on you.' },
  { id: 'pic_cablecar', name: 'Cable Car Caramel Clang', price: 7, colors: ['#e0a656', '#7a3d14'], desc: 'Burnt caramel with ribbons of fudge and a clang of toffee bells.', useMsg: 'Ding ding! A sugar rush up Powell Street.' },
];

export const PSYCHEDELIC_FALLBACKS = [
  { name: 'Kaleidoscope Cow Ripple', price: 9, colors: ['#ff4fa3', '#4fc3ff', '#ffe36e'], desc: 'Three swirling dairy dimensions folded into one cone. Each lick rotates the colors.', useMsg: 'The cone keeps turning even though your hand is still. Moo.' },
  { name: 'Third Eye Tie-Dye Sherbet', price: 8, colors: ['#ff7a2f', '#a46bff', '#5fe08a'], desc: 'Mango, ube and lime sherbet tie-dyed by hand while the Grateful Dead plays backwards.', useMsg: 'Tangy. You briefly see the back of your own head.' },
  { name: 'Melting Clock Mint', price: 9, colors: ['#7fe0c2', '#2a5a4a', '#f3ead6'], desc: 'Fresh mint with dark-chocolate clock faces that soften on a strict Dali schedule.', useMsg: 'Cool mint. Time drips sideways for a moment.' },
  { name: 'Electric Sea Lion Sorbet', price: 8, colors: ['#3fd1ff', '#1e5fff', '#d6fbff'], desc: 'Blue raspberry and sea-salt sorbet that faintly barks when you are not looking.', useMsg: 'Fizzy and briny. Somewhere at Pier 39, a sea lion approves.' },
  { name: 'Lava Lamp Lychee Float', price: 10, colors: ['#ff5f7a', '#ffb13b', '#a46bff'], desc: 'Lychee sorbet blobs that rise and sink slowly through pink hibiscus soda.', useMsg: 'Bloop. Bloop. Every sip is warmer and redder than the last.' },
  { name: 'Purple Haze Huckleberry', price: 9, colors: ['#7b2fbf', '#d7b4ff', '#2a0f46'], desc: 'Wild huckleberry ice cream with lavender fog and violet sugar sparks.', useMsg: 'Excuse you while you kiss the sky.' },
  { name: 'Moonbeam Matcha Mushroom', price: 10, colors: ['#9fd46a', '#f6f1d2', '#3e6b2f'], desc: 'Ceremonial matcha with candied (perfectly legal) chanterelles and moon dust.', useMsg: 'Earthy, glowing, and suddenly the moon seems closer.' },
  { name: 'Golden Gate Glitter Gelato', price: 9, colors: ['#e8602c', '#ffd84a', '#ff9e7a'], desc: 'International Orange blood-orange gelato with edible gold rivets.', useMsg: 'Tastes like a sunset over the bridge, with extra suspension.' },
];

export const iceState = () => G.state.flags.psychedelicIce ||= { lastDay: G.clock.day, week: 0, specials: [] };

export function fallbackTreatForWeek(day, week) {
  const base = PSYCHEDELIC_FALLBACKS[(week - 1) % PSYCHEDELIC_FALLBACKS.length];
  const r = new RNG(hashStr(`psychedelic_ice_${week}`));
  return {
    id: `pic_w${week}_${r.int(100, 999)}`, name: base.name, price: base.price, colors: base.colors.slice(),
    desc: base.desc, useMsg: base.useMsg, week, addedDay: day,
    image: typeof document !== 'undefined' && document.createElement ? treatImage(base, week) : null, ai: false,
  };
}

/** Procedural psychedelic cone: rainbow sunburst, a wobbly multi-colour scoop stack, sprinkles and a few floating eyes. */
export function treatImage(t, seed = 1) {
  const W = 384, H = 288;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const r = new RNG(hashStr(`${t.name || 'treat'}_${seed}`));
  const cols = (t.colors && t.colors.length ? t.colors : ['#ff4fa3', '#4fc3ff', '#ffe36e']);
  const rays = ['#ff4fa3', '#ffb13b', '#ffe36e', '#5fe08a', '#4fc3ff', '#a46bff'];
  const spin = r.range(0, Math.PI);
  for (let i = 0; i < 24; i++) {
    g.fillStyle = rays[i % rays.length]; g.globalAlpha = 0.55;
    g.beginPath(); g.moveTo(W / 2, H * 0.42); g.arc(W / 2, H * 0.42, W, spin + (i / 24) * Math.PI * 2, spin + ((i + 1) / 24) * Math.PI * 2); g.closePath(); g.fill();
  }
  g.globalAlpha = 1;
  const vg = g.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H * 0.45, W * 0.7);
  vg.addColorStop(0, 'rgba(42,15,70,0)'); vg.addColorStop(1, 'rgba(42,15,70,0.85)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  // waffle cone
  g.fillStyle = '#d9993f'; g.beginPath(); g.moveTo(W * 0.4, H * 0.5); g.lineTo(W * 0.6, H * 0.5); g.lineTo(W * 0.5, H * 0.96); g.closePath(); g.fill();
  g.strokeStyle = '#a5672a'; g.lineWidth = 2;
  for (let k = -4; k <= 4; k++) { g.beginPath(); g.moveTo(W * 0.5 + k * 12, H * 0.5); g.lineTo(W * 0.5 + k * 12 + 40, H * 0.9); g.stroke(); g.beginPath(); g.moveTo(W * 0.5 + k * 12, H * 0.5); g.lineTo(W * 0.5 + k * 12 - 40, H * 0.9); g.stroke(); }
  // wobbly scoops
  const scoops = 2 + (seed % 2);
  for (let s = 0; s < scoops; s++) {
    const cy = H * 0.46 - s * 46, rad = 46 - s * 5, col = cols[s % cols.length];
    g.fillStyle = col; g.beginPath();
    for (let a = 0; a <= 40; a++) { const ang = (a / 40) * Math.PI * 2, wob = rad + Math.sin(ang * 7 + s * 2) * 4; const px = W / 2 + Math.cos(ang) * wob * 1.12, py = cy + Math.sin(ang) * wob * 0.82; a ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.fill(); g.strokeStyle = 'rgba(42,15,70,0.7)'; g.lineWidth = 3; g.stroke();
    // swirl ribbon
    g.strokeStyle = cols[(s + 1) % cols.length]; g.lineWidth = 5; g.beginPath();
    for (let a = 0; a <= 30; a++) { const ang = a * 0.42, rr = (a / 30) * rad * 0.8; const px = W / 2 + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr * 0.7; a ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
  }
  // sprinkles
  for (let k = 0; k < 40; k++) {
    g.fillStyle = rays[k % rays.length]; g.save();
    g.translate(W / 2 + r.range(-50, 50), H * 0.46 - r.range(-10, scoops * 46)); g.rotate(r.range(0, 3)); g.fillRect(-4, -1.5, 8, 3); g.restore();
  }
  // floating eyes
  for (let k = 0; k < 3; k++) {
    const ex = r.chance(0.5) ? r.range(30, W * 0.3) : r.range(W * 0.7, W - 30), ey = r.range(30, H - 40), er = r.range(10, 18);
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, er * 1.4, er, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = rays[(k * 2 + seed) % rays.length]; g.beginPath(); g.arc(ex, ey, er * 0.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1a0a2a'; g.beginPath(); g.arc(ex, ey, er * 0.28, 0, Math.PI * 2); g.fill();
  }
  return c.toDataURL('image/jpeg', 0.78);
}

/** Small canvas for the classic flavours (two-tone scoop on a cone) used as the item image. */
function classicImage(f) {
  const c = document.createElement('canvas'); c.width = 192; c.height = 144;
  const g = c.getContext('2d');
  g.fillStyle = '#2a0f46'; g.fillRect(0, 0, 192, 144);
  g.fillStyle = '#d9993f'; g.beginPath(); g.moveTo(74, 74); g.lineTo(118, 74); g.lineTo(96, 138); g.closePath(); g.fill();
  g.fillStyle = f.colors[0]; g.beginPath(); g.arc(96, 60, 32, 0, Math.PI * 2); g.fill();
  g.fillStyle = f.colors[1]; for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(78 + (k * 37) % 38, 42 + (k * 23) % 34, 4, 0, Math.PI * 2); g.fill(); }
  return c.toDataURL('image/jpeg', 0.75);
}

function rasterize(svg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = 384; c.height = 288;
        const g = c.getContext('2d'); g.fillStyle = '#2a0f46'; g.fillRect(0, 0, 384, 288); g.drawImage(img, 0, 0, 384, 288);
        resolve(c.toDataURL('image/jpeg', 0.78));
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('SVG treat image failed'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

const hexOk = h => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);

/** Ask the AI to dream up this week's psychedelic treat (+ an SVG illustration of it). */
export async function requestAiTreat(week, existingNames = []) {
  if (!ai.available) return null;
  const avoid = existingNames.length ? ` Do not repeat: ${existingNames.join(', ')}.` : '';
  const res = await ai.chat({
    system: 'You are Moonbeam, the scooper at Psychedelic Ice Cream on Haight Street in San Francisco (purple psychedelic cow on the sign). Every week you invent one wildly creative, surreal, slightly outlandish ice cream treat with a punny or cosmic name and SF references. Keep it family friendly. Reply with JSON only.',
    messages: [{
      role: 'user',
      content: `Invent the Week ${week} psychedelic treat as {"name":"2-5 words","price":8-12,"desc":"1 vivid sentence","useMsg":"1 short trippy tasting note when eaten","colors":["#hex","#hex","#hex"]}.${avoid}`,
    }],
    json: true, max_tokens: 200, timeout: 15000,
  });
  const j = res && ai.parseJSON(res.text);
  if (!j || typeof j.name !== 'string' || j.name.trim().length < 3) return null;
  const colors = Array.isArray(j.colors) ? j.colors.filter(hexOk).slice(0, 3) : [];
  const t = {
    id: `pic_ai_w${week}_${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: j.name.trim().slice(0, 44),
    price: Math.max(8, Math.min(12, Math.round(+j.price) || 9)),
    colors: colors.length >= 2 ? colors : ['#ff4fa3', '#4fc3ff', '#ffe36e'],
    desc: typeof j.desc === 'string' && j.desc.trim() ? j.desc.trim().slice(0, 160) : 'This week’s far-out creation from the cow.',
    useMsg: typeof j.useMsg === 'string' && j.useMsg.trim() ? j.useMsg.trim().slice(0, 130) : 'Colors you have never tasted before.',
    week, ai: true, image: null,
  };
  try {
    const svgRes = await ai.chat({
      system: 'You are a psychedelic poster artist working only in SVG. Reply with one complete SVG document and nothing else, starting <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">. Draw a trippy ice cream treat (cone, cup or float) on a swirling rainbow 1960s Haight-Ashbury background. Use 12 to 40 basic SVG shapes, gradients welcome. No text, scripts, images, or links.',
      messages: [{ role: 'user', content: `Illustrate this ice cream: ${t.name} — ${t.desc} Main colors: ${t.colors.join(', ')}` }],
      max_tokens: 1000, timeout: 45000,
    });
    const parsed = parseSvgArt(svgRes?.text);
    if (parsed && typeof document !== 'undefined') t.image = await rasterize(parsed.svg);
  } catch { /* procedural cone below */ }
  if (!t.image && typeof document !== 'undefined') t.image = treatImage(t, week);
  return t;
}

let aiPending = null;
function maybeUpgradeWithAi(week) {
  if (!G.started || !ai.available || aiPending === week) return;
  aiPending = week;
  const st = iceState();
  requestAiTreat(week, [...CLASSICS.map(d => d.name), ...st.specials.map(d => d.name)]).then(t => {
    if (!t) return;
    const cur = iceState(), idx = cur.specials.findIndex(s => s.week === week);
    if (idx >= 0) { t.addedDay = cur.specials[idx].addedDay; cur.specials[idx] = t; bus.emit('icecream:updated', t); }
  }).catch(() => {}).finally(() => { if (aiPending === week) aiPending = null; });
}

export function checkWeekly(day = G.clock.day) {
  const st = iceState();
  const rotated = rotateWeeklyMenu(st, day, fallbackTreatForWeek);
  if (typeof document !== 'undefined') for (const s of st.specials) if (!s.image) s.image = treatImage(s, s.week || 1);
  const latest = st.specials[0];
  if (latest && !latest.ai && ai.available) maybeUpgradeWithAi(latest.week);
  if (rotated) {
    bus.emit('icecream:updated', latest);
    if (st.week > 1 && latest) {
      toast(`🍦 New psychedelic treat on Haight St: ${latest.name}!`);
      G.log?.({ icon: '🍦', cat: 'place', text: `New weekly psychedelic treat at Psychedelic Ice Cream: ${latest.name}` });
    }
  }
  return st;
}

export function menu() {
  const st = checkWeekly(G.clock.day);
  return { classics: CLASSICS, specials: st.specials, week: st.week };
}

export function buy(f) {
  if (!f) return 'Pick a flavor first, friend.';
  if (G.state.player.money < f.price) return `That one's ${money(f.price)}. The cow doesn't do IOUs.`;
  const image = f.image || (typeof document !== 'undefined' ? classicImage(f) : null);
  const item = {
    id: f.id + (f.week ? '' : '_' + Math.floor(Math.random() * 1e5).toString(36)), name: f.name + (f.week ? '' : ' Cone'), desc: f.desc,
    shape: 'cone', fn: 'eat', value: f.price, useMsg: f.useMsg, ...(image ? { image } : {}),
  };
  if (!G.mods.items?.add?.(item, { silent: true })) return 'Your bag is full. Eat something first.';
  G.addMoney(-f.price);
  G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
  G.state.flags.iceCreams = (G.state.flags.iceCreams || 0) + 1;
  G.log?.({ icon: '🍦', cat: 'shop', text: `Got ${f.name} at Psychedelic Ice Cream`, money: -f.price });
  return f.week ? `One ${f.name}. Far out. Eat it before it changes color again.` : `One ${f.name} cone, coming right up!`;
}

export function openMenuModal() {
  const { classics, specials, week } = menu();
  const wrap = el('div', { style: 'display:flex;flex-direction:column;gap:10px' });
  wrap.append(el('p', { class: 'fine', style: 'margin:0' }, `Week ${week} · A new psychedelic treat every 7 game days${ai.available ? ' (dreamed up by AI)' : ''}.`));
  wrap.append(el('h4', { style: 'margin:4px 0 0;color:#ff8fcf' }, '🐄 Psychedelic Treat of the Week'));
  specials.forEach((s, i) => {
    const img = s.image ? el('img', {
      src: s.image, alt: s.name,
      style: 'width:92px;height:69px;object-fit:cover;border-radius:8px;border:1px solid rgba(255,143,207,.5);cursor:pointer;flex-shrink:0',
      onclick: () => lightbox(s.image, `${s.name} · Week ${s.week}${s.ai ? ' · AI treat' : ''}`),
    }) : null;
    wrap.append(el('div', { class: 'card', style: 'display:flex;gap:10px;align-items:center' + (i ? ';opacity:.85' : '') },
      img,
      el('div', { style: 'flex:1;min-width:0' },
        el('div', { class: 'row sp' }, el('b', {}, s.name), el('span', { class: 'tag' }, money(s.price))),
        el('div', { class: 'fine', style: 'margin:3px 0' }, `${i ? 'Still scooping · ' : 'NEW · '}Week ${s.week}${s.ai ? ' · ✨ AI' : ''} — ${s.desc}`),
        el('button', { class: 'btn small primary', onclick: () => toast(buy(s)) }, `🍦 Get one (${money(s.price)})`)),
    ));
  });
  wrap.append(el('h4', { style: 'margin:6px 0 0;color:#ffe36e' }, '🍨 Classic Flavors'));
  for (const d of classics) {
    wrap.append(el('div', { class: 'card', style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' },
      el('div', { style: 'flex:1' }, el('b', {}, d.name), el('div', { class: 'fine', style: 'margin:2px 0 0' }, d.desc)),
      el('button', { class: 'btn small', onclick: () => toast(buy(d)) }, money(d.price)),
    ));
  }
  openModal('Psychedelic Ice Cream', wrap, { buttons: [{ label: 'Close' }] });
}

export function init() {
  checkWeekly(G.clock.day);
  bus.on('newday', day => checkWeekly(day));
  bus.on('state:loaded', () => checkWeekly(G.clock.day));
  bus.on('game:start', () => checkWeekly(G.clock.day));
}
