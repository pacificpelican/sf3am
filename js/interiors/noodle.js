// King of Snake Noodle House interior: a spartan late-night noodle shop with concrete floors,
// simple wooden tables, an open pass-through counter with steaming stockpots, a crowned snake logo wall sign,
// and a weekly specials board displaying AI-created noodle dishes.
import * as THREE from 'three';
import { G, bus, money } from '../core.js';
import { say } from '../ui.js';
import { scaffold, person, patrons, hotspot, box, cyl } from './kit.js';
import { drawSnakeLogo } from '../world/textures.js';
import { allDishes, buyDish, openMenuModal } from '../noodle.js';

const P2 = Math.PI / 2;

function fitText(ctx, text, x, y, maxWidth, weight, size) {
  ctx.font = `${weight} ${size}px "Trebuchet MS",system-ui,sans-serif`;
  while (ctx.measureText(text).width > maxWidth && size > 10) {
    size -= 1;
    ctx.font = `${weight} ${size}px "Trebuchet MS",system-ui,sans-serif`;
  }
  ctx.fillText(text, x, y);
}

function orderMenu(ctl, intro) {
  const { base, specials } = allDishes();
  const latest = specials[0];
  const choices = [
    ...(latest ? [{ label: `🐍 Weekly Special: ${latest.name} · ${money(latest.price)}`, keep: true, fn: c => orderMenu(c, buyDish(latest)) }] : []),
    ...base.map(d => ({ label: `🍜 ${d.name} · ${money(d.price)}`, keep: true, fn: c => orderMenu(c, buyDish(d)) })),
    { label: '🖼 View full menu & dish photos', fn: () => openMenuModal() },
    { label: 'Bye' },
  ];
  ctl.set(intro || 'Four house bowls, plus whatever is on the weekly board. What can I pull for you?', choices);
}

function makeSnakeBanner() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = '#12231b'; g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#f2c24a'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 150);
  drawSnakeLogo(g, 82, 80, 54);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f2c24a'; fitText(g, 'KING OF SNAKE', 316, 62, 350, 800, 40);
  g.fillStyle = '#9ff0b8'; fitText(g, 'NOODLE HOUSE · EST. VAN NESS', 316, 114, 350, 700, 22);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawSpecialsBoard(ctx, W, H, dish, imgEl) {
  ctx.fillStyle = '#1b1e1c'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d4a843'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, W - 12, H - 12);
  ctx.fillStyle = '#f2c24a'; ctx.font = '800 26px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`WEEK ${dish?.week || 1} SPECIAL`, W / 2, 34);
  if (imgEl && imgEl.complete && imgEl.naturalWidth) {
    ctx.drawImage(imgEl, 24, 58, W - 48, 228);
  } else {
    ctx.fillStyle = '#252a27'; ctx.fillRect(24, 58, W - 48, 228);
  }
  ctx.fillStyle = '#f6f0e0'; ctx.font = '700 22px "Trebuchet MS",sans-serif';
  ctx.fillText((dish?.name || 'Weekly Noodle Bowl').slice(0, 26), W / 2, 316);
  ctx.fillStyle = '#9ff0b8'; ctx.font = '700 20px "Trebuchet MS",sans-serif';
  ctx.fillText(`${money(dish?.price || 14)} · Press . to inspect`, W / 2, 350);
}

export function buildNoodleHouse(b, api) {
  const w = 8.6, d = 11.4, hw = w / 2, hd = d / 2;
  const S = scaffold(b, api, w, d, {
    h: 3.4, floor: 'concrete', floor1: 0x6c6a64, floor2: 0x5c5a54,
    wall: 0xd8d0c0, wall2: 0xc8bfae, style: 'plain', wainscotH: 0.9, wainscot: 0x3a2d22,
    trim: 0x2a2119, ceilColor: 0x45433f, beamColor: 0x2e2620, door: { x: 0 },
  }, { bg: 0x12100e, hemiSky: 0xffe8c8, hemiGround: 0x3a3228, hemiI: 0.85, dirColor: 0xffdfad, dirI: 0.7 });
  const { room, rec } = S, g = room.group;

  // ---- back wall: spartan service counter + steaming stockpots
  const cz = -hd + 1.8;
  g.add(
    box(0, 0.5, cz, 5.6, 1.0, 0.76, 0x3a2a1e, { rough: 0.85 }),
    box(0, 1.03, cz, 5.75, 0.06, 0.86, 0x9a734a, { rough: 0.65 }),
    // Stainless stockpots on back prep bench
    box(0, 0.45, -hd + 0.48, 5.2, 0.9, 0.7, 0x7b8085, { metal: 0.45, rough: 0.5 }),
    cyl(-1.4, 1.12, -hd + 0.48, 0.28, 0.44, 0xc4cad0, { metal: 0.7, rough: 0.25 }),
    cyl(-0.6, 1.1, -hd + 0.48, 0.24, 0.4, 0xc4cad0, { metal: 0.7, rough: 0.25 }),
    // Chopstick caddy & chili-oil jars along the counter
    cyl(-1.8, 1.15, cz + 0.12, 0.06, 0.18, 0x6b4a2c),
    cyl(1.6, 1.12, cz + 0.14, 0.05, 0.12, 0xb8321a),
    cyl(1.85, 1.12, cz + 0.14, 0.05, 0.12, 0x261d18),
  );
  room.collider(0, cz, 5.75, 0.9);
  room.collider(0, -hd + 0.48, 5.2, 0.75);

  // ---- crowned snake logo banner on the back wall
  const bannerTex = makeSnakeBanner();
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.06), bannerMat);
  const bp = room.wallPos('back', 0, 2.35, 0.04);
  banner.position.set(bp.x, bp.y, bp.z); banner.rotation.y = bp.rot;
  g.add(banner);

  // ---- spartan dining tables & wooden stools (3 tables)
  const spartanTable = (x, z) => {
    const t = new THREE.Group();
    t.add(box(0, 0.74, 0, 1.3, 0.05, 0.85, 0x8a643e, { rough: 0.75 }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) t.add(box(sx * 0.56, 0.36, sz * 0.34, 0.05, 0.72, 0.05, 0x2b221b));
    // Two simple stools
    for (const sz of [-0.62, 0.62]) {
      t.add(cyl(0, 0.46, sz, 0.18, 0.04, 0x7c5834), cyl(0, 0.23, sz, 0.04, 0.44, 0x2b221b));
    }
    // Chili jar & chopstick cup
    t.add(cyl(0.35, 0.81, 0, 0.04, 0.09, 0xb8321a), cyl(0.48, 0.83, -0.05, 0.045, 0.13, 0x5c3d24));
    t.position.set(x, 0, z);
    g.add(t);
    room.collider(x, z, 1.35, 1.5);
  };
  spartanTable(-2.4, -0.4);
  spartanTable(-2.4, 2.4);
  spartanTable(2.4, 1.6);

  // ---- right wall: Weekly Specials framed board (shows current weekly dish image live)
  const boardC = document.createElement('canvas'); boardC.width = 384; boardC.height = 384;
  const boardCtx = boardC.getContext('2d');
  const boardTex = new THREE.CanvasTexture(boardC); boardTex.colorSpace = THREE.SRGBColorSpace;
  const boardMat = new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false });
  const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), boardMat);
  const wp = room.wallPos('right', -1.2, 1.85, 0.04);
  boardMesh.position.set(wp.x, wp.y, wp.z); boardMesh.rotation.y = wp.rot;
  g.add(boardMesh);

  let disposed = false;
  const refreshBoard = () => {
    if (disposed) return;
    const latest = allDishes().specials[0];
    if (latest?.image) {
      const img = new Image();
      img.onload = () => { if (!disposed) { drawSpecialsBoard(boardCtx, 384, 384, latest, img); boardTex.needsUpdate = true; } };
      img.src = latest.image;
    } else {
      drawSpecialsBoard(boardCtx, 384, 384, latest, null);
      boardTex.needsUpdate = true;
    }
  };
  refreshBoard();
  const offUpdate = bus.on('noodle:updated', refreshBoard);

  hotspot(S, 'kos_board', hw - 1.2, -1.2, 2.4, 'Weekly Specials Board', 'View menu & photos', () => openMenuModal());
  hotspot(S, 'kos_counter', 0, cz + 1.15, 2.5, 'Order counter', 'Order noodles', () => say('King of Snake Noodle House', 'Four house bowls, plus this week’s special.', {
    portrait: '🍜', tag: 'Counter', choices: [{ label: '🍜 Order', keep: true, fn: c => orderMenu(c) }, { label: '🖼 View menu & photos', fn: () => openMenuModal() }, { label: 'Bye' }],
  }));

  // ---- Chef Wen behind the counter + 1 quiet patron
  person(S, {
    name: 'Chef Wen', title: 'Noodle Master · King of Snake', x: 0.4, z: cz - 0.72, rot: 0,
    look: { female: false, outfit: 'casual', top: 0x1b2b22, bottom: 0x1c1c20, hair: 0x1b1918, hairStyle: 'short', seed: 742 },
    portrait: '🍜',
    greet: () => {
      const latest = allDishes().specials[0];
      return latest
        ? `Welcome to King of Snake. Sit wherever. This week’s special is ${latest.name} — ${money(latest.price)}.`
        : 'Welcome to King of Snake. Four house bowls, pulled fresh. Sit wherever.';
    },
    persona: 'Chef Wen, owner and noodle maker at King of Snake Noodle House in San Francisco. Spartan, dry, proud of hand-pulled noodles, simmering broth, and inventing a brand-new special dish every week.',
    lines: [
      'No music, no QR codes, no twenty-page menu. Just hot broth and hand-pulled noodles.',
      'Every week I put a new bowl on the board. Keeps the regulars honest.',
      'Why King of Snake? A snake moves fast and wastes nothing. Good rule for a kitchen.',
    ],
    topics: {
      'snake|logo|name': 'King of Snake. Coiled, fast, no wasted motion. My uncle painted the first sign.',
      'special|week|menu': 'Check the weekly board on the right wall — every seven days I test a new bowl.',
      'broth|noodle': 'Twelve hours on the stockpot. If the broth isn’t right, we don’t open the door.',
    },
    menu: () => [
      { label: '🍜 Order noodles', keep: true, fn: c => orderMenu(c) },
      { label: '🖼 View menu & dish photos', fn: () => openMenuModal() },
    ],
  });

  patrons(S, [{
    x: -2.4, z: 1.78, rot: 0, name: 'Mei', title: 'Late-night regular',
    lines: ['Best broth on this side of Van Ness.', 'I come back every week just to see what Wen puts on the specials board.', 'Don’t skip the chili oil.'],
  }]);

  // Simple warm pendants
  for (const [x, z] of [[-1.6, -2.0], [1.6, -2.0], [0, 1.8]]) {
    room.addPendant(x, z, { y: 2.85, r: 0.16, color: 0xffddb0, intensity: 14, distance: 8, shade: 0x1d2b22 });
  }

  rec.onDispose = () => {
    disposed = true;
    offUpdate && offUpdate();
    bannerTex.dispose(); bannerMat.dispose();
    boardTex.dispose(); boardMat.dispose();
  };
  return rec;
}
