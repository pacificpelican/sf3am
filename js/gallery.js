// Seattle Gallery's saved, six-work collection and its three-game-day hanging schedule.
import { G, bus, el, money, WATERMARK } from './core.js';
import { openModal, say, toast } from './ui.js';

export const SPACE_NEEDLE = { id: 'space_needle', title: 'Space Needle', image: 'art/IMG_4652--compressed.jpg', medium: 'Ink drawing by Daniel McKeown', price: 24 };
export const SASQUATCH = { id: 'seattle_sasquatch', title: 'Coffee with Sasquatch', image: 'art/SeattleSasquatch.jpg', medium: 'AI-created Seattle mural artwork', price: 24 };
export const INITIAL_WORKS = [
  ['marina', 'Marina, Between Arrivals', 'SanFranciscoMarina.jpg'],
  ['night', 'The City After Dark', 'SanFranciscoNight.jpg'],
  ['lands_end', 'Lands End', 'SanFranciscoLandsEnd.jpg'],
  ['streetcar', 'A Moving Room', 'SanFranciscoStreetcar.jpg'],
  ['haight', 'Haight / Ashbury', 'SanFranciscoHaightAshbury.jpg'],
  ['park', 'A Clearing in the City', 'SanFranciscoGoldenGatePark.jpg'],
].map(([id, title, file]) => ({ id, title, image: 'art/' + file, medium: 'From the city collection', price: 18 }));

export function collection() {
  return G.state.flags.seattleGallery ||= {
    lastDay: G.clock.day, rotations: 0, works: INITIAL_WORKS.map(w => ({ ...w })),
  };
}

export function rotateCollection(state, day, capture) {
  const due = Math.floor((day - state.lastDay) / 3);
  if (due < 1) return false;
  const works = state.works.slice();
  // Only the last six missed hangings survive a long sleep or time jump.
  for (let i = Math.max(0, due - works.length); i < due; i++) {
    const serial = state.rotations + i;
    works[serial % works.length] = capture(state.lastDay + (i + 1) * 3, serial);
  }
  state.works = works;
  state.lastDay += due * 3;
  state.rotations += due;
  return true;
}

function captureWork(day, serial) {
  G.renderer.render(G.scene, G.camera);
  const src = G.renderer.domElement, canvas = document.createElement('canvas');
  const scale = Math.min(1, 512 / Math.max(src.width, src.height));
  canvas.width = Math.max(1, Math.round(src.width * scale));
  canvas.height = Math.max(1, Math.round(src.height * scale)) + 24;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height - 24);
  ctx.fillStyle = '#121719'; ctx.fillRect(0, canvas.height - 24, canvas.width, 24);
  ctx.fillStyle = '#ddd5bc'; ctx.font = '9px sans-serif';
  ctx.fillText(WATERMARK(), 6, canvas.height - 9, canvas.width - 12);
  return {
    id: 'gallery_capture_' + day + '_' + serial,
    title: `City in Assembly No. ${serial + 1}`,
    image: canvas.toDataURL('image/jpeg', 0.72),
    medium: `In-game photograph, captured day ${G.clock.day} at ${G.interior?.name || G.world.district(G.player.pos.x, G.player.pos.z)}`,
    hungDay: day, price: 20,
  };
}

export function buy(work) {
  const price = work.price;
  if (G.state.player.money < price) { toast(`That costs ${money(price)}. You don't have enough cash.`); return false; }
  const item = work.id === 'gallery_coffee'
    ? { id: work.id, name: 'Seattle Gallery Coffee', desc: 'A dark-roasted gallery coffee.', shape: 'mug', fn: 'drink', value: 2 }
    : { id: 'print_' + work.id, name: work.title + ' - print', desc: work.medium + '. A souvenir from Seattle Gallery.', image: work.image, medium: work.medium, shape: 'postcard', fn: 'gallery_print', value: Math.round(price / 2) };
  if (!G.mods.items?.add) { toast('The gallery register is unavailable. Please try again later.'); return false; }
  if (!G.mods.items.add(item)) return false;
  G.addMoney(-price);
  G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
  return true;
}

export function openPrint(item) {
  openModal(item.title || item.name, el('div', {},
    el('img', { src: item.image, alt: item.title || item.name, style: 'display:block;max-width:100%;max-height:55vh;margin:auto;object-fit:contain' }),
    el('p', { class: 'fine' }, item.medium),
  ), { buttons: [{ label: 'Close' }] });
}

export function inspect(work) {
  openModal(work.title, el('div', {},
    el('img', { src: work.image, alt: work.title, style: 'display:block;max-width:100%;max-height:50vh;margin:auto;object-fit:contain' }),
    el('p', { class: 'fine' }, work.medium),
    el('p', {}, `A print is ${money(work.price)} at the coffee stand.`),
  ), { buttons: [{ label: 'Close' }, { label: `Buy print - ${money(work.price)}`, fn: () => buy(work) }] });
}

export function openCounter() {
  say('Seattle Gallery', 'Coffee, prints, or a gift from your visit? Prints go into your bag; hold one and use it to look at the artwork.', {
    tag: 'Coffee & editions',
    choices: [
      { label: 'Gallery coffee - $4', fn: () => buy({ id: 'gallery_coffee', price: 4 }) },
      ...[SPACE_NEEDLE, SASQUATCH, ...collection().works].map(work => ({ label: `${work.title} - ${money(work.price)}`, fn: () => inspect(work) })),
      { label: 'Just looking' },
    ],
  });
}

let retryAfter = 0;
export function init() {
  collection();
  const reset = () => { retryAfter = 0; collection(); };
  bus.on('state:loaded', reset);
  bus.on('game:start', reset);
}

export function update() {
  if (!G.started || G.paused) return;
  const state = collection(), now = G.clock.day * 24 + G.clock.hour;
  if (G.clock.day - state.lastDay < 3 || now < retryAfter) return;
  try {
    if (rotateCollection(state, G.clock.day, captureWork)) {
      bus.emit('gallery:changed', state);
      toast('Seattle Gallery has hung a new in-game photograph. Drop in to see the collection.');
    }
  } catch (error) {
    console.error('[gallery] Could not capture the next work', error);
    toast('Seattle Gallery could not capture its next photograph. It will try again in one game hour.');
    retryAfter = now + 1;
  }
}
