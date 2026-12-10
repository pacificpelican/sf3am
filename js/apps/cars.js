// Car Rental app: rent cars/bikes/horses, call a Robotaxi, pick a destination. Falls back to its own rental vehicles if traffic.js lacks rentCar.
import { G, el, esc, money, bus } from '../core.js';
import { toast, closeDialogue } from '../ui.js';
import { closePhone } from '../phoneshell.js';
import { allPois, poiIcon } from './map.js';

const RENTALS = [
  { kind: 'sedan', name: 'Sedan', icon: '🚗', price: 25, note: 'Comfortable all-rounder' },
  { kind: 'hatch', name: 'Hatchback', icon: '🚙', price: 20, note: 'Zippy and cheap' },
  { kind: 'suv', name: 'SUV', icon: '🚐', price: 35, note: 'Roomy and tall' },
  { kind: 'scooter', name: 'Scooter', icon: '🛵', price: 15, note: 'Nimble on hills' },
  { kind: 'bike', name: 'Bicycle', icon: '🚲', price: 8, note: 'Use the green bike lanes' },
  { kind: 'hotrod', name: 'Hot Rod', icon: '🔥', price: 60, note: 'Accept Dex’s Marina Sprint challenge to unlock', needs: 'races_hotRodUnlocked' },
  { kind: 'horse', name: 'Horse', icon: '🐎', price: 40, note: 'Finish the Polo Derby to unlock', needs: 'races_firstHorseRaceDone' },
];
const FALLBACK_DEF = {
  sedan: { maxSpeed: 22, accel: 9, brake: 18, turn: 1.9, reverse: 6, len: 4.4, radius: 1.4, wheelR: 0.35 },
  hatch: { maxSpeed: 21, accel: 9.5, brake: 18, turn: 2.0, reverse: 6, len: 3.9, radius: 1.3, wheelR: 0.33 },
  suv: { maxSpeed: 21, accel: 8, brake: 17, turn: 1.8, reverse: 6, len: 4.7, radius: 1.5, wheelR: 0.4 },
  scooter: { maxSpeed: 15, accel: 7, brake: 14, turn: 2.4, reverse: 3, len: 1.8, radius: 0.8, wheelR: 0.21, boost: 18 },
  bike: { maxSpeed: 7, accel: 4, brake: 10, turn: 2.6, reverse: 2, len: 1.8, radius: 0.7, wheelR: 0.34, boost: 11 },
  hotrod: { maxSpeed: 28, accel: 11, brake: 22, turn: 2.0, reverse: 7, len: 4.2, radius: 1.4, wheelR: 0.45, boost: 34 },
  horse: { maxSpeed: 14, accel: 7, brake: 14, turn: 2.4, reverse: 2, len: 2.4, radius: 1.0, wheelR: 0.35, boost: 20 },
};

let own = null; // fallback rental record
let pendingDest = null;

function removeOwn() {
  if (!own) return;
  G.interact.remove(own.it);
  if (own.rec.obj.parent) own.rec.obj.parent.remove(own.rec.obj);
  own = null;
}

function spawnOwn(kind) {
  const P = G.player, h = P.heading, w = G.world;
  let x = P.pos.x + Math.sin(h) * 3 - Math.cos(h) * 1.2, z = P.pos.z + Math.cos(h) * 3 + Math.sin(h) * 1.2;
  if (w.isWater(x, z)) { x = P.pos.x - Math.sin(h) * 3; z = P.pos.z - Math.cos(h) * 3; }
  const c = w.collide(x, z, 1.5); x = c.x; z = c.z;
  const obj = kind === 'horse' ? G.models.makeAnimal('horse', { coat: ['bay', 'chestnut', 'grey', 'palomino'][Math.floor(Math.random() * 4)] }) : G.models.makeVehicle(kind, { plate: 'RENT' + kind.slice(0, 2).toUpperCase() });
  obj.position.set(x, w.groundAt(x, z), z); obj.rotation.y = h; obj.rotation.order = 'YXZ'; G.worldGroup.add(obj);
  const rec = { id: 'rental_' + kind, kind, obj, heading: h, speed: 0, def: { ...FALLBACK_DEF[kind] }, driver: null, hasPlayer: false, rental: true, onBoard() { }, onExit() { }, canExit() { return true; } };
  const it = G.interact.add({
    id: 'rental-' + kind, pos: obj.position, r: 3.6, label: `Rental ${kind === 'horse' ? 'horse' : kind}`, actLabel: kind === 'horse' ? 'Mount' : 'Get in',
    active: () => G.mode === 'outside' && !G.player.vehicle && !G.paused,
    act: () => { if (G.player.vehicle) return; G.player.board(rec, { driver: true, kind: kind === 'horse' ? 'horse' : 'vehicle' }); },
  });
  own = { rec, it, kind };
  if (obj.userData.setPose && kind === 'horse') obj.userData.setPose('idle');
  return true;
}

export function updateCars(dt) {
  if (!own) return;
  const P = G.player.pos, o = own.rec.obj;
  if (!own.rec.hasPlayer && Math.hypot(o.position.x - P.x, o.position.z - P.z) > 320) { toast('Your rental was returned to the lot.'); removeOwn(); }
  else if (own.kind === 'horse' && o.userData.animate && !own.rec.hasPlayer) o.userData.animate(dt, 0);
}

function rent(r) {
  if (G.mode === 'inside') return toast('Step outside first.');
  if (G.state.player.money < r.price) return toast(`You need ${money(r.price)} for that.`);
  if (r.needs && !G.state.flags[r.needs]) return toast(r.note);
  if (G.player.vehicle) return toast('Get out of your current ride first.');
  let ok = false;
  try {
    if (r.kind === 'horse') {
      const A = G.mods.animals;
      if (A?.spawnHorse) {
        const h = G.player.heading, p = G.player.pos;
        const hr = A.spawnHorse(p.x + Math.sin(h) * 2.4, p.z + Math.cos(h) * 2.4, { coat: 'bay', rentable: true, heading: h });
        ok = !!hr;
      } else { removeOwn(); ok = spawnOwn('horse'); }
    } else if (G.mods.traffic?.rentCar) {
      ok = G.mods.traffic.rentCar(r.kind) !== false;
    } else { removeOwn(); ok = spawnOwn(r.kind); }
  } catch (e) { console.warn('[cars] rent failed', e); ok = false; }
  if (!ok) return toast("Sorry, that rental isn't available right now.");
  G.addMoney(-r.price);
  G.state.flags.cars_rentals = (G.state.flags.cars_rentals || 0) + 1;
  toast(`${r.icon} ${r.name} rented for ${money(r.price)}. Look in front of you.`);
  bus.emit('rental', { kind: r.kind });
  closePhone();
}

export function callRobotaxi(dest) {
  const T = G.mods.traffic;
  if (G.mode === 'inside') { toast('Step outside to call a robotaxi.'); return false; }
  const veh = G.player.vehicle;
  if (veh && veh.kind === 'robotaxi' && G.player.state === 'passenger') {
    if (!dest) { toast('Pick a destination.'); return false; }
    if (T?.robotaxiTo) { T.robotaxiTo(dest); toast(`🚕 Heading to ${dest.name || 'your destination'}.`); closePhone(); return true; }
    toast('Robotaxi navigation is offline.'); return false;
  }
  if (!T?.callRobotaxi) { toast('Robotaxis are offline right now.'); return false; }
  try { T.callRobotaxi(); } catch (e) { console.warn(e); toast('Robotaxi call failed.'); return false; }
  pendingDest = dest || null;
  const stands = G.world.spawn?.robotaxiStands || [], P = G.player.pos;
  let best = 400; for (const s of stands) best = Math.min(best, Math.hypot(s.x - P.x, s.z - P.z));
  toast(`🚕 Robotaxi on its way (ETA ~${Math.max(20, Math.round(best / 11 + 12))} s)${dest ? ' · to ' + dest.name : ''}.`);
  closePhone();
  return true;
}
export const pending = () => pendingDest;

bus.on('player:board', veh => {
  if (!pendingDest || !veh || veh.kind !== 'robotaxi') return;
  const d = pendingDest; pendingDest = null;
  setTimeout(() => { if (G.player.vehicle === veh) { closeDialogue(); G.mods.traffic?.robotaxiTo?.(d); } }, 900);
});

export function renderCars(root, api) {
  const flags = G.state.flags, P = G.player.pos;
  const inTaxi = G.player.vehicle?.kind === 'robotaxi' && G.player.state === 'passenger';
  root.append(el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '🚗 Car Rental'));
  // Robotaxi card
  const dest = pendingDest;
  const taxi = el('div', { class: 'card', style: 'border-color:#7fdcff' },
    el('div', { class: 'row sp' }, el('b', {}, '🚕 Robotaxi'), el('span', { class: 'tag' }, 'from $5')),
    el('div', { class: 'fine', style: 'margin:2px 0 6px' }, inTaxi ? 'You are on board. Choose where to go.' : (dest ? `Destination: ${esc(dest.name)}` : 'Driverless, white with a light-blue strip. Meter runs by distance.')),
    el('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
      inTaxi ? null : el('button', { class: 'btn small primary', onclick: () => callRobotaxi(dest) }, dest ? 'Call to my location' : 'Call here'),
      el('button', { class: 'btn small', onclick: () => { destPicker(root, api, inTaxi); } }, '📍 Where to?'),
      dest ? el('button', { class: 'btn small', onclick: () => { pendingDest = null; api.refresh(); } }, 'Clear destination') : null));
  root.append(taxi);
  if (G.waypoint) root.append(el('button', { class: 'btn small', style: 'width:100%;margin:4px 0', onclick: () => { const w = G.waypoint; if (inTaxi) callRobotaxi({ x: w.x, z: w.z, name: w.name }); else { pendingDest = { x: w.x, z: w.z, name: w.name }; callRobotaxi(pendingDest); } } }, `🚕 Take me to my waypoint: ${esc(G.waypoint.name)}`));
  root.append(el('h4', { style: 'margin:10px 0 2px;color:var(--amber)' }, 'Rentals'));
  const grid = el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' });
  for (const r of RENTALS) {
    const locked = r.needs && !flags[r.needs];
    grid.append(el('div', { class: 'card', style: `margin:0;opacity:${locked ? 0.55 : 1};display:flex;flex-direction:column;gap:3px` },
      el('div', { style: 'font-size:26px;text-align:center' }, locked ? '🔒' : r.icon),
      el('b', { style: 'text-align:center' }, r.name),
      el('div', { class: 'fine', style: 'text-align:center;margin:0;min-height:30px' }, r.note),
      el('button', { class: 'btn small ' + (locked ? '' : 'primary'), disabled: locked || G.state.player.money < r.price || null, style: 'width:100%', onclick: () => rent(r) }, locked ? 'Locked' : money(r.price))));
  }
  root.append(grid);
  root.append(el('p', { class: 'fine' }, 'Rentals appear next to you. Walk up and press . to get in. Press , to get out. One rental at a time.'));
}

function destPicker(root, api, inTaxi) {
  api.setBack(() => { api.refresh(); });
  root.innerHTML = '';
  root.append(el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '📍 Where to?'));
  const q = el('input', { type: 'search', placeholder: 'Search places…', style: 'width:100%;box-sizing:border-box;margin-bottom:6px' });
  q.addEventListener('keydown', e => e.stopPropagation());
  const list = el('div', {});
  const pois = allPois(), P = G.player.pos;
  const fill = () => {
    list.innerHTML = '';
    const s = q.value.trim().toLowerCase();
    const arr = pois.filter(p => !s || p.name.toLowerCase().includes(s)).map(p => ({ p, d: Math.hypot(p.x - P.x, p.z - P.z) })).sort((a, b) => a.d - b.d).slice(0, 40);
    for (const { p, d } of arr) {
      list.append(el('button', { class: 'btn small', style: 'display:flex;width:100%;justify-content:space-between;text-align:left;gap:8px;margin:3px 0', onclick: () => {
        const dest = { x: p.x, z: p.z, name: p.name };
        if (inTaxi) callRobotaxi(dest); else { pendingDest = dest; toast(`Destination: ${p.name}. Now call the robotaxi.`); api.refresh(); }
      } }, el('span', {}, `${poiIcon(p.kind)} ${p.name}`), el('span', { class: 'fine', style: 'margin:0;white-space:nowrap' }, `${Math.round(d)} m · ${money(5 + d * 0.012)}`)));
    }
  };
  q.addEventListener('input', fill);
  root.append(q, list); fill();
}
