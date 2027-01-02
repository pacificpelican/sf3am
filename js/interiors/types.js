// Built-in interior types: apartment (player's flat), hotel, generic/home, apartment lobby, police, museum, gym.
// Shops, pawn, electronics live in shops.js; bar, cardroom, library in bars.js; comedy in comedy.js; startup (Bloopy Labs) in startup.js.
import * as THREE from 'three';
import { G, hashStr, money } from '../core.js';
import { toast, say, fade } from '../ui.js';
import { sleepMenu } from './sleep.js';
import { scaffold, person, hotspot, patrons, LOOKS, box, sphere, cyl, glowSphere, mirror, pedestal } from './kit.js';
import { buildShop, buildPawn, buildElectronics } from './shops.js';
import { buildBar, buildCardroom, buildLibrary } from './bars.js';
import { buildComedy } from './comedy.js';
import { buildStartup } from './startup.js';
import { buildGallery } from './gallery.js';
import { buildConference } from './conference.js';
import { buildOregonCoffee } from './oregon.js';
import { buildNoodleHouse } from './noodle.js';
import { buildIceCream } from './icecream.js';
import { hangPaintings, hangingFor } from './paintings.js';
import { buildUniLibrary, buildMusicSchool, buildUniHall, buildSmoothie } from './campus.js';

const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const P2 = Math.PI / 2;

// ---------------------------------------------------------------- player's apartment
/** Size + look of the player's flat; the Bird Monitor app (apps/birdcam.js) rebuilds the perch corner from the same values. */
export const APARTMENT = {
  w: 11, d: 9,
  room: { floor: 'wood', floor1: 0x9a6a42, floor2: 0x7a4a2c, wall: 0xc2a8da, wall2: 0x9a7ab8, style: 'damask', wainscot: 0x4a2870, trim: 0xf6efdd, door: { x: 0 }, ceilColor: 0x5a4668 },
  mood: { bg: 0x1a0f2c, hemiSky: 0xffe4c8, hemiGround: 0x5a3a6a, hemiI: 1.0, dirColor: 0xffd0a0, dirI: 0.9 },
};
function buildApartment(b, api) {
  const own = b.key === 'player_apartment';
  const S = scaffold(b, api, APARTMENT.w, APARTMENT.d, APARTMENT.room, APARTMENT.mood);
  const { room, rec } = S;
  room.addWindow('back', -2.6, { curtain: 0x8a3a6a }); room.addWindow('back', 2.6, { curtain: 0x8a3a6a });
  room.addWindow('left', -0.5, { curtain: 0xf08a2c, w: 1.5 });
  room.addWindow('right', -2.4, { curtain: 0xf08a2c });
  room.addStringLights(-5.2, -4.35, 5.2, -4.35, 2.65, { count: 18, sag: 0.4 });
  // living corner
  room.place('rug', -3.1, -1.6, 0, { scale: 1.7 });
  room.place('tv', -3.1, -4.05, 0);
  room.place('sofa', -3.1, -0.4, Math.PI);
  room.place('lamp', -5.0, -3.9, 0);
  room.place('plant', -5.0, 0.6, 0);
  room.place('bookshelf', -5.1, 2.6, P2);
  room.place('bookshelf', -5.1, 3.8, P2);
  room.wallPlace('poster', 'left', -1.8, 1.3); room.wallPlace('poster', 'left', 1.2, 1.3);
  // sleeping corner
  room.place('bed', 4.2, -3.3, 0);
  room.place('lamp', 2.9, -3.9, 0, { scale: 0.7 });
  room.place('rug', 3.9, -1.6, 0.0, { scale: 1.2 });
  room.wallPlace('poster', 'back', 5.0, 1.5);
  // kitchen
  room.place('fridge', 5.05, 0.6, -P2);
  room.place('counter', 5.0, 2.0, -P2); room.place('counter', 5.0, 3.9, -P2);
  room.place('table', 2.6, 2.4, 0);
  room.place('chair', 1.8, 2.4, P2); room.place('chair', 3.4, 2.4, -P2);
  room.place('plant', 0.7, 3.9, 0);
  room.wallPlace('poster', 'right', 0.2, 1.4);
  // reserved free spot for the pet perch (dogs.js) near the back windows
  rec.perch = { x: 0.2, z: -3.5, rot: 0 };
  rec.spots = { perch: rec.perch, bed: { x: 4.2, z: -3.3 }, sofa: { x: -3.1, z: -0.4 }, table: { x: 2.6, z: 2.4 }, window: { x: 0, z: -4.2 } };
  room.addPendant(-1.0, 0.8, { color: 0xffc27a, intensity: 18, distance: 10 });
  room.addPendant(3.4, 1.0, { color: 0xffb060, intensity: 10 });
  room.lights.push({ x: -5.0, z: -3.9, y: 1.7, color: 0xffb35c, intensity: 12, distance: 7 }, { x: 2.9, z: -3.9, y: 1.1, color: 0xff9a6a, intensity: 9, distance: 6 }, { x: -3.1, z: -3.5, y: 1.0, color: 0x7a88ff, intensity: 8, distance: 6 });
  rec.name = own ? 'Your Haight Flat' : (b.name || 'Apartment');

  hotspot(S, 'apt_bed', 4.2, -1.9, 2.4, 'Your bed', 'Sleep / Save', () => {
    sleepMenu({
      title: 'Your bed', where: 'apartment', text: `It's ${G.clock.hour < 12 ? 'morning' : G.clock.hour < 18 ? 'afternoon' : 'evening'}. Sleep, nap, or just save your game?`,
      extra: [{ label: '💾 Save game', fn: () => G.actions && G.actions.save && G.actions.save() }],
    });
  });
  hotspot(S, 'apt_fridge', 4.1, 0.6, 1.9, 'Fridge', 'Look inside', () => {
    const f = G.state.flags, key = `${G.clock.day}`;
    if (f.apt_fridgeDay === key) { toast('Just condiments and a sad lemon.'); return; }
    f.apt_fridgeDay = key;
    if (G.mods.items && G.mods.items.add && G.mods.items.add('lunch_sandwich')) toast('You make a Lunch Sandwich. (Added to your bag)');
    else toast('There is a sandwich in there, but your bag is full.');
  });
  hotspot(S, 'apt_tv', -3.1, -2.5, 2.4, 'TV', 'Watch the news', () => {
    const head = ['Fog expected to roll in over the Sunset District.', 'Sea lions at the pier are reportedly "unbothered".', 'A new pop-up shop opens in the Haight.', 'Streetcar bell festival returns this weekend.'];
    toast('📺 ' + head[(G.clock.day + Math.floor(G.clock.hour)) % head.length]);
    G.advanceTime(0.25);
  });
  if (own && !G.state.flags.items_gift) {
    const gift = new THREE.Group();
    gift.add(box(0, 0.12, 0, 0.36, 0.24, 0.3, 0xf08a2c)); gift.add(box(0, 0.12, 0, 0.06, 0.25, 0.31, 0x6a3aa0)); gift.add(box(0, 0.12, 0, 0.37, 0.25, 0.06, 0x6a3aa0));
    gift.add(sphere(0, 0.28, 0, 0.07, 0.05, 0.07, 0x6a3aa0));
    gift.position.set(2.6, 0.84, 2.4); room.group.add(gift);
    hotspot(S, 'apt_gift', 2.6, 1.6, 2.2, 'Housewarming gift', 'Open the gift', () => {
      const f = G.state.flags; if (f.items_gift) return;
      if (G.mods.items && G.mods.items.add && G.mods.items.add('bubble_cannon')) {
        f.items_gift = true; gift.visible = false; G.log({ icon: '🎁', cat: 'shop', text: 'Opened the housewarming gift: Bubble Cannon' });
        say('Note', '"Welcome to the city! Fog is free, joy is not. Hold it up and press . — D." Inside is a Bubble Cannon!', { portrait: '🎁', tag: 'Gift' });
      }
    });
  }
  return rec;
}

// ---------------------------------------------------------------- hotel
function buildHotel(b, api) {
  const rw = b.key === 'redwood_hotel';
  const S = scaffold(b, api, 15, 11, {
    floor: 'checker', floor1: 0xe9dcc0, floor2: 0x5a3a7a, wall: rw ? 0xb48a5a : 0xcfb9d8, wall2: 0x8a5a3a, style: rw ? 'panel' : 'damask', wainscot: 0x3a1f5a, trim: 0xf1e3c8, door: { x: 0 }, h: 3.6, beamColor: 0x4a2a1a, ceilColor: 0x5a3a3a,
  }, { bg: 0x1d1030, hemiSky: 0xffe6c4, hemiGround: 0x5a3a4a, hemiI: 1.0, dirColor: 0xffdcb0, dirI: 0.85 });
  const { room, rec } = S;
  for (const x of [-4.5, 0, 4.5]) room.addWindow('back', x, { w: 1.2, h: 1.8, y: 0.9, curtain: 0x6a3aa0 });
  room.addWindow('left', -1.5, { curtain: 0xf08a2c }); room.addWindow('right', -1.5, { curtain: 0xf08a2c });
  room.addNeon(rw ? 'REDWOOD' : (b.name || 'HOTEL').toUpperCase().slice(0, 14), 'back', 0, 2.55, 3.4, 0.7, '#ffb347', { px: 512, py: 128, light: false });
  room.place('rug', 0, 1.2, 0, { scale: 3.2 });
  room.place('counter', -1.1, -3.5, 0); room.place('counter', 1.1, -3.5, 0);
  room.place('sofa', -4.6, 1.4, P2); room.place('sofa', 4.6, 1.4, -P2);
  room.place('table', -2.6, 1.4, 0, { collide: true }); room.place('table', 2.6, 1.4, 0);
  room.place('piano', -6.2, -3.6, 0);
  room.place('plant', -6.6, 4.2, 0); room.place('plant', 6.6, 4.2, 0); room.place('plant', 6.6, -4.2, 0);
  room.place('lamp', -6.6, 0.0, 0); room.place('lamp', 6.6, 0.0, 0);
  room.place('bookshelf', 6.9, -2.2, -P2);
  room.wallPlace('poster', 'left', -3.5, 1.5); room.wallPlace('poster', 'left', 3, 1.5);
  // luggage cart
  const cart = new THREE.Group();
  cart.add(box(0, 0.35, 0, 0.9, 0.04, 0.5, 0xd8a030, { metal: 0.6 }));
  for (const sx of [-1, 1]) cart.add(cyl(sx * 0.4, 0.55, 0, 0.012, 1.1, 0xd8a030, { metal: 0.6 }));
  cart.add(box(0, 0.5, 0, 0.5, 0.22, 0.34, 0x6a3aa0)); cart.add(box(-0.1, 0.72, 0, 0.36, 0.2, 0.3, 0xf08a2c));
  cart.position.set(4.2, 0, -2.4); cart.rotation.y = -0.6; room.group.add(cart); room.collider(4.2, -2.4, 1.0, 0.6, -0.6);
  for (const x of [-3.2, 0, 3.2]) room.addPendant(x, 0.6, { color: 0xffd08a, intensity: 18, distance: 11, shade: 0xd8a030, r: 0.34, y: 2.6 });
  room.addStringLights(-7.2, -5.2, 7.2, -5.2, 3.1, { count: 20, sag: 0.4 });
  const price = rw ? 80 : 55 + (hashStr(b.id) % 35);
  const clerkName = rw ? 'Odette Marchand' : 'Night Clerk';
  const rent = () => {
    const P = G.state.player;
    if (P.money < price) { toast(`A room is ${money(price)} — you're short.`); return; }
    say(clerkName, `Room 214 is ready, with a view of the fog. That's ${money(price)} for the night — shall I put that on your card?`, {
      portrait: '🛎️', tag: 'Concierge',
      choices: [{ label: `Pay ${money(price)} & go up`, fn: () => { G.addMoney(-price); toast('🔑 You head up to Room 214.'); sleepMenu({ title: 'Room 214', where: 'hotel', text: 'A plush bed, crisp sheets, a tiny chocolate on the pillow.', portrait: '🛏️' }); } }, { label: 'Maybe later' }],
    });
  };
  person(S, {
    name: clerkName, title: 'Concierge', x: 0, z: -4.3, rot: 0, look: { female: true, outfit: 'suit', top: 0x4a2870, bottom: 0x2e1a4a, hairStyle: 'bun', hair: 0x2a2a33, seed: 21 }, portrait: '🛎️',
    greet: `Welcome to the ${rw ? 'Redwood Hotel' : b.name}. A room is ${money(price)} a night. Interested?`, persona: 'A poised, warm hotel concierge who has seen everything.',
    lines: ['The elevator has opinions, but I\'m told it\'s harmless.', 'Breakfast is served at seven. The pastries are not optional.', 'A guest once checked in with a sea lion. Very polite.'],
    menu: () => [{ label: `Rent a room (${money(price)})`, fn: rent }], actLabel: 'Rent a room', act: rent,
  });
  patrons(S, [{ x: -4.2, z: 3.0, rot: 1.2, name: 'Guest', lines: ['Lovely lobby, isn\'t it?'], title: 'Guest' }, { x: 4.2, z: 3.2, rot: -1.0, name: 'Traveler', lines: ['I came for the cable cars. Stayed for the sourdough.'], title: 'Traveler' }]);
  rec.name = rw ? 'Redwood Hotel' : (b.name || 'Hotel');
  hotspot(S, 'hotel_desk', 0, -2.4, 2.8, rec.name, 'Rent a room', rent);
  return rec;
}

// ---------------------------------------------------------------- apartment lobby / residential home (visitor)
function buildLobby(b, api) {
  const S = scaffold(b, api, 9, 8, {
    floor: 'tile', floor1: 0xd8d0c0, floor2: 0x9a8a78, wall: 0xcbb7a0, wall2: 0xa8957c, style: 'stripes', wainscot: 0x5a3a4a, trim: 0xf6efdd, door: { x: 0 },
  }, { bg: 0x1a1028, hemiI: 0.95 });
  const { room, rec } = S;
  room.addWindow('back', -2.4, { w: 1.1 }); room.addWindow('back', 2.4, { w: 1.1 });
  room.place('rug', 0, 0.2, 0, { scale: 1.8 });
  room.place('sofa', 0, -2.9, 0); room.place('plant', -3.6, -3.2, 0); room.place('plant', 3.6, 3.0, 0); room.place('table', -2.2, 0.8, 0); room.place('chair', -3.2, 0.8, P2);
  room.place('lamp', 3.6, -3.2, 0); room.place('shelf', 3.9, 0.6, -P2);
  for (let i = 0; i < 8; i++) { const m = box(-4.4, 0.9 + (i % 4) * 0.26, -0.3 + Math.floor(i / 4) * 0.4, 0.08, 0.22, 0.3, i % 2 ? 0xb8bcc8 : 0xd8a030, { metal: 0.6, rough: 0.4 }); room.group.add(m); }
  room.wallPlace('poster', 'back', 0, 1.6);
  room.addPendant(0, 0, { color: 0xffd08a, intensity: 14 });
  const lines = ['The mailboxes here are always full of menus.', 'Someone in 3B is learning the cello. We\'re all rooting for them.', 'Quiet building. Thin walls, though.'];
  person(S, { name: ['Mr. Okonkwo', 'Ms. Brandt', 'Dani'][hashStr(b.id) % 3], title: 'Neighbor', x: -1.6, z: -0.5, rot: 0.6, look: { seed: hashStr(b.id) % 99 }, lines, portrait: '🧑', persona: 'A friendly apartment neighbor.' });
  rec.name = b.name || 'Apartment Lobby';
  return rec;
}

function buildGeneric(b, api) {
  const S = scaffold(b, api, 10, 8, { floor: 'wood', wall: 0xd0b890, style: 'plain', door: { x: 0 } });
  const { room, rec } = S;
  room.addWindow('back', 0, { w: 1.5 });
  room.place('rug', 0, 0, 0, { scale: 1.6 }); room.place('sofa', 0, -2.9, 0); room.place('plant', -3.8, -3.1, 0); room.place('lamp', 3.8, -3.1, 0); room.place('table', 2.5, 0.5, 0);
  room.addPendant(0, 0, { color: 0xffd08a, intensity: 14 });
  person(S, { name: 'Local', title: 'Neighbor', x: -2, z: 0, rot: 1, look: { seed: hashStr(b.id) % 99 }, lines: ['Welcome in. Mind the fog on your shoes.'], portrait: '🙂' });
  rec.name = b.name || 'Inside';
  return rec;
}

// ---------------------------------------------------------------- police, museum, gym
function buildPolice(b, api) {
  const S = scaffold(b, api, 12, 9, { floor: 'tile', floor1: 0xc8ccd8, floor2: 0x8a92a8, wall: 0x8fa3c4, wall2: 0x6a7a9a, style: 'plain', wainscot: 0x24345a, trim: 0xe8ecf4, door: { x: 0 } }, { bg: 0x101830, hemiSky: 0xdce8ff, hemiGround: 0x3a3a5a, hemiI: 1.0, dirColor: 0xdde8ff, dirI: 0.9 });
  const { room, rec } = S;
  room.addWindow('left', 0, { curtains: false }); room.addWindow('right', 0, { curtains: false });
  room.addSign('SFPD', 'back', 0, 2.2, 2.0, 0.8, { bg: '#24345a', fg: '#e8ecf4', border: '#d8a030', px: 256, py: 100 });
  room.place('counter', -1.1, -2.4, 0); room.place('counter', 1.1, -2.4, 0);
  room.place('shelf', -5.0, -3.9, 0); room.place('table', -4.0, 2.4, 0); room.place('chair', -4.8, 2.4, P2); room.place('chair', -3.2, 2.4, -P2);
  room.place('plant', 5.2, -3.8, 0); room.place('plant', 5.2, 3.6, 0);
  room.wallPlace('poster', 'right', -2.5, 1.4); room.wallPlace('poster', 'right', 2.5, 1.4);
  for (const x of [-2.5, 2.5]) room.addPendant(x, 0.5, { color: 0xe8f0ff, intensity: 14, shade: 0x8a92a8 });
  person(S, {
    name: 'Officer Reyes', title: 'Desk Officer', x: 0, z: -3.3, rot: 0, look: LOOKS.officer, portrait: '👮',
    greet: 'SFPD Northern. If it\'s about the sea lions, yes, we know. They\'re not breaking any laws.', lines: ['Park your tent somewhere with a little more discretion, eh?', 'Lost and found is the bin behind me. Mostly umbrellas.', 'Stay safe out there. And mind the crosswalks.'], persona: 'A dry-witted desk cop.',
  });
  rec.name = b.name || 'Police Station';
  return rec;
}

function buildMuseum(b, api) {
  const S = scaffold(b, api, 14, 11, { floor: 'checker', floor1: 0xe8e0d4, floor2: 0xbfb4a4, wall: 0xe8dcc4, wall2: 0xc8b898, style: 'plain', wainscot: 0x7a3a4a, trim: 0xfaf4ea, door: { x: 0 }, h: 3.8 }, { bg: 0x1a1224, hemiSky: 0xfff0dc, hemiGround: 0x5a4a5a, hemiI: 1.05, dirColor: 0xfff0d8, dirI: 0.9 });
  const { room, rec } = S;
  for (const z of [-2.5, 2.5]) { room.addWindow('left', z, { w: 1.2, h: 2.0, y: 0.8, curtains: false }); room.addWindow('right', z, { w: 1.2, h: 2.0, y: 0.8, curtains: false }); }
  const exhibits = [
    { x: -3.6, z: -1.2, c: 0xf08a2c, t: 'A hand-painted cable-car bell, 1889. Still rings in D-flat.' },
    { x: 0, z: -1.2, c: 0x6a3aa0, t: 'A real fog horn from the bay. Dozens of captains were annoyed by it.' },
    { x: 3.6, z: -1.2, c: 0x9bd04a, t: 'A painted-lady doorknob collection. Faceted glass throws rainbows at noon.' },
    { x: -3.6, z: 2.4, c: 0x4fb59a, t: 'A glass fishing float that drifted all the way from Japan in 1952.' },
    { x: 3.6, z: 2.4, c: 0xd8a030, t: 'A Gold Rush coin. The guide says: "Please do not lick the exhibits."' },
  ];
  const here = b.name || 'Garden Museum', park = b.key === 'museum_gg';
  exhibits.forEach((e, i) => {
    const p = pedestal(1.0); p.position.set(e.x, 0, e.z); room.group.add(p); room.collider(e.x, e.z, 0.85, 0.85, 0);
    const o = glowSphere(e.x, 1.25, e.z, 0.17, e.c); room.group.add(o);
    room.lights.push({ x: e.x, z: e.z, y: 1.6, color: e.c, intensity: 6, distance: 4 });
    hotspot(S, 'museum_ex' + i, e.x, e.z + 1.2, 1.8, 'Exhibit', 'Look closer', () => say('Placard', e.t, { portrait: '🖼️', tag: here }));
  });
  const arcade = /arcade/i.test(here);
  if (arcade) for (const x of [-4.5, -1.5, 1.5, 4.5]) room.wallPlace('poster', 'back', x, 1.4, { scale: 1.6 });
  else rec.dispose = hangPaintings(S, hangingFor(here), [
    ...[-4.5, -1.5, 1.5, 4.5].map(x => ({ x, z: -5.38, rot: 0, maxW: 2.1, maxH: 1.6 })),
    { x: -6.88, z: 0, rot: P2, maxW: 2.0, maxH: 1.6 }, { x: 6.88, z: 0, rot: -P2, maxW: 2.0, maxH: 1.6 },
  ]);
  room.place('plant', -6.2, -4.5, 0); room.place('plant', 6.2, -4.5, 0); room.place('sofa', 0, 3.6, Math.PI);
  room.addPendant(-3, 0, { color: 0xfff0d0, intensity: 14, shade: 0xd8a030, r: 0.34, y: 2.8 }); room.addPendant(3, 0, { color: 0xfff0d0, intensity: 14, shade: 0xd8a030, r: 0.34, y: 2.8 });
  person(S, { name: 'Guide Wren', title: 'Museum Guide', x: 0.4, z: 3.8 - 2.2, rot: 2.6, look: { female: true, outfit: 'suit', top: 0x7a3a4a, hairStyle: 'bob', seed: 77, accessories: ['glasses'] }, portrait: '🎟️',   lines: ['Every piece here was donated by someone who ran out of shelf space.', park ? 'The buffalo paddock outside has a better view, honestly.' : 'Small collection, big opinions. That\'s the house style.', 'Please keep your voice at an inside-voice level. Thank you.'] });
    rec.name = here;
  return rec;
}

// Bench stations against the right wall (head end toward the wall); BENCH_HIPS is where the lifter's hips go, in station space.
const GYM_BENCH_X = 4.4, GYM_BENCH_ZS = [-2.6, -0.4, 1.8], BENCH_HIPS = -0.12, BAR_REST = { y: 1.014, z: -0.74 }, WORKOUT_SEC = 5.5;
function buildGym(b, api) {
  const S = scaffold(b, api, 12, 9, { floor: 'concrete', floor1: 0x4a4a5a, wall: 0x6a3aa0, wall2: 0x4a2870, style: 'stripes', wainscot: 0x2e1a4a, trim: 0xf08a2c, door: { x: 0 }, beamColor: 0x2a2a3a }, { bg: 0x140a24, hemiSky: 0xe8d8ff, hemiGround: 0x3a2a5a, hemiI: 1.0, dirColor: 0xffe0c8 });
  const { room, rec } = S;
  room.addWindow('right', 0, { w: 2.0, curtains: false }); room.addWindow('back', 3, { curtains: false });
  room.addNeon('NO EXCUSES', 'back', -2.5, 2.3, 3.0, 0.8, '#f08a2c');
  room.place('rug', -2.5, 1.0, 0, { scale: 2.2 });
  // station space -> room space: station +z (toward the feet) points along room -x
  const st2room = (z0, sz) => ({ x: GYM_BENCH_X - sz, z: z0 });
  const stations = GYM_BENCH_ZS.map(z => {
    room.place('benchpress', GYM_BENCH_X, z, -P2, { collide: false });
    const r = st2room(z, BAR_REST.z), bar = room.place('barbell', r.x, z, -P2, { collide: false, y: BAR_REST.y });
    return { z, bar, col: room.collider(GYM_BENCH_X + 0.3, z, 1.5, 1.5, 0), hips: st2room(z, BENCH_HIPS), foot: st2room(z, 1.25) };
  });
  room.place('dumbbellrack', 0, -4.05, 0);
  room.place('shelf', -4.2, -4.0, 0); room.place('plant', 5.4, 3.8, 0);
  { const m = mirror(3.2, 1.9); m.position.set(0, 0.4, -4.45); room.group.add(m); }
  room.addPendant(-2, 0, { color: 0xffe8d0, intensity: 14 }); room.addPendant(2.5, 0, { color: 0xe8d8ff, intensity: 12 });

  // workouts: a few seconds of animation, then a fade that skips the hour
  const mat = { hips: { x: -2.5, z: 1.0 }, foot: { x: -2.5, z: 2.2 }, heading: Math.PI };
  let W = null;
  const _h = new THREE.Vector3(), _h2 = new THREE.Vector3();
  const pin = () => {
    const P = G.player, h = W.spot.hips, w = S.api.world(h.x, h.z);
    P.pos.set(w.x, rec.floorY || 0, w.z); P.heading = W.heading; P.vx = P.vz = 0; P.speed = 0;
    P.obj.position.copy(P.pos); P.obj.rotation.y = P.heading;
  };
  const finish = () => {
    if (!W) return;
    const w0 = W; W = null;
    if (w0.spot.col) { w0.spot.col.w = w0.spot.col.d = 1.5; const r = st2room(w0.spot.z, BAR_REST.z); w0.spot.bar.position.set(r.x, BAR_REST.y, w0.spot.z); }
    const P = G.player; if (P.lockReason === 'gym') P.unlock();
    return w0;
  };
  const startWorkout = (spot, kind) => {
    const P = G.player;
    if (W || P.locked || P.vehicle) return;
    W = { spot, kind, t: 0, done: false, heading: kind === 'bench' ? -P2 : mat.heading };
    if (spot.col) spot.col.w = spot.col.d = 0; // the lifter lies inside the bench footprint
    P.dancing = false; P.lock('gym', kind); pin();
  };
  rec.update = dt => {
    if (!W) return;
    W.t += dt; pin();
    if (W.kind === 'bench') {
      const u = G.player.obj.userData, k = Math.min(1, W.t / 0.5);
      G.player.obj.updateMatrixWorld(true);
      u.handL.getWorldPosition(_h); u.handR.getWorldPosition(_h2); _h.add(_h2).multiplyScalar(0.5);
      room.group.worldToLocal(_h);
      const r = st2room(W.spot.z, BAR_REST.z), bar = W.spot.bar;
      bar.position.set(r.x + (_h.x - r.x) * k, BAR_REST.y + (_h.y - BAR_REST.y) * k, W.spot.z + (_h.z - W.spot.z) * k);
    }
    if (W.t > WORKOUT_SEC && !W.done) {
      W.done = true;
      fade(() => {
        const w0 = finish(); if (!w0) return;
        G.advanceTime(1); const n = G.state.stats.workouts = (G.state.stats.workouts || 0) + 1;
        const f = S.api.world(w0.spot.foot.x, w0.spot.foot.z); G.player.teleport(f.x, f.z, w0.heading + Math.PI, rec.floorY || 0);
        toast(WORKOUT_MSG[n % WORKOUT_MSG.length]);
      }, 500);
    }
  };
  rec.dispose = () => { finish(); };

  person(S, { name: 'Coach Dee', title: 'Trainer', x: -2.5, z: -1.0, rot: 0.3, look: { female: true, outfit: 'hoodie', top: 0xf08a2c, hairStyle: 'ponytail', seed: 33 }, portrait: '🏋️', lines: ['Hydrate! And don\'t skip leg day — the hills will find out.', 'Nobody ever regretted a workout. Except the burpees.', 'Benches are free. Spot yourself responsibly.'], menu: () => [{ label: 'Stretch on the mat (1 hour)', fn: () => startWorkout(mat, 'stretch') }] });
  hotspot(S, 'gym_mat', mat.hips.x, mat.hips.z, 2.2, 'Workout mat', 'Stretch (1 hr)', () => startWorkout(mat, 'stretch'));
  stations.forEach((s, i) => hotspot(S, 'gym_bench' + i, s.foot.x, s.z, 1.3, 'Weight bench', 'Bench press (1 hr)', () => startWorkout(s, 'bench')));
  rec.name = b.name || 'Gym';
  return rec;
}
const WORKOUT_MSG = ['💪 One solid hour at the gym. You feel stronger (and hungrier).', '💪 Good session. Tomorrow\'s stairs will have opinions.', '💪 Hour well spent. The hills of SF tremble slightly.'];

export function registerBuiltins(reg) {
  const R = (n, f) => reg(n, f, { builtin: true });
  R('home', buildApartment); R('apartment', (b, api) => (b.key === 'player_apartment' ? buildApartment(b, api) : buildLobby(b, api)));
  R('hotel', buildHotel); R('generic', buildGeneric);
  R('police', buildPolice); R('museum', buildMuseum); R('gym', buildGym);
  R('gallery', buildGallery); R('oregon_coffee', buildOregonCoffee); R('noodle_house', buildNoodleHouse); R('icecream', buildIceCream);
  for (const k of ['shop', 'cafe', 'bakery', 'bookstore']) R(k, buildShop);
  R('pawn', buildPawn); R('electronics', buildElectronics);
  R('bar', buildBar); R('cardroom', buildCardroom); R('library', buildLibrary); R('comedy', buildComedy); R('startup', buildStartup); R('conference', buildConference);
  R('uni_library', buildUniLibrary); R('music_school', buildMusicSchool); R('uni_hall', buildUniHall); R('smoothie', buildSmoothie);
}
