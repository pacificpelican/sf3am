// Dog shelter (interior 'shelter'), shelter dog behaviour, volunteer dog-walk flow with a leashed dog, plus the pet conure (see dogs/conure.js).
import * as THREE from 'three';
import { G, bus, clamp, damp, lerp, angDiff, rng, money, hashStr } from './core.js';
import { say, toast, fade, setObjective } from './ui.js';
import { ai } from './ai.js';
import { buildShelterRoom, SHELTER } from './dogs/room.js';
import { buildCircus } from './dogs/circus.js';
import { prepareEdition } from './dogs/circus-shop.js';
import * as conure from './dogs/conure.js';

export { conure };
const BREEDS = ['golden', 'poodle', 'dalmatian', 'pitbull'];
export const BREED_NAME = { golden: 'golden retriever', poodle: 'standard poodle', dalmatian: 'dalmatian', pitbull: 'Staffordshire bull terrier', bordercollie: 'border collie' };
const COATS = { golden: ['golden', 'cream', 'red', 'apricot'], poodle: ['white', 'cream', 'black', 'silver', 'brown'], dalmatian: [null], pitbull: ['fawn', 'brindle', 'blue', 'tan', 'white'] };
const BARK = { golden: 1, poodle: 1.5, dalmatian: 1.2, pitbull: 0.75 };
const NAMES = ['Biscuit', 'Waffles', 'Juniper', 'Maple', 'Pepper', 'Otis', 'Marlowe', 'Sprocket', 'Nova', 'Clover', 'Bruno', 'Daisy', 'Ziggy', 'Pickles', 'Mochi', 'Rocket', 'Poppy', 'Gus', 'Fennel', 'Sunny', 'Tango', 'Bean'];
const BIO = {
  bordercollie: ['keeps a watchful eye on everyone in the room'],
  golden: ['loves fetch and strangers equally', 'will carry a stick that is clearly too big', 'melts when you scratch behind the ears', 'thinks every person is a best friend'],
  poodle: ['smarter than the volunteers, and knows it', 'prances like a show dog, naps like a potato', 'has opinions about sidewalks', 'bounces on all four paws when happy'],
  dalmatian: ['spots for days and zoomies on demand', 'runs laps around the yard just because', 'loves anything with wheels, including strollers', 'a bit of a drama queen'],
  pitbull: ['a total softie in a tough-guy body', 'wants to be a lap dog, lap size be damned', 'wiggles the whole back half when you say hello', 'snores like a tiny motorcycle'],
};
const OPEN_FROM = 7, OPEN_TO = 21, GOAL_M = 400, GOAL_S = 180, LEASH = 4.2;
const flags = () => (G.state.flags ||= {});
const sp = () => (G.mode === 'inside' && G.interior ? G.interior : G.world);

const D = {
  registered: false, room: null, group: null, rec: null, b: null, dogs: [], priya: null, inShelter: false, T: 0,
  walk: null, hearts: [], leash: null, tmpA: new THREE.Vector3(), tmpB: new THREE.Vector3(), tmpD: new THREE.Vector3(), tmpQ: new THREE.Quaternion(), tmpM: new THREE.Matrix4(), UP: new THREE.Vector3(0, 1, 0),
  interact: null, regT: 0, comp: 0, ncT: 0, doorPos: null,
};

// ------------------------------------------------------------------------------------------------ init / exports
export function init() {
  tryRegister();
  bus.on('interior:enter', onEnter);
  bus.on('interior:exit', onExit);
  bus.on('interior:built', e => conure.onBuilt(e));
  bus.on('player:board', boardDog);
  bus.on('player:dismount', () => { if (D.walk?.vehicle) leaveVehicle(D.walk); });
  bus.on('state:loaded', onLoaded);
  bus.on('newday', day => { if ((day - 1) % 5 === 0) prepareEdition(); });
  conure.init();
}

function tryRegister() {
  const I = G.mods.interiors;
  if (D.registered || !I || !I.registerType) return false;
  I.registerType('shelter', buildShelter);
  I.registerType('dog_circus', buildCircus); D.registered = true; return true;
}

export function isWalking() { return !!D.walk; }
export function walkInfo() { const w = D.walk; return w ? { name: w.name, breed: w.breed, meters: Math.round(w.dist), seconds: Math.round(w.t), goalMet: w.goalMet, tied: w.tied } : null; }
export function shelterDogs() { const R = ensureRoster(); return R.map(r => ({ name: r.name, breed: r.breed, coat: r.coat, away: !!r.away })); }
export function debugWalk() { return D.walk; }
export { startWalk, returnWalk, abandonWalk };

export function update(dt) {
  D.T += dt;
  if (!D.registered) { D.regT -= dt; if (D.regT <= 0) { D.regT = 1.5; tryRegister(); } }
  if (D.inShelter && D.group && G.mode === 'inside') shelterFrame(dt);
  if (D.walk) walkFrame(dt);
  heartsFrame(dt);
  conure.update(dt);
}

// ------------------------------------------------------------------------------------------------ dog factory
function makeDogObj(breed, coat) {
  const o = { breed };
  if (coat) o.coat = coat;
  return G.models.makeAnimal('dog', o);
}
function pickCoat(breed, r = rng) { const c = COATS[breed]; return c[(r.next() * c.length) | 0]; }

// the shelter's ten residents persist (names / breeds / coats / who is out on a walk) in G.state.flags.dogs_roster
function ensureRoster() {
  const f = flags();
  if (!Array.isArray(f.dogs_roster) || f.dogs_roster.length < 10) {
    const breeds = ['golden', 'poodle', 'dalmatian', 'pitbull', 'golden', 'pitbull', 'poodle', 'dalmatian', 'golden', 'pitbull'];
    const names = NAMES.slice().sort(() => Math.random() - 0.5);
    f.dogs_roster = breeds.map((breed, i) => ({ breed, coat: pickCoat(breed), name: names[i], away: false }));
  }
  return f.dogs_roster;
}
function dogRecord(breed, coat, name) {
  const obj = makeDogObj(breed, coat);
  return { obj, breed, coat, name, x: 0, z: 0, y: 0, heading: 0, speed: 0, state: 'idle', t: 1, tx: 0, tz: 0, pose: 'idle', away: false, kennel: -1, partner: null, chase: false, petT: 0, bio: BIO[breed][(hashStr(name) % BIO[breed].length)], big: false };
}
function setPose(d, p) { if (d.pose !== p) { d.pose = p; d.obj.userData.setPose(p); } }

// ------------------------------------------------------------------------------------------------ shelter interior
function livePos(group, lx, lz) { return { get x() { return group.position.x + lx; }, get z() { return group.position.z + lz; } }; }

function buildShelter(b, apiX) {
  const models = (apiX && apiX.models) || G.models;
  const room = buildShelterRoom(models), group = room.group;
  D.room = room; D.group = group; D.b = b; D.dogs.length = 0;
  const R = ensureRoster();
  R.forEach((rs, i) => {
    const d = dogRecord(rs.breed, rs.coat, rs.name); d.rIdx = i;
    if (i < 3) { d.kennel = [0, 2, 4][i]; const k = room.kennels[d.kennel]; d.x = k.x; d.z = k.z; d.heading = Math.PI / 2; d.state = 'kennel'; setPose(d, i === 0 ? 'sleep' : 'sit'); }
    else { const Y = room.yard; d.x = Y.x0 + 1.5 + Math.random() * (Y.x1 - Y.x0 - 3); d.z = Y.z0 + 1.5 + Math.random() * (Y.z1 - Y.z0 - 3); d.heading = Math.random() * 6.28; d.t = Math.random() * 3; }
    d.away = !!rs.away; d.obj.visible = !d.away;
    group.add(d.obj); d.obj.position.set(d.x, 0, d.z); d.obj.rotation.y = d.heading;
    D.dogs.push(d);
  });  // Priya
  const priya = G.models.makePerson({ female: true, outfit: 'uniform', top: 0x2d6a4f, bottom: 0x2c2c3a, skin: 0xc08457, hair: 0x1b1411, hairStyle: 'ponytail', accessories: ['glasses'], seed: 77 });
  priya.position.set(SHELTER.priya.x, 0, SHELTER.priya.z); priya.rotation.y = 0; group.add(priya); priya.userData.setPose('stand');
  D.priya = priya;
  const I = [];
  const add = (id, lx, lz, rr, label, talkLabel, actLabel, talk, act, active) => { const i = { id, pos: livePos(group, lx, lz), r: rr, label, talkLabel, actLabel, talk, act, active }; I.push(i); return i; };
  add('shelter_priya', SHELTER.priya.x, SHELTER.priya.z + 1.6, 2.6, 'Priya · Volunteer Coordinator', 'Talk to Priya', 'Walk a dog', () => priyaTalk(), () => priyaTalk(true), () => !!D.group);
  for (const d of D.dogs) {
    const pos = { get x() { return group.position.x + d.x; }, get z() { return group.position.z + d.z; } };
    I.push({ id: 'shelter_dog_' + d.name, pos, r: 1.7, label: `${d.name} · ${BREED_NAME[d.breed]}`, talkLabel: 'Say hi', actLabel: 'Pet', talk: () => dogSayHi(d), act: () => petDog(d), active: () => !d.away });
  }
  if (apiX && apiX.addInteractable) I.forEach(i => apiX.addInteractable(i));
  const rec = {
    name: 'Hayes Green Dog Shelter', size: { w: SHELTER.w, d: SHELTER.d }, floorY: 0, group, lights: room.lights, mood: room.mood,
    spawn: { x: 0, z: 12.4, heading: Math.PI }, exits: [{ x: 0, z: 13.2, r: 1.8 }],
    colliders: room.colliders, update() { /* module update drives the frame */ },
    dispose() { room.dispose(); D.room = null; D.group = null; D.dogs.length = 0; D.priya = null; },
  };
  D.rec = rec; return rec;
}

function isShelter(it) { return !!it && ((D.group && it.group === D.group) || it.name === 'Hayes Green Dog Shelter'); }

function onEnter(it) {
  D.inShelter = isShelter(it);
  const w = D.walk;
  if (w && (it.b?.key !== w.origin || w.waiting || w.homebound)) { tieAtDoor(); return; }
  if (!w && !D.inShelter) return;
  if (w) {
    // bring the leashed dog inside with you
    w.tied = false; w.inShelter = true;
    reparent(w, it.group); w.obj.visible = true; const P = G.player;
    w.x = P.pos.x - Math.sin(P.heading) * 1.2; w.z = P.pos.z - Math.cos(P.heading) * 1.2 + 0.5; w.state = 'heel'; place(w);
    setTimeout(() => { if (D.walk === w && D.inShelter) priyaTalk(); }, 900);
    return;
  }
  const h = G.clock.hour;
  if (h < OPEN_FROM || h >= OPEN_TO) toast('The shelter is quiet this late — the dogs are dozing. (Walks run 7 AM – 9 PM.)');
}

function onExit(it) {
  D.inShelter = false;
  if (D.walk?.inShelter) {
    D.walk.inShelter = false; spawnOutside(D.walk, it.b);
  } else if (D.walk && D.walk.tied) {
    D.walk.tied = false; D.walk.state = 'heel'; D.walk.obj.visible = true;
  }
}

// ------------------------------------------------------------------------------------------------ shelter frame
function shelterFrame(dt) {
  const room = D.room, Y = room.yard, P = G.player, g = D.group;
  const lpx = P.pos.x - g.position.x, lpz = P.pos.z - g.position.z;
  const dogs = D.dogs;
  for (let i = 0; i < dogs.length; i++) {
    const d = dogs[i]; if (d.away) continue;
    d.t -= dt; d.petT = Math.max(0, d.petT - dt);
    let tx = d.x, tz = d.z, maxSp = 0, pose = d.pose;
    const dpx = lpx - d.x, dpz = lpz - d.z, pd = Math.hypot(dpx, dpz);
    switch (d.state) {
      case 'kennel':
        pose = d.kennel === 0 ? 'sleep' : 'sit';
        if (pd < 3.2 && d.kennel !== 0) d.heading += angDiff(d.heading, Math.atan2(dpx, dpz)) * Math.min(1, 3 * dt);
        break;
      case 'idle': pose = 'idle'; if (pd < 3 && d.t > 0.5 && Math.random() < dt * 0.6) { d.state = 'greet'; d.t = 5; } else if (d.t <= 0) pickAction(d, Y); break;
      case 'sit': pose = 'sit'; if (d.t <= 0) pickAction(d, Y); break;
      case 'sleep': pose = 'sleep'; if (d.t <= 0 || (pd < 1.2 && Math.random() < dt)) { d.state = 'idle'; d.t = 1; } break;
      case 'sniff': pose = 'eat'; if (d.t <= 0) { d.state = 'idle'; d.t = 1; } break;
      case 'wander': case 'run': {
        tx = d.tx; tz = d.tz; maxSp = d.state === 'run' ? 4.6 : 1.5; pose = 'walk';
        if (Math.hypot(tx - d.x, tz - d.z) < 0.5 || d.t <= 0) { d.state = Math.random() < 0.4 ? 'sniff' : 'idle'; d.t = 1.5 + Math.random() * 2.5; }
        break;
      }
      case 'greet': {
        tx = lpx; tz = lpz; pose = 'walk';
        if (pd > 1.5) maxSp = 1.8; else { maxSp = 0; pose = 'sit'; d.heading += angDiff(d.heading, Math.atan2(dpx, dpz)) * Math.min(1, 5 * dt); }
        if (d.t <= 0 || pd > 7) { d.state = 'idle'; d.t = 2; }
        break;
      }
      case 'play': {
        const p = d.partner; if (!p || p.away || d.t <= 0) { d.state = 'idle'; d.t = 1; d.partner = null; break; }
        pose = 'walk'; maxSp = 4.2;
        if (d.chase) { tx = p.x; tz = p.z; } else { tx = d.tx; tz = d.tz; if (Math.hypot(tx - d.x, tz - d.z) < 0.6) { tx = Y.x0 + 1 + Math.random() * (Y.x1 - Y.x0 - 2); tz = Y.z0 + 1 + Math.random() * (Y.z1 - Y.z0 - 2); d.tx = tx; d.tz = tz; } }
        if (d.chase && Math.hypot(p.x - d.x, p.z - d.z) < 0.9) { d.chase = false; p.chase = true; d.tx = d.x + (Math.random() - 0.5) * 8; d.tz = d.z + (Math.random() - 0.5) * 8; }
        break;
      }
      default: d.state = 'idle';
    }
    // movement + soft separation from other dogs and the player
    let speed = 0;
    if (maxSp > 0) {
      const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      d.heading += angDiff(d.heading, want) * Math.min(1, 6 * dt);
      speed = Math.min(maxSp, dist * 3) * (Math.abs(angDiff(d.heading, want)) > 1.2 ? 0.3 : 1);
      d.x += Math.sin(d.heading) * speed * dt; d.z += Math.cos(d.heading) * speed * dt;
    }
    if (d.state !== 'kennel') {
      for (let j = 0; j < dogs.length; j++) {
        if (j === i || dogs[j].away || dogs[j].state === 'kennel') continue;
        const ox = d.x - dogs[j].x, oz = d.z - dogs[j].z, dd = Math.hypot(ox, oz);
        if (dd < 0.8 && dd > 0.001) { const k = (0.8 - dd) * 2 * dt; d.x += ox / dd * k; d.z += oz / dd * k; }
      }
      if (pd < 0.9 && pd > 0.001 && d.state !== 'greet') { d.x -= dpx / pd * 1.5 * dt; d.z -= dpz / pd * 1.5 * dt; }
      d.x = clamp(d.x, Y.x0 + 0.6, Y.x1 - 0.6); d.z = clamp(d.z, Y.z0 + 0.6, Y.z1 - 0.6);
    }
    d.speed = speed; setPose(d, pose);
    d.obj.userData.animate(dt, speed);
    d.obj.position.set(d.x, 0.03, d.z); d.obj.rotation.y = d.heading;
  }
  if (D.priya) D.priya.userData.animate(dt, 0);
  const w = D.walk;
  if (w && w.inShelter) followFrame(w, dt);
  if (D.room && D.room.balls) { /* static toys */ }
}

function pickAction(d, Y) {
  const r = Math.random();
  if (r < 0.34) { d.state = 'wander'; d.t = 8; d.tx = Y.x0 + 1 + Math.random() * (Y.x1 - Y.x0 - 2); d.tz = Y.z0 + 1 + Math.random() * (Y.z1 - Y.z0 - 2); }
  else if (r < 0.5) { d.state = 'run'; d.t = 6; d.tx = Y.x0 + 1 + Math.random() * (Y.x1 - Y.x0 - 2); d.tz = Y.z0 + 1 + Math.random() * (Y.z1 - Y.z0 - 2); }
  else if (r < 0.62) { d.state = 'sit'; d.t = 3 + Math.random() * 4; }
  else if (r < 0.74) { d.state = 'sleep'; d.t = 8 + Math.random() * 10; }
  else if (r < 0.84) { d.state = 'sniff'; d.t = 2 + Math.random() * 2; }
  else {
    const others = D.dogs.filter(o => o !== d && !o.away && (o.state === 'idle' || o.state === 'wander') && o.state !== 'kennel');
    if (others.length) { const p = others[(Math.random() * others.length) | 0]; d.partner = p; p.partner = d; d.state = p.state = 'play'; d.t = p.t = 7 + Math.random() * 5; d.chase = true; p.chase = false; p.tx = p.x + 3; p.tz = p.z; }
    else { d.state = 'idle'; d.t = 2; }
  }
}

function dogSayHi(d) {
  bark(d.breed, 0.6); d.petT = 2;
  say(d.name, `*${d.name} the ${BREED_NAME[d.breed]} wags hello* — ${d.bio}.`, { portrait: '🐶', tag: 'Shelter dog' });
}
function petDog(d) {
  bark(d.breed, 0.35); d.petT = 2; heart(d.obj); G.audio?.sfx?.('pop');
  if (d.state === 'sleep' || d.state === 'kennel') { /* stays sleepy */ } else { d.state = 'sit'; d.t = 3; }
  toast(`${d.name} (${BREED_NAME[d.breed]}): ${d.bio}.`);
}

// ------------------------------------------------------------------------------------------------ Priya + walk flow
function priyaTalk(wantWalk) {
  const w = D.walk, name = G.state.player.name || 'friend';
  const h = G.clock.hour, open = h >= OPEN_FROM && h < OPEN_TO;
  const hist = [];
  if (w && w.origin !== 'dog_shelter') {
    say('Priya', `You already have ${w.name} with you. Finish that outing before volunteering here.`);
    return;
  }
  const menuIdle = () => [
    { label: '🐕 Volunteer to walk a dog', fn: () => offerDog() },
    { label: 'Tell me about the dogs', keep: true, fn: c => c.set(`We have ten dogs right now — goldens, poodles, a couple of dalmatians and some very sweet Staffies. Walks are the best thing for them. ${G.state.stats.dogsWalked ? `You've walked ${G.state.stats.dogsWalked} so far — the dogs remember.` : 'First timers welcome!'}`, menuIdle()) },
    { label: 'Chat', keep: true, fn: c => priyaAI(c, 'Just saying hi.', hist, menuIdle) },
    { label: 'Bye' },
  ];
  if (w && !w.tied) {
    const prog = `${Math.round(w.dist)} m in ${w.t < 90 ? Math.round(w.t) + ' seconds' : Math.round(w.t / 60 * 10) / 10 + ' minutes'}`;
    if (w.goalMet) {
      say('Priya', `${w.name} looks so happy! That was a proper walk — ${prog}. Thank you, ${name}!`, { portrait: '🧑‍⚕️', tag: 'Shelter', choices: [{ label: `Hand ${w.name} back`, fn: () => returnWalk(true) }, { label: 'Keep walking a bit more' }] });
    } else {
      say('Priya', `Back already? ${w.name} has only done ${prog}. Aim for ${GOAL_M} m or ${GOAL_S / 60} minutes — they'll love it.`, { portrait: '🧑‍⚕️', tag: 'Shelter', choices: [{ label: 'Back out for more' }, { label: `Return ${w.name} anyway`, fn: () => returnWalk(false) }] });
    }
    return;
  }
  if (!open) { say('Priya', 'We\'re closed for the night — the dogs are asleep. Come by between 7 AM and 9 PM to volunteer!', { portrait: '🧑‍⚕️', tag: 'Shelter' }); return; }
  const ctl = say('Priya', 'Hi! I\'m Priya, the volunteer coordinator at Hayes Green. Want to take one of our dogs out around the neighborhood?', { portrait: '🧑‍⚕️', tag: 'Shelter', choices: [], free: (t, c) => priyaAI(c, t, hist, menuIdle) });
  ctl.set(wantWalk ? 'You want to walk a dog? Wonderful — I\'ll see who is ready.' : 'Hi! I\'m Priya, the volunteer coordinator at Hayes Green. Want to take one of our dogs out around the neighborhood?', menuIdle());
}

async function priyaAI(ctl, text, hist, menu) {
  const t = text.toLowerCase();
  let fb = 'Walks keep them happy and calm. Stay on the sidewalks, let them sniff a bit, and bring them back when you\'re done.';
  if (/adopt/.test(t)) fb = 'Adopting is wonderful — talk to me after a few walks and we\'ll find a match!';
  else if (/reward|pay|money/.test(t)) fb = 'Volunteers get a small stipend from the donations jar — twenty to thirty-five dollars, depending on the walk.';
  else if (/poodle|golden|dalmatian|staff|pit/.test(t)) fb = 'Each one is different, and you get a surprise every time. Poodles are clever, Staffies are cuddly, dalmatians are bouncy, goldens are goofy.';
  else if (/gabe|outside|out front/.test(t)) fb = 'That\'s Gabe out front, one of our best volunteers. He greets everyone and keeps the poop bags stocked, and I handle the walks in here.';
  ctl.set('…', [{ label: '…', keep: true, fn: () => {} }]);
  let out = null;
  if (ai.available) {
    hist.push({ role: 'user', content: text });
    const r = await ai.chat({ system: 'You are Priya, a warm, practical volunteer coordinator at the Hayes Green Dog Shelter in San Francisco. You work the counter inside; Gabe, a cheerful young volunteer, greets people out front. Reply in 1-2 short sentences (max 35 words), no emojis, no stage directions.', messages: hist.slice(-6), max_tokens: 70 });
    if (r && r.text) { out = r.text.replace(/^["']|["']$/g, ''); hist.push({ role: 'assistant', content: out }); }
  }
  ctl.set(out || fb, menu(), { ai: !!out });
}

function offerDog() {
  const R = ensureRoster();
  const free = R.map((r, i) => i).filter(i => !R[i].away);
  const breed = BREEDS[(Math.random() * BREEDS.length) | 0];
  const same = free.filter(i => R[i].breed === breed);
  const idx = same.length ? same[(Math.random() * same.length) | 0] : (free.length ? free[(Math.random() * free.length) | 0] : -1);
  if (idx < 0) { say('Priya', 'Everyone is already out on a walk today! Check back soon.', { portrait: '🧑‍⚕️', tag: 'Shelter' }); return; }
  const rs = R[idx], bio = BIO[rs.breed][hashStr(rs.name) % BIO[rs.breed].length];
  say('Priya', `Today's volunteer buddy is ${rs.name}, a ${BREED_NAME[rs.breed]}! ${bio[0].toUpperCase() + bio.slice(1)}. Keep the leash loose, let them sniff, and walk about ${GOAL_M} m (or ${GOAL_S / 60} minutes) before you bring them back.`, {
    portrait: '🧑‍⚕️', tag: 'Shelter', choices: [{ label: `Take ${rs.name}'s leash`, fn: () => startWalk(rs.breed, rs.coat, rs.name, idx) }, { label: 'Maybe later' }],
  });
}
function startWalk(breed, coat, name, srcIdx) {
  if (D.walk) return false;
  const R = ensureRoster();
  if (srcIdx == null) {
    let free = R.map((r, i) => i).filter(i => !R[i].away);
    if (breed) { const same = free.filter(i => R[i].breed === breed); if (same.length) free = same; }
    srcIdx = free.length ? free[(Math.random() * free.length) | 0] : -1;
  }
  const rs = srcIdx >= 0 ? R[srcIdx] : null;
  breed = rs ? rs.breed : (breed || BREEDS[(Math.random() * BREEDS.length) | 0]); coat = rs ? rs.coat : (coat === undefined ? pickCoat(breed) : coat); name = rs ? rs.name : (name || NAMES[(Math.random() * NAMES.length) | 0]);
  return beginWalk({ breed, coat, name }, 'dog_shelter', false, srcIdx);
}

export function startCircusWalk(dog, mission = false) {
  if (D.walk || G.interior?.b?.key !== 'dog_circus') return false;
  if (mission && (flags().collieJob !== 'accepted' || dog.breed !== 'bordercollie' || dog.name !== 'Pip')) return false;
  if (mission) flags().collieJob = 'escort';
  return beginWalk(dog, 'dog_circus', mission, -1);
}

const originName = w => w.origin === 'dog_circus' ? 'Dog Circus' : 'Hayes Green Dog Shelter';
function pinCollie(key) {
  const b = G.world.byKey[key];
  G.mods.apps.setWaypoint(b.door.x, b.door.z, b.name, { source: 'story:collie_delivery' });
}

export function collieMenu(rec, converse) {
  const f = flags(), taggers = f.bloopyTaggers;
  if (!taggers || !(taggers.done || taggers.status === 'accepted')) return [];
  if (f.collieJob === 'done') return [{ label: 'How is Pip?', fn: () => converse(rec, 'Curled up on my slippers. Thanks for getting him home!') }];
  return [{ label: f.collieJob ? 'About Pip' : 'Pick up Daphne’s border collie ($200)', fn: () => {
    if (!f.collieJob) f.collieJob = 'accepted';
    const escort = f.collieJob === 'escort';
    pinCollie(escort ? 'daphne_home' : 'dog_circus');
    converse(rec, escort ? 'Head straight to my house. Pip knows his flap!' : 'Pip is at Dog Circus. Ask at the desk, then take him to my house, not the lab. Walk or share a car. He knows his dog door; I’ll send you $200 when he’s home.');
  } }];
}

function beginWalk({ breed, coat, name }, origin, mission, srcIdx) {
  const P = G.player;
  const w = dogRecord(breed, coat, name); w.state = 'heel'; w.dist = 0; w.t = 0; w.goalMet = false; w.tied = false; w.inShelter = G.mode === 'inside' && G.interior?.b?.key === origin; w.src = srcIdx;
  Object.assign(w, { origin, mission, following: false });
  w.sitT = 0; w.sniffT = 6 + Math.random() * 6; w.lastX = P.pos.x; w.lastZ = P.pos.z; w.lunge = null; w.lungeT = 8 + Math.random() * 10; w.failT = 0; w.saveT = 0; w.npcT = 8; w.barkT = 10 + Math.random() * 15;
  D.walk = w;
  setAway(srcIdx, true);
  if (w.inShelter) { reparent(w, G.interior.group); w.x = P.pos.x - Math.sin(P.heading) * 1.3; w.z = P.pos.z - Math.cos(P.heading) * 1.3; } else spawnOutside(w);
  place(w);
  makeLeash(); addWalkInteract(w);
  G.state.flags.dogs_walk = { breed, coat, name, origin, mission, dist: 0, t: 0, goalMet: false };
  if (mission) pinCollie('daphne_home');
  toast(`🐕 ${name} the ${BREED_NAME[breed]} is on the leash! ${mission ? 'Head to Daphne’s house.' : `Walk about ${GOAL_M} m.`} Near the dog: / pets, . gives commands.`);
  updateObjective();
  bus.emit('dogs:walkstart', { name, breed });
  return true;
}

function updateObjective() {
  const w = D.walk; if (!w) return;
  const txt = w.mission ? 'Take Pip to the waypoint outside Daphne’s house.' : w.goalMet ? `Great walk! Bring ${w.name} back to ${originName(w)}.` : `Walk ${w.name}: ${Math.min(GOAL_M, Math.round(w.dist))}/${GOAL_M} m`;
  if (D.lastObj !== txt) { D.lastObj = txt; setObjective?.(txt, 'dogwalk'); }
}

function spawnOutside(w, b) {
  const P = G.player, wg = G.worldGroup;
  reparent(w, wg);
  if (b && b.door) { const r = b.rot || 0; w.x = b.door.x + Math.cos(r) * 0.9; w.z = b.door.z - Math.sin(r) * 0.9; w.heading = r; }
  else { w.x = P.pos.x - Math.sin(P.heading) * 1.4; w.z = P.pos.z - Math.cos(P.heading) * 1.4; }
  w.state = 'heel'; w.obj.visible = true; place(w, G.world);
}

function tieAtDoor() {
  const w = D.walk; if (!w || w.tied || w.inShelter) return;
  w.tied = true; w.state = 'tied'; setPose(w, 'sit');
  toast(`${w.name} waits patiently by the door.`);
}

function reparent(w, parent) {
  const o = w.obj; if (o.parent === parent) return;
  if (o.parent) o.parent.remove(o);
  parent.add(o);
}
function place(w, space) {
  const s = space || sp(), gy = s && s.groundAt ? s.groundAt(w.x, w.z) : 0, par = w.obj.parent;
  w.y = gy; w.obj.position.set(w.x - (par ? par.position.x : 0), gy - (par ? par.position.y : 0), w.z - (par ? par.position.z : 0)); w.obj.rotation.y = w.heading;
}

function abandonWalk() { returnWalk(false); }

function returnWalk(success = D.walk?.goalMet) {
  const w = D.walk; if (!w) return;
  const f = flags();
  if (w.mission) {
    f.collieJob = 'accepted'; pinCollie('dog_circus');
    toast('Pip is back at Dog Circus. You can pick him up again.');
  } else if (success) {
    const reward = Math.round(20 + Math.min(15, w.dist / 60) + Math.random() * 3);
    G.addMoney(reward); G.state.stats.dogsWalked = (G.state.stats.dogsWalked || 0) + 1; G.state.stats.points = (G.state.stats.points || 0) + 10;
    toast(`🐕 Walk complete! ${originName(w)} gives you ${money(reward)}.`);
    bus.emit('log', { icon: '🐕', cat: 'pet', text: `Walked dog — ${BREED_NAME[w.breed]} (${w.name})${w.dist ? `, ${Math.round(w.dist)} m` : ''}`, pts: 10, money: reward });
    bus.emit('news', { title: 'Volunteer spotlight', body: `A volunteer took ${w.name}, a ${BREED_NAME[w.breed]}, for a ${Math.round(w.dist)} m stroll from ${originName(w)}.` });
    G.audio?.sfx?.('win');
  } else toast(`${w.name} goes back to the yard. Maybe next time!`);
  endWalkCleanup(w);
}

// mark a roster resident as out on a walk (or back home) and sync the built shelter dog, if the interior is live
function setAway(idx, away) {
  if (idx == null || idx < 0) return;
  const R = ensureRoster(); if (R[idx]) R[idx].away = away;
  const d = D.dogs.find(x => x.rIdx === idx);
  if (!d) return;
  d.away = away; d.obj.visible = !away;
  if (away) { d.state = 'idle'; if (d.partner) { d.partner.state = 'idle'; d.partner.partner = null; d.partner = null; } }
  else { d.state = d.kennel >= 0 ? 'kennel' : 'idle'; d.t = 2; const Y = D.room && D.room.yard; if (Y && d.kennel < 0) { d.x = (Y.x0 + Y.x1) / 2; d.z = Y.z1 - 1; } }
}

function endWalkCleanup(w) {
  if (w.obj.parent) w.obj.parent.remove(w.obj);
  setAway(w.src, false);
  D.walk = null; D.lastObj = null; setObjective?.('');
  delete flags().dogs_walk;
  removeLeash(); removeWalkInteract();
  if (G.waypoint && G.waypoint.dogs) G.waypoint = null;
  bus.emit('dogs:walkend', { name: w.name });
}

function onLoaded() {
  // after load / reset: drop any live walk, restore a saved one
  if (D.walk) { const w = D.walk; if (w.obj.parent) w.obj.parent.remove(w.obj); D.walk = null; removeLeash(); removeWalkInteract(); setObjective?.(''); }
  const s = flags().dogs_walk;
  if (s && G.mode !== 'inside') {
    const origin = s.origin || 'dog_shelter', idx = origin === 'dog_shelter' ? ensureRoster().findIndex(r => r.name === s.name) : -1;
    const w = dogRecord(s.breed, s.coat, s.name); Object.assign(w, { state: 'heel', dist: s.dist || 0, t: s.t || 0, goalMet: !!s.goalMet, tied: false, inShelter: false, src: idx, sitT: 0, sniffT: 8, lastX: G.player.pos.x, lastZ: G.player.pos.z, lunge: null, lungeT: 10, failT: 0, saveT: 0, npcT: 8, barkT: 12 });
    setAway(idx, true);
    Object.assign(w, { origin, mission: !!s.mission, following: !!s.following });
    D.walk = w; spawnOutside(w); makeLeash(); addWalkInteract(w); updateObjective();
    if (s.waitAt) {
      w.waiting = true; w.x = s.waitAt.x; w.z = s.waitAt.z; place(w); setPose(w, 'sit'); hideLeash();
    }
  }
}

// ------------------------------------------------------------------------------------------------ the leashed dog (follows you, sniffs, sits, lunges at pigeons)
function boardDog(v) {
  const w = D.walk;
  if (!w || w.tied || w.homebound) return;
  const seats = v.obj.userData.seats || [], rider = G.player.obj.position;
  const seat = [...seats].reverse().find(s => !(s.x === rider.x && s.z === rider.z)
    && (!v.driverObj || s !== seats[0]));
  if (!seat || ['scooter', 'horse', 'bike', 'skateboard'].includes(v.kind)
      || Math.hypot(w.x - G.player.pos.x, w.z - G.player.pos.z) > 12) {
    w.waiting = true; flags().dogs_walk.waitAt = { x: w.x, z: w.z };
    hideLeash(); setPose(w, 'sit'); toast(`${w.name} waits here. Come back on foot to continue.`);
    return;
  }
  w.waiting = false; delete flags().dogs_walk.waitAt;
  reparent(w, v.obj); w.vehicle = v; w.obj.position.set(seat.x, seat.y, seat.z); w.obj.rotation.y = 0;
  setPose(w, 'sit'); hideLeash(); toast(`${w.name} hops in with you.`);
}

function leaveVehicle(w) {
  const v = w.vehicle; w.vehicle = null;
  reparent(w, G.worldGroup);
  w.x = v.obj.position.x + Math.cos(v.heading || 0) * 1.6;
  w.z = v.obj.position.z - Math.sin(v.heading || 0) * 1.6;
  w.lastX = G.player.pos.x; w.lastZ = G.player.pos.z; w.state = 'heel';
  place(w, G.world);
}

function deliverCollie(w, dt) {
  if (!w.mission || flags().collieJob !== 'escort') return false;
  const house = G.world.byKey.daphne_home, door = house.door;
  if (!w.homebound) {
    const p = w.vehicle ? w.vehicle.obj.position : w;
    if (w.waiting || Math.hypot(p.x - door.x, p.z - door.z) > 13 || Math.abs(w.vehicle?.speed || 0) > 4) return false;
    if (w.vehicle) leaveVehicle(w);
    bark(w.breed, .9); hideLeash(); w.homebound = true; setPose(w, 'walk');
    toast('Pip barks goodbye and trots toward his dog door.');
  }
  const dx = house.dogDoor.x - w.x, dz = house.dogDoor.z - w.z, dist = Math.hypot(dx, dz);
  if (dist > .25) {
    const k = Math.min(1, dt * 4 / dist);
    w.x += dx * k; w.z += dz * k; w.heading = Math.atan2(dx, dz);
    place(w, G.world); w.obj.userData.animate(dt, 4);
  } else {
    flags().collieJob = 'done'; endWalkCleanup(w);
    if (G.waypoint?.source === 'story:collie_delivery') G.mods.apps.clearWaypoint(true);
    G.addMoney(200); G.log({ icon: '🐕', cat: 'work', text: 'Delivered Pip to Daphne’s house', money: 200 });
    toast('Pip slips through the flap. Daphne sends you $200!'); G.audio?.sfx('win');
  }
  return true;
}

function walkFrame(dt) {
  const w = D.walk, P = G.player;
  if (!w) return;
  const inside = G.mode === 'inside';
  if (w.inShelter) { if (inside) { if (!D.inShelter) followFrame(w, dt); else updateLeash(w); } return; }
  if (inside) { hideLeash(); return; } // tied at some other door
  if (w.waiting) {
    if (P.vehicle || Math.hypot(P.pos.x - w.x, P.pos.z - w.z) > 6) { hideLeash(); return; }
    w.waiting = false; delete flags().dogs_walk.waitAt; w.lastX = P.pos.x; w.lastZ = P.pos.z;
    toast(`${w.name} is back at your side.`);
  }
  if (deliverCollie(w, dt) || w.vehicle) return;
  if (P.vehicle) { boardDog(P.vehicle); return; }
  followFrame(w, dt);
  // progress
  const mv = Math.hypot(P.pos.x - w.lastX, P.pos.z - w.lastZ); w.lastX = P.pos.x; w.lastZ = P.pos.z;
  if (mv < 6 && !P.vehicle) { w.dist += mv; w.t += dt; }
  if (!w.mission && !w.goalMet && (w.dist >= GOAL_M || w.t >= GOAL_S)) {
    w.goalMet = true; updateObjective(); toast(`🐕 ${w.name} had a great walk! Head back to ${originName(w)}.`); G.audio?.sfx?.('bell');
    const d = G.world.byKey[w.origin]?.door; if (d && (!G.waypoint || G.waypoint.dogs)) G.waypoint = { x: d.x, z: d.z, name: originName(w), dogs: true };
  }
  w.saveT -= dt; if (w.saveT <= 0) { w.saveT = 4; const f = flags(); if (f.dogs_walk) { f.dogs_walk.dist = w.dist; f.dogs_walk.t = w.t; f.dogs_walk.goalMet = w.goalMet; } updateObjective(); }
  // lost dog check
  const dd = Math.hypot(P.pos.x - w.x, P.pos.z - w.z);
  if (dd > 60) { w.failT += dt; if (w.failT > 6) lostDog(w); else if (Math.floor(w.failT * 2) % 4 === 0) { /* spam guard */ } } else w.failT = Math.max(0, w.failT - dt);
  if (dd > 25 && dd <= 60 && w.failT === 0 && !w.warned) { w.warned = true; toast(`${w.name} is getting far behind!`); } else if (dd < 15) w.warned = false;
  // bystander reactions
  w.npcT -= dt; w.barkT -= dt;
  if (w.npcT <= 0) {
    w.npcT = 12 + Math.random() * 10;
    const n = G.mods.npcs?.nearest?.(w.x, w.z, 6);
    if (n && n.name) {
      const line = ['What a good dog!', 'Aww, hi sweetie!', 'Is that a shelter dog? Love that.'][(Math.random() * 3) | 0];
      if (G.mods.npcs.bubble) G.mods.npcs.bubble(n, line); else toast(`${n.name}: "${line}"`);
      heart(w.obj); G.mods.animals?.reactTo?.(w.x, w.z, 8, 'dog');
    }
  }
  if (w.barkT <= 0) { w.barkT = 18 + Math.random() * 25; bark(w.breed, 0.5); G.mods.animals?.reactTo?.(w.x, w.z, 12, 'bark'); }
}

function lostDog(w) {
  if (w.mission) { returnWalk(false); return; }
  toast(`${w.name} trotted back to ${originName(w)}. No reward this time.`, 'warn'); G.audio?.sfx?.('lose');
  endWalkCleanup(w);
}

function followFrame(w, dt) {
  const P = G.player, s = sp();
  const h = P.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  const speedP = P.speed || 0, standing = speedP < 0.4;
  w.sitT = standing ? w.sitT + dt : 0; w.sniffT -= dt; w.lungeT -= dt;
  let tx = P.pos.x + fx * 0.5 + lx * 1.0, tz = P.pos.z + fz * 0.5 + lz * 1.0;
  let pose = 'walk', maxSp = Math.min(7.8, speedP * 1.25 + 2.5), state = w.state;
  const dp = Math.hypot(P.pos.x - w.x, P.pos.z - w.z);
  if (state === 'tied') { updateLeash(w); w.obj.userData.animate(dt, 0); return; }
  if (state === 'sniff') {
    pose = 'eat'; maxSp = 0; w.t2 = (w.t2 || 0) - dt;
    if (w.t2 <= 0 || dp > LEASH * 0.85 || speedP > 2.5) w.state = 'heel';
  } else if (state === 'sitcmd') {
    pose = 'sit'; maxSp = 0; w.t2 = (w.t2 || 0) - dt; if (w.t2 <= 0 && speedP > 0.8) w.state = 'heel';
  } else if (state === 'lunge') {
    w.t2 -= dt;
    if (w.lunge) { tx = w.lunge.x; tz = w.lunge.z; maxSp = 4.6; }
    if (w.t2 <= 0 || dp > LEASH * 0.95) { w.state = 'heel'; w.lunge = null; w.lungeT = 12 + Math.random() * 14; }
  } else { // heel
    if (w.sitT > 1.8 && dp < 3) { w.state = 'sitcmd'; w.t2 = 2; pose = 'sit'; maxSp = 0; }
    else if (w.sniffT <= 0 && speedP < 5) { w.sniffT = 12 + Math.random() * 15; if (dp < 2.8) { w.state = 'sniff'; w.t2 = 2 + Math.random() * 1.5; pose = 'eat'; maxSp = 0; } }
    else if (w.lungeT <= 0 && speedP < 4) { // a pigeon! lunge toward it (leash permitting)
      w.lungeT = 10;
      const list = G.mods.animals?.list;
      if (list) for (let i = 0; i < list.length; i++) { const a = list[i], k = a.kind || (a.obj && a.obj.userData && a.obj.userData.kind); if (k !== 'pigeon' && k !== 'squirrel' && k !== 'cat') continue; const ap = a.pos || (a.obj && a.obj.position); if (!ap) continue; const ex = ap.x - w.x, ez = ap.z - w.z; if (ex * ex + ez * ez < 100 && ex * ex + ez * ez > 4) { w.lunge = { x: ap.x, z: ap.z }; w.state = 'lunge'; w.t2 = 1.6; break; } }
    }
  }
  // locomotion
  let speed = 0;
  const dx = tx - w.x, dz = tz - w.z, dist = Math.hypot(dx, dz);
  if (maxSp > 0 && (dist > 0.35 || w.state === 'lunge')) {
    const want = Math.atan2(dx, dz);
    w.heading += angDiff(w.heading, want) * Math.min(1, 7 * dt);
    const catchUp = dp > 3 ? 1.6 : 1;
    speed = Math.min(maxSp * catchUp, dist * 3.2);
    w.x += Math.sin(w.heading) * speed * dt; w.z += Math.cos(w.heading) * speed * dt;
  } else if (state === 'heel' || state === 'sitcmd' || state === 'sniff') {
    // face the player when idle
    const want = Math.atan2(P.pos.x - w.x, P.pos.z - w.z);
    if (w.state === 'sitcmd') w.heading += angDiff(w.heading, want) * Math.min(1, 3 * dt);
  }
  // leash tether
  const ex = w.x - P.pos.x, ez = w.z - P.pos.z, ed = Math.hypot(ex, ez);
  if (!w.following && ed > LEASH) { w.x = P.pos.x + ex / ed * LEASH; w.z = P.pos.z + ez / ed * LEASH; }
  if (s && s.collide) { const r = s.collide(w.x, w.z, 0.3); w.x = r.x; w.z = r.z; }
  if (G.world && G.mode !== 'inside' && G.world.isWater && G.world.isWater(w.x, w.z)) { w.x = P.pos.x; w.z = P.pos.z; }
  w.speed = speed; setPose(w, w.state === 'heel' || w.state === 'lunge' ? (speed > 0.25 ? 'walk' : 'idle') : pose);
  w.obj.userData.animate(dt, speed);
  place(w);
  updateLeash(w);
}

// interaction with the leashed dog
let walkI = null;
function addWalkInteract(w) {
  removeWalkInteract();
  walkI = { id: 'dogs_walkdog', pos: w, r: 2.6, get label() { return `${w.name} (${w.following ? 'following' : 'leashed'})`; },
    talkLabel: 'Pet', actLabel: 'Dog commands', active: () => !!D.walk && !w.tied && !w.homebound && !G.player.vehicle && G.mode === (w.inShelter ? 'inside' : 'outside'),
    talk: () => { heart(w.obj); bark(w.breed, 0.3); toast(`You pat ${w.name}. ${w.bio[0].toUpperCase() + w.bio.slice(1)}.`); G.audio?.sfx?.('pop'); },
    act: () => say(w.name, 'Your dog watches for a cue.', { portrait: '🐕', choices: [
      { label: w.following ? 'Leash + walk' : 'Follow off leash', fn: () => { w.following = !w.following; flags().dogs_walk.following = w.following; w.state = 'heel'; updateLeash(w); } },
      { label: 'Sit', fn: () => { w.state = 'sitcmd'; w.t2 = 6; } },
      { label: 'Come', fn: () => { w.state = 'heel'; w.sitT = 0; } },
    ] }) };
  G.interact?.add(walkI);
}
function removeWalkInteract() { if (walkI) { G.interact?.remove(walkI); walkI = null; } }

// ------------------------------------------------------------------------------------------------ leash (one instanced mesh of short cylinders)
const SEG = 9;
function makeLeash() {
  removeLeash();
  const geo = new THREE.CylinderGeometry(0.016, 0.016, 1, 4); geo.translate(0, 0.5, 0);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xff8a2b }), SEG);
  m.frustumCulled = false; m.renderOrder = 3; G.scene.add(m); D.leash = m;
}
function removeLeash() { if (D.leash) { G.scene.remove(D.leash); D.leash.geometry.dispose(); D.leash.material.dispose(); D.leash = null; } }
function hideLeash() { if (D.leash) D.leash.visible = false; }
function updateLeash(w) {
  const m = D.leash; if (!m) return;
  if (w.following || w.homebound || w.waiting || w.vehicle) { hideLeash(); return; }
  const P = G.player, A = D.tmpA, B = D.tmpB, tmp = D.tmpD, mt = D.tmpM, q = D.tmpQ, S0 = D.tmpP || (D.tmpP = new THREE.Vector3()), SC = D.tmpS || (D.tmpS = new THREE.Vector3());
  const hand = P.obj && P.obj.userData && P.obj.userData.handR;
  if (hand) hand.getWorldPosition(A); else A.set(P.pos.x, P.pos.y + 1.0, P.pos.z);
  const col = w.obj.userData.collar;
  if (col) { w.obj.updateMatrixWorld(true); col.getWorldPosition(B); } else B.set(w.x, w.y + 0.45, w.z);
  if (w.state === 'tied') { /* anchored at the dog */ }
  m.visible = true;
  const dist = A.distanceTo(B), sag = clamp((LEASH * 0.55 - dist) * 0.3, 0, 0.55);
  let px = A.x, py = A.y, pz = A.z;
  for (let i = 1; i <= SEG; i++) {
    const t = i / SEG, nx = lerp(A.x, B.x, t), ny = lerp(A.y, B.y, t) - sag * 4 * t * (1 - t), nz = lerp(A.z, B.z, t);
    tmp.set(nx - px, ny - py, nz - pz); const len = tmp.length() || 0.001; tmp.multiplyScalar(1 / len);
    q.setFromUnitVectors(D.UP, tmp);
    mt.compose(S0.set(px, py, pz), q, SC.set(1, len, 1));
    m.setMatrixAt(i - 1, mt); px = nx; py = ny; pz = nz;
  }
  m.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------------------------------------ small fx: hearts + barks
function heart(obj) {
  let s = D.hearts.find(h => h.life <= 0);
  if (!s) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.font = '48px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('❤️', 32, 36);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false })); sprite.scale.set(0.5, 0.5, 1); sprite.renderOrder = 30;
    G.scene.add(sprite); s = { sprite, life: 0 }; if (D.hearts.length < 6) D.hearts.push(s); else return;
  }
  s.life = 1.3; s.obj = obj; s.sprite.visible = true;
}
function heartsFrame(dt) {
  for (const h of D.hearts) {
    if (h.life <= 0) continue; h.life -= dt;
    if (h.obj) { h.obj.getWorldPosition(D.tmpA); h.sprite.position.set(D.tmpA.x, D.tmpA.y + 0.9 + (1.3 - h.life) * 0.5, D.tmpA.z); }
    h.sprite.material.opacity = clamp(h.life * 2, 0, 1);
    if (h.life <= 0) h.sprite.visible = false;
  }
}
function bark(breed, vol = 0.5) {
  const a = G.audio; if (!a || !a.ready || a.muted) return;
  const k = BARK[breed] || 1;
  a.tone(300 * k, 0.09, 'sawtooth', 0.1 * vol + 0.02, 0.005);
  setTimeout(() => a.tone(240 * k, 0.11, 'sawtooth', 0.09 * vol + 0.02, 0.005), 120);
}
