import { G } from '../core.js';
import { say, toast } from '../ui.js';
import { scaffold, person, hotspot, box, cyl, sphere } from '../interiors/kit.js';
import { startCircusWalk, isWalking, returnWalk, debugWalk } from '../dogs.js';
import { openBoutique, prepareEdition, staples } from './circus-shop.js';

const pip = { name: 'Pip', breed: 'bordercollie', coat: 'blackwhite' };
const guests = [
  { name: 'Taffy', breed: 'golden', coat: 'cream' },
  { name: 'Ruffles', breed: 'poodle', coat: 'silver' },
  { name: 'Domino', breed: 'dalmatian', coat: null },
  { name: 'Churro', breed: 'pitbull', coat: 'fawn' },
  { name: 'Fig', breed: 'poodle', coat: 'brown' }, pip,
];
const shifts = [
  { name: 'Mae', title: 'Day concierge', shift: 'Day shift', look: { seed: 319, female: true, outfit: 'uniform', top: 0x367768, hairStyle: 'bun' } },
  { name: 'Nico', title: 'Night concierge', shift: 'Night shift', look: { seed: 915, outfit: 'coat', top: 0x38435b, accessories: ['glasses'] } },
];
const night = () => G.clock.hour < 7 || G.clock.hour >= 21;
const circusWalk = () => { const w = debugWalk(); return w?.origin === 'dog_circus' ? w : null; };
const jade = 0x31695c, brass = 0xd8b877, cream = 0xffefd0;
const bedX = i => (i - 2.5) * 2.5;

function furnish(room) {
  const g = room.group;
  const plaque = { bg: '#224e44', fg: '#fff2ca', border: '#cda966' };
  room.addSign('DOG CIRCUS', 'back', 0, 2.85, 5.2, 0.82, plaque);
  room.addSign('The Biscuit Boutique', 'right', 5.8, 2.55, 3.9, 0.68, plaque);
  room.addSign('The Bamboo Lounge', 'left', 5.8, 2.55, 3.9, 0.68, plaque);
  for (const side of ['left', 'right']) for (const z of [-5, -0.5]) room.addWindow(side, z, { w: 2, curtain: jade, frame: brass });
  room.addStringLights(-8, -8.7, 8, -8.7, 2.8, { colors: [cream, brass], sag: 0.18 });
  for (const [x, z] of [[4.8, 5.2], [-5, 5], [0, -4]]) room.addPendant(x, z, { shade: brass, color: 0xffdeb4, distance: 12, intensity: 13 });

  // Two bamboo play pens flank an open central aisle; the sleeping booths line the back wall.
  for (const side of [-1, 1]) {
    const x = side * 4.9, z = -2.35;
    g.add(box(x, 0.025, z, 6.8, 0.05, 7.1, 0x689876));
    room.collider(x, z, 6.8, 7.1);
    for (const end of [-1, 1]) {
      for (const y of [0.35, 0.8]) {
        g.add(box(x, y, z + end * 3.55, 6.8, 0.075, 0.075, brass));
        g.add(box(x + end * 3.4, y, z, 0.075, 0.075, 7.1, brass));
      }
      for (let i = 0; i <= 4; i++) {
        bamboo(x + (i - 2) * 1.7, z + end * 3.55, 0.96);
        if (i > 0 && i < 4) bamboo(x + end * 3.4, z + (i - 2) * 1.775, 0.96);
      }
    }
    g.add(sphere(x, 0.19, z, 0.18, 0.18, 0.18, side > 0 ? 0xf0af60 : 0xe7d887));
  }
  for (let i = 0; i < guests.length; i++) {
    const x = bedX(i), z = -8.4;
    g.add(box(x, 0.12, z, 2.22, 0.24, 1.65, jade), sphere(x, 0.25, z, 1, 0.13, 0.73, cream));
    if (i === 0) g.add(box(x - 1.25, 0.6, z, 0.09, 1.2, 1.95, brass));
    g.add(box(x + 1.25, 0.6, z, 0.09, 1.2, 1.95, brass));
    room.addSign(guests[i].name, 'back', x, 1.65, 1.2, 0.48, plaque);
  }
  room.collider(0, -8.5, 15, 2.1);
  g.add(box(4.6, 0.5, 5.5, 3.5, 1, 0.85, jade), box(4.6, 1.04, 5.5, 3.68, 0.08, 1, cream));
  for (let i = -6; i <= 6; i++) bamboo(4.6 + i * 0.25, 5.95, 1.01);
  room.collider(4.6, 5.5, 3.68, 1);
  room.shelfUnit(8.45, 5.8, -Math.PI / 2, 3.6, 1.85, 2, [...staples, ...staples, ...staples], { wood: brass, back: jade, lip: cream });
  room.place('sofa', -6.5, 5.2, Math.PI / 2);
  room.place('rug', -4.7, 5.2); room.place('plant', -7.6, 7.7); room.place('plant', 7.6, 2.3);
  function bamboo(x, z, h) {
    g.add(cyl(x, h / 2, z, 0.063, h, 0xcfac68), cyl(x, h * 0.58, z, 0.073, 0.04, 0xa6804b));
  }
}

export function buildCircus(b, api) {
  const S = scaffold(b, api, 18, 20, { floor: 'wood', floor1: 0xd6b780, floor2: 0xbc965d,
    style: 'panel', wall: 0xe2cca0, trim: jade, ceiling: false },
  { bg: 0x192f2c, hemiSky: 0xfff1d8, hemiGround: 0x5c5140, dirColor: 0xffdda6, dirI: 0.9 });
  furnish(S.room);
  const staff = shifts.map(s => person(S, { ...s, x: 4.6, z: 4.6, interact: false }));
  const dogs = guests.map(({ name, breed, coat }) => {
    const o = api.models.makeAnimal('dog', { breed, coat }); o.name = `circus_${name}`; S.room.group.add(o); return o;
  });
  let time = 0;
  const attendant = () => shifts[Number(night())];
  const ask = (text, choices) => say(attendant().name, text, { tag: attendant().title, portrait: '🛎️', choices });
  const shop = () => openBoutique(api.items);
  function checkout(d) {
    if (isWalking()) { toast('You already have a leash checked out.'); return; }
    if (d === pip && G.state.flags.collieJob !== 'accepted') { toast('Pip is reserved for an arranged pickup.'); return; }
    startCircusWalk({ ...d }, d === pip);
  }
  function volunteers() {
    ask('Who would you like to take around the neighborhood? Bring your guest back to this desk when you’re ready.',
      [...guests.filter(d => d !== pip).map(d => ({ label: `Walk ${d.name}`, fn: () => checkout(d) })), { label: 'Not today' }]);
  }
  function desk() {
    const w = circusWalk(), choices = [];
    if (!isWalking()) {
      if (G.state.flags.collieJob === 'accepted') choices.push({ label: 'Pick up Pip · border collie', fn: () => checkout(pip) });
      choices.push({ label: 'Volunteer to walk a dog', fn: volunteers });
    } else if (w?.inShelter && !w.mission) {
      choices.push({ label: `Return ${w.name}`, fn: () => { if (circusWalk() === w) returnWalk(); } });
    }
    choices.push({ label: 'Shop toys & treats', fn: shop });
    const biscuit = G.state.inventory.find(it => it.id.startsWith('circus_') && it.shape === 'cookie');
    if (biscuit) choices.push({ label: `Leave ${biscuit.name} for a guest`, fn: () => {
      if (api.items.remove(biscuit.uid || biscuit.id)) toast('The concierge sets the biscuit by a guest’s bowl.');
    } });
    ask(`${attendant().shift} at Dog Circus. ${night() ? 'Listen to that little snore. I keep notes on who dreams out loud. Between bed checks I barely get a break; I can wake a light sleeper for a quiet stroll.' : 'See Taffy bow to start a chase? That’s a proper invitation to play. I’ve got six breakfasts to plate, and a sniff around the block would make somebody’s morning.'} ${w?.name === pip.name ? 'Pip is signed out for his arranged trip.' : 'How can I help?'}`,
      [...choices, { label: 'Just visiting' }]);
  }
  const deskPoint = hotspot(S, 'circus_desk', 4.6, 6.3, 2.5, 'Dog Circus concierge', 'Desk services', desk, desk, 'Talk');
  hotspot(S, 'circus_boutique', 7.8, 5.8, 1.6, 'The Biscuit Boutique', 'Browse', shop);
  let lastNight, lastDay;
  S.rec.update = dt => {
    const asleep = night(), w = circusWalk();
    time += dt;
    if (lastDay !== G.clock.day) { lastDay = G.clock.day; prepareEdition(); }
    if (asleep !== lastNight) {
      lastNight = asleep;
      staff.forEach((s, i) => { s.obj.visible = i === Number(asleep); });
      deskPoint.label = `${attendant().name} · ${attendant().title}`;
      dogs.forEach(d => d.userData.setPose(asleep ? 'sleep' : 'walk'));
    }
    dogs.forEach((d, i) => {
      const job = G.state.flags.collieJob;
      d.visible = w?.name !== guests[i].name && !(guests[i] === pip && (job === 'escort' || job === 'done'));
      if (!d.visible) return;
      if (asleep) { d.position.set(bedX(i), 0.33, -8.4); d.rotation.y = 1.05; }
      else {
        const t = time * 0.42 + Math.floor(i / 2) * Math.PI * 2 / 3, x = i % 2 ? 4.9 : -4.9;
        d.position.set(x + 1.95 * Math.cos(t), 0.055, -2.35 + 2.2 * Math.sin(t));
        d.rotation.y = Math.atan2(-1.95 * Math.sin(t), 2.2 * Math.cos(t));
      }
      d.userData.animate(dt, asleep ? 0 : 0.9);
    });
  };
  S.rec.update(0);
  return S.rec;
}
