// Bars (drinks + tipsy), card room (playable blackjack) and the Golden Sun Public Library (White Fang).
import * as THREE from 'three';
import { G, hashStr, money, el } from '../core.js';
import { toast, openModal } from '../ui.js';
import { scaffold, person, hotspot, patrons, box, sphere, cyl, glowSphere, mirror, bookCover } from './kit.js';
import { openBlackjack } from './cards.js';

const P2 = Math.PI / 2;
const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const pick = (a, h) => a[h % a.length];

const FALLBACK_DRINKS = [
  { id: 'fog_cutter', name: 'Fog Cutter', price: 9, desc: 'Rum, gin, orange, almond. Dangerous and fruity.', strength: 1 },
  { id: 'sf_lager', name: 'Local Lager', price: 6, desc: 'Crisp, cold, ordinary.', strength: 0.8 },
  { id: 'mocktail', name: 'Cucumber Mocktail', price: 5, desc: 'Zero proof.', strength: 0 },
];
export function drinkList() { return (G.data.items && G.data.items.drinks) || FALLBACK_DRINKS; }

/** Drinks menu modal; each purchase bumps stats.drinks and starts the tipsy effect. */
export function openDrinkMenu(title = 'Drinks', who = 'Bartender') {
  const body = el('div', {});
  const wallet = el('div', { class: 'fine' }, '');
  const redraw = () => { wallet.textContent = `Your cash: ${money(G.state.player.money)} · drinks tonight: ${G.state.stats.drinks || 0}`; };
  body.append(wallet);
  for (const d of drinkList()) {
    const btn = el('button', {
      class: 'btn small primary', onclick: () => {
        if (G.state.player.money < d.price) { toast('Not enough cash for that.'); return; }
        G.addMoney(-d.price); G.state.stats.drinks = (G.state.stats.drinks || 0) + 1;
        G.log({ icon: '🍸', cat: 'place', text: `Had a ${d.name} at ${G.placeName || 'the bar'}`, key: 'drink:' + G.placeName, gap: 2 });
        G.audio && G.audio.sfx && G.audio.sfx('pop');
        const strength = d.strength ?? 1;
        if (G.mods.interiors && G.mods.interiors.drink) G.mods.interiors.drink(strength);
        toast(`🍸 ${d.name} — cheers!${strength ? '' : ' (zero proof)'}`);
        redraw();
      },
    }, money(d.price));
    body.append(el('div', { class: 'card row sp' }, el('div', {}, el('b', {}, d.name), el('div', { class: 'fine' }, d.desc)), btn));
  }
  redraw();
  openModal(title, body, { buttons: [{ label: 'Close' }] });
}

// ---------------------------------------------------------------- bar
export function buildBar(b, api) {
  const h = hashStr(b.id || b.name), alt = b.key === 'bar_2' || (h % 2 === 1 && b.key !== 'bar_1');
  const S = scaffold(b, api, 14, 10, {
    floor: 'wood', floor1: 0x6a4228, floor2: 0x4a2a1a, wall: 0x6a3f2a, wall2: 0x4a2a1c, style: 'panel', wainscot: 0x3a1f14, trim: 0xd8a030, door: { x: -2.0 }, beamColor: 0x2a1610, ceilColor: 0x2e1c22,
  }, { bg: 0x100618, hemiSky: 0xffc890, hemiGround: 0x4a2050, hemiI: 0.85, dirColor: 0xffb070, dirI: 0.75, fogNear: 22, fogFar: 70 });
  const { room, rec } = S, hw = 7, hd = 5;
  room.addWindow('left', 1.5, { w: 1.2, curtain: 0x6a3aa0 }); room.addWindow('right', 2.5, { w: 1.2, curtain: 0x6a3aa0 });
  room.addNeon(b.signText ? b.signText.slice(0, 14) : 'BAR', 'back', 0.4, 2.65, 4.4, 0.75, alt ? '#cfa6ff' : '#ff8a2c', { px: 512, py: 112 });
  room.addNeon('OPEN', 'front', 4.8, 2.5, 1.5, 0.6, '#ffb347', { px: 256, py: 96, light: false });
  room.addNeon('COLD BEER', 'left', -2.0, 2.3, 2.4, 0.6, '#4fe0ff', { px: 320, py: 96, light: false });
  // counter and back bar
  for (const x of [-3.15, -1.05, 1.05, 3.15]) room.place('counter', x, -2.8, 0);
  room.place('counter', 4.95, -2.0, -P2, { collide: true });
  const cols = [0x4fb59a, 0xf08a2c, 0xa03a4a, 0x9bd04a, 0xd8a030, 0x6a3aa0];
  for (let r = 0; r < 3; r++) {
    room.group.add(box(0, 1.05 + r * 0.45, -hd + 0.25, 8.6, 0.05, 0.3, 0x5a3a28));
    const row = new THREE.Group(); for (let i = 0; i < 20; i++) { const hh = 0.2 + ((i * 7 + r) % 5) * 0.02, c = cols[(i + r * 2) % cols.length]; row.add(cyl(-4.1 + i * 0.43, 0.04 + hh / 2, 0, 0.045, hh, c, { rough: 0.2 })); row.add(cyl(-4.1 + i * 0.43, 0.04 + hh + 0.05, 0, 0.016, 0.1, c, { rough: 0.2 })); }
    row.position.set(0, 1.08 + r * 0.45, -hd + 0.25); room.group.add(row);
  }
  { const m = mirror(8.6, 1.5); m.position.set(0, 1.0, -hd + 0.05); room.group.add(m); }
  for (let i = 0; i < 7; i++) room.place('barstool', -4.2 + i * 1.4 + (i > 3 ? 0.3 : 0), -1.85, 0.3 * (i % 2), { collide: true, shrink: 0.7 });
  room.place('table', -4.8, 2.0, 0); room.place('chair', -5.7, 2.0, P2); room.place('chair', -3.9, 2.0, -P2);
  room.place('table', 4.6, 2.6, 0); room.place('chair', 3.7, 2.6, P2); room.place('chair', 5.5, 2.6, -P2);
  room.place('table', 0.6, 3.2, 0); room.place('chair', -0.3, 3.2, P2); room.place('chair', 1.5, 3.2, -P2);
  if (!alt) { room.place('piano', -6.1, 0.6, P2); room.place('barstool', -5.1, 0.7, 0, { shrink: 0.5 }); } else {
    const pool = new THREE.Group(); pool.add(box(0, 0.8, 0, 2.2, 0.15, 1.2, 0x1f6a4a)); pool.add(box(0, 0.88, 0, 2.5, 0.12, 1.5, 0x4a2a1c).clone()); pool.add(box(0, 0.86, 0, 2.0, 0.04, 1.0, 0x2f8a5a));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pool.add(cyl(sx * 1.0, 0.4, sz * 0.5, 0.07, 0.8, 0x3a1f14)); pool.add(sphere(0.3, 0.92, 0.1, 0.04, 0.04, 0.04, 0xfff6e0)); pool.add(sphere(-0.2, 0.92, -0.1, 0.04, 0.04, 0.04, 0xf08a2c));
    pool.position.set(-4.8, 0, -0.3 + 0.0); pool.rotation.y = P2; room.group.add(pool); room.collider(-4.8, -0.3, 1.4, 2.6, 0);
  }
  room.place('plant', hw - 0.7, hd - 0.8, 0); room.place('lamp', hw - 0.7, 0.2, 0); room.place('lamp', -hw + 0.7, -hd + 0.8, 0);
  room.wallPlace('poster', 'right', -2.5, 1.5); room.wallPlace('poster', 'left', -3.4, 1.5);
  room.addPendant(-2.5, -1.0, { color: 0xffa860, intensity: 16, distance: 10, shade: 0x6a3aa0 }); room.addPendant(1.0, -1.0, { color: 0xffa860, intensity: 16, distance: 10, shade: 0x6a3aa0 });
  room.addPendant(3.4, 1.0, { color: 0xff9a6a, intensity: 10, distance: 8, shade: 0x6a3aa0 });
  room.addStringLights(-hw + 0.5, hd - 0.3, hw - 0.5, hd - 0.3, 2.8, { count: 22, sag: 0.4 });
  const bartender = b.key === 'bar_1' ? 'Big Lou' : b.key === 'bar_2' ? 'Mags' : pick(['Tomas', 'Birdie', 'Nico'], h);
  const order = () => openDrinkMenu(`${b.name} — Drinks`, bartender);
  person(S, {
    name: bartender, title: 'Bartender', x: 0.6, z: -3.85, rot: 0, look: { female: bartender === 'Mags' || bartender === 'Birdie', outfit: 'casual', top: 0xf4f0ea, bottom: 0x24202c, hairStyle: bartender === 'Big Lou' ? 'bald' : 'bun', build: bartender === 'Big Lou' ? 1.2 : 1, height: bartender === 'Big Lou' ? 1.06 : 1, accessories: ['glasses'], seed: 4 + h % 50 }, portrait: '🍸',
    greet: () => G.state.stats.drinks > 3 ? `Back again? Pace yourself, friend. ${money(5)} for water.` : `Evening. What's your poison — or your antidote?`, persona: `A seasoned San Francisco bartender named ${bartender} who has heard every story at ${b.name}.`,
    lines: ['The Fog Cutter is a Trader Vic classic. Respect the Fog Cutter.', 'Heard a rumor a sea lion tips well. Hasn\'t paid yet.', 'Last call is whenever I get tired of you.', 'Stories are free; the drinks are not.'],
    topics: { 'drink|order|menu': 'Take a look at the menu — everything is made with civic pride.' },
    menu: () => [{ label: '🍸 Order a drink', fn: order }], act: order, actLabel: 'Order a drink',
  });
  hotspot(S, 'bar_counter', 0.6, -1.15, 3.2, b.name || 'Bar', 'Order a drink', order);
  patrons(S, [
    { x: -2.2, z: -1.85, y: 0.62, rot: 0, pose: 'sit', name: 'Regular', lines: ['Don\'t mind me, I live on this stool.'], title: 'Regular' },
    { x: -5.7, z: 2.0, y: 0.34, rot: P2, pose: 'sit', name: 'Date Night', lines: ['We came here on our first date. Still not sure it went well.'], title: 'Patron' },
    { x: 5.5, z: 2.6, y: 0.34, rot: -P2, pose: 'sit', name: 'Traveler', lines: ['In Portland, this would be a coffee shop.'], title: 'Patron' },
    { x: 1.5, z: 3.2, y: 0.34, rot: -P2, pose: 'sit', name: 'Poet', lines: ['I\'m writing an ode to bartenders. It rhymes with nothing.'], title: 'Patron' },
  ]);
  rec.name = b.name || 'Bar';
  return rec;
}

// ---------------------------------------------------------------- card room
export function buildCardroom(b, api) {
  const h = hashStr(b.id || b.name);
  const S = scaffold(b, api, 13, 10, {
    floor: 'carpet', floor1: 0x1f5a44, floor2: 0x143a2c, wall: 0x2a3a30, wall2: 0x1c2a22, style: 'damask', wainscot: 0x3a1f14, trim: 0xd8a030, door: { x: 0 }, beamColor: 0x1a1a14, ceilColor: 0x1c2820,
  }, { bg: 0x0c0a18, hemiSky: 0xb8f0c8, hemiGround: 0x2a2a4a, hemiI: 0.8, dirColor: 0xffe0a0, dirI: 0.7, fogNear: 22, fogFar: 70 });
  const { room, rec } = S, hw = 6.5, hd = 5;
  room.addNeon('LUCKY 7', 'back', 0, 2.55, 3.2, 0.9, '#ffb347', { px: 384, py: 128 });
  room.addNeon('CARDS', 'left', 0, 2.3, 2.2, 0.7, '#9bd04a', { px: 320, py: 96, light: false });
  room.addWindow('right', -1.0, { w: 1.0, curtain: 0x1f6a4a });
  const tables = [[-3.8, -1.2], [0, 0.4], [3.8, -1.2], [-3.4, 2.8]];
  tables.forEach(([tx, tz], i) => {
    room.place('card_table', tx, tz, 0);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.3 + i, cx = tx + Math.sin(a) * 1.05, cz = tz + Math.cos(a) * 1.05;
      if (i === 1 && k === 0) continue;
      room.place('chair', cx, cz, faceTo(cx, cz, tx, tz), { collide: false });
    }
    room.addPendant(tx, tz, { color: 0xffe0a0, intensity: 10, distance: 7, shade: 0x1f6a4a, r: 0.34, y: 2.2, light: i < 3 });
  });
  room.place('counter', -5.2, -hd + 0.8, 0, { collide: true }); room.place('counter', 5.2, -hd + 0.8, 0);
  room.place('lamp', -hw + 0.7, 3.8, 0); room.place('lamp', hw - 0.7, 3.8, 0); room.place('plant', hw - 0.7, -hd + 1.0, 0);
  room.place('plant', -hw + 0.6, hd - 0.7, 0); room.place('rug', 0, 0.4, 0, { scale: 3.5 });
  room.wallPlace('poster', 'right', 2.5, 1.5); room.wallPlace('poster', 'left', 3.2, 1.5);
  room.addStringLights(-hw + 0.5, hd - 0.3, hw - 0.5, hd - 0.3, 2.7, { count: 20, sag: 0.4 });
  const play = (name) => () => openBlackjack({ dealer: name });
  const dealerName = 'Rosa';
  person(S, {
    name: dealerName, title: 'Dealer', x: 0, z: -1.0, rot: 0, look: { female: true, outfit: 'suit', top: 0x1c1822, bottom: 0x1c1822, hairStyle: 'bun', hair: 0x1b1411, seed: 88 }, portrait: '🃏',
    greet: () => 'Welcome to the Lucky Seven. Blackjack\'s open — five bucks minimum, dealer stands on seventeen.', persona: 'A sharp, friendly card dealer who talks fast and keeps the table moving.',
    lines: ['Luck is a rumor. Math is a promise.', 'Never split tens. Not even if the hills tell you to.', 'The house always wins — except for the hours when it doesn\'t.'],
    menu: () => [{ label: '🃏 Play blackjack', fn: play(dealerName) }, { label: '🍸 Drinks', fn: () => openDrinkMenu('Card Room Drinks') }], act: play(dealerName), actLabel: 'Play blackjack',
  });
  hotspot(S, 'cardroom_table', 0, 1.4, 2.0, 'Blackjack table', 'Play blackjack', play(dealerName));
  hotspot(S, 'cardroom_bar', -5.2, -hd + 1.8, 2.4, 'Drinks counter', 'Order a drink', () => openDrinkMenu('Card Room Drinks'));
  person(S, { name: 'Vince', title: 'Barkeep', x: -5.2, z: -hd + 0.3, rot: 0, look: { female: false, outfit: 'casual', top: 0x1f6a4a, hairStyle: 'short', seed: 14 }, portrait: '🍸', lines: ['Cards, cocktails, and questionable decisions. Pick two.'], menu: () => [{ label: '🍸 Order a drink', fn: () => openDrinkMenu('Card Room Drinks') }], act: () => openDrinkMenu('Card Room Drinks'), actLabel: 'Order a drink' });
  patrons(S, [
    { x: -3.8 + Math.sin(0.3) * 1.05, z: -1.2 + Math.cos(0.3) * 1.05, y: 0.34, pose: 'sit', rot: Math.PI + 0.3, name: 'High Roller', lines: ['I\'m up eleven dollars. Don\'t jinx it.'], title: 'Player' },
    { x: 3.8 + Math.sin(1.57 + 0.3 + 2) * 1.05, z: -1.2 + Math.cos(1.57 + 0.3 + 2) * 1.05, y: 0.34, pose: 'sit', rot: 0, name: 'Gambler', lines: ['Fortune favors the stubborn.'], title: 'Player' },
  ]);
  rec.name = b.name || 'Card Room';
  return rec;
}

// ---------------------------------------------------------------- library
const STACKS = [
  { t: 'The Fog Index', a: 'M. Alvarado', d: 'A weather-obsessed detective follows a missing foghorn through the Sunset.' },
  { t: 'Painted Ladies', a: 'R. Okonkwo', d: 'A cozy mystery set inside a candy-colored row of Victorians.' },
  { t: 'Seventeen Hills', a: 'J. Lindqvist', d: 'A walker\'s memoir of climbing every hill in the city, one blister at a time.' },
  { t: 'The Last Cable Car', a: 'E. Whitmore', d: 'A novel about a retired grip-man and the bell that wouldn\'t stop ringing.' },
  { t: 'Parakeet Days', a: 'S. Nakamura', d: 'Essays on a flock of wild parrots and the people who feed them.' },
  { t: 'Mixing Water & Light', a: 'T. Bellamy', d: 'A beginner\'s guide to watercolors, specifically trees that look like lime sorbet.' },
  { t: 'House Music for Beginners', a: 'D. Halogen', d: 'Four on the floor, key changes, and why the bass is always right.' },
];
const WHITE_FANG_URL = 'https://standardebooks.org/ebooks/jack-london/white-fang';
export function readWhiteFang() {
  const f = G.state.flags;
  const body = el('div', {},
    bookCover(WHITE_FANG_URL, 'White Fang', 'Jack London · 1906', { bg: '#2f4a5a' }),
    el('div', { class: 'fine' }, 'Jack London · 1906 · Public domain'),
    el('p', {}, el('i', {}, '"Dark spruce forest frowned on either side the frozen waterway."')),
    el('p', {}, 'Summary: Born wild in the Yukon, a wolf-dog called White Fang survives a brutal life of fights and hunger before a kind man, Weedon Scott, wins his trust. Moved from the Klondike to a sunny home in California, White Fang learns that love can tame even the toughest heart.'),
    el('p', { class: 'fine' }, 'The librarian has pinned a note to the page: "Dogs at the Hayes Green shelter can read between the lines."'),
    el('p', { class: 'fine' }, el('a', { href: WHITE_FANG_URL, target: '_blank', rel: 'noopener' }, '📖 Read the whole book free at Standard Ebooks')));
  if (!f.items_readWhiteFang) { f.items_readWhiteFang = true; G.state.stats.points = (G.state.stats.points || 0) + 5; toast('📚 You read White Fang. +5 points'); G.log({ icon: '📚', cat: 'place', text: 'Read "White Fang" at the Golden Sun Public Library', pts: 5 }); }
  openModal('White Fang', body, { buttons: [{ label: 'Put it back' }] });
}
function browseStacks() {
  const body = el('div', {});
  for (const s of STACKS) body.append(el('div', { class: 'card' }, el('b', {}, s.t), el('span', { class: 'fine' }, ' — ' + s.a), el('div', { class: 'fine' }, s.d)));
  body.append(el('div', { class: 'fine' }, 'Looking for something else? Try the lectern in the middle of the room.'));
  openModal('The Stacks', body, { buttons: [{ label: 'Close' }] });
}

export function buildLibrary(b, api) {
  const S = scaffold(b, api, 16, 12, {
    floor: 'wood', floor1: 0x7a5236, floor2: 0x5a3a28, wall: 0x2f4a3a, wall2: 0x24382c, style: 'damask', wainscot: 0x4a2f20, trim: 0xe8d8b0, door: { x: 0 }, h: 4.2, beamColor: 0x3a2418, ceilColor: 0x3a3028, wainscotH: 1.2,
  }, { bg: 0x120a1c, hemiSky: 0xfff0c8, hemiGround: 0x4a3a2a, hemiI: 1.0, dirColor: 0xffe0b0, dirI: 0.8 });
  const { room, rec } = S, hw = 8, hd = 6;
  for (const x of [-4.5, 0, 4.5]) room.addWindow('back', x, { w: 1.3, h: 2.1, y: 1.4, curtain: 0x2f7a5a });
  for (let i = 0; i < 13; i++) { const x = -6.9 + i * 1.15; if (Math.abs(x) < 0.7 || Math.abs(x - 4.5) < 0.7 || Math.abs(x + 4.5) < 0.7) { /* leave windows clear */ room.place('bookshelf', x, -hd + 0.3, 0, { scale: 1 }); } else room.place('bookshelf', x, -hd + 0.3, 0); }
  for (let i = 0; i < 7; i++) { room.place('bookshelf', -hw + 0.3, -3.8 + i * 1.15, P2); room.place('bookshelf', hw - 0.3, -3.8 + i * 1.15, -P2); }
  // two free-standing double stacks
  for (const x of [-3.2, 3.2]) for (let i = 0; i < 3; i++) { room.place('bookshelf', x - 0.2, -2.0 + i * 1.1, P2, { shrink: 1 }); room.place('bookshelf', x + 0.2, -2.0 + i * 1.1, -P2, { shrink: 1 }); }
  room.place('rug', 0, 1.0, 0, { scale: 2.6 });
  for (const [tx, tz] of [[-2.0, 3.2], [2.0, 3.2]]) { room.place('table', tx, tz, 0); room.place('chair', tx - 0.9, tz, P2); room.place('chair', tx + 0.9, tz, -P2); const gl = glowSphere(tx, 1.0, tz, 0.09, 0xffe0a0); room.group.add(gl); }
  room.place('plant', -hw + 0.8, hd - 0.8, 0); room.place('plant', hw - 0.8, hd - 0.8, 0); room.place('lamp', -hw + 0.8, 3.0, 0); room.place('lamp', hw - 0.8, 3.0, 0);
  // librarian desk
  room.place('counter', -5.4, 4.3, 0); room.place('counter', -3.3, 4.3, 0);
  // lectern with White Fang
  const lec = new THREE.Group();
  lec.add(box(0, 0.55, 0, 0.5, 1.1, 0.4, 0x4a2a1c)); const top = box(0, 1.13, 0, 0.7, 0.05, 0.5, 0x6a3a28); top.rotation.x = -0.35; lec.add(top);
  lec.add(box(0, 1.17, 0.0, 0.5, 0.03, 0.34, 0xf6efdd).rotateX(-0.35)); lec.add(glowSphere(0, 1.5, 0, 0.07, 0xffd08a));
  lec.position.set(0, 0, -0.9); room.group.add(lec); room.collider(0, -0.9, 0.7, 0.55, 0);
  room.lights.push({ x: 0, z: -0.9, y: 1.6, color: 0xffd08a, intensity: 10, distance: 6 });
  for (const x of [-4, 0, 4]) room.addPendant(x, 1.8, { color: 0xffe0a0, intensity: 16, distance: 11, shade: 0x1f6a4a, r: 0.34, y: 3.1 });
  room.addSign('GOLDEN SUN\nPUBLIC LIBRARY', 'front', -3.4, 3.0, 3.2, 1.0, { bg: '#2e1a4a', fg: '#ffd9a0', border: '#d8a030', px: 384, py: 140, fs: 38 });
  person(S, {
    name: 'Ines', title: 'Librarian', x: -4.4, z: 5.0, rot: 0, look: { female: true, outfit: 'suit', top: 0x6a3aa0, bottom: 0x2e1a4a, hairStyle: 'bun', hair: 0xbdbdc4, accessories: ['glasses'], seed: 5 }, portrait: '📚',
    greet: () => 'Shh — oh, it\'s you. Welcome to the Golden Sun. Quiet voices, warm lamps, and one very popular book on the lectern.',
    persona: 'Ines, a kind, dry-witted librarian who knows where every book is. She recommends White Fang by Jack London often.',
    lines: ['If you want a story about survival, start with White Fang. The first line alone is worth the visit.', 'Late fees are mostly symbolic. Mostly.', 'Someone returned a book with sand in it. I\'m choosing to find that charming.'],
    topics: { 'white fang|london|dog|wolf': 'White Fang, by Jack London. It\'s on the lectern in the middle of the room — go on, read it.' },
    menu: () => [{ label: '📖 Read White Fang', fn: readWhiteFang }, { label: '📚 Browse the stacks', fn: browseStacks }],
  });
  hotspot(S, 'lib_lectern', 0, 0.3, 2.2, 'White Fang · Jack London', 'Read', readWhiteFang);
  hotspot(S, 'lib_stacks', -6.2, -1.0, 2.8, 'The Stacks', 'Browse', browseStacks);
  hotspot(S, 'lib_stacks2', 6.2, -1.0, 2.8, 'The Stacks', 'Browse', browseStacks);
  patrons(S, [{ x: -2.9, z: 3.2, y: 0.34, rot: -P2, pose: 'sit', name: 'Reader', lines: ['Please. Chapter eleven. Quiet.'], title: 'Reader' }]);
  rec.name = b.name || 'Golden Sun Public Library';
  return rec;
}

