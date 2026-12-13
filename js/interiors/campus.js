// The University of the City (Lone Mountain Green): library with Don Quixote, School of Music + Music Lab,
// Mission Hall (classrooms + Padre Whidbey's office) and Jungle Juice Smoothies.
import * as THREE from 'three';
import { G, bus, hashStr, money, el } from '../core.js';
import { toast, openModal } from '../ui.js';
import { scaffold, person, hotspot, box, cyl, sphere, glowSphere, glowBox, plaque, bookCover } from './kit.js';
import { NewarkEngine, BEAT_CHOICES, makeBeat, NEWARK_BARS } from '../music/newark.js';
import { PortlandJazzEngine, GROOVES, LEADS, PROGRESSIONS } from '../music/portland.js';
import { keyName } from '../music/scaffold.js';

const P2 = Math.PI / 2;
const pick = a => a[Math.floor(Math.random() * a.length)];
const playerName = () => (G.state && G.state.player && G.state.player.name) || 'friend';
const award = (flag, icon, text, msg) => {
  const f = G.state.flags; if (f[flag]) return;
  f[flag] = true; G.state.stats.points = (G.state.stats.points || 0) + 5;
  toast(`${icon} ${msg} +5 points`); G.log({ icon, cat: 'place', text, pts: 5 });
};

const MAJORS = ['Econ Student', 'Music Major', 'Business Student', 'Grad Student', 'Comp Lit Major', 'Pre-Law Student'];
const STUDENT_LINES = [
  'Midterms are next week. I live here now.', 'Have you tried the mango one at Jungle Juice? Life-changing. Or at least week-changing.',
  'Professor Whidbey cold-calls. Be ready to defend a pricing strategy at any moment.', 'The fountain is the unofficial study group meeting spot.',
  'The library has a Don Quixote on the lectern. I\'m on chapter one. For the third time.', 'Somebody in the music building made a beat out of the campanile bells.',
  'Lone Mountain fog is free air conditioning.', 'I came here for the business school and stayed for the view from the hill.',
];
/** Seated / standing students with backpacks. spots: {x, z, rot, pose, y, title, lines} */
function students(S, spots) {
  spots.forEach((s, i) => {
    const h = hashStr((S.b.id || 'uni') + ':' + i), female = h % 2 === 0;
    person(S, {
      name: s.name || ['Ana', 'Dev', 'Priya', 'Marcus', 'Lin', 'Tomas', 'Zoe', 'Kofi', 'Hana', 'Ravi'][h % 10], title: s.title || MAJORS[h % MAJORS.length],
      x: s.x, z: s.z, rot: s.rot || 0, pose: s.pose || 'stand', y: s.y || 0, turn: 0.5, interact: s.talk !== false,
      look: { female, outfit: ['casual', 'hoodie', 'hipster', 'casual', 'coat'][h % 5], accessories: s.pose === 'sit' ? [] : ['backpack'], hat: null, seed: 300 + h % 600 },
      lines: s.lines || STUDENT_LINES, persona: 'A busy, friendly university student at the University of the City on Lone Mountain.',
    });
  });
}

// ---------------------------------------------------------------- library + Don Quixote
const QUIXOTE = [
  'In a village of La Mancha, the name of which I have no desire to call to mind, there lived not long since one of those gentlemen that keep a lance in the lance-rack, an old buckler, a lean hack, and a greyhound for coursing. An olla of rather more beef than mutton, a salad on most nights, scraps on Saturdays, lentils on Fridays, and a pigeon or so extra on Sundays, made away with three-quarters of his income. The rest of it went in a doublet of fine cloth and velvet breeches and shoes to match for holidays, while on week-days he made a brave figure in his best homespun.',
  'He had in his house a housekeeper past forty, a niece under twenty, and a lad for the field and market-place, who used to saddle the hack as well as handle the bill-hook. The age of this gentleman of ours was bordering on fifty; he was of a hardy habit, spare, gaunt-featured, a very early riser and a great sportsman. They will have it his surname was Quixada or Quesada (for here there is some difference of opinion among the authors who write on the subject), although from reasonable conjectures it seems plain that he was called Quexana. This, however, is of but little importance to our tale; it will be enough not to stray a hair\'s breadth from the truth in the telling of it.',
  'You must know, then, that the above-named gentleman whenever he was at leisure (which was mostly all the year round) gave himself up to reading books of chivalry with such ardour and avidity that he almost entirely neglected the pursuit of his field-sports, and even the management of his property.',
];
const QUIXOTE_URL = 'https://standardebooks.org/ebooks/miguel-de-cervantes-saavedra/don-quixote/john-ormsby';
export function readQuixote() {
  const body = el('div', {},
    bookCover(QUIXOTE_URL, 'Don Quixote', 'Miguel de Cervantes · tr. John Ormsby', { bg: '#7a2a2a' }),
    el('div', { class: 'fine' }, 'Miguel de Cervantes · tr. John Ormsby (1885) · Public domain'),
    el('h4', {}, 'Chapter I'),
    el('div', { class: 'fine' }, 'Which treats of the character and pursuits of the famous gentleman Don Quixote of La Mancha'),
    ...QUIXOTE.map(p => el('p', {}, p)),
    el('p', {}, 'Summary: A country gentleman reads so many tales of knights that he renames himself Don Quixote, polishes up his great-grandfather\'s armor, names his bony horse Rocinante, and rides out to right the world\'s wrongs. With the practical farmer Sancho Panza as his squire, he charges windmills he takes for giants and turns every inn into a castle, an adventure that is funny, sad and strangely noble.'),
    el('p', { class: 'fine' }, 'A sticky note from the library staff: "Featured book of the term. Yes, the windmills are in Chapter VIII. No, you may not skip ahead."'),
    el('p', { class: 'fine' }, el('a', { href: QUIXOTE_URL, target: '_blank', rel: 'noopener' }, '📖 Read the whole Ormsby translation free at Standard Ebooks')));
  award('items_readQuixote', '📚', 'Read "Don Quixote" at the University of the City library', 'You read the opening of Don Quixote.');
  openModal('Don Quixote', body, { buttons: [{ label: 'Put it back' }] });
}
const UNI_STACKS = [
  { t: 'Don Quixote', a: 'Miguel de Cervantes', d: 'Featured this term. The knight, the squire, the windmills. On the lectern.', url: QUIXOTE_URL },
  { t: 'The Wealth of Nations', a: 'Adam Smith', d: 'Heavily annotated by a generation of econ students. Somebody drew a pin factory in the margin.', url: 'https://standardebooks.org/ebooks/adam-smith/the-wealth-of-nations' },
  { t: 'Price Theory on a Hill', a: 'P. Whidbey', d: 'Lecture notes from the business school, bound and slightly coffee-stained.' },
  { t: 'Counterpoint for Night Owls', a: 'I. Brooks', d: 'A School of Music primer on writing two melodies that get along.' },
  { t: 'Fog Belt Ecology', a: 'R. Tanaka', d: 'Why the west side is grey in July and why the trees don\'t mind.' },
  { t: 'Lakes, Loons & Lutefisk', a: 'K. Lindgren', d: 'A Minnesota travel guide. Someone has checked it out forty times. (It was Jill.)' },
];
function browseUniStacks() {
  const body = el('div', {});
  for (const s of UNI_STACKS) body.append(el('div', { class: 'card' }, s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener', title: 'Read it free at Standard Ebooks (new tab)', style: 'color:inherit' }, el('b', {}, '📖 ' + s.t)) : el('b', {}, s.t), el('span', { class: 'fine' }, ' — ' + s.a), el('div', { class: 'fine' }, s.d)));
  openModal('University Library Stacks', body, { buttons: [{ label: 'Close' }] });
}

// ---------------------------------------------------------------- photo archives: the coyote bounty
// Any in-game photo (point and shoot, vintage camera, drone, pause-menu screenshot) with a recognisable coyote in it pays
// Each recognisable coyote pays once per batch: repeat shots of the same animal are ignored until the player checks in
// with Theo at the library, which starts a new batch (ar.batch).
export const COYOTE_BOUNTY = 500, COYOTE_POINTS = 10;
const archive = () => {
  const ar = G.state.flags.coyoteArchive || (G.state.flags.coyoteArchive = { photos: 0, paid: 0, unmentioned: 0 });
  if (ar.batch == null) ar.batch = 1;
  return ar;
};
export function coyotePhoto(cam) {
  const A = G.mods.animals; if (!A || !A.inPhoto || !G.state) return 0;
  const seen = A.inPhoto('coyote', cam);
  if (!seen.length) return 0;
  const ar = archive(), fresh = seen.filter(a => a.paidBatch !== ar.batch);
  if (!fresh.length) { toast('📷 The archive already has this coyote. Check in with Theo at the Cervantes Library before it counts again.'); return 0; }
  for (const a of fresh) a.paidBatch = ar.batch;
  const n = fresh.length;
  const pay = n * COYOTE_BOUNTY, pts = n * COYOTE_POINTS;
  ar.photos += n; ar.paid += pay; ar.unmentioned += n;
  G.addMoney(pay); G.state.stats.points = (G.state.stats.points || 0) + pts;
  toast(`📷 ${n > 1 ? `${n} coyotes` : 'Coyote'} documented! The University photo archive sent a ${money(pay)} bounty. +${pts} points`);
  G.log({ icon: '🐺', cat: 'place', text: `Photographed ${n > 1 ? `${n} coyotes` : 'a coyote'} for the University of the City photo archive`, money: pay, pts });
  return n;
}
bus.on('photo:taken', e => coyotePhoto(e && e.camera));

function archiveTalk() {
  const ar = archive(), f = G.state.flags;
  if (ar.unmentioned > 0) {
    const n = ar.unmentioned; ar.unmentioned = 0; ar.batch++; f.coyoteBriefed = true;
    return `Your coyote ${n > 1 ? `photos` : 'photo'} came through! ${n > 1 ? `${n} new coyote photos` : 'A new coyote photo'} in the archive, ${money(n * COYOTE_BOUNTY)} sent your way. That makes ${ar.photos} from you so far. Dr. Tanaka in ecology did a little dance. And I've logged them, so the same coyotes count again on your next outing.`;
  }
  if (!f.coyoteBriefed) {
    f.coyoteBriefed = true;
    return `So, the photo archives. The university is documenting coyotes living inside the city: Golden Gate Park, the Presidio, up around Twin Peaks. They're shy, mostly out at dusk and at night, and they bolt if you get close. If you get a clear photo of one, we want it. The archive pays a ${money(COYOTE_BOUNTY)} bounty for every coyote photo, one per coyote until you come back and check in with me. Zoom in; a grey dot on a hill doesn't count.`;
  }
  return ar.photos
    ? `${ar.photos === 1 ? 'One of your coyote photos is' : ar.photos + ' of your coyote photos are'} in the archive now. Keep them coming: ${money(COYOTE_BOUNTY)} per coyote, and the same coyote counts again once you've checked in with me. Golden Gate Park and the Presidio at dusk are your best bet.`
    : `Still hoping for that coyote photo! Golden Gate Park, the Presidio or Twin Peaks, around dusk or after dark. ${money(COYOTE_BOUNTY)} per photo, and zoom in so we can see it's not somebody's husky.`;
}

export function buildUniLibrary(b, api) {
  const S = scaffold(b, api, 18, 14, {
    floor: 'wood', floor1: 0x8a6440, floor2: 0x6a4a30, wall: 0xe6dcc8, wall2: 0xcfc2a8, style: 'panel', trim: 0xf6efdd, door: { x: 0 }, h: 5, beamColor: 0x6a5a48, ceilColor: 0xe8e0d0,
  }, { bg: 0x1a1612, hemiSky: 0xfff4dc, hemiGround: 0x5a4a3a, hemiI: 1.05, dirColor: 0xfff0d0, dirI: 0.85 });
  const { room, rec } = S, hw = 9, hd = 7;
  for (const x of [-5.5, 0, 5.5]) room.addWindow('back', x, { w: 1.5, h: 2.8, y: 1.5, curtain: 0x2a4a6a, plant: false });
  for (let i = 0; i < 15; i++) { const x = -8.1 + i * 1.15; if (Math.abs(x) < 1.1 || Math.abs(x - 5.5) < 1.1 || Math.abs(x + 5.5) < 1.1) continue; room.place('bookshelf', x, -hd + 0.3, 0); }
  for (let i = 0; i < 8; i++) { room.place('bookshelf', -hw + 0.3, -5.2 + i * 1.15, P2); room.place('bookshelf', hw - 0.3, -5.2 + i * 1.15, -P2); }
  for (const x of [-5.4, 5.4]) for (let i = 0; i < 3; i++) { room.place('bookshelf', x - 0.2, -3.6 + i * 1.1, P2, { shrink: 1 }); room.place('bookshelf', x + 0.2, -3.6 + i * 1.1, -P2, { shrink: 1 }); }
  room.place('rug', 0, 0.2, 0, { scale: 3 });
  // long reading tables with green lamps
  for (const tx of [-2.6, 2.6]) for (const tz of [1.6, 4.0]) {
    room.place('table', tx, tz, 0); room.place('chair', tx - 0.9, tz, P2); room.place('chair', tx + 0.9, tz, -P2);
    room.group.add(box(tx, 0.8, tz, 0.05, 0.25, 0.05, 0xc8a050, { metal: 0.6, rough: 0.4 }), glowSphere(tx, 0.98, tz, 0.08, 0xa8ffb0));
  }
  // featured book: Don Quixote on a lectern under a little brass lamp
  const lec = new THREE.Group();
  lec.add(box(0, 0.55, 0, 0.55, 1.1, 0.45, 0x4a2a1c)); const top = box(0, 1.14, 0, 0.75, 0.05, 0.55, 0x6a3a28); top.rotation.x = -0.35; lec.add(top);
  lec.add(box(-0.13, 1.18, 0, 0.24, 0.03, 0.36, 0xf6efdd).rotateX(-0.35)); lec.add(box(0.13, 1.18, 0, 0.24, 0.03, 0.36, 0xf3e8d0).rotateX(-0.35));
  lec.add(glowSphere(0, 1.55, -0.1, 0.07, 0xffd08a));
  lec.position.set(0, 0, -2.0); room.group.add(lec); room.collider(0, -2.0, 0.8, 0.6, 0);
  const pl = plaque('FEATURED BOOK\nDON QUIXOTE\nCervantes', 1.1, 0.55, { bg: '#7a1f2a', fg: '#ffe8c0', border: '#d8a030' }); pl.position.set(0, 0.7, -1.76); room.group.add(pl);
  room.lights.push({ x: 0, z: -2.0, y: 1.8, color: 0xffd08a, intensity: 12, distance: 6 });
  // windmill model next to the lectern (a wink at chapter VIII)
  const mill = new THREE.Group(); mill.add(cyl(0, 0.45, 0, 0.16, 0.9, 0xf1e3c8)); mill.add(box(0, 0.98, 0, 0.36, 0.16, 0.36, 0x7a3a2a));
  for (let k = 0; k < 4; k++) { const s = box(0, 0, 0, 0.06, 0.6, 0.01, 0xd8c8a0); s.position.set(Math.sin(k * P2) * 0.3, 0.95 + Math.cos(k * P2) * 0.3, 0.2); s.rotation.z = -k * P2; mill.add(s); }
  mill.position.set(1.2, 0, -2.0); room.group.add(mill); room.collider(1.2, -2.0, 0.4, 0.4);
  // circulation desk
  room.place('counter', 5.2, 3.6, 0); room.place('counter', 7.2, 3.6, 0);
  room.group.add(box(6.2, 1.0, 3.5, 0.4, 0.3, 0.3, 0x2a2a33), glowBox(6.2, 1.02, 3.66, 0.34, 0.22, 0.01, 0x9ad0ff));
  room.place('plant', -hw + 0.8, hd - 0.8, 0); room.place('plant', hw - 0.8, hd - 0.8, 0); room.place('lamp', -hw + 0.9, 5.0, 0);
  for (const x of [-5, 0, 5]) for (const z of [-2.5, 2.5]) room.addPendant(x, z, { color: 0xfff0c8, intensity: 14, distance: 11, shade: 0x2a4a3a, r: 0.32, y: 3.6 });
  room.addSign('UNIVERSITY OF THE CITY\nLIBRARY', 'back', 0, 4.45, 4.6, 0.8, { bg: '#2a3a52', fg: '#f6efdd', border: '#c8a050', px: 512, py: 96, fs: 34 });
  person(S, {
    name: 'Marisol Ibarra', title: 'Head Librarian', x: 6.2, z: 4.7, rot: Math.PI, look: { female: true, outfit: 'coat', top: 0x8a3a4a, bottom: 0x2c2c3a, hairStyle: 'bob', hair: 0x2e1d14, accessories: ['glasses', 'scarf'], seed: 41 }, portrait: '📚',
    greet: () => `Welcome to the University library, ${playerName()}. Our featured book this term is Don Quixote, the very first modern novel, some say. It's on the lectern.`,
    persona: 'Marisol Ibarra, head librarian at the University of the City. Warm, precise and a little theatrical about Don Quixote, which she has read in Spanish and in the public-domain Ormsby translation. She loves helping students find sources.',
    lines: ['Don Quixote came out in two parts, 1605 and 1615. Cervantes got so annoyed by an unauthorized sequel that he mocked it inside the real Part Two.', 'The Ormsby translation is from 1885, public domain, and still one of my favorites.', 'Quiet floor upstairs, group study by the fountain. That\'s the treaty.', 'If a student asks for "the windmill book," I know exactly what they mean.'],
    topics: { 'quixote|cervantes|mancha|sancho|windmill|rocinante': 'Don Quixote, by Miguel de Cervantes: a man reads so many romances he decides to become a knight. Read the opening at the lectern; it\'s a delight.', 'study|exam|quiet': 'Study rooms are first come, first served. Bring snacks only if you share them with me.' },
    menu: () => [{ label: '📖 Read Don Quixote', fn: readQuixote }, { label: '📚 Browse the stacks', fn: browseUniStacks }],
  });
  person(S, {
    name: 'Theo Park', title: 'Assistant Librarian · Photo Archives', x: -7.2, z: 0.8, rot: P2, look: { female: false, outfit: 'hipster', top: 0x3a6a5a, hairStyle: 'curly', hair: 0x1b1411, hat: null, seed: 77 }, portrait: '🗂️',
    greet: () => archive().unmentioned > 0 ? `${playerName()}! I was hoping you'd come by. ${archiveTalk()}` : 'Oh, hey! Sorry, I was shelving. Everything from A to Q is in order. Q to Z is... aspirational.',
    persona: `Theo Park, assistant librarian who also runs the university photo archives, and part-time grad student in comparative literature. Chatty, nerdy and fond of Sancho Panza. The archive is documenting coyotes in Golden Gate Park, the Presidio and Twin Peaks, and pays a $${COYOTE_BOUNTY} bounty for each coyote photo.`,
    lines: ['Sancho Panza is the real hero of Don Quixote. Fight me. Quietly. It\'s a library.', 'We get a lot of econ students in here at 2 a.m. They are very polite and very tired.', 'Fun fact: the fountain outside was here long before the campus. They built the whole quad around it.'],
    topics: { 'sancho|quixote': 'Sancho\'s the realist and Quixote\'s the dreamer, and they slowly rub off on each other. Best friendship in literature.', 'coyote|photo|archive|bounty|picture': () => archiveTalk() },
    menu: () => [{ label: '📷 Photo archives', keep: true, fn: c => c.set(archiveTalk(), [{ label: '📚 Browse the stacks', fn: browseUniStacks }, { label: 'Bye' }]) }, { label: '📚 Browse the stacks', fn: browseUniStacks }],
  });
  room.group.add(box(-7.3, 0.45, 2.0, 0.5, 0.7, 0.9, 0x6a4a30)); room.collider(-7.3, 2.0, 0.5, 0.9);
  students(S, [
    { x: -3.5, z: 1.6, rot: P2, pose: 'sit', y: 0.34, talk: false }, { x: 1.7, z: 1.6, rot: P2, pose: 'sit', y: 0.34 },
    { x: 3.5, z: 4.0, rot: -P2, pose: 'sit', y: 0.34 }, { x: -1.7, z: 4.0, rot: -P2, pose: 'sit', y: 0.34, talk: false },
    { x: -3.6, z: -4.6, rot: Math.PI },
  ]);
  hotspot(S, 'uni_lectern', 0, -1.2, 2.2, 'Don Quixote · Cervantes', 'Read', readQuixote);
  hotspot(S, 'uni_stacks', -6.4, -2.6, 2.6, 'The Stacks', 'Browse', browseUniStacks);
  hotspot(S, 'uni_stacks2', 6.4, -2.6, 2.6, 'The Stacks', 'Browse', browseUniStacks);
  rec.name = b.name || 'University Library';
  return rec;
}

// ---------------------------------------------------------------- School of Music + Music Lab
const LAB_DEFAULTS = {
  newark: { key: 3, bpm: 90, timbre: 0.5, pocket: 'brick', chops: 'staggered', bass: 'anchor', source: 'keys', breakAt: 16 },
  portland: { key: 2, bpm: 92, timbre: 0.55, groove: 'nu-jazz', lead: 'flugel', prog: 0, swing: 0.6 },
};
const LAB = { kind: 'newark', set: { newark: { ...LAB_DEFAULTS.newark }, portland: { ...LAB_DEFAULTS.portland } }, engine: null, engineKind: null };
const LABELS = {
  pocket: 'Break', chops: 'Sample chops', bass: 'Bassline', source: 'Sample source', breakAt: 'Breakdown at bar',
  groove: 'Groove', lead: 'Lead voice', prog: 'Chord chart', swing: 'Swing',
};
const NICE = { brick: 'Brick', basement: 'Basement', platform: 'Platform', staggered: 'Staggered', sparse: 'Sparse', stutter: 'Stutter', anchor: 'Anchor', answer: 'Call & answer', walkup: 'Walk-up', keys: 'Dusty keys', brass: 'Brass stabs', flugel: 'Flugelhorn', vibes: 'Vibraphone', flute: 'Flute', rhodes: 'Rhodes' };

function labTrack() {
  const s = LAB.set.newark;
  return { id: 'uni_lab', title: 'Music Lab session', key: s.key, bpm: s.bpm, timbre: s.timbre, beat: makeBeat('uni_lab', { pocket: s.pocket, chops: s.chops, bass: s.bass, source: s.source, breakAt: s.breakAt }), len: NEWARK_BARS };
}
function labPortland() {
  const s = LAB.set.portland, progs = PROGRESSIONS[s.groove];
  return { key: s.key, bpm: s.bpm, timbre: s.timbre, groove: s.groove, lead: s.lead, progression: progs[Math.min(s.prog, progs.length - 1)], swing: s.swing };
}
export function labPlaying() { return !!LAB.engine; }
export function labStart() {
  const a = G.audio; if (!a) return false;
  a.init(); a.resume();
  if (!a.ready) { toast('Tap anywhere to enable sound, then try again.'); return false; }
  G.mods.parties?.stopMusic?.(0.3, true);
  labStop(0.3, true);
  const e = LAB.kind === 'newark' ? new NewarkEngine(a) : new PortlandJazzEngine(a);
  e.setOutsideMix(22000, 0.55);
  if (LAB.kind === 'newark') e.setTrack(labTrack(), true); else e.setTrack(labPortland(), true);
  e.start();
  LAB.engine = e; LAB.engineKind = LAB.kind;
  G.musicHold = true; a.setDrone(0, 0.8);
  award('uni_musicLab', '🎹', 'Made a track in the Music Lab at the University of the City', 'Your first Music Lab session!');
  return true;
}
export function labStop(fade = 0.8, keepHold = false) {
  if (LAB.engine) { try { LAB.engine.stop(fade); } catch { /* ignore */ } }
  LAB.engine = null; LAB.engineKind = null;
  if (keepHold) return;
  G.musicHold = false;
  const ch = G.state && G.state.flags && G.state.flags.scaffold ? G.state.flags.scaffold.channel : 'sfo';
  if (G.audio && G.audio.ready && (!ch || ch === 'sfo')) G.audio.setDrone(1, 1.5);
}
/** Push the current knob settings into the running engine. `structural` = groove/lead/chart (Portland waits for the next bar). */
function labApply(structural, live = false) {
  const e = LAB.engine; if (!e) return;
  if (LAB.engineKind !== LAB.kind) { labStart(); return; }
  if (LAB.kind === 'newark') {
    // tempo is read every step; key/timbre/beat re-render the sample crate, so only do that on release
    if (live) { if (e.config) e.config.track.bpm = LAB.set.newark.bpm; return; }
    e.setTrack(labTrack(), true); return;
  }
  const s = LAB.set.portland;
  if (structural) e.setTrack(labPortland(), false);
  else { e.setKey(s.key); e.setBpm(s.bpm); e.setTimbre(s.timbre); e.swing = s.swing; }
}

export function openMusicLab() {
  const body = el('div', { class: 'music-lab' });
  const status = el('div', { class: 'fine' });
  const play = el('button', { class: 'btn small primary' });
  const refreshPlay = () => {
    play.textContent = LAB.engine ? '■ Stop' : '▶ Play';
    status.textContent = LAB.engine ? `Playing on ${LAB.kind === 'newark' ? 'Newark Path' : 'Portland Jazz'}. Changes apply live; Scaffold is paused while you jam.` : 'Starts from the house defaults. Hit Play, then turn the knobs.';
  };
  play.onclick = () => { if (LAB.engine) labStop(); else labStart(); refreshPlay(); };
  const engBtns = {};
  const knobs = el('div', {});
  const row = (label, ...kids) => el('div', { style: 'display:flex;align-items:center;gap:8px;margin:6px 0;flex-wrap:wrap' }, el('b', { style: 'min-width:118px;font-size:13px' }, label), ...kids);
  const slider = (label, min, max, step, get, set, fmt, structural = false) => {
    const v = el('span', { class: 'fine', style: 'min-width:48px' }, fmt(get()));
    const inp = el('input', { type: 'range', min, max, step, value: get(), 'aria-label': label, style: 'flex:1;min-width:140px' });
    inp.addEventListener('input', () => { set(Number(inp.value)); v.textContent = fmt(get()); labApply(structural, true); });
    inp.addEventListener('change', () => labApply(structural));
    return row(label, inp, v);
  };
  const select = (field, opts, set, structural = true) => {
    const cur = set[field];
    const sel = el('select', { 'aria-label': LABELS[field] }, ...opts.map(o => { const op = el('option', { value: String(o.v) }, o.t); if (String(o.v) === String(cur)) op.selected = true; return op; }));
    sel.addEventListener('change', () => { const raw = sel.value; set[field] = typeof cur === 'number' ? Number(raw) : raw; if (field === 'groove') { set.prog = 0; const g = GROOVES[raw]; set.bpm = Math.round((g.bpm[0] + g.bpm[1]) / 2); set.swing = g.swing; renderKnobs(); } labApply(structural); });
    return row(LABELS[field], sel);
  };
  const renderKnobs = () => {
    knobs.innerHTML = '';
    const s = LAB.set[LAB.kind];
    const keys = el('div', { style: 'display:flex;flex-wrap:wrap;gap:3px' });
    for (let k = 0; k < 12; k++) keys.append(el('button', { class: 'btn small' + (k === s.key ? ' primary' : ''), style: 'min-width:38px;padding:4px 6px', onclick: () => { s.key = k; renderKnobs(); labApply(false); } }, keyName(k, true)));
    knobs.append(row('Key', keys));
    const [lo, hi] = LAB.kind === 'newark' ? [76, 110] : [72, 136];
    knobs.append(slider('Tempo', lo, hi, 1, () => s.bpm, v => { s.bpm = v; }, v => v + ' bpm'));
    knobs.append(slider('Timbre', 0, 100, 1, () => Math.round(s.timbre * 100), v => { s.timbre = v / 100; }, v => (v < 34 ? 'dark ' : v > 66 ? 'bright ' : 'warm ') + v));
    if (LAB.kind === 'newark') {
      for (const f of ['pocket', 'chops', 'bass', 'source']) knobs.append(select(f, BEAT_CHOICES[f].map(v => ({ v, t: NICE[v] || v })), s));
      knobs.append(select('breakAt', BEAT_CHOICES.breakAt.map(v => ({ v, t: 'bar ' + v })), s));
    } else {
      knobs.append(select('groove', Object.keys(GROOVES).map(v => ({ v, t: GROOVES[v].label })), s));
      knobs.append(select('lead', LEADS.map(v => ({ v, t: NICE[v] || v })), s));
      knobs.append(select('prog', PROGRESSIONS[s.groove].map((_, i) => ({ v: i, t: 'Chart ' + String.fromCharCode(65 + i) })), s));
      knobs.append(slider('Swing', 50, 66, 1, () => Math.round(s.swing * 100), v => { s.swing = v / 100; }, v => v + '%'));
    }
  };
  const setKind = k => { LAB.kind = k; for (const id in engBtns) engBtns[id].className = 'btn small' + (id === k ? ' primary' : ''); renderKnobs(); if (LAB.engine) labApply(true); refreshPlay(); };
  engBtns.newark = el('button', { class: 'btn small', onclick: () => setKind('newark') }, '🚇 Newark Path · sampler beats');
  engBtns.portland = el('button', { class: 'btn small', onclick: () => setKind('portland') }, '🎷 Portland Jazz · live combo');
  const reset = el('button', { class: 'btn small', onclick: () => { LAB.set[LAB.kind] = { ...LAB_DEFAULTS[LAB.kind] }; renderKnobs(); labApply(true); } }, '↺ Defaults');
  const dice = el('button', {
    class: 'btn small', onclick: () => {
      const s = LAB.set[LAB.kind]; s.key = Math.floor(Math.random() * 12); s.timbre = Math.round((0.25 + Math.random() * 0.6) * 100) / 100;
      if (LAB.kind === 'newark') { for (const f of ['pocket', 'chops', 'bass', 'source', 'breakAt']) s[f] = pick(BEAT_CHOICES[f]); s.bpm = 84 + Math.floor(Math.random() * 16); }
      else { s.groove = pick(Object.keys(GROOVES)); const g = GROOVES[s.groove]; s.bpm = g.bpm[0] + Math.floor(Math.random() * (g.bpm[1] - g.bpm[0])); s.lead = pick(LEADS); s.prog = Math.floor(Math.random() * PROGRESSIONS[s.groove].length); s.swing = g.swing; }
      renderKnobs(); labApply(true);
    },
  }, '🎲 Surprise me');
  body.append(
    el('div', { class: 'fine' }, 'The School of Music\'s studio rig runs the same engines as two Scaffold stations. Pick one and play with the knobs.'),
    el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin:8px 0' }, engBtns.newark, engBtns.portland),
    knobs, el('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px' }, play, reset, dice), status);
  setKind(LAB.kind);
  openModal('🎛️ Music Lab', body, { buttons: [{ label: 'Done (keep playing)' }, { label: 'Stop & close', fn: () => labStop() }] });
}

export function buildMusicSchool(b, api) {
  const S = scaffold(b, api, 14, 11, {
    floor: 'wood', floor1: 0x6a5040, floor2: 0x4a3828, wall: 0x2e3440, wall2: 0x262a34, style: 'panel', trim: 0x9aa4b4, door: { x: 0 }, h: 4.2, beamColor: 0x1e222a, ceilColor: 0x262a34,
  }, { bg: 0x0e1018, hemiSky: 0xd8e4ff, hemiGround: 0x2a2a3a, hemiI: 0.9, dirColor: 0xe0e8ff, dirI: 0.7 });
  const { room, rec } = S, hw = 7, hd = 5.5;
  for (const z of [-2.5, 1.5]) room.addWindow('left', z, { w: 1.6, h: 2.2, y: 0.9, curtain: 0x3a4a6a, plant: false });
  room.place('piano', -4.4, -3.4, 0);
  room.place('dj_booth', 4.6, -4.2, 0);
  room.place('djembe', -5.6, 2.2, 0); room.place('bongos', -4.8, 2.8, 0);
  room.place('round_rug', -5.1, 2.4, 0, { scale: 1.2 });
  room.place('sofa', 5.6, 2.2, -P2);
  room.place('plant', hw - 0.7, -hd + 0.8, 0); room.place('plant', -hw + 0.7, hd - 0.8, 0);
  for (const [side, along] of [['back', -6], ['back', -2.4], ['right', -1.6], ['right', 0.4]]) room.wallPlace('poster', side, along, 1.4);
  // Music Lab console: desk, sloped knob panel with glowing knobs, monitor screen and two speakers
  const lab = new THREE.Group();
  lab.add(box(0, 0.4, 0, 2.6, 0.8, 0.9, 0x22262e));
  const panel = box(0, 0.88, -0.05, 2.4, 0.08, 0.7, 0x343a46); panel.rotation.x = 0.28; lab.add(panel);
  const knobCols = [0xff8a2c, 0x7ad0ff, 0xb0ff8a, 0xff7ab8];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) lab.add(glowSphere(-1.0 + c * 0.285, 0.95 - r * 0.045 + 0.06, -0.28 + r * 0.2, 0.035, knobCols[(r + c) % 4]));
  lab.add(box(0, 1.35, -0.38, 1.3, 0.75, 0.06, 0x111111), glowBox(0, 1.35, -0.345, 1.18, 0.64, 0.01, 0x2a5a8a));
  for (const sx of [-1, 1]) { lab.add(box(sx * 1.05, 1.12, -0.3, 0.34, 0.5, 0.32, 0x1a1a1f)); lab.add(cyl(sx * 1.05, 1.06, -0.13, 0.1, 0.02, 0x3a3a44).rotateX(P2)); }
  lab.position.set(0, 0, -4.4); room.group.add(lab); room.collider(0, -4.4, 2.7, 1.0);
  room.lights.push({ x: 0, z: -3.6, y: 1.8, color: 0x7ab0ff, intensity: 12, distance: 6 });
  room.addNeon('MUSIC LAB', 'back', 0, 2.9, 2.6, 0.7, '#7ab0ff');
  room.addSign('SCHOOL OF MUSIC', 'right', 3.4, 2.4, 2.8, 0.6, { bg: '#1e2a3a', fg: '#e8f0ff', border: '#7ab0ff', px: 384, py: 84, fs: 34 });
  for (const x of [-4, 0, 4]) room.addPendant(x, 0.5, { color: 0xe8f0ff, intensity: 13, distance: 10, shade: 0x1e2a3a, r: 0.3, y: 3.1 });
  person(S, {
    name: 'Dr. Imani Brooks', title: 'Music Technology', x: 1.9, z: -3.4, rot: -0.5, look: { female: true, outfit: 'dj', top: 0x2e3a52, hairStyle: 'curly', hair: 0x1b1411, accessories: ['headphones'], seed: 63 }, portrait: '🎛️',
    greet: () => `Welcome to the School of Music! The Music Lab rig runs Newark Path and Portland Jazz. Want to take the knobs, ${playerName()}?`,
    persona: 'Dr. Imani Brooks, professor of music technology at the University of the City. Enthusiastic about sampling, jazz harmony and teaching beginners to trust their ears. She built the Music Lab that runs the Newark Path and Portland Jazz engines.',
    lines: ['Tempo is mood. Drop a beat to 84 and everything starts to sound like a rainy bus ride.', 'Newark Path is all dusty chops and swing; Portland Jazz is a little combo that improvises on whatever chart you hand it.', 'Timbre is just how bright the sound is. Dark for 2 a.m., bright for brunch.', 'Don\'t be scared of the Surprise Me button. Happy accidents built half of music history.'],
    topics: { 'newark|beat|sample|break': 'Newark Path chops up homemade one-shots over a swung break. Try the Platform break with stutter chops.', 'portland|jazz|chord|swing|groove': 'Portland Jazz voice-leads its own chords. Change the chart and it starts a fresh chorus on the next bar.' },
    menu: () => [{ label: '🎛️ Open the Music Lab', fn: openMusicLab }, ...(LAB.engine ? [{ label: '■ Stop the track', fn: () => labStop() }] : [])],
  });
  students(S, [
    { x: -5.6, z: 2.9, rot: Math.PI * 0.9, pose: 'drum', title: 'Percussion Major', lines: ['Three over two, all day long.', 'The djembe is technically school property. Emotionally, it\'s mine.'] },
    { x: -4.4, z: -2.3, rot: Math.PI, title: 'Piano Performance', lines: ['I\'m supposed to be practicing Chopin. I\'ve been playing the same jazz chord for twenty minutes.'] },
    { x: 4.6, z: -3.2, rot: Math.PI, title: 'Production Student', lines: ['Try the Brick break at 88 bpm with the brass stabs. Trust me.'] },
  ]);
  hotspot(S, 'uni_music_lab', 0, -3.3, 2.2, 'Music Lab · Newark Path + Portland Jazz', 'Make music', openMusicLab);
  rec.dispose = () => labStop();
  rec.name = b.name || 'School of Music';
  return rec;
}

// ---------------------------------------------------------------- Mission Hall: classroom + Padre Whidbey's office
const WHIDBEY_MEMORIES = [
  'I still remember your final presentation. You priced a food truck route like it was an airline. The class applauded. I may have applauded too.',
  'You sat second row, left side, every single class. Always with a question nobody else had thought of yet.',
  'You once argued me into a corner on sunk costs. I still use your example in lecture. Without credit, I\'m afraid. Academic tradition.',
  'Remember the case competition in Oakland? You fixed the slide deck on the BART ride over. Won second place. Should have been first.',
  'You were the one who started the tradition of studying at the fountain. Now the whole campus does it.',
];
const WHIDBEY_ADVICE = [
  'Cash flow is oxygen. Profit is the meal. You can skip a meal; you can\'t skip breathing.',
  'Know your customer better than they know themselves, then don\'t be creepy about it.',
  'Every price is a story you tell. Make sure it\'s one you believe.',
  'Opportunity cost is the most underrated idea in business. What are you NOT doing right now?',
  'If two smart people disagree, they usually have different information. Go find the information.',
  'Small, repeatable wins beat one heroic all-nighter. Ask any of my former students. Ask yourself, actually.',
];
const WHIDBEY_ID = 'padre_whidbey';
const whidbeySaved = () => !!(G.mods.apps && G.mods.apps.isContact && G.mods.apps.isContact(WHIDBEY_ID));
function saveWhidbey() {
  const apps = G.mods.apps; if (!apps || !apps.addContact) return;
  apps.addContact({
    id: WHIDBEY_ID, name: 'Padre Whidbey', title: 'Professor of Business', employer: 'University of the City', age: 64,
    interests: ['case studies', 'pricing strategy', 'jazz records', 'the campus fountain'], mood: 'wry', traits: ['warm', 'Socratic', 'wry'], style: 'like a kindly professor',
    district: 'Lone Mountain', raceId: null, lines: WHIDBEY_ADVICE,
    topics: { school: WHIDBEY_MEMORIES[0], padre: '"Padre"? A student called me that my first year of teaching. It stuck.' },
    bio: `You were ${playerName()}'s business-school professor at the University of the City and still mentor her; you text in short Socratic questions about pricing, strategy and opportunity cost.`,
  }, { greet: true, greetText: 'Padre here. One-thumb texting, be patient. Proud of you, kid. Now: what are you NOT doing right now?' });
}
function readWhiteboard() {
  const body = el('div', {},
    el('p', {}, el('b', {}, 'BUS 210: Strategy on a Hill')),
    el('p', {}, '1) Opportunity cost = the value of the next best alternative.'),
    el('p', {}, '2) Sunk costs are sunk. Do not throw good money after them. (Yes, this means your old scooter.)'),
    el('p', {}, '3) Case for Thursday: a smoothie shop near a campus. Price elasticity of a mango smoothie during finals week?'),
    el('p', { class: 'fine' }, 'Scrawled in the corner: "Office hours: whenever my door is open. — P.W."'));
  openModal('Classroom Whiteboard', body, { buttons: [{ label: 'Close' }] });
}

export function buildUniHall(b, api) {
  const S = scaffold(b, api, 18, 12, {
    floor: 'tile', floor1: 0xd8d0c0, floor2: 0xb8ac98, wall: 0xe8e0cc, wall2: 0xd0c4a8, style: 'plain', wainscot: 0x7a5a3a, trim: 0xf6efdd, door: { x: -2 }, h: 3.6, beamColor: 0x8a7a64, ceilColor: 0xf0ead8, wainscotH: 1.0,
  }, { bg: 0x16141a, hemiSky: 0xfff6e0, hemiGround: 0x5a4a3a, hemiI: 1.05, dirColor: 0xfff0d0, dirI: 0.8 });
  const { room, rec } = S, hw = 9, hd = 6;
  // partition wall between the classroom (west) and Whidbey's office (east), open at the front
  const PX = 3.2;
  room.group.add(box(PX, 1.8, -2.2, 0.18, 3.6, 7.6, 0xe0d6c0)); room.collider(PX, -2.2, 0.3, 7.6);
  room.group.add(box(PX, 0.5, -2.2, 0.2, 1.0, 7.62, 0x7a5a3a));
  const sign = plaque('PROF. PADRE WHIDBEY\nSchool of Business', 1.5, 0.5, { bg: '#2a3a52', fg: '#f6efdd', border: '#c8a050' });
  sign.position.set(PX - 0.1, 2.0, 0.6); sign.rotation.y = -P2; room.group.add(sign);
  // classroom
  for (const z of [-3, 0.5, 3.5]) room.addWindow('left', z, { w: 1.3, h: 1.6, y: 1.1, curtain: 0x7a3a2a });
  room.group.add(box(-3.2, 1.65, -hd + 0.06, 4.4, 1.3, 0.05, 0xf8f8f4), box(-3.2, 0.98, -hd + 0.12, 4.4, 0.05, 0.1, 0x9a9aa4));
  room.addSign('BUS 210 · STRATEGY ON A HILL\nopportunity cost = next best alternative', 'back', -3.2, 1.75, 4.0, 0.8, { bg: '#f8f8f4', fg: '#2a4a8a', border: '#f8f8f4', px: 512, py: 104, fs: 26 });
  room.place('table', -3.2, -4.4, 0); // lecturer's table
  for (const tx of [-6.6, -3.2, 0.2]) for (const tz of [-1.8, 1.0]) { room.place('table', tx, tz, 0, { scale: 0.85 }); room.place('chair', tx - 0.45, tz + 0.75, Math.PI); room.place('chair', tx + 0.45, tz + 0.75, Math.PI); }
  room.place('plant', -hw + 0.7, hd - 0.8, 0);
  for (const x of [-6, -1.5]) for (const z of [-3, 1]) room.addPendant(x, z, { color: 0xfff4dc, intensity: 12, distance: 9, shade: 0xe8e0cc, r: 0.3, y: 2.8 });
  person(S, {
    name: 'Ms. Okoro', title: 'Teaching Assistant', x: -1.6, z: -4.6, rot: 0.3, look: { female: true, outfit: 'casual', top: 0x3a6a8a, hairStyle: 'ponytail', hair: 0x1b1411, accessories: ['glasses'], seed: 88 }, portrait: '🧑‍🏫',
    greet: 'Office hours are next door with Professor Whidbey. Fair warning: he will ask you a question back.',
    lines: ['The whiteboard is open to the public. Opportunity cost waits for no one.', 'Thursday\'s case is about a smoothie shop. Jill at Jungle Juice is our unofficial consultant.'],
    persona: 'A patient business-school teaching assistant who loves case studies.',
  });
  students(S, [
    { x: -7.05, z: -1.05, rot: Math.PI, pose: 'sit', y: 0.34 }, { x: -2.75, z: -1.05, rot: Math.PI, pose: 'sit', y: 0.34 },
    { x: -6.15, z: 1.75, rot: Math.PI, pose: 'sit', y: 0.34, talk: false }, { x: 0.65, z: 1.75, rot: Math.PI, pose: 'sit', y: 0.34 },
    { x: -4.0, z: 4.6, rot: 0.6 },
  ]);
  hotspot(S, 'uni_whiteboard', -3.2, -3.6, 2.0, 'Whiteboard · BUS 210', 'Read', readWhiteboard);
  // Whidbey's office
  const OX = (PX + hw) / 2;
  room.addWindow('back', OX, { w: 1.6, h: 1.6, y: 1.1, curtain: 0x2a4a3a });
  for (let i = 0; i < 5; i++) room.place('bookshelf', hw - 0.3, -4.6 + i * 1.15, -P2);
  room.place('bookshelf', PX + 0.75, -hd + 0.3, 0); room.place('bookshelf', hw - 1.1, -hd + 0.3, 0);
  room.group.add(box(OX, 0.72, -3.0, 2.0, 0.06, 0.95, 0x5a3a24), box(OX - 0.85, 0.36, -3.0, 0.2, 0.72, 0.85, 0x4a2f1d), box(OX + 0.85, 0.36, -3.0, 0.2, 0.72, 0.85, 0x4a2f1d));
  room.collider(OX, -3.0, 2.0, 0.95);
  room.group.add(box(OX + 0.5, 0.82, -3.1, 0.4, 0.14, 0.3, 0xf3e8d0), cyl(OX - 0.55, 0.81, -2.85, 0.05, 0.12, 0xffffff), glowSphere(OX - 0.7, 1.05, -3.25, 0.06, 0xa8ffb0));
  room.place('chair', OX, -4.0, 0); room.place('chair', OX - 0.6, -1.9, Math.PI); room.place('chair', OX + 0.6, -1.9, Math.PI);
  for (const [dx, txt] of [[-1.6, 'MBA\nUniversity of the City'], [1.6, 'TEACHING AWARD\nStudents\' Choice']]) { const p = plaque(txt, 0.8, 0.55, { bg: '#f6efdd', fg: '#2e1a4a', border: '#8a6a30' }); p.position.set(OX + dx, 2.0, -hd + 0.05); room.group.add(p); }
  room.place('plant', PX + 0.6, 1.2, 0); room.place('lamp', hw - 0.7, 1.6, 0);
  room.addPendant(OX, -2.4, { color: 0xffe0b0, intensity: 14, distance: 8, shade: 0x2a4a3a, r: 0.3, y: 2.7 });
  person(S, {
    name: 'Padre Whidbey', title: 'Professor of Business', x: OX, z: -4.0, rot: 0, pose: 'sit', y: 0.34, look: { female: false, outfit: 'suit', top: 0x4a3a2a, bottom: 0x3a3028, hairStyle: 'short', hair: 0xbdbdc4, accessories: ['glasses'], seed: 19 }, portrait: '🎓',
    greet: () => `${playerName()}! Well, look who climbed the hill. Sit, sit. It's been too long since you were in my second row. What are you building these days?` + (whidbeySaved() ? '' : ' And before I forget: I finally got a new phone. Take my number this time.'),
    persona: `Padre Whidbey, a warm, wry business-school professor at the University of the City. "Padre" is what everyone has called him for decades. He taught the player, ${playerName()} (she/her), when she was a student here, remembers her fondly as one of his sharpest students, and still mentors her. He speaks in case studies and gentle Socratic questions about pricing, strategy and opportunity cost.`,
    lines: WHIDBEY_ADVICE,
    topics: {
      'remember|school|class|old days|student|alum': WHIDBEY_MEMORIES,
      'padre|name|why': '"Padre"? A student called me that in my first year of teaching because I heard everyone\'s confessions about their spreadsheets. It stuck.',
      'jill|smoothie|jungle': 'Jill at Jungle Juice is in my econ section. She computes elasticity faster than I do. Don\'t tell her I said that.',
    },
    menu: () => [
      ...(whidbeySaved() ? [] : [{ label: '📱 Get his new number', keep: true, fn: ctl => { saveWhidbey(); ctl.set('There. Text me your numbers, the business kind and the other kind. And yes, I answer during office hours. Badly, with one thumb.', [{ label: 'Thanks, Padre' }]); } }]),
      { label: '🎓 Reminisce', keep: true, fn: ctl => ctl.set(pick(WHIDBEY_MEMORIES), [{ label: '💡 Ask for advice', keep: true, fn: c2 => c2.set(pick(WHIDBEY_ADVICE), [{ label: 'Thanks, Padre' }]) }, { label: 'Bye' }]) },
      { label: '💡 Ask for business advice', keep: true, fn: ctl => ctl.set(pick(WHIDBEY_ADVICE), [{ label: '🎓 Reminisce', keep: true, fn: c2 => c2.set(pick(WHIDBEY_MEMORIES), [{ label: 'Thanks, Padre' }]) }, { label: 'Bye' }]) },
    ],
    act: () => award('uni_whidbey', '🎓', 'Visited Padre Whidbey at Mission Hall', 'Office hours with Padre Whidbey.'), actLabel: 'Sit down',
  });
  rec.name = b.name || 'Mission Hall';
  return rec;
}

// ---------------------------------------------------------------- Jungle Juice Smoothies (Jill)
const SMOOTHIES = [
  { id: 'smoothie_mango', name: 'Lone Mountain Mango', price: 6, desc: 'Mango, pineapple, orange and a squeeze of lime.', palette: ['#f6efdd', '#ffb030', '#2f9a4a'], msg: '🥭 Lone Mountain Mango: sunshine in a cup, even in the fog.' },
  { id: 'smoothie_green', name: 'Green Fog', price: 7, desc: 'Kale, spinach, apple, ginger and cucumber. Healthy, and it tastes like it.', palette: ['#f6efdd', '#7ac04a', '#2f6a3a'], msg: '🥬 Green Fog: you feel virtuous and slightly gingery.' },
  { id: 'smoothie_berry', name: 'Lake Superior Berry', price: 6, desc: 'Blueberry, strawberry, banana and oat milk. Jill\'s tribute to home.', palette: ['#f6efdd', '#6a3aa0', '#d83a5a'], msg: '🫐 Lake Superior Berry: cold, deep and very purple.' },
  { id: 'smoothie_pb', name: 'Econ 101', price: 7, desc: 'Peanut butter, banana, cocoa and a shot of espresso. Fuel for finals.', palette: ['#f6efdd', '#a8743a', '#3a2418'], msg: '🥜 Econ 101: the marginal utility of this smoothie is extremely high.' },
];
const MN_FACTS = [
  'Minnesota calls itself the Land of 10,000 Lakes, but it actually has more than 11,000. We undersell. It\'s a Minnesota thing.',
  'The Mississippi River starts at Lake Itasca in Minnesota. It\'s so small there you can walk across it on stepping stones.',
  'Scotch tape was invented at 3M in St. Paul. You\'re welcome, everyone who has ever wrapped a present.',
  'The Mall of America in Bloomington is so big you could fit seven Yankee Stadiums inside.',
  'Minneapolis has miles of enclosed skyways downtown, so you can get to work in January without ever going outside.',
  'The Bundt pan was invented in Minneapolis. My grandma considers this the state\'s greatest achievement.',
  'SPAM is made in Austin, Minnesota. There\'s a whole museum. I have been. Twice.',
  'The official state muffin of Minnesota is the blueberry muffin. That\'s why the Lake Superior Berry is on the menu.',
  'Judy Garland was born in Grand Rapids, Minnesota, and Prince was from Minneapolis. Big talent, cold winters.',
  'Lake Superior is the largest freshwater lake in the world by surface area. Duluth sits right on it, and it\'s gorgeous.',
  'The state bird is the common loon. If you hear one at night on a lake up north, you never forget it.',
];
const JILL_ECON = [
  'I\'m doing my econ degree here. Senior thesis is on dynamic pricing. So when I say our prices are sticky, I mean it academically.',
  'Opportunity cost of me working this shift: one chapter of macro. Worth it, the tips are good.',
  'Smoothie demand is super elastic in July, when it\'s foggy and nobody wants a cold drink, and super inelastic during finals.',
  'Professor Whidbey says I\'m his best student this term. He says that to everybody, but I\'m choosing to believe it.',
  'Supply shock: a mango shortage in March. I literally drew the graph on a napkin for a customer.',
];
function buySmoothie(s) {
  const p = G.state.player;
  if (p.money < s.price) return 'Ah, you\'re a little short. Come back after payday. I\'ll still be here, probably studying.';
  const ok = G.mods.items.add({ id: s.id, name: s.name, desc: s.desc, shape: 'cup', palette: s.palette, fn: 'drink', value: s.price, useMsg: s.msg }, { silent: true });
  if (!ok) return 'Your bag is full! Drink something first. Not a hint. Okay, a little bit of a hint.';
  G.addMoney(-s.price);
  G.log({ icon: '🥤', cat: 'shop', text: `Bought a ${s.name} at Jungle Juice Smoothies`, key: 'smoothie', gap: 1 });
  return pick([`One ${s.name}, blended with love and a little bit of economics.`, `Here's your ${s.name}! That's a great choice, honestly the best one.`, `${s.name}, coming right up. Fun fact: the blender is from Minnesota. Okay, that's not true. But it should be.`]);
}
function smoothieMenu(ctl, intro) {
  ctl.set(intro || 'What\'ll it be? Everything is blended fresh, no added sugar, just fruit and good vibes.', [
    ...SMOOTHIES.map(s => ({ label: `🥤 ${s.name} · ${money(s.price)}`, keep: true, fn: c => smoothieMenu(c, buySmoothie(s)) })),
    { label: '🗺️ Tell me about Minnesota', keep: true, fn: c => c.set(pick(MN_FACTS), [{ label: '🥤 Back to the menu', keep: true, fn: c2 => smoothieMenu(c2) }, { label: 'Bye' }]) },
    { label: 'Bye' },
  ]);
}

export function buildSmoothie(b, api) {
  const S = scaffold(b, api, 10, 8, {
    floor: 'checker', floor1: 0xf6efdd, floor2: 0x2f9a5a, wall: 0xa8e070, wall2: 0xffd050, style: 'stripes', wainscot: 0x2f7a4a, trim: 0xfff6e0, door: { x: 0 }, h: 3.4, beamColor: 0x2f7a4a, ceilColor: 0xf6efdd, wainscotH: 0.9,
  }, { bg: 0x10180e, hemiSky: 0xfffbe8, hemiGround: 0x4a6a3a, hemiI: 1.2, dirColor: 0xfff4d0, dirI: 0.9 });
  const { room, rec } = S, hw = 5, hd = 4;
  room.place('counter', -1.6, -1.9, 0); room.place('counter', 0.4, -1.9, 0); room.place('counter', 2.4, -1.9, 0);
  // blenders + fruit
  const fruit = [0xffb030, 0x6a3aa0, 0xd83a5a, 0x7ac04a, 0xffe040];
  for (const [i, x] of [-1.8, -0.6, 0.6].entries()) { room.group.add(box(x, 1.0, -2.05, 0.18, 0.12, 0.18, 0x2a2a33), cyl(x, 1.22, -2.05, 0.08, 0.32, fruit[i], { opacity: 0.75 })); }
  for (let i = 0; i < 9; i++) room.group.add(sphere(1.7 + (i % 3) * 0.17, 0.99 + Math.floor(i / 3) * 0.05, -2.0 + (Math.floor(i / 3) - 1) * 0.12, 0.07, 0.07, 0.07, fruit[i % fruit.length]));
  room.addNeon('JUNGLE JUICE', 'back', -1.2, 2.6, 3.0, 0.7, '#7aff6a');
  room.addSign('SMOOTHIES\nMango · Green Fog · Lake Superior Berry · Econ 101', 'back', 2.6, 2.4, 2.6, 0.75, { bg: '#2f5a3a', fg: '#fff6e0', border: '#ffd050', px: 512, py: 140, fs: 24 });
  for (const [x, z] of [[-hw + 0.6, -hd + 0.6], [hw - 0.6, -hd + 0.6], [-hw + 0.6, hd - 0.8], [hw - 0.6, hd - 0.8], [-hw + 0.6, 0.2]]) room.place('plant', x, z, 0, { scale: 1.4 });
  // window bar with stools
  room.addWindow('right', 0.6, { w: 2.4, h: 1.4, y: 1.1, curtains: false, plant: false });
  room.group.add(box(hw - 0.3, 1.0, 0.6, 0.45, 0.06, 3.0, 0xfff6e0)); room.collider(hw - 0.3, 0.6, 0.45, 3.0);
  for (const z of [-0.4, 0.6, 1.6]) room.place('barstool', hw - 0.9, z, 0);
  room.addStringLights(-hw + 0.3, -1, hw - 0.3, -1, 3.1, { colors: [0x7aff6a, 0xffd050, 0xff8a3a] });
  room.addPendant(-2, 1.2, { color: 0xfff0c0, intensity: 14, distance: 8, shade: 0x2f7a4a });
  person(S, {
    name: 'Jill', title: 'Jungle Juice Smoothies', x: 0.4, z: -2.9, rot: 0, look: { female: true, outfit: 'casual', top: 0x2f9a4a, bottom: 0x3b4a6b, hairStyle: 'ponytail', hair: 0xd4ae6a, accent: 0xffd050, seed: 12 }, portrait: '🥤',
    greet: () => pick([
      'Hi! Welcome to Jungle Juice! Smoothies, good vibes, and only a little bit of economics. What can I get you?',
      `Oh hey, ${playerName()}! Back for more? Can't blame you. The Lone Mountain Mango basically sells itself. Which, you know, is great for margins.`,
      'Welcome in! Quick Minnesota fact while you decide? No? Okay, maybe later. I\'ll have one ready.',
    ]),
    persona: 'Jill, a cheerful, chatty barista at Jungle Juice Smoothies on the University of the City campus. She is from Minnesota, is working on her economics degree (thesis on dynamic pricing) and loves to explain things with supply-and-demand examples and share fun facts about Minnesota. Sincere and "Minnesota nice".',
    lines: [...JILL_ECON, ...MN_FACTS],
    topics: {
      'minnesota|minneapolis|st\\.? paul|duluth|lake|loon|cold|winter|home': MN_FACTS,
      'econ|economics|degree|thesis|class|price|supply|demand|whidbey': JILL_ECON,
      'menu|smoothie|drink|recommend|best': 'Lone Mountain Mango is the crowd favorite, but Lake Superior Berry is my baby. It has blueberries, the state muffin flavor of Minnesota.',
    },
    menu: () => [
      { label: '🥤 Order a smoothie', keep: true, fn: ctl => smoothieMenu(ctl) },
      { label: '🗺️ Minnesota fact', keep: true, fn: ctl => ctl.set(pick(MN_FACTS), [{ label: '🥤 Order a smoothie', keep: true, fn: c => smoothieMenu(c) }, { label: 'Bye' }]) },
      { label: '📈 How\'s the econ degree?', keep: true, fn: ctl => ctl.set(pick(JILL_ECON), [{ label: '🥤 Order a smoothie', keep: true, fn: c => smoothieMenu(c) }, { label: 'Bye' }]) },
    ],
  });
  students(S, [
    { x: hw - 0.9, z: 0.6, rot: P2, pose: 'sit', y: 0.42, talk: false },
    { x: -2.4, z: 1.2, rot: -0.8, lines: ['I come here between classes. The Econ 101 smoothie has espresso in it. That is not a coincidence.', 'Jill told me Minnesota has more than ten thousand lakes. Then she told me again. I liked it both times.'] },
  ]);
  rec.name = b.name || 'Jungle Juice Smoothies';
  return rec;
}
