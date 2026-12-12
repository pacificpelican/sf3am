// Psychedelic Ice Cream interior: a checkerboard scoop shop with a rainbow-swirl wall, a glass freezer case of tubs,
// the purple cow banner, a lava lamp or two, and a live "Psychedelic Treat of the Week" board.
import * as THREE from 'three';
import { G, bus, money } from '../core.js';
import { say } from '../ui.js';
import { scaffold, person, patrons, hotspot, box, cyl, sphere, glowSphere } from './kit.js';
import { drawCowLogo } from '../world/textures.js';
import { menu, buy, openMenuModal } from '../icecream.js';

function orderMenu(ctl, intro) {
  const { classics, specials } = menu();
  const latest = specials[0];
  ctl.set(intro || 'Classic scoops or this week’s trip? No wrong answers, only wrong cones.', [
    ...(latest ? [{ label: `🌀 Treat of the Week: ${latest.name} · ${money(latest.price)}`, keep: true, fn: c => orderMenu(c, buy(latest)) }] : []),
    ...classics.map(d => ({ label: `🍦 ${d.name} · ${money(d.price)}`, keep: true, fn: c => orderMenu(c, buy(d)) })),
    { label: '🖼 Full menu & treat pictures', fn: () => openMenuModal() },
    { label: 'Bye' },
  ]);
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function fitText(g, text, x, y, maxWidth, weight, size) {
  g.font = `${weight} ${size}px "Trebuchet MS",system-ui,sans-serif`;
  while (g.measureText(text).width > maxWidth && size > 10) {
    size -= 1;
    g.font = `${weight} ${size}px "Trebuchet MS",system-ui,sans-serif`;
  }
  g.fillText(text, x, y);
}

const drawBanner = (g, W, H) => {
  g.fillStyle = '#2a0f46'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#ffe36e'; g.lineWidth = 6; g.strokeRect(5, 5, W - 10, H - 10);
  drawCowLogo(g, 82, H / 2, 58);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffe36e'; fitText(g, 'PSYCHEDELIC', 320, 62, 350, 800, 44);
  g.fillStyle = '#ff8fcf'; fitText(g, 'ICE CREAM · HAIGHT ST · EST. 1967', 320, 114, 350, 700, 24);
};

const drawSwirl = (g, W, H) => {
  const cols = ['#ff4fa3', '#ffb13b', '#ffe36e', '#5fe08a', '#4fc3ff', '#a46bff'];
  for (let i = 0; i < 36; i++) { g.fillStyle = cols[i % 6]; g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, W, i / 36 * Math.PI * 2 + Math.sin(i) * 0.05, (i + 1) / 36 * Math.PI * 2); g.closePath(); g.fill(); }
  for (let r = 20; r < W; r += 34) { g.strokeStyle = 'rgba(42,15,70,0.35)'; g.lineWidth = 8; g.beginPath(); g.arc(W / 2, H / 2, r, 0, Math.PI * 2); g.stroke(); }
};

function drawBoard(g, W, H, t, img) {
  g.fillStyle = '#1a0a2a'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#ff8fcf'; g.lineWidth = 8; g.strokeRect(6, 6, W - 12, H - 12);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffe36e'; g.font = '800 24px "Trebuchet MS",sans-serif'; g.fillText(`WEEK ${t?.week || 1} PSYCHEDELIC TREAT`, W / 2, 34);
  if (img && img.complete && img.naturalWidth) g.drawImage(img, 24, 58, W - 48, 228);
  else { g.fillStyle = '#3a1a5a'; g.fillRect(24, 58, W - 48, 228); }
  g.fillStyle = '#f6f0e0'; g.font = '700 22px "Trebuchet MS",sans-serif'; g.fillText((t?.name || 'Mystery Swirl').slice(0, 28), W / 2, 316);
  g.fillStyle = '#9ff0b8'; g.font = '700 20px "Trebuchet MS",sans-serif'; g.fillText(`${money(t?.price || 9)} · Press . to see the menu`, W / 2, 350);
}

function lavaLamp(x, z, col) {
  const l = new THREE.Group();
  l.add(cyl(0, 0.06, 0, 0.09, 0.12, 0xc8c8d0, { metal: 0.6, rough: 0.3 }));
  const glass = cyl(0, 0.32, 0, 0.07, 0.42, col, { rough: 0.2 }); glass.material.transparent = true; glass.material.opacity = 0.55; l.add(glass);
  l.add(cyl(0, 0.56, 0, 0.05, 0.08, 0xc8c8d0, { metal: 0.6, rough: 0.3 }));
  const blobs = [glowSphere(0, 0.2, 0, 0.04, 0xffb13b), glowSphere(0, 0.36, 0, 0.032, 0xff4fa3)];
  l.add(...blobs); l.userData.blobs = blobs; l.position.set(x, 1.05, z);
  return l;
}

export function buildIceCream(b, api) {
  const w = 9.2, d = 9.6, hw = w / 2, hd = d / 2;
  const S = scaffold(b, api, w, d, {
    h: 3.3, floor: 'checker', floor1: 0xf6e8ff, floor2: 0x7b2fbf, wall: 0xffd8f0, wall2: 0xd7b4ff, style: 'stripes', wainscot: 0x7b2fbf,
    trim: 0xffe36e, door: { x: 0 },
  }, { bg: 0x1a0a2a, hemiSky: 0xffe0ff, hemiGround: 0x4a2a6a, hemiI: 1.05, dirColor: 0xfff0e0, dirI: 0.8 });
  const { room, rec } = S, g = room.group;
  const texes = [], mats = [];
  const plane = (tex, pw, ph, pos) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); texes.push(tex); mats.push(m);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), m); p.position.set(pos.x, pos.y, pos.z); p.rotation.y = pos.rot; g.add(p); return p;
  };

  // ---- freezer case + counter along the back
  const cz = -hd + 1.9;
  g.add(box(0, 0.45, cz, 5.8, 0.9, 0.9, 0xf6f0ff, { rough: 0.4 }), box(0, 0.93, cz, 5.9, 0.06, 1.0, 0xff8fcf, { rough: 0.35 }));
  const glass = box(0, 1.16, cz + 0.12, 5.6, 0.4, 0.06, 0xcfe8ff, { rough: 0.05 }); glass.material.transparent = true; glass.material.opacity = 0.35; g.add(glass);
  const tubCols = [0xe9c98a, 0xf3ead6, 0xc9cfd8, 0xf0dcb4, 0x5a2e1c, 0xe0a656, 0xff4fa3, 0x4fc3ff, 0x9fd46a, 0xa46bff, 0xffe36e, 0x7fe0c2];
  tubCols.forEach((c, i) => {
    const x = -2.5 + (i % 6) * 1.0, z = cz - 0.18 + Math.floor(i / 6) * 0.3;
    g.add(cyl(x, 0.98, z, 0.16, 0.1, 0xd8d8e0, { metal: 0.5, rough: 0.3 }), sphere(x, 1.04, z, 0.15, 0.07, 0.15, c, { rough: 0.7 }));
  });
  room.collider(0, cz, 5.9, 1.0);
  // cones stack + waffle cone tower on the counter
  for (let i = 0; i < 5; i++) { const cn = cyl(2.6, 1.0 + i * 0.04, cz + 0.2, 0.05, 0.14, 0xd9993f); g.add(cn); }
  // back prep bench + dipping cabinet
  g.add(box(0, 0.45, -hd + 0.45, 6.4, 0.9, 0.6, 0xd7b4ff, { rough: 0.6 }));
  room.collider(0, -hd + 0.45, 6.4, 0.6);
  // ---- cow banner + rainbow swirl wall + weekly board
  plane(canvasTex(512, 160, drawBanner), 3.4, 1.06, room.wallPos('back', 0, 2.35, 0.04));
  plane(canvasTex(256, 256, drawSwirl), 2.6, 2.6, room.wallPos('left', 0.6, 1.6, 0.03));
  const boardC = document.createElement('canvas'); boardC.width = 384; boardC.height = 384;
  const boardTex = new THREE.CanvasTexture(boardC); boardTex.colorSpace = THREE.SRGBColorSpace;
  plane(boardTex, 1.5, 1.5, room.wallPos('right', -0.8, 1.85, 0.04));
  let disposed = false;
  const refreshBoard = () => {
    if (disposed) return;
    const t = menu().specials[0], ctx = boardC.getContext('2d');
    if (t?.image) { const img = new Image(); img.onload = () => { if (!disposed) { drawBoard(ctx, 384, 384, t, img); boardTex.needsUpdate = true; } }; img.src = t.image; }
    else { drawBoard(ctx, 384, 384, t, null); boardTex.needsUpdate = true; }
  };
  refreshBoard();
  const off = bus.on('icecream:updated', refreshBoard);

  // ---- little round tables with pink chairs + lava lamps
  const lamps = [];
  for (const [x, z, col] of [[-2.6, 0.6, 0xff4fa3], [-2.6, 2.9, 0x4fc3ff], [2.7, 1.8, 0x5fe08a]]) {
    const t = new THREE.Group();
    t.add(cyl(0, 0.36, 0, 0.05, 0.72, 0xc8c8d0, { metal: 0.6 }), cyl(0, 0.74, 0, 0.45, 0.04, 0xffe36e, { rough: 0.4 }), cyl(0, 0.02, 0, 0.25, 0.04, 0xc8c8d0, { metal: 0.6 }));
    for (const a of [0, Math.PI]) t.add(cyl(Math.sin(a) * 0.72, 0.45, Math.cos(a) * 0.72, 0.2, 0.05, 0xff8fcf), cyl(Math.sin(a) * 0.72, 0.22, Math.cos(a) * 0.72, 0.03, 0.44, 0xc8c8d0));
    t.position.set(x, 0, z); g.add(t); room.collider(x, z, 1.0, 1.7);
    const l = lavaLamp(x + 0.15, z, col); l.position.y = 0.76; g.add(l); lamps.push(l);
  }
  const counterLamp = lavaLamp(-2.5, cz + 0.25, 0xa46bff); g.add(counterLamp); lamps.push(counterLamp);
  rec.update = (dt) => {
    const t = performance.now() / 1000;
    lamps.forEach((l, i) => l.userData.blobs.forEach((bl, k) => { bl.position.y = 0.2 + (Math.sin(t * 0.45 + i + k * 2.1) * 0.5 + 0.5) * 0.22; }));
  };

  hotspot(S, 'pic_board', hw - 1.2, -0.8, 2.4, 'Psychedelic Treat of the Week', 'View menu & pictures', () => openMenuModal());
  hotspot(S, 'pic_counter', 0, cz + 1.2, 2.5, 'Scoop counter', 'Order ice cream', () => say('Psychedelic Ice Cream', 'Six classic flavors plus this week’s psychedelic treat.', {
    portrait: '🍦', tag: 'Counter', choices: [{ label: '🍦 Order', keep: true, fn: c => orderMenu(c) }, { label: '🖼 Full menu & pictures', fn: () => openMenuModal() }, { label: 'Bye' }],
  }));

  person(S, {
    name: 'Moonbeam', title: 'Head Scooper · Psychedelic Ice Cream', x: 0.5, z: cz - 0.75, rot: 0,
    look: { female: true, outfit: 'hipster', top: 0x7b2fbf, hair: 0xff8fcf, hairStyle: 'long', accessories: ['glasses'], seed: 1967 },
    portrait: '🐄',
    greet: () => { const t = menu().specials[0]; return t ? `Welcome to the cow, friend! This week’s psychedelic treat is ${t.name}. ${money(t.price)} and worth every color.` : 'Welcome to the cow, friend! What flavor is your aura today?'; },
    persona: 'Moonbeam, the head scooper at Psychedelic Ice Cream on Haight Street (a purple psychedelic cow on the sign). Sunny, spacey, loves inventing a new outlandish psychedelic treat every week, talks about flavors like colors.',
    lines: [
      'The cow on the sign? Her name is Lucille. She has seen things.',
      'Every week I dream up a new psychedelic treat. Sometimes literally, I dream it.',
      'Baker Beach Brittle is our oldest flavor. Salt, butter and fog.',
      'Coit Tower Crunch: we stack the honeycomb by hand. It leans a little. Like the city.',
    ],
    topics: {
      'cow|lucille|sign|logo': 'Lucille the purple cow. Painted in ’67, repainted every time she starts to look normal.',
      'week|special|treat|psychedelic': 'Check the board on the right. A new psychedelic treat every seven days, never the same trip twice.',
      'brittle|baker|coit|flavor': 'Classics: Baker Beach Brittle, Coit Tower Crunch, Karl the Fog Earl Grey, Sourdough Cinnamon Swirl, Mission Mexican Chocolate, Cable Car Caramel Clang.',
    },
    menu: () => [{ label: '🍦 Order ice cream', keep: true, fn: c => orderMenu(c) }, { label: '🖼 Full menu & treat pictures', fn: () => openMenuModal() }],
  });
  patrons(S, [{ x: -2.6, z: 1.32, rot: Math.PI, name: 'Sage', title: 'Haight regular', lines: ['I got the treat of the week and now my spoon is humming.', 'Lucille the cow winked at me. I’m almost sure.'] }]);

  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [0, 1.6]]) room.addPendant(x, z, { y: 2.8, r: 0.18, color: 0xffd0f0, intensity: 14, distance: 8, shade: 0x7b2fbf });

  rec.dispose = () => { disposed = true; off && off(); texes.forEach(t => t.dispose()); mats.forEach(m => m.dispose()); };
  return rec;
}
