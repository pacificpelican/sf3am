// Oregon Coffee (Inner Richmond): a bare concrete shell with a spartan coffee counter on the left wall,
// a stockroom spill of boxes, tables and tools on the right, and a psychedelic top-hat cat poster.
import * as THREE from 'three';
import { G, money } from '../core.js';
import { say, lightbox } from '../ui.js';
import { scaffold, person, hotspot, box, cyl, crate, tool, pegboard } from './kit.js';

export const POSTER = 'art/OregonCoffee_poster.jpg';
const DRINKS = [
  { id: 'oregon_drip', name: 'Oregon Coffee drip', price: 3, desc: 'Black drip coffee, roasted somewhere rainy.', msg: 'Plain, strong, a little smoky. Very Portland.' },
  { id: 'oregon_americano', name: 'Oregon Coffee americano', price: 4, desc: 'A double shot stretched with hot water.', msg: 'Bitter in a way that feels honest.' },
  { id: 'oregon_cold_brew', name: 'Oregon Coffee cold brew', price: 5, desc: 'Steeped overnight in the back, next to the toolbox.', msg: 'Cold, smooth and suspiciously strong.' },
];
const pick = a => a[Math.floor(Math.random() * a.length)];

function buyDrink(d) {
  if (G.state.player.money < d.price) return `That's ${money(d.price)}. Come back when you've got it, no hard feelings.`;
  if (!G.mods.items?.add?.({ id: d.id, name: d.name, desc: d.desc, shape: 'cup', fn: 'drink', value: d.price, useMsg: d.msg }, { silent: true })) return 'Your bag is full. Finish something first.';
  G.addMoney(-d.price);
  G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
  G.log?.({ icon: '☕', cat: 'shop', text: `Bought an ${d.name}`, key: 'oregon_coffee', gap: 1 });
  return pick([`One ${d.name.replace('Oregon Coffee ', '')}. Lid's by the register.`, 'Here you go. Get out of the house more, it says so on the wall.', 'Enjoy. No foam art, we keep it simple.']);
}
function coffeeMenu(ctl, intro) {
  ctl.set(intro || 'Drip, americano or cold brew. That\'s the menu.', [
    ...DRINKS.map(d => ({ label: `☕ ${d.name.replace('Oregon Coffee ', '')} · ${money(d.price)}`, keep: true, fn: c => coffeeMenu(c, buyDrink(d)) })),
    { label: 'Bye' },
  ]);
}
const openCounter = () => say('Oregon Coffee', 'Drip, americano or cold brew. That\'s the menu.', { portrait: '☕', tag: 'Counter', choices: [{ label: '☕ Order', keep: true, fn: c => coffeeMenu(c) }, { label: 'Bye' }] });

export function buildOregonCoffee(b, api) {
  const w = 6.4, d = 11, hw = w / 2, hd = d / 2;
  const S = scaffold(b, api, w, d, {
    h: 3.6, floor: 'concrete', floor1: 0x6f6c66,
    wall: 0x9d9990, wall2: 0x918d85, style: 'plain', wainscotH: 0,
    trim: 0x6e6b66, ceilColor: 0x55534f, beamColor: 0x4a4844, door: { x: 0 },
  }, { bg: 0x101214, hemiSky: 0xe8e4da, hemiGround: 0x3a3936, hemiI: 0.8, dirColor: 0xfff1d8, dirI: 0.6 });
  const { room, rec } = S, g = room.group;

  // ---- left wall: spartan coffee counter (concrete block, plywood top)
  const cz = -2.2, cl = 3.2, cx = -hw + 0.42;
  g.add(box(cx, 0.48, cz, 0.8, 0.96, cl, 0x8d8a83, { rough: 0.95 }),
    box(cx + 0.03, 0.99, cz, 0.86, 0.06, cl + 0.1, 0xb08d62, { rough: 0.7 }),
    box(cx - 0.05, 1.25, cz - 0.9, 0.5, 0.46, 0.45, 0xb9bdc1, { metal: 0.7, rough: 0.3 }),
    box(cx + 0.12, 1.08, cz - 0.9, 0.16, 0.06, 0.3, 0x2a2a2a),
    cyl(cx - 0.05, 1.27, cz - 0.1, 0.09, 0.5, 0x2b2b2b, { metal: 0.4 }),
    cyl(cx - 0.05, 1.6, cz - 0.1, 0.13, 0.18, 0x6b4a2c, { opacity: 0.8 }),
    cyl(cx + 0.1, 1.13, cz + 0.6, 0.05, 0.22, 0xefeae0),
    cyl(cx + 0.1, 1.13, cz + 0.75, 0.05, 0.22, 0xefeae0),
    box(cx - 0.05, 1.12, cz + 1.2, 0.22, 0.2, 0.14, 0x8a6a46, { rough: 1 }));
  room.collider(cx, cz, 0.84, cl + 0.1);
  room.addSign('OREGON COFFEE\nDRIP $3 · AMERICANO $4 · COLD BREW $5', 'left', cz, 2.35, 2.8, 0.6,
    { bg: '#2b2f31', fg: '#e8e2d2', border: '#55585a', px: 512, py: 112, fs: 24 });

  // ---- right side: boxes, crates, random tables, tools
  const cardboard = [0xb08a5a, 0xa47e50, 0xbb9665];
  const stack = (x, z, n, r = 0) => {
    for (let i = 0; i < n; i++) {
      const s = 0.62 - i * 0.05, c = cardboard[(i + Math.round(x * 3)) % 3];
      const m = box(x, 0.27 + i * 0.52, z, s, 0.5, s, c, { rough: 1 }); m.rotation.y = r + i * 0.18; g.add(m);
      const tape = box(x, 0.52 + i * 0.52, z, s * 0.18, 0.012, s + 0.01, 0xd8c79c); tape.rotation.copy(m.rotation); g.add(tape);
    }
    room.collider(x, z, 0.7, 0.7);
  };
  stack(hw - 0.45, -hd + 0.5, 3, 0.1); stack(hw - 1.2, -hd + 0.5, 2, -0.2); stack(hw - 0.45, -hd + 1.3, 1, 0.4); stack(0.9, -hd + 0.45, 2, 0.3);
  for (const [z, y] of [[-2.6, 0], [-2.6, 0.42], [-1.95, 0]]) { const c = crate(0x8a6a42); c.position.set(hw - 0.4, y, z); c.rotation.y = Math.PI / 2; g.add(c); }
  room.collider(hw - 0.4, -2.3, 0.5, 1.3);

  // two mismatched work tables: a grey folding table with loose tools, a beat-up wooden one with paint cans
  const tableAt = (x, z, tw, td, top, leg, r = 0) => {
    const t = new THREE.Group();
    t.add(box(0, 0.74, 0, tw, 0.05, td, top, { rough: 0.8 }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.add(box(sx * (tw / 2 - 0.06), 0.36, sz * (td / 2 - 0.06), 0.04, 0.72, 0.04, leg, { metal: 0.4 }));
    t.position.set(x, 0, z); t.rotation.y = r; g.add(t); room.collider(x, z, tw + 0.1, td + 0.1, r);
  };
  tableAt(1.7, -0.4, 1.6, 0.75, 0xc9c6bd, 0x4a4c50, 0.25);
  tableAt(1.5, 2.6, 0.9, 0.9, 0x7a5636, 0x4a3524, -0.15);
  room.place('chair', 0.6, 2.7, Math.PI / 2);
  g.add(cyl(1.35, 0.88, 2.45, 0.1, 0.22, 0xd8d8d0, { metal: 0.3 }), cyl(1.65, 0.86, 2.75, 0.08, 0.18, 0x3a6ac2, { metal: 0.3 }),
    box(1.6, 0.8, 2.4, 0.28, 0.06, 0.2, 0xe6e0d0));

  // workbench against the right wall with a pegboard and loose tools
  const bz = 0.9;
  g.add(box(hw - 0.4, 0.86, bz, 0.7, 0.06, 1.8, 0x7a5a3a, { rough: 0.9 }));
  for (const [dx, dz] of [[-0.28, -0.82], [0.28, -0.82], [-0.28, 0.82], [0.28, 0.82]]) g.add(box(hw - 0.4 + dx, 0.42, bz + dz, 0.06, 0.84, 0.06, 0x4a3a2a));
  g.add(box(hw - 0.4, 0.22, bz, 0.66, 0.04, 1.7, 0x6a4a2a));
  room.collider(hw - 0.4, bz, 0.72, 1.85);
  const peg = pegboard(1.8, 1.0); const pp = room.wallPos('right', bz, 1.75, 0.02); peg.position.set(pp.x, pp.y, pp.z); peg.rotation.y = pp.rot; g.add(peg);
  const lay = (t, x, y, z, ry) => { t.position.set(x, y, z); t.rotation.set(0, ry, Math.PI / 2); g.add(t); };
  lay(tool(0xc23a2a), hw - 0.45, 0.9, bz - 0.4, 0.3); lay(tool(0x3a6ac2), hw - 0.35, 0.9, bz + 0.35, -0.5);
  lay(tool(0xe0b030), 1.75, 0.78, -0.3, 1.1); lay(tool(0x9a9a9a), 1.5, 0.78, -0.55, 2.4);
  g.add(box(2.3, 0.15, 3.6, 0.6, 0.3, 0.3, 0xb83a2a, { metal: 0.3, rough: 0.5 }), box(2.3, 0.33, 3.6, 0.3, 0.05, 0.05, 0x2a2a2a));
  room.collider(2.3, 3.6, 0.65, 0.35);

  // ---- the poster: the Visit Portland cat in a top hat and pince-nez, gone psychedelic
  const pz = room.wallPos('back', -1.3, 1.85, 0.02), poster = new THREE.Group();
  poster.name = 'oregon_poster'; poster.position.set(pz.x, pz.y, pz.z); poster.rotation.y = pz.rot;
  const art = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.5), art); plane.position.z = 0.03;
  poster.add(box(0, 0, 0, 1.1, 1.6, 0.04, 0x1a1a1c), plane); g.add(poster);
  let disposed = false;
  new THREE.TextureLoader().load(POSTER, t => {
    if (disposed) { t.dispose(); return; }
    t.colorSpace = THREE.SRGBColorSpace; art.map = t; art.needsUpdate = true;
  }, undefined, e => console.error('[oregon] poster failed to load', e));
  hotspot(S, 'oregon_poster', -1.3, -hd + 1.4, 1.5, 'Psychedelic cat poster', 'Look', () => lightbox(POSTER, 'Top hat, pince-nez, no regrets'));

  for (const [x, z] of [[-1.5, -2.2], [1.4, -1.6], [0, 2.4]]) room.addPendant(x, z, { y: 2.9, r: 0.14, color: 0xffe2b0, intensity: 15, distance: 8, shade: 0x2a2a2a });

  // ---- barista
  person(S, {
    name: 'Ruth', title: 'Oregon Coffee', x: cx + 0.95, z: cz - 0.7, rot: -Math.PI / 2, turn: 0.8, portrait: '☕',
    look: { female: true, outfit: 'casual', top: 0x3d5a3a, bottom: 0x2b2f36, hairStyle: 'bun', hair: 0x8a5a30, hat: 'beanie', accent: 0xe0b030, seed: 503 },
    act: openCounter, actLabel: 'Order coffee',
    greet: () => pick([
      'Morning. Coffee\'s hot, the boxes are not for sale, and the dish on the roof doesn\'t work.',
      'Welcome to Oregon Coffee. We\'re not technically open yet. We\'ve been not technically open for two years.',
      'Hey. Drip, americano, cold brew. Don\'t ask for oat milk, we\'re still unpacking.',
    ]),
    persona: 'Ruth, the dry, unhurried barista at Oregon Coffee, a bare concrete coffee outpost in the Inner Richmond run by Portland transplants. The building still has an old C-band satellite dish on the roof that gets nothing but static, and a mural out front of a tabby cat saying "Get out of the house! Visit Portland, Oregon!". The shop is half stockroom. Ruth misses Portland rain, Powell\'s Books, the bridges, Forest Park and the food carts, and thinks San Francisco fog is rain that lacks commitment. Short, deadpan answers.',
    lines: [
      'The dish on the roof came with the building. It gets four hundred channels of static. I find it calming.',
      'Portland rain is a drizzle that never ends. SF fog is the same idea, it just won\'t commit.',
      'The cat on the mural? Tourism board says it tested well. I say it just looks like it wants to go outside.',
      'Powell\'s Books takes up a whole city block. I got lost in there for an afternoon and it was the best day of my life.',
      'The boxes on the right are the "renovation". The renovation is mostly boxes.',
      'Somebody painted that poster after too much cold brew. Top hat, pince-nez. We kept it.',
    ],
    topics: {
      'portland|oregon|rain|powell|bridge|forest park|food cart|hood': 'Portland: bridges, rain, Powell\'s, food carts, and a mountain that shows up when it feels like it. Get out of the house and go see it.',
      'cat|mural|poster|hat|pince': 'Same cat on the mural and the poster. Out front it\'s selling Portland. In here it\'s had a few.',
      'dish|satellite|roof|tv': 'Old C-band dish. Pointed at a satellite that probably isn\'t there anymore. We leave it up for the vibe.',
      'box|boxes|tool|renovat': 'We\'re renovating. Have been for a while. The tools are mostly decorative at this point.',
    },
    menu: () => [{ label: '☕ Order coffee', keep: true, fn: c => coffeeMenu(c) }],
  });
  hotspot(S, 'oregon_counter', cx + 1.1, cz + 0.8, 1.6, 'Coffee counter', 'Order coffee', openCounter);

  rec.name = b.name || 'Oregon Coffee';
  rec.dispose = () => { disposed = true; art.map?.dispose(); art.dispose(); plane.geometry.dispose(); };
  return rec;
}
