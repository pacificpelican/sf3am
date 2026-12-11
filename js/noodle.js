// King of Snake Noodle House: permanent house noodle menu + weekly AI-created special dishes with generated dish images.
import { G, bus, el, money, RNG, hashStr } from './core.js';
import { ai } from './ai.js';
import { openModal, toast, lightbox } from './ui.js';
import { parseSvgArt } from './gallery.js';

export const WEEKLY_INTERVAL = 7;
export const MAX_WEEKLY = 4;

export const BASE_DISHES = [
  { id: 'kos_beef', name: 'Hand-Pulled Beef Noodle', price: 12, broth: '#7a3518', topping: 'bokchoy', desc: 'Slow-braised beef shank, wide hand-pulled ribbons, star anise broth, bok choy.', useMsg: 'Rich, peppery broth and chewy wide noodles. Warms you straight through.' },
  { id: 'kos_dandan', name: 'Chili Oil Dan Dan', price: 11, broth: '#b8321a', topping: 'chili', desc: 'Sesame-chili paste, crispy mushrooms, pickled greens and numbing Sichuan oil.', useMsg: 'Tingling, nutty, bright red chili oil. Your lips hum for five minutes.' },
  { id: 'kos_scallion', name: 'Ginger Scallion Dry Noodles', price: 10, broth: '#8c6a32', topping: 'scallion', desc: 'Springy wheat noodles tossed in sizzling ginger-scallion oil and dark soy.', useMsg: 'Simple, aromatic, and impossibly comforting.' },
  { id: 'kos_garlic', name: 'Black Garlic Tonkotsu', price: 13, broth: '#3d332a', topping: 'egg', desc: 'Deep pork-bone broth, smoky black garlic oil, jammy egg and nori.', useMsg: 'Velvety, garlicky, late-night perfection.' },
];

export const WEEKLY_FALLBACKS = [
  { name: 'Emerald Basil Cold Soba', price: 13, broth: '#2f6e49', topping: 'scallion', desc: 'Chilled buckwheat noodles in bright basil-sesame broth with charred scallions.', useMsg: 'Cool, herbaceous, and surprisingly sharp.' },
  { name: 'Smoked Duck Dan Dan', price: 16, broth: '#9c2c18', topping: 'chili', desc: 'Tea-smoked duck slices over sesame-chili wheat noodles and crisp greens.', useMsg: 'Smoky duck fat meets chili heat. Worth every dollar.' },
  { name: 'Peppercorn Lamb Biang-Biang', price: 17, broth: '#8a341c', topping: 'bokchoy', desc: 'Belt-wide hand-slapped noodles with cumin-braised lamb and crackling chili oil.', useMsg: 'Chewy, fragrant, and fierce.' },
  { name: 'Black Sesame Maze-Soba', price: 14, broth: '#2e2b33', topping: 'egg', desc: 'Brothless roasted black sesame noodles topped with a soft yolk and scallions.', useMsg: 'Nutty, glossy, and deeply rich.' },
  { name: 'Yuzu Shio Clam Ramen', price: 15, broth: '#c4a44a', topping: 'nori', desc: 'Clear golden clam broth bright with yuzu zest, thin noodles and toasted nori.', useMsg: 'Bright citrus and sea-salt clarity in a bowl.' },
  { name: 'Crispy Shallot Wonton Mein', price: 14, broth: '#9e6c2b', topping: 'bokchoy', desc: 'Thin egg noodles, plump shrimp-and-pork wontons, and a heap of fried shallots.', useMsg: 'Crunchy shallots and bouncy noodles. Classic.' },
  { name: 'Five-Spice Pork Knife-Cut', price: 15, broth: '#6e3018', topping: 'egg', desc: 'Thick knife-shaved noodles with caramelized five-spice pork belly and tea egg.', useMsg: 'Hearty enough to survive a foggy climb up Nob Hill.' },
  { name: 'Charred Scallion Miso Tsukemen', price: 16, broth: '#7d4420', topping: 'nori', desc: 'Thick dipping noodles with a concentrated roasted-miso and charred-scallion tare.', useMsg: 'Deep umami in every dip.' },
];

export function noodleState() {
  return G.state.flags.kingOfSnake ||= {
    lastDay: G.clock.day,
    week: 0,
    specials: [],
  };
}

/** Pure weekly menu rotation (testable in Node): ensures week 1 has a dish, then adds one every 7 game days (keeping MAX_WEEKLY). */
export function rotateWeeklyMenu(state, day, makeDish) {
  let changed = false;
  if (!state.specials.length && state.week === 0) {
    state.week = 1;
    state.lastDay = day;
    state.specials = [makeDish(day, 1)];
    return true;
  }
  const due = Math.floor((day - state.lastDay) / WEEKLY_INTERVAL);
  if (due < 1) return false;
  const start = Math.max(0, due - MAX_WEEKLY);
  for (let i = start; i < due; i++) {
    const wk = state.week + i + 1;
    const dish = makeDish(state.lastDay + (i + 1) * WEEKLY_INTERVAL, wk);
    state.specials.unshift(dish);
    changed = true;
  }
  if (state.specials.length > MAX_WEEKLY) state.specials.length = MAX_WEEKLY;
  state.week += due;
  state.lastDay += due * WEEKLY_INTERVAL;
  return changed;
}

export function fallbackDishForWeek(day, week) {
  const r = new RNG(hashStr(`king_of_snake_week_${week}`));
  const base = WEEKLY_FALLBACKS[(week - 1) % WEEKLY_FALLBACKS.length];
  return {
    id: `kos_w${week}_${r.int(100, 999)}`,
    name: base.name,
    price: base.price,
    broth: base.broth,
    topping: base.topping,
    desc: base.desc,
    useMsg: base.useMsg,
    week,
    addedDay: day,
    image: typeof document !== 'undefined' && document.createElement ? fallbackDishImage(base, week) : null,
    ai: false,
  };
}

/** Procedural canvas illustration of a steaming noodle bowl (used offline or while AI image is unavailable). */
export function fallbackDishImage(dish, seed = 1) {
  const W = 384, H = 288;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const r = new RNG(hashStr(`${dish.name || 'noodle'}_${seed}`));
  // Warm dark tabletop backdrop
  const bg = g.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.5, W * 0.7);
  bg.addColorStop(0, '#2a241e'); bg.addColorStop(1, '#12100e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // Bowl shadow + ceramic rim
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.beginPath(); g.ellipse(W * 0.5, H * 0.56, 126, 98, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#1b2b22';
  g.beginPath(); g.ellipse(W * 0.5, H * 0.52, 118, 94, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#e8c45a'; g.lineWidth = 4; g.stroke();
  // Broth surface
  g.fillStyle = dish.broth || '#7a3518';
  g.beginPath(); g.ellipse(W * 0.5, H * 0.52, 102, 80, 0, 0, Math.PI * 2); g.fill();
  // Swirling golden noodles
  g.strokeStyle = '#f3d996'; g.lineWidth = 4.5; g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const oy = H * 0.36 + i * 10 + r.range(-3, 3);
    g.beginPath();
    g.moveTo(W * 0.3, oy);
    g.bezierCurveTo(W * 0.42, oy - 16, W * 0.58, oy + 16, W * 0.7, oy - 2);
    g.stroke();
  }
  // Toppings
  const top = dish.topping || 'egg';
  if (top === 'egg' || r.chance(0.45)) {
    g.fillStyle = '#fbf7ee'; g.beginPath(); g.ellipse(W * 0.38, H * 0.44, 24, 19, -0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f29f24'; g.beginPath(); g.arc(W * 0.38, H * 0.44, 11, 0, Math.PI * 2); g.fill();
  }
  if (top === 'nori' || r.chance(0.35)) {
    g.fillStyle = '#142018'; g.save(); g.translate(W * 0.65, H * 0.38); g.rotate(0.25); g.fillRect(-18, -22, 36, 44); g.restore();
  }
  if (top === 'bokchoy' || r.chance(0.4)) {
    g.fillStyle = '#3ca65a';
    for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(W * 0.6 + k * 9, H * 0.58 - k * 5, 16, 9, 0.4 + k * 0.2, 0, Math.PI * 2); g.fill(); }
  }
  if (top === 'chili') {
    g.fillStyle = '#e5322d';
    for (let k = 0; k < 14; k++) { g.beginPath(); g.arc(W * 0.5 + r.range(-65, 65), H * 0.52 + r.range(-45, 45), r.range(2.5, 5.5), 0, Math.PI * 2); g.fill(); }
  }
  // Scallion rings
  g.strokeStyle = '#74d67a'; g.lineWidth = 2.5;
  for (let k = 0; k < 10; k++) { g.beginPath(); g.arc(W * 0.5 + r.range(-55, 55), H * 0.52 + r.range(-38, 38), 4.5, 0, Math.PI * 2); g.stroke(); }
  // Chopsticks resting on rim
  g.strokeStyle = '#c89b62'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(W * 0.55, H * 0.14); g.lineTo(W * 0.88, H * 0.72); g.stroke();
  g.beginPath(); g.moveTo(W * 0.61, H * 0.12); g.lineTo(W * 0.93, H * 0.68); g.stroke();
  // Steam wisps
  g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 3;
  for (const sx of [W * 0.42, W * 0.52, W * 0.6]) {
    g.beginPath(); g.moveTo(sx, H * 0.34); g.bezierCurveTo(sx - 12, H * 0.24, sx + 12, H * 0.16, sx, H * 0.08); g.stroke();
  }
  return c.toDataURL('image/jpeg', 0.76);
}

function rasterizeDishSvg(art) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = 384; c.height = 288;
        const g = c.getContext('2d');
        g.fillStyle = '#181614'; g.fillRect(0, 0, 384, 288);
        g.drawImage(img, 0, 0, 384, 288);
        resolve(c.toDataURL('image/jpeg', 0.76));
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('SVG dish image failed'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
  });
}

let aiPending = null;

/** Ask the configured AI to create a new weekly noodle dish and (when available) an SVG illustration of it. */
export async function requestAiWeeklyDish(week, existingNames = []) {
  if (!ai.available) return null;
  const avoid = existingNames.length ? ` Do not repeat: ${existingNames.join(', ')}.` : '';
  const res = await ai.chat({
    system: 'You are Chef Wen at King of Snake Noodle House, a spartan late-night noodle shop in San Francisco. Reply with JSON only.',
    messages: [{
      role: 'user',
      content: `Invent 1 creative weekly special noodle dish for Week ${week} as {"name":"2-5 words","price":12-18,"desc":"1 short appetizing sentence","useMsg":"1 short tasting note when eaten","broth":"#hexcolor","topping":"egg|chili|scallion|bokchoy|nori"}.${avoid}`,
    }],
    json: true, max_tokens: 180, timeout: 15000,
  });
  const j = res && ai.parseJSON(res.text);
  if (!j || typeof j.name !== 'string' || j.name.trim().length < 3) return null;
  const price = Math.max(11, Math.min(18, Math.round(+j.price) || 14));
  const dish = {
    id: `kos_ai_w${week}_${Math.floor(Math.random() * 1e6).toString(36)}`,
    name: j.name.trim().slice(0, 44),
    price,
    broth: /^#[0-9a-f]{6}$/i.test(j.broth || '') ? j.broth : '#7a3518',
    topping: ['egg', 'chili', 'scallion', 'bokchoy', 'nori'].includes(j.topping) ? j.topping : 'scallion',
    desc: (typeof j.desc === 'string' && j.desc.trim() ? j.desc.trim().slice(0, 140) : 'Chef Wen’s weekly special noodle bowl.'),
    useMsg: (typeof j.useMsg === 'string' && j.useMsg.trim() ? j.useMsg.trim().slice(0, 120) : 'Rich, steaming, and unforgettable.'),
    week,
    ai: true,
    image: null,
  };
  // Try generating an AI SVG illustration for the dish
  try {
    const svgRes = await ai.chat({
      system: 'You are a food illustrator working only in SVG. Reply with one complete SVG document and nothing else, starting <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">. Draw a top-down steaming bowl of noodles with chopsticks and toppings. Use 10 to 35 basic SVG shapes, fills, and strokes. No text, scripts, images, or links.',
      messages: [{ role: 'user', content: `Illustrate this noodle dish: ${dish.name} — ${dish.desc}` }],
      max_tokens: 900, timeout: 45000,
    });
    const parsed = parseSvgArt(svgRes?.text);
    if (parsed && typeof document !== 'undefined') dish.image = await rasterizeDishSvg(parsed);
  } catch { /* fall back to procedural bowl */ }
  if (!dish.image && typeof document !== 'undefined') dish.image = fallbackDishImage(dish, week);
  return dish;
}

function maybeUpgradeWithAi(week) {
  if (!G.started || !ai.available || aiPending === week) return;
  aiPending = week;
  const st = noodleState();
  const existing = [...BASE_DISHES.map(d => d.name), ...st.specials.map(d => d.name)];
  requestAiWeeklyDish(week, existing).then(dish => {
    if (!dish) return;
    const cur = noodleState();
    const idx = cur.specials.findIndex(s => s.week === week);
    if (idx >= 0) {
      dish.addedDay = cur.specials[idx].addedDay;
      cur.specials[idx] = dish;
      bus.emit('noodle:updated', dish);
    }
  }).catch(() => {}).finally(() => { if (aiPending === week) aiPending = null; });
}

export function checkWeekly(day = G.clock.day) {
  const st = noodleState();
  const rotated = rotateWeeklyMenu(st, day, fallbackDishForWeek);
  // Ensure any loaded specials have an image
  if (typeof document !== 'undefined') {
    for (const s of st.specials) if (!s.image) s.image = fallbackDishImage(s, s.week || 1);
  }
  const latest = st.specials[0];
  if (latest && !latest.ai && ai.available) maybeUpgradeWithAi(latest.week);
  if (rotated) {
    bus.emit('noodle:updated', latest);
    if (st.week > 1 && latest) {
      toast(`🍜 King of Snake weekly special: ${latest.name}!`);
      G.log?.({ icon: '🍜', cat: 'place', text: `New weekly special at King of Snake Noodle House: ${latest.name}` });
    }
  }
  return st;
}

export function allDishes() {
  const st = checkWeekly(G.clock.day);
  return { base: BASE_DISHES, specials: st.specials, week: st.week };
}

export function buyDish(dish) {
  if (!dish) return 'Pick a bowl first.';
  if (G.state.player.money < dish.price) return `That bowl is ${money(dish.price)}. Come back when you've got it.`;
  const item = {
    id: dish.id, name: dish.name, desc: dish.desc,
    shape: 'cup', fn: 'eat', value: dish.price, useMsg: dish.useMsg,
    ...(dish.image ? { image: dish.image } : {}),
  };
  if (!G.mods.items?.add?.(item, { silent: true })) return 'Your bag is full. Eat something first.';
  G.addMoney(-dish.price);
  G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
  G.log?.({ icon: '🍜', cat: 'shop', text: `Ordered ${dish.name} at King of Snake Noodle House`, money: -dish.price });
  return `One ${dish.name}, piping hot. Careful — the bowl stays scorching.`;
}

export function openMenuModal() {
  const { base, specials, week } = allDishes();
  const wrap = el('div', { style: 'display:flex;flex-direction:column;gap:10px' });
  wrap.append(el('p', { class: 'fine', style: 'margin:0' }, `Week ${week} menu · New Chef’s Special every 7 game days${ai.available ? ' (AI-crafted)' : ''}.`));

  wrap.append(el('h4', { style: 'margin:4px 0 0;color:#f2c24a' }, '🐍 Weekly Specials'));
  for (const s of specials) {
    const img = s.image ? el('img', {
      src: s.image, alt: s.name,
      style: 'width:92px;height:69px;object-fit:cover;border-radius:8px;border:1px solid rgba(242,194,74,.45);cursor:pointer;flex-shrink:0',
      onclick: () => lightbox(s.image, `${s.name} · Week ${s.week}${s.ai ? ' · AI Special' : ''}`),
    }) : null;
    wrap.append(el('div', { class: 'card', style: 'display:flex;gap:10px;align-items:center' },
      img,
      el('div', { style: 'flex:1;min-width:0' },
        el('div', { class: 'row sp' }, el('b', {}, s.name), el('span', { class: 'tag' }, money(s.price))),
        el('div', { class: 'fine', style: 'margin:3px 0' }, `Week ${s.week}${s.ai ? ' · ✨ AI' : ''} — ${s.desc}`),
        el('button', { class: 'btn small primary', onclick: () => toast(buyDish(s)) }, `🍜 Order (${money(s.price)})`)),
    ));
  }

  wrap.append(el('h4', { style: 'margin:6px 0 0;color:#9ff0b8' }, '🍜 House Classics'));
  for (const d of base) {
    wrap.append(el('div', { class: 'card', style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' },
      el('div', { style: 'flex:1' }, el('b', {}, d.name), el('div', { class: 'fine', style: 'margin:2px 0 0' }, d.desc)),
      el('button', { class: 'btn small', onclick: () => toast(buyDish(d)) }, money(d.price)),
    ));
  }
  openModal('King of Snake Noodle House', wrap, { buttons: [{ label: 'Close' }] });
}

export function init() {
  checkWeekly(G.clock.day);
  bus.on('newday', day => checkWeekly(day));
  bus.on('state:loaded', () => checkWeekly(G.clock.day));
  bus.on('game:start', () => checkWeekly(G.clock.day));
}
