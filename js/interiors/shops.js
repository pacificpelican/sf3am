// Shop family (grocery, bookstore, toy, camping, curio, boutique, record, hardware, cafe, bakery), pawn shops and Fillmore Circuits.
import * as THREE from 'three';
import { G, bus, hashStr, money } from '../core.js';
import { toast, say } from '../ui.js';
import { scaffold, person, hotspot, patrons, LOOKS, box, sphere, cyl, cone, glowSphere, glowBox, produceCrate, balloon, clothesRack, mirror, recordBin, pegboard, plaque, crate, bottleRow } from './kit.js';
import { textSign } from './room.js';

const P2 = Math.PI / 2;
const pick = (arr, h) => arr[h % arr.length];
const items = () => G.mods.items;

const NAMES = {
  grocery: ['Wanda', 'Teodoro', 'Mrs. Pham'], bookstore: ['Ezra', 'Delphine', 'Mr. Abernathy'], toy: ['Pip', 'Marisol', 'Uncle Gus'], camping: ['Ridge', 'Juniper', 'Bo'],
  curio: ['Madame Orla', 'Fennimore', 'Ichabod'], boutique: ['Celeste', 'Raf', 'Mina'], record: ['Spin', 'Roxanne', 'Dub'], hardware: ['Hank', 'Lupe', 'Old Ned'],
  cafe: ['Juno', 'Kai', 'Bea'], bakery: ['Ines', 'Marco', 'Petra'],
};
const GREET = {
  grocery: ['Fresh in this morning. The lemons are showing off.', 'Looking for something specific, or just wandering the produce?'],
  bookstore: ['Take your time. Every book here has been read by at least one cat.', 'Browse away. The staff pick is the one with the coffee stain.'],
  toy: ['Careful with the bubble stuff, it gets everywhere!', 'Everything here has been tested by at least one toddler.'],
  camping: ['Planning a night under the stars? Or under a streetlight?', 'Good tent, good boots, bad idea to pitch it on Market Street.'],
  curio: ['Ah. Something called to you. They always do.', 'Everything here has a story. Some of them are even true.'],
  boutique: ['Oh, that color would be devastating on you.', 'Everything is one of a kind. Mostly because I lost the paperwork.'],
  record: ['Spinning something warm today. Dig around, I won\'t judge.', 'Anything with a 4/4 kick is in the red bin.'],
  hardware: ['If it\'s broke, we\'ve got a thing for that. If it\'s not broke, we\'ve got a thing for that too.', 'Nails, knobs, and unsolicited advice. All free except the nails.'],
  cafe: ['What can I get started for you?', 'Fresh pot. It\'s fog-strength today.'],
  bakery: ['Sourdough is still warm. Don\'t tell anyone I said so.', 'The croissants vanish by noon, you know.'],
};
const LINES = {
  grocery: ['The tomatoes are shy, the plums are brave.', 'Don\'t squeeze the avocados. Please.'], bookstore: ['Fog and fiction go together like coffee and regret.', 'Someone returned a book 40 years late. We framed the receipt.'],
  toy: ['Best-seller this week: anything that squeaks.', 'The sea lion plush has a waiting list.'], camping: ['The trick to urban camping is confidence. And a flashlight.', 'Karens don\'t bother you if you look like you pay taxes.'],
  curio: ['The globe? Haunted. Mildly. It mostly just hums.', 'I once sold a doorknob to a ghost. He paid in cash.'], boutique: ['Scarves are a personality, you know.', 'Take the purple. You know you want the purple.'],
  record: ['House on the left, ghosts on the right.', 'Every crackle is a tiny memory.'], hardware: ['Measure twice, cut once, apologize to the neighbors.', 'Victorian doorknobs go fast.'],
  cafe: ['Oat milk is the real currency here.', 'Ask me about the secret menu. There isn\'t one, but ask.'], bakery: ['Flour on the face is a professional hazard.', 'Come back at dawn for the good stuff.'],
};

const CFG = {
  grocery: { w: 12, d: 9, floor: 'checker', f1: 0xeae6d0, f2: 0xa8c488, wall: 0xf3ead0, wall2: 0xc8d8a0, style: 'stripes', wain: 0x4f7a3a, trim: 0xfaf4ea, hemi: 0xfff2d0, light: 0xfff0c8, neon: ['FRESH', '#9bd04a'], title: 'Grocer' },
  bookstore: { w: 12, d: 9, floor: 'carpet', f1: 0x6a3a4a, f2: 0x4a2a3a, wall: 0x7a5a3c, wall2: 0x5a3a28, style: 'panel', wain: 0x3a2418, trim: 0xe9d9b8, hemi: 0xffe0b0, light: 0xffc27a, neon: ['BOOKS', '#ffb347'], title: 'Bookseller' },
  toy: { w: 12, d: 9, floor: 'checker', f1: 0xfaf0d8, f2: 0xf08a2c, wall: 0xb9e07a, wall2: 0x8ac04a, style: 'stripes', wain: 0x6a3aa0, trim: 0xfff6e0, hemi: 0xfff8e0, light: 0xffe8b0, neon: ['TOYS', '#ff9ac8'], title: 'Toy Merchant' },
  camping: { w: 12, d: 9, floor: 'wood', f1: 0x8a5a38, f2: 0x6a4228, wall: 0x6a5a3a, wall2: 0x4a3a28, style: 'panel', wain: 0x3a2a1a, trim: 0xe8d8b8, hemi: 0xffe0b0, light: 0xffb868, neon: ['OUTDOOR', '#9bd04a'], title: 'Outfitter' },
  curio: { w: 11, d: 9, floor: 'carpet', f1: 0x4a2a6a, f2: 0x2e1a4a, wall: 0x5a3a7a, wall2: 0x3a2258, style: 'damask', wain: 0x2e1a4a, trim: 0xd8a030, hemi: 0xd8b8ff, light: 0xc78aff, neon: ['CURIOS', '#cfa6ff'], title: 'Curio Dealer' },
  boutique: { w: 11, d: 9, floor: 'wood', f1: 0xd8b898, f2: 0xc8a888, wall: 0xf0d8e8, wall2: 0xd8b8d0, style: 'stripes', wain: 0xb9a3d8, trim: 0xffffff, hemi: 0xfff0f8, light: 0xffe0f0, neon: ['STYLE', '#ff9ac8'], title: 'Boutique Owner' },
  record: { w: 12, d: 9, floor: 'concrete', f1: 0x3a3048, wall: 0x2e1a4a, wall2: 0x1e1030, style: 'plain', wain: 0x4a2870, trim: 0xf08a2c, hemi: 0xc8a8ff, light: 0xff8a2c, neon: ['VINYL', '#ff8a2c'], title: 'Record Dealer' },
  hardware: { w: 12, d: 9, floor: 'concrete', f1: 0x7a7a82, wall: 0xb8a88a, wall2: 0x8a7a5a, style: 'panel', wain: 0x4a5a6a, trim: 0xe8e0d0, hemi: 0xfff0d8, light: 0xffd8a0, neon: ['HARDWARE', '#f08a2c'], title: 'Hardware Hand' },
  cafe: { w: 11, d: 9, floor: 'wood', f1: 0xa8784c, f2: 0x7a4a2c, wall: 0xe8d4b0, wall2: 0xc8a878, style: 'plain', wain: 0x5a8a6a, trim: 0xfaf4ea, hemi: 0xfff0d0, light: 0xffc88a, neon: ['COFFEE', '#ffb347'], title: 'Barista' },
  bakery: { w: 11, d: 8, floor: 'checker', f1: 0xf3e6c8, f2: 0xd8b888, wall: 0xf6e8cc, wall2: 0xdcc090, style: 'plain', wain: 0xb4623a, trim: 0xfff6e0, hemi: 0xfff0d0, light: 0xffc27a, neon: ['BAKERY', '#ffb347'], title: 'Baker' },
};
const SHELF_STYLE = { grocery: { wood: 0xb08a5a, lip: 0x7cc03e }, bookstore: { wood: 0x6a3f2a, lip: 0xd8a030 }, toy: { wood: 0xf6efdd, lip: 0xff6a9a }, camping: { wood: 0x8a6a42, lip: 0x9bd04a }, curio: { wood: 0x3a2258, lip: 0xd8a030 }, boutique: { wood: 0xf6efdd, lip: 0xb9a3d8 }, record: { wood: 0x2a2a3a, lip: 0xf08a2c }, hardware: { wood: 0x6a6a72, lip: 0xf08a2c }, cafe: { wood: 0x8a5a38, lip: 0x7cc03e }, bakery: { wood: 0xd8b888, lip: 0xb4623a } };

export function buildShop(b, api) {
  const t = b.interior;
  const kind = (t === 'cafe' || t === 'bakery' || t === 'bookstore') ? t : (b.shopKind || 'curio');
  const cfg = CFG[kind] || CFG.curio;
  const h = hashStr(b.id || b.name || kind);
  const S = scaffold(b, api, cfg.w, cfg.d, {
    floor: cfg.floor, floor1: cfg.f1, floor2: cfg.f2 ?? cfg.f1, wall: cfg.wall, wall2: cfg.wall2, style: cfg.style, wainscot: cfg.wain, trim: cfg.trim, door: { x: h % 2 ? 1.2 : -1.2 },
  }, { bg: 0x170c26, hemiSky: cfg.hemi, hemiGround: 0x4a2a5a, hemiI: 1.0, dirColor: cfg.light, dirI: 0.85 });
  const { room, rec } = S, w = cfg.w, d = cfg.d, hw = w / 2, hd = d / 2;
  const stock = (items() && items().stockFor && items().stockFor(kind, b)) || [];
  room.addWindow('back', -hw * 0.5, { w: 1.4, curtain: 0xf08a2c }); room.addWindow('back', hw * 0.1 + 1.5, { w: 1.2, curtain: 0xf08a2c });
  room.addWindow('left', 1.5, { w: 1.3, curtains: kind !== 'record' });
  room.addNeon(cfg.neon[0], 'back', -hw * 0.5 + 0.2, 2.55, 2.6, 0.7, cfg.neon[1], { px: 384, py: 112 });
  room.addStringLights(-hw + 0.6, -hd + 0.4, hw - 0.6, -hd + 0.4, 2.7, { count: 16, sag: 0.35 });
  const ss = SHELF_STYLE[kind] || {};
  // counter + keeper (right-back corner)
  const cx = hw - 3.0;
  room.place('counter', cx - 1.0, -hd + 1.5, 0); room.place('counter', cx + 1.0, -hd + 1.5, 0);
  room.place('lamp', hw - 0.7, -hd + 0.7, 0);
  // kind-specific decor
  DECOR[kind] && DECOR[kind](S, { w, d, hw, hd, h, stock, ss, cx });
  // generic shelves for stock (back-left + left wall)
  const per = Math.ceil(Math.max(stock.length, 1) / 3);
  if (!['bookstore', 'record', 'boutique', 'cafe'].includes(kind)) {
    room.shelfUnit(-hw + 1.2, -hd + 0.28, 0, 1.6, 1.9, 4, stock.slice(0, per + 2), ss);
    room.shelfUnit(-hw + 3.0, -hd + 0.28, 0, 1.6, 1.9, 4, stock.slice(per + 2, per * 2 + 3), ss);
    room.shelfUnit(-hw + 0.28, 0.2, P2, 1.6, 1.9, 4, stock.slice(per * 2 + 3), ss);
  } else if (kind === 'bookstore' || kind === 'boutique' || kind === 'record') {
    room.products(stock.slice(0, 6), cx, 0.98, -hd + 1.5, 0, 1.6);
  }
  room.addPendant(-1.5, 0.2, { color: cfg.light, intensity: 18, distance: 11 });
  room.addPendant(2.5, 1.0, { color: cfg.light, intensity: 12 });
  const nm = pick(NAMES[kind] || ['Sam'], h);
  const browse = () => { if (items() && items().openShop) items().openShop(kind, b); else toast('The shelves are empty right now.'); };
  person(S, {
    name: nm, title: cfg.title, x: cx, z: -hd + 0.7, rot: 0, look: { seed: h % 997, outfit: kind === 'bakery' ? 'chef' : (kind === 'cafe' ? 'casual' : pick(['casual', 'hipster', 'coat', 'dress'], h)), female: h % 3 !== 0, hat: null },
    portrait: kind === 'bakery' ? '🥖' : kind === 'cafe' ? '☕' : '🛍️', persona: `A ${cfg.title.toLowerCase()} who runs ${b.name}, a ${kind} shop in San Francisco. Friendly, a bit quirky.`,
    greet: () => pick(GREET[kind] || ['Welcome in!'], (h + G.clock.day) % 7), lines: LINES[kind],
    menu: () => [{ label: '🛒 Browse wares', fn: browse }, ...(G.mods.kites?.clerkMenu?.(b) || [])], act: browse, actLabel: 'Browse wares',
  });
  G.mods.kites?.decorShop?.(S, b, { hw, hd, h: room.h || 3 });
  hotspot(S, 'shop_counter', cx, -hd + 2.4, 2.6, b.name || 'Shop', 'Browse wares', browse);
  if (kind !== 'cafe' && kind !== 'bakery') patrons(S, [{ x: -0.2 + (h % 3), z: 2.9, rot: 2.4, lines: ['Just looking. Don\'t tell the owner I\'ve been here an hour.'], name: 'Customer', ...raceTip(b) }]);
  rec.name = b.name || 'Shop';
  return rec;
}

/** A race in data/races.json with `tip.shop` naming this shop: its regular unlocks the race and points the player at the host outside. */
function raceTip(b) {
  const def = (G.data.races?.races || []).find(d => d.tip && d.tip.shop === b.name && (!d.tip.near || Math.hypot(b.x - d.tip.near[0], b.z - d.tip.near[1]) < 60));
  if (!def) return {};
  const tip = def.tip;
  const tell = () => {
    const first = !G.state.flags[def.unlock];
    if (def.unlock) G.state.flags[def.unlock] = true;
    const host = G.mods.races?.list?.().find(r => r.id === def.id);
    if (first && host && G.mods.apps?.setWaypoint) G.mods.apps.setWaypoint(host.x, host.z, `${def.npcName} · ${def.name}`, { source: 'race-tip:' + def.id });
    if (first) bus.emit('log', { icon: '🏁', cat: 'race', text: `Tip: ${def.name} — find ${def.npcName} outside ${b.name}` });
    return tip.line;
  };
  return {
    greet: () => (G.state.flags[def.unlock] ? `Did you find ${def.npcName} out front yet? ${def.name}. Go on.` : 'Just looking. Don\'t tell the owner I\'ve been here an hour.'),
    menu: () => [{ label: `🏁 ${tip.ask || 'Heard about any races?'}`, keep: true, fn: ctl => ctl.set(tell(), [{ label: 'Thanks for the tip!' }]) }],
  };
}

const DECOR = {
  grocery(S, c) {
    const { room } = S, cols = [0xe0442a, 0xf08a2c, 0x9bd04a, 0xffd84a, 0x8a3a6a, 0xe8602a];
    for (let i = 0; i < 6; i++) { const p = produceCrate(cols[i], i % 3 === 2 ? 'cyl' : 'sphere'); p.position.set(-1.5 + (i % 3) * 0.8, 0, 0.6 + Math.floor(i / 3) * 0.7); room.group.add(p); }
    room.collider(-0.7, 0.95, 2.6, 1.5, 0);
    room.place('fridge', c.hw - 0.5, 1.4, -P2); room.place('fridge', c.hw - 0.5, 2.6, -P2);
    room.place('plant', -c.hw + 0.8, c.hd - 0.8, 0);
  },
  bookstore(S, c) {
    const { room } = S;
    for (let i = 0; i < 5; i++) room.place('bookshelf', -c.hw + 1.0 + i * 1.15, -c.hd + 0.3, 0);
    for (let i = 0; i < 3; i++) room.place('bookshelf', -c.hw + 0.3, -0.5 + i * 1.15, P2);
    room.place('bookshelf', -1.0, 0.8, 0); room.place('bookshelf', 0.15, 0.8, 0);
    room.place('rug', 2.2, 1.8, 0, { scale: 1.5 }); room.place('chair', 1.4, 1.9, P2); room.place('table', 2.8, 1.8, 0); room.place('lamp', 3.8, 1.0, 0); room.place('plant', c.hw - 0.7, c.hd - 0.8, 0);
    room.lights.push({ x: 2.8, z: 1.8, y: 1.5, color: 0xffb347, intensity: 10, distance: 7 });
  },
  toy(S, c) {
    const { room } = S, cols = [0xff6a9a, 0x6a3aa0, 0xffd84a, 0x4fc3ff, 0x9bd04a, 0xf08a2c];
    for (let i = 0; i < 6; i++) { const bl = balloon(cols[i]); bl.position.set(-3.6 + i * 1.5, 0, 1.2 + (i % 2) * 1.4); room.group.add(bl); }
    room.place('rug', -1.0, 1.6, 0, { scale: 2.2 });
    for (let i = 0; i < 5; i++) { const bx = box(-2 + i * 0.5, 0.15 + (i % 2) * 0.15, 1.5 + ((i * 7) % 3) * 0.25, 0.28, 0.28, 0.28, cols[i], { rough: 0.5 }); bx.rotation.y = i; room.group.add(bx); }
    room.place('plant', c.hw - 0.7, c.hd - 0.8, 0);
    room.wallPlace('poster', 'right', 1.5, 1.4);
  },
  camping(S, c) {
    const { room } = S, models = G.models;
    for (const [x, z, col, rot] of [[-3.4, 0.0, 0xf08a2c, 0.3], [0.2, -0.5, 0x6a3aa0, -0.4]]) { const t = models.makeTent(col); t.position.set(x, 0, z); t.rotation.y = rot; room.group.add(t); room.collider(x, z, 2.2, 2.4, rot); }
    for (let i = 0; i < 4; i++) { const l = new THREE.Group(); l.add(cyl(0, 0.1, 0, 0.1, 0.2, 0x3a2a4a)); l.add(glowSphere(0, 0.26, 0, 0.1, 0xffb347)); l.position.set(c.hw - 1.0 - i * 0.55, 1.0, c.hd - 0.5); room.group.add(l); }
    { const cc = crate(0x6a5a3a); cc.position.set(c.hw - 1.0, 0, 2.2); room.group.add(cc); room.collider(c.hw - 1.0, 2.2, 0.7, 0.5, 0); }
    room.place('plant', -c.hw + 0.8, c.hd - 0.8, 0);
    room.lights.push({ x: 0, z: 2, y: 1.4, color: 0xffb868, intensity: 10, distance: 7 });
  },
  curio(S, c) {
    const { room } = S;
    const globe = new THREE.Group(); globe.add(cyl(0, 0.5, 0, 0.06, 1.0, 0x8a5a34)); globe.add(sphere(0, 1.2, 0, 0.35, 0.35, 0.35, 0x2f7a8a, { rough: 0.4 })); globe.position.set(-2.6, 0, 1.6); room.group.add(globe); room.collider(-2.6, 1.6, 0.8, 0.8, 0);
    for (let i = 0; i < 5; i++) { const o = glowSphere(-c.hw + 0.6 + i * 0.9, 1.9, -c.hd + 0.5, 0.07, [0xcfa6ff, 0xffb347, 0x9bd04a, 0xff9ac8, 0x7a88ff][i]); room.group.add(o); }
    room.place('table', 0.3, 1.8, 0); room.products(stockOrDefault(c.stock).slice(0, 4), 0.3, 0.84, 1.8, 0, 0.9);
    room.place('rug', 0, 1.7, 0, { scale: 1.8 });
    room.lights.push({ x: -2.6, z: 1.6, y: 1.6, color: 0xc78aff, intensity: 12, distance: 7 }, { x: 0.3, z: 1.8, y: 1.4, color: 0xffb347, intensity: 10, distance: 6 });
    for (let i = 0; i < 3; i++) room.wallPlace('poster', 'right', -2 + i * 1.8, 1.4);
  },
  boutique(S, c) {
    const { room } = S, cols = [0x6a3aa0, 0xf08a2c, 0xb9a3d8, 0x9bd04a, 0xff9ac8, 0xf1e3c8];
    for (const [x, z] of [[-3.2, -1.8], [-0.4, -1.8]]) { const r = clothesRack(cols); r.position.set(x, 0, z); room.group.add(r); room.collider(x, z, 1.6, 0.5, 0); }
    for (const [x, rot] of [[-3.0, 0.4], [-1.6, -0.3]]) person(S, { name: 'Mannequin', interact: false, x, z: 1.4, rot, pose: 'stand', fixed: true, look: { female: true, outfit: 'dress', top: x < -2 ? 0x6a3aa0 : 0xf08a2c, hairStyle: 'bob', skin: 0xe8d8c8, seed: 61 + (x | 0) } });
    const m1 = mirror(0.9, 1.9); m1.position.set(-c.hw + 0.3, 0, -3.0); m1.rotation.y = P2; room.group.add(m1);
    room.place('rug', -2.2, 1.5, 0, { scale: 1.5 }); room.place('plant', c.hw - 0.7, c.hd - 0.8, 0); room.place('plant', -c.hw + 0.7, c.hd - 0.8, 0);
    room.lights.push({ x: -2, z: 0.5, y: 1.8, color: 0xffd0f0, intensity: 10, distance: 7 });
  },
  record(S, c) {
    const { room } = S, cols = [0xf08a2c, 0x6a3aa0, 0x9bd04a, 0xf1e3c8, 0xff6a9a, 0x4fc3ff];
    for (const [x, z] of [[-3.5, 0.2], [-1.6, 0.2], [0.3, 0.2]]) { const r = recordBin(cols); r.position.set(x, 0, z); room.group.add(r); room.collider(x, z, 1.3, 0.55, 0); }
    for (let i = 0; i < 5; i++) room.wallPlace('poster', i < 3 ? 'back' : 'left', i < 3 ? -c.hw + 1.4 + i * 1.5 : -1.5 + (i - 3) * 2.5, 1.5);
    for (const sx of [-1, 1]) { const sp = box(c.hw - 1.2 + sx * 0.9, 0.5, -c.hd + 0.5, 0.5, 1.0, 0.4, 0x2a2a3a); const cone2 = cyl(0, 0, 0.5, 0.35, 0.05, 0x1e1030); cone2.rotation.x = P2; sp.add(cone2); room.group.add(sp); }
    room.place('rug', -1.8, 2.0, 0, { scale: 1.8 }); room.place('sofa', -1.8, 3.3, Math.PI);
    room.lights.push({ x: -1.8, z: 1.0, y: 1.6, color: 0xff8a2c, intensity: 10, distance: 8 });
  },
  hardware(S, c) {
    const { room } = S;
    for (let i = 0; i < 2; i++) { const p = pegboard(2.2, 1.4); p.position.set(-c.hw + 3.4 + i * 2.4, 1.6, -c.hd + 0.06); room.group.add(p); }
    for (let i = 0; i < 4; i++) { const cc = crate(0x7a5a3a); cc.position.set(-2 + (i % 2) * 0.7, (i > 1 ? 0.4 : 0), 1.8 + (i > 1 ? 0 : 0.5)); room.group.add(cc); }
    room.collider(-1.6, 2.0, 1.6, 1.3, 0);
    for (let i = 0; i < 5; i++) room.group.add(cyl(1.5 + (i % 3) * 0.3, 0.12 + (i > 2 ? 0.24 : 0), 1.8 + (i > 2 ? 0 : 0.3), 0.12, 0.24, [0xf08a2c, 0x6a3aa0, 0x9bd04a, 0xe0442a, 0xffd84a][i], { rough: 0.5 }));
    room.place('plant', -c.hw + 0.8, c.hd - 0.8, 0);
  },
  cafe(S, c) {
    const { room } = S;
    room.place('table', -3.4, 1.6, 0); room.place('chair', -4.3, 1.6, P2); room.place('chair', -2.5, 1.6, -P2);
    room.place('table', -0.4, 2.4, 0); room.place('chair', -1.3, 2.4, P2); room.place('chair', 0.5, 2.4, -P2);
    room.place('table', 2.6, 1.0, 0); room.place('chair', 1.7, 1.0, P2); room.place('chair', 3.5, 1.0, -P2);
    room.place('plant', -c.hw + 0.7, -c.hd + 0.8, 0); room.place('plant', c.hw - 0.7, c.hd - 0.8, 0);
    room.addSign('TODAY\nFlat white · 4\nFog latte · 5\nCroissant · 3', 'left', -1.0, 1.7, 1.8, 1.2, { bg: '#2e3a30', fg: '#fffbe8', border: '#d8a030', px: 256, py: 170, fs: 24 });
    // espresso machine on the counter
    const em = new THREE.Group(); em.add(box(0, 1.15, 0, 0.5, 0.35, 0.35, 0xb8bcc8, { metal: 0.7, rough: 0.3 })); em.add(box(0, 1.38, 0, 0.3, 0.1, 0.3, 0x2a2a3a)); em.position.set(c.cx + 0.3, 0, -c.hd + 1.5); room.group.add(em);
    patrons(S, [{ x: -2.5, z: 1.6, rot: -P2, lines: ['This is my third cortado. I regret nothing.'], name: 'Regular' }]);
  },
  bakery(S, c) {
    const { room } = S, loaf = (x, z, col) => { const l = sphere(x, 1.05, z, 0.16, 0.08, 0.1, col, { rough: 0.7 }); room.group.add(l); };
    for (let i = 0; i < 7; i++) loaf(c.cx - 1.6 + i * 0.5, -c.hd + 1.5, [0xc8863c, 0xd8a058, 0xb4703a][i % 3]);
    const oven = box(-c.hw + 1.4, 0.9, -c.hd + 0.7, 1.8, 1.8, 0.9, 0x6a3a2c); room.group.add(oven); room.collider(-c.hw + 1.4, -c.hd + 0.7, 1.8, 0.9, 0);
    room.group.add(glowBox(-c.hw + 1.4, 0.8, -c.hd + 1.17, 1.0, 0.55, 0.02, 0xff8a2c));
    room.lights.push({ x: -c.hw + 1.4, z: -c.hd + 1.6, y: 1.0, color: 0xff8a2c, intensity: 12, distance: 6 });
    room.place('table', -1.5, 1.4, 0); room.place('chair', -2.4, 1.4, P2); room.place('chair', -0.6, 1.4, -P2);
    room.place('plant', c.hw - 0.7, c.hd - 0.8, 0);
  },
};
const stockOrDefault = (s) => (s && s.length ? s : [{ id: 'a', shape: 'globe', palette: ['#6a3aa0', '#f08a2c', '#f1e3c8'] }, { id: 'b', shape: 'mug', palette: ['#b9a3d8', '#6a3aa0', '#f1e3c8'] }, { id: 'c', shape: 'book', palette: ['#2f7a8a', '#f1e3c8', '#f08a2c'] }, { id: 'd', shape: 'lantern', palette: ['#3a2a4a', '#ffb347', '#fff0c0'] }]);

// ---------------------------------------------------------------- pawn shop
export function buildPawn(b, api) {
  const h = hashStr(b.id || b.name);
  const S = scaffold(b, api, 11, 8.5, {
    floor: 'tile', floor1: 0x8a8a72, floor2: 0x6a6a58, wall: 0x7a7a52, wall2: 0x5a5a3a, style: 'plain', wainscot: 0x3a3a2a, trim: 0xd8c898, door: { x: -1.5 }, beamColor: 0x2a2a1a, ceilColor: 0x3a3a30,
  }, { bg: 0x120a1e, hemiSky: 0xe8e4b0, hemiGround: 0x3a3a3a, hemiI: 0.85, dirColor: 0xffe8a0, dirI: 0.7 });
  const { room, rec } = S, hw = 5.5, hd = 4.25;
  room.addWindow('left', 1.0, { w: 1.2, curtains: false }); room.addWindow('back', -3.6, { w: 1.0, curtains: false });
  room.addNeon('PAWN', 'back', 0.5, 2.55, 2.2, 0.8, '#ffdc3c', { px: 320, py: 112 });
  room.addNeon('WE BUY GOLD', 'right', -0.5, 2.3, 3.0, 0.6, '#ff6aa0', { px: 384, py: 96 });
  // counter with a cage grille
  room.place('counter', -1.0, -1.6, 0); room.place('counter', 1.1, -1.6, 0);
  for (let i = 0; i < 18; i++) room.group.add(cyl(-2.0 + i * 0.23, 1.55, -1.45, 0.012, 1.0, 0x2a2a30, { metal: 0.6, rough: 0.4 }));
  room.group.add(box(0, 2.05, -1.45, 4.3, 0.05, 0.05, 0x2a2a30));
  room.group.add(box(0, 1.1, -1.45, 4.3, 0.04, 0.05, 0x2a2a30));
  // display cases and hanging stuff
  for (const [x, z] of [[-4.0, 0.8], [-4.0, 2.4]]) {
    room.group.add(box(x, 0.3, z, 0.9, 0.6, 1.2, 0x5a4a32));
    room.group.add(box(x, 0.82, z, 0.86, 0.44, 1.16, 0xcfe4ee, { rough: 0.1, opacity: 0.28 }));
    room.group.add(glowSphere(x, 0.72, z - 0.2, 0.06, 0xffe08a)); room.group.add(box(x, 0.68, z + 0.2, 0.18, 0.1, 0.12, 0xd8a030, { metal: 0.6 }));
    room.collider(x, z, 0.9, 1.2, 0);
  }
  const stock = (items() && items().stockFor && items().stockFor('pawn', b)) || [];
  room.shelfUnit(-hw + 1.2, -hd + 0.28, 0, 1.6, 2.0, 4, stock.slice(0, 5), { wood: 0x4a3a2a, lip: 0xd8a030 });
  room.shelfUnit(hw - 1.2, -hd + 0.28, 0, 1.6, 2.0, 4, stock.slice(5, 10), { wood: 0x4a3a2a, lip: 0xd8a030 });
  const guitar = new THREE.Group(); guitar.add(sphere(0, 0.3, 0, 0.26, 0.34, 0.07, 0xd8883c)); guitar.add(sphere(0, 0.68, 0, 0.19, 0.22, 0.07, 0xd8883c)); guitar.add(box(0, 1.15, 0, 0.07, 0.8, 0.04, 0x3a2418)); guitar.position.set(hw - 0.5, 0.5, 1.2); guitar.rotation.y = -P2; room.group.add(guitar);
  for (let i = 0; i < 3; i++) { const cl = cyl(hw - 0.06, 1.8 + i * 0.35, -2.2 + i * 1.6, 0.2, 0.04, 0xd8c898); cl.rotation.z = P2; room.group.add(cl); }
  room.place('table', 3.4, 2.0, 0); room.products(stock.slice(10, 14), 3.4, 0.82, 2.0, 0, 0.9);
  room.place('plant', hw - 0.7, hd - 0.8, 0);
  room.addPendant(0, 0.5, { color: 0xffe8a0, intensity: 16, distance: 10, shade: 0x3a3a2a });
  room.addPendant(-3.5, 1.5, { color: 0xffe8a0, intensity: 10, shade: 0x3a3a2a });
  room.lights.push({ x: 2, z: 3.2, y: 1.6, color: 0xff6aa0, intensity: 8, distance: 7 });
  const sell = () => { if (items() && items().openPawn) items().openPawn(b); else toast('The broker waves you off.'); };
  const nm = b.key === 'pawn_1' ? 'Sid "Lucky" Marlowe' : b.key === 'pawn_2' ? 'Marta Okafor' : pick(['Gus the Appraiser', 'Dolores Park', 'Ray'], h);
  person(S, {
    name: nm, title: 'Pawn Broker', x: 0, z: -2.5, rot: 0, look: { female: nm.startsWith('Marta') || nm.startsWith('Dolores'), outfit: 'casual', top: 0xd8a030, hairStyle: 'short', accessories: ['glasses'], hair: 0x8a8a92, seed: 91 + (h % 20) }, portrait: '💰',
    greet: () => 'Got something shiny? I give fair prices — fairly low. I also sell what folks leave behind.', persona: 'A gruff but fair pawn broker with a soft spot for oddities.',
    lines: ['I\'ve seen it all. A glass float once walked in here by itself. Okay, it was a pelican.', 'Haggling is half the fun. The other half is the offer.', 'Everything has a price. Mostly lower than you think.'],
    menu: () => [{ label: '💰 Sell or buy', fn: sell }], act: sell, actLabel: 'Pawn / buy',
  });
  hotspot(S, 'pawn_counter', 0, -0.7, 2.8, b.name || 'Pawn Shop', 'Pawn / buy', sell);
  rec.name = b.name || 'Pawn Shop';
  return rec;
}

// ---------------------------------------------------------------- Fillmore Circuits
export function buildElectronics(b, api) {
  const h = hashStr(b.id || b.name);
  const S = scaffold(b, api, 12, 9, {
    floor: 'concrete', floor1: 0x4e4c68, wall: 0x2a2a44, wall2: 0x1c1c34, style: 'plain', wainscot: 0x1a1a2c, trim: 0x4a5a8a, door: { x: 1.5 }, beamColor: 0x1a1a2a, ceilColor: 0x26263a,
  }, { bg: 0x0c0820, hemiSky: 0x9ab0ff, hemiGround: 0x2a1a4a, hemiI: 0.9, dirColor: 0xb8c8ff, dirI: 0.7 });
  const { room, rec } = S, hw = 6, hd = 4.5;
  room.addNeon('FILLMORE\nCIRCUITS', 'back', 0, 2.3, 3.8, 1.3, '#4fe0ff', { px: 512, py: 192, light: false });
  room.addNeon('OPEN', 'left', 0, 2.1, 1.6, 0.7, '#ff4fa8', { px: 256, py: 96 });
  room.addNeon('Cracker™', 'right', -1.2, 2.2, 2.6, 0.7, '#9bff6a', { px: 384, py: 96 });
  room.addWindow('left', -2.8, { w: 1.2, curtains: false, plant: false });
  room.place('counter', -2.0, -hd + 1.6, 0); room.place('counter', 0.1, -hd + 1.6, 0);
  room.place('tv', -4.6, -hd + 0.6, 0); room.place('tv', -3.2, -hd + 0.6, 0);
  for (let i = 0; i < 3; i++) room.place('tv', 4.2, -2.2 + i * 1.7, -P2);
  room.place('table', 3.2, 2.0, 0); room.place('table', -0.5, 2.6, 0);
  const stock = (items() && items().stockFor && items().stockFor('electronics', b)) || [];
  room.shelfUnit(hw - 0.28, 0.5, -P2, 1.8, 1.9, 4, stock.slice(0, 6), { wood: 0x3a3a52, lip: 0x4fe0ff, back: 0x1c1c34 });
  room.products(stock.slice(6, 9), 3.2, 0.82, 2.0, 0, 0.9); room.products(stock.slice(9, 12), -0.5, 0.82, 2.6, 0, 0.9);
  // cable spools and glowing server rack
  const rack = new THREE.Group(); rack.add(box(0, 1.0, 0, 0.8, 2.0, 0.6, 0x1a1a24)); for (let i = 0; i < 8; i++) rack.add(glowBox(0, 0.3 + i * 0.22, 0.31, 0.7, 0.04, 0.01, [0x4fe0ff, 0x9bff6a, 0xff4fa8][i % 3]));
  rack.position.set(-hw + 0.7, 0, 1.5); rack.rotation.y = P2; room.group.add(rack); room.collider(-hw + 0.7, 1.5, 0.6, 0.8, 0);
  for (let i = 0; i < 3; i++) { const sp = cyl(-hw + 1.2 + i * 0.7, 0.2, hd - 0.7, 0.3, 0.4, [0xf08a2c, 0x6a3aa0, 0x9bd04a][i]); room.group.add(sp); }
  room.place('plant', hw - 0.7, hd - 0.8, 0);
  room.addPendant(1, 1.2, { color: 0xc8d8ff, intensity: 12, shade: 0x2a2a44 });
  room.lights.push({ x: -2, z: -2.5, y: 1.6, color: 0x4fe0ff, intensity: 12, distance: 8 }, { x: 3.5, z: 0, y: 1.6, color: 0xff4fa8, intensity: 10, distance: 8 });
  const browse = () => { if (items() && items().openShop) items().openShop('electronics', b); else toast('Out of stock — try later.'); };
  const f = () => G.state.flags;
  const crackerPrice = 120;
  const vicMenu = (ctl) => {
    const rows = [{ label: '🛒 Browse gadgets', fn: browse }];
    if (!f().crackerOwned) rows.unshift({ label: '🔓 What\'s the Cracker app?', fn: () => crackerPitch() });
    return rows;
  };
  const crackerPitch = () => {
    const ctl = say('Vic Tran', 'Cracker™. Floating hex codes above everyone nearby — tap one and it pulls up their public profile. Flip it on from your phone. You can even read their texts. Strictly for "research".', {
      portrait: '🧑‍💻', tag: 'Clerk',
      choices: [{ label: `Buy it (${money(crackerPrice)})`, fn: () => buyCracker() }, { label: 'That sounds creepy', fn: () => say('Vic Tran', 'It is. Which is why it sells.', { portrait: '🧑‍💻', tag: 'Clerk' }) }, { label: 'Not now' }],
    });
    return ctl;
  };
  const buyCracker = () => {
    if (f().crackerOwned) { toast('You already own Cracker.'); return; }
    if (G.state.player.money < crackerPrice) { say('Vic Tran', `It's ${money(crackerPrice)}, cash. Come back when you're flush.`, { portrait: '🧑‍💻', tag: 'Clerk' }); return; }
    G.addMoney(-crackerPrice);
    if (items() && items().grantCracker) items().grantCracker(); else { f().crackerOwned = true; toast('Cracker installed on your phone.'); }
    say('Vic Tran', 'Installed. Open Cracker on your phone, flip the switch, and look up. Don\'t say I didn\'t warn you.', { portrait: '🧑‍💻', tag: 'Clerk' });
  };
  person(S, {
    name: 'Vic Tran', title: 'Clerk', x: -1.0, z: -hd + 0.7, rot: 0.1, look: { female: false, outfit: 'hoodie', top: 0x4fe0ff, bottom: 0x24202c, hairStyle: 'short', accessories: ['headphones'], hair: 0x1b1411, seed: 12 }, portrait: '🧑‍💻',
    greet: () => f().crackerOwned ? 'Everything working okay with the Cracker app? Keep the hex codes to yourself.' : 'Fillmore Circuits. Phone cases, chargers, and... other items. Ask me about the software shelf.',
    persona: 'A laid-back, slightly conspiratorial electronics clerk who sells a phone app called Cracker that shows hex codes above people.',
    lines: ['Everyone leaks data. I just sell the funnel.', 'The Cracker app is legal in all the neighborhoods I checked.', 'Never plug in a USB stick you found on a sea lion.'],
    topics: { 'cracker|hex|app': 'Cracker™ — floating hex codes, profiles, even their text threads. One time fee. No refunds on regret.', 'brother|vinh': 'My brother Vinh works the sidewalk out front. I wrote Cracker, he sells it. Either of us can sell it to you.' },
    menu: vicMenu, act: browse, actLabel: 'Browse gadgets',
  });
  hotspot(S, 'circuits_counter', -1.0, -hd + 2.3, 2.6, b.name || 'Fillmore Circuits', 'Browse gadgets', browse);
  rec.name = b.name || 'Fillmore Circuits';
  return rec;
}
