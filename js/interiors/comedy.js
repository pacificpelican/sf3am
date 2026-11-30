// Giggles Comedy Club interior: a bar-style room with a brick-backed stage, mic stand, small tables for the audience,
// a bar along the left wall and a handful of seated patrons. The show itself (comedians, chat overlay, heckling) lives in ../comedy.js,
// which reads the layout from rec.comedy.
import * as THREE from 'three';
import { G, hashStr, rng } from '../core.js';
import { scaffold, person, hotspot, box, sphere, cyl, cone, glowBox, glowSphere, mirror } from './kit.js';
import { openDrinkMenu } from './bars.js';

const P2 = Math.PI / 2;
export const CLUB = {
  w: 17, d: 13, h: 3.4, doorX: 7.4,
  stage: { x: 2.0, z: -5.25, y: 0.3, w: 7.5, d: 2.5 },
  mic: { x: 1.0, z: -4.65 },
  spot: { x: 2.0, z: -4.7 },
  wings: { on: { x: 5.9, z: -5.15 }, off: { x: -2.2, z: -5.15 } },
  aisles: [-3.6, 0.7, 3.8, 7.4],
  seatY: 0.34,
};
const COLS = [-1.0, 2.2, 5.4], ROWS = [-0.9, 2.4];
const SEAT_AT = [[-0.75, 0.25], [0.75, 0.25], [0, 0.85]];
const LOOK_OUTFITS = ['casual', 'hoodie', 'coat', 'hipster', 'dress', 'casual', 'suit'];

export const isProHour = (h = G.clock.hour) => h >= 17 || h < 2;

function makeBoard(room, hd) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 230;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.3), new THREE.MeshBasicMaterial({ map: t, color: 0xd8d8d8, toneMapped: false }));
  m.geometry.userData.own = true; m.position.set(-4.4, 1.55, -hd + 0.07);
  room.group.add(box(-4.4, 1.55, -hd + 0.04, 1.96, 1.46, 0.06, 0x5a3a24));
  room.group.add(m);
  const draw = ({ now, style, tier, next } = {}) => {
    const x = c.getContext('2d');
    x.fillStyle = '#1b2a24'; x.fillRect(0, 0, 320, 230);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = '#ffd23c'; x.font = '800 30px "Trebuchet MS",sans-serif'; x.fillText('ON STAGE', 160, 28);
    x.fillStyle = '#f4f0e6'; x.font = '800 27px "Trebuchet MS",sans-serif'; x.fillText(now || 'Next act soon…', 160, 78);
    x.fillStyle = '#b8d8c8'; x.font = '600 17px "Trebuchet MS",sans-serif'; x.fillText(style || '', 160, 108);
    x.fillStyle = 'rgba(244,240,230,.35)'; x.fillRect(30, 128, 260, 2);
    x.fillStyle = '#ffd23c'; x.font = '700 17px "Trebuchet MS",sans-serif'; x.fillText(tier || '', 160, 148);
    x.fillStyle = '#f4f0e6'; x.font = '600 15px "Trebuchet MS",sans-serif'; x.fillText(next ? 'UP NEXT: ' + next : 'Two-drink minimum', 160, 178);
    x.fillStyle = 'rgba(244,240,230,.7)'; x.font = '600 13px "Trebuchet MS",sans-serif'; x.fillText('Open mic 10a–5p · Headliners 5p–2a', 160, 208);
    t.needsUpdate = true;
  };
  draw({});
  m.userData.tex = t;
  return draw;
}

export function buildComedy(b, api) {
  const { w, d, h, doorX, stage, mic } = CLUB;
  const hw = w / 2, hd = d / 2, hash = hashStr(b.id || b.name || 'giggles');
  const S = scaffold(b, api, w, d, {
    h, floor: 'wood', floor1: 0x5a3a28, floor2: 0x3a2418, wall: 0x4a2a3e, wall2: 0x2a1630, style: 'panel', wainscot: 0x24142a, trim: 0xd8a030, door: { x: doorX }, beamColor: 0x1c1020, ceilColor: 0x1c1226,
    walls: { back: { style: 'brick', wall: 0xa85a3c, wall2: 0x3a2018, wainscotH: 0 } },
  }, { bg: 0x0f0716, hemiSky: 0xffc890, hemiGround: 0x3a2050, hemiI: 0.85, dirColor: 0xffb070, dirI: 0.6, fogNear: 22, fogFar: 70 });
  const { room, rec } = S;

  // ---- walls, signs, windows
  room.addNeon('GIGGLES', 'back', stage.x, 2.35, 3.6, 0.8, '#ffd23c', { px: 512, py: 128 });
  room.addNeon('BAR', 'left', 0.2, 2.75, 1.5, 0.55, '#ff6aa8', { px: 256, py: 96, light: false });
  room.addSign('OPEN MIC 10a–5p\nHEADLINERS 5p–2a', 'front', -1.2, 2.2, 3.4, 1.0, { bg: '#24142a', fg: '#ffd23c', border: '#d8a030', px: 384, py: 140, fs: 30 });
  room.addWindow('right', 4.2, { w: 1.1, curtain: 0x6a1f2a }); room.addWindow('right', -4.5, { w: 1.1, curtain: 0x6a1f2a });
  room.wallPlace('poster', 'right', -1.0, 1.5); room.wallPlace('poster', 'right', 1.6, 1.5);
  room.addStringLights(-hw + 0.8, hd - 0.3, hw - 0.8, hd - 0.3, 3.0, { count: 24, sag: 0.4 });
  const draw = makeBoard(room, hd);

  // ---- stage: platform, curtains, mic stand, stool, speakers, spotlight
  room.group.add(box(stage.x, stage.y / 2, stage.z, stage.w, stage.y, stage.d, 0x2b1b2e));
  room.group.add(box(stage.x, stage.y + 0.01, stage.z, stage.w - 0.2, 0.02, stage.d - 0.2, 0x8a5a38, { rough: 0.6 }));
  room.group.add(glowBox(stage.x, stage.y - 0.03, stage.z + stage.d / 2 + 0.01, stage.w, 0.04, 0.04, 0xffb347));
  room.collider(stage.x, stage.z, stage.w + 0.1, stage.d + 0.1, 0);
  for (const sx of [stage.x - stage.w / 2 - 0.15, stage.x + stage.w / 2 + 0.15]) room.group.add(box(sx, h / 2, -hd + 0.4, 0.5, h, 0.6, 0x6a1f2a, { rough: 1 }));
  room.group.add(box(stage.x, h - 0.35, -hd + 0.4, stage.w + 0.8, 0.5, 0.6, 0x6a1f2a, { rough: 1 }));
  const stand = new THREE.Group();
  stand.add(cyl(0, 0.015, 0, 0.17, 0.03, 0x1a1a22, { metal: 0.6 }), cyl(0, 0.82, 0, 0.012, 1.6, 0x2a2a34, { metal: 0.7 }), cyl(0, 1.64, 0.04, 0.02, 0.18, 0x121218), sphere(0, 1.76, 0.05, 0.05, 0.06, 0.05, 0x3a3a44, { metal: 0.5 }));
  stand.position.set(mic.x, stage.y, mic.z); room.group.add(stand);
  room.place('barstool', stage.x + 1.9, -5.1, 0, { y: stage.y, collide: false });
  room.group.add(cyl(stage.x + 1.9, stage.y + 0.86, -5.1, 0.04, 0.1, 0xbfe6ff, { rough: 0.1 }));
  for (const sx of [stage.x - stage.w / 2 + 0.5, stage.x + stage.w / 2 - 0.5]) room.group.add(box(sx, stage.y + 0.5, -hd + 0.55, 0.6, 1.0, 0.45, 0x15121c, { rough: 0.7 }), glowSphere(sx, stage.y + 0.75, -hd + 0.78, 0.07, 0x4a3a6a));
  const spot = cone(stage.x, 1.7, -4.9, 1.5, 3.1, 0xfff0c8, { opacity: 0.08, emissive: 0xfff0c8, ei: 1 });
  spot.castShadow = false; spot.receiveShadow = false; room.group.add(spot);
  room.lights.push({ x: CLUB.spot.x, z: CLUB.spot.z, y: 2.9, color: 0xfff0d0, intensity: 26, distance: 9 });

  // ---- bar along the left wall
  for (const z of [-2.0, 0.1, 2.2]) room.place('counter', -6.6, z, P2);
  for (const z of [-2.4, -1.2, 0, 1.2, 2.4]) room.place('barstool', -5.75, z, 0, { collide: false });
  const cols = [0x4fb59a, 0xf08a2c, 0xa03a4a, 0x9bd04a, 0xd8a030, 0x6a3aa0];
  for (let r = 0; r < 3; r++) {
    const y = 1.05 + r * 0.45;
    room.group.add(box(-hw + 0.3, y, -0.1, 0.3, 0.05, 6.4, 0x5a3a28));
    const row = new THREE.Group();
    for (let i = 0; i < 14; i++) { const hh = 0.2 + ((i * 7 + r) % 5) * 0.02, c = cols[(i + r * 2) % cols.length]; row.add(cyl(-2.8 + i * 0.43, 0.04 + hh / 2, 0, 0.045, hh, c, { rough: 0.2 }), cyl(-2.8 + i * 0.43, 0.04 + hh + 0.05, 0, 0.016, 0.1, c, { rough: 0.2 })); }
    row.position.set(-hw + 0.3, y + 0.03, -0.1); row.rotation.y = P2; room.group.add(row);
  }
  { const m = mirror(6.2, 1.4); m.position.set(-hw + 0.06, 1.0, -0.1); m.rotation.y = P2; room.group.add(m); }
  room.addPendant(-4.8, 0, { color: 0xffa860, intensity: 16, distance: 9, shade: 0x6a3aa0 });

  // ---- audience tables + chairs facing the stage
  const seats = [];
  COLS.forEach((tx, ci) => ROWS.forEach((tz, ri) => {
    room.place('table', tx, tz, 0);
    SEAT_AT.forEach(([dx, dz], k) => {
      const x = tx + dx, z = tz + dz;
      room.place('chair', x, z, Math.PI, { collide: false });
      const aisleX = CLUB.aisles.reduce((m, a) => (Math.abs(a - x) < Math.abs(m - x) ? a : m));
      seats.push({ id: `c${ci}${ri}${k}`, x, z, rot: Math.PI, y: CLUB.seatY, aisleX, standZ: z + 1.05, npc: null, player: false });
    });
  }));
  room.addPendant(0.6, 0.8, { color: 0xffc27a, intensity: 16, distance: 10, shade: 0x6a1f2a });
  room.addPendant(4.2, 0.8, { color: 0xffc27a, intensity: 16, distance: 10, shade: 0x6a1f2a });
  room.place('plant', hw - 0.6, -hd + 1.0, 0); room.place('plant', -hw + 0.6, hd - 0.7, 0); room.place('lamp', hw - 0.6, 1.6, 0);

  // ---- people
  const D = G.data.comedy || {};
  const lines = D.audienceLines || ['Shh! The next bit is the good one.'];
  const names = (D.audienceNames || ['Pat']).slice().sort(() => rng.next() - 0.5);
  const pro = isProHour(), want = pro ? 7 + Math.floor(rng.next() * 2) : 4 + Math.floor(rng.next() * 2);
  const order = seats.map((s, i) => i).sort(() => rng.next() - 0.5).slice(0, want);
  const audience = [];
  order.forEach((si, i) => {
    const s = seats[si], nm = names[i % names.length];
    const p = person(S, {
      name: nm, title: 'Audience', x: s.x, z: s.z, y: s.y, rot: s.rot, pose: 'sit', turn: 0.3, lines: [lines[(hash + i) % lines.length], lines[(hash + i * 3 + 1) % lines.length]], portrait: '🙂',
      look: { female: rng.next() < 0.5, outfit: LOOK_OUTFITS[Math.floor(rng.next() * LOOK_OUTFITS.length)], seed: 600 + ((hash + i * 37) % 300), hat: null },
      persona: `${nm}, a patron at Giggles Comedy Club in San Francisco, here for the show with a drink in hand. Friendly, a little tipsy, loves comedy.`,
    });
    s.npc = p; audience.push({ rec: p, seat: s, baseY: s.y, ph: rng.next() * 6.28 });
  });
  const bartender = ['Ollie', 'Dee', 'Rafa'][hash % 3];
  const order1 = () => openDrinkMenu(`${b.name || 'Giggles'} — Drinks`, bartender);
  person(S, {
    name: bartender, title: 'Bartender', x: -7.5, z: -0.1, rot: P2, look: { female: bartender === 'Dee', outfit: 'casual', top: 0xf4f0ea, bottom: 0x24202c, hairStyle: 'short', seed: 9 + hash % 40, accessories: ['glasses'] }, portrait: '🍸',
    greet: 'Two-drink minimum, and the nachos are a cry for help. What can I get you?', persona: `${bartender}, the bartender at Giggles Comedy Club, who has heard every joke twice and laughs anyway.`,
    lines: ['Sit near the front if you want to get picked on.', 'Open mic days are a gamble. Headliner nights are a sure thing.', 'Heckle with care. The comics here bite back.'], menu: () => [{ label: '🍸 Order a drink', fn: order1 }], act: order1, actLabel: 'Order a drink',
  });
  hotspot(S, 'comedy_bar', -5.0, -0.1, 3.0, b.name || 'Bar', 'Order a drink', order1);
  for (const [z, nm, ln] of [[1.2, 'Barfly', 'I come for the jokes. And the stools.'], [-1.2, 'Night Owl', 'The late sets are the best. Worth losing sleep over.']]) {
    if (rng.next() < (pro ? 0.8 : 0.4)) person(S, { name: nm, title: 'Regular', x: -5.75, z, y: 0.62, rot: -P2, pose: 'sit', turn: 0.5, lines: [ln], look: { female: rng.next() < 0.5, outfit: LOOK_OUTFITS[Math.floor(rng.next() * 5)], seed: 700 + z * 10, hat: null } });
  }

  // ---- open seats the player can take
  for (const s of seats) {
    S.api.addInteractable({
      id: 'comedy_seat_' + s.id, pos: S.api.world(s.x, s.z), r: 1.15, label: 'Open seat', actLabel: 'Sit & watch the show', priority: 0.7,
      act: () => G.mods.comedy && G.mods.comedy.sitDown(s), active: () => !s.npc && !s.player && !(G.mods.comedy && G.mods.comedy.isSeated()),
    });
  }

  rec.name = b.name || 'Giggles Comedy Club';
  rec.comedy = { seats, audience, stage, mic, wings: CLUB.wings, door: { x: doorX, z: hd - 0.6 }, aisles: CLUB.aisles, drawBoard: draw, pro };
  return rec;
}
