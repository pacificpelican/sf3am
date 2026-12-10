import { G, bus, money } from '../core.js';
import { ai } from '../ai.js';
import { say, toast } from '../ui.js';

const palette = ['#367b68', '#e4b85e', '#faf0cf'];
export const staples = [
  { id: 'circus_otter', name: 'Squeaky Wharf Otter', desc: 'A velvet otter with a squeaker in its belly.', shape: 'plush', fn: 'squeak', value: 12, price: 18, palette },
  { id: 'circus_biscuit', name: 'Pumpkin Paw Biscuit', desc: 'A pumpkin biscuit for a boarding dog. Offer it at the Dog Circus desk.', shape: 'cookie', value: 3, price: 5, palette },
];
const designs = [
  ['Foghorn Fetch Float', 'This buoy-shaped squeaker lets out a tiny foghorn toot.'],
  ['Cable Car Crunch', 'A little pumpkin biscuit stamped with a cable car bell.'],
  ['Velvet Sardine', 'A plush silver fish that squeaks when a dog catches its tail.'],
  ['Tugboat Bites', 'Tiny oat biscuits shaped like the tugboats at the wharf.'],
];
const cycle = () => Math.floor((G.clock.day - 1) / 5);
let pending;

function edition() {
  const flags = G.state.flags, n = cycle();
  if (flags.circusEdition?.cycle === n && flags.circusEdition.item) return Promise.resolve(flags.circusEdition);
  if (pending?.flags === flags && pending.n === n) return pending.promise;
  const [name, desc] = designs[n % designs.length];
  const treat = n % 2 === 1;
  const item = { id: `circus_invention_${n}`, name, desc, ...(treat ? { shape: 'cookie', price: 9, value: 4 } : { shape: 'plush', fn: 'squeak', price: 26, value: 18 }), palette, rarity: 'rare' };
  const finish = (generated) => {
    const record = { cycle: n, item, generated };
    if (G.state.flags === flags && cycle() === n) flags.circusEdition = record;
    return record;
  };
  if (!ai.available) return Promise.resolve(finish(false));
  const promise = ai.chat({
    system: `You design dog boutique merchandise for a San Francisco boarding house. ${ai.tone} Return JSON only.`,
    messages: [{ role: 'user', content: `Invent a new ${treat ? 'dog biscuit' : 'squeaky dog toy'} for collection ${n + 1}, inspired by ${name}. Return {"name":"two to five words","desc":"one sentence about the item"}.` }],
    json: true, max_tokens: 90,
  }).then(reply => {
    const d = ai.parseJSON(reply?.text);
    if (![d?.name, d?.desc].every(s => typeof s === 'string' && s.trim() && !/[<>]/.test(s))) return finish(false);
    item.name = d.name.trim().slice(0, 48); item.desc = d.desc.trim().slice(0, 150);
    return finish(true);
  }).finally(() => { if (pending?.promise === promise) pending = null; });
  pending = { n, flags, promise };
  return promise;
}

export function prepareEdition() { void edition(); }

export function openBoutique(items) {
  let open = true;
  const ctl = say('Dog Circus Boutique', 'Toys and treats are always in stock. Unpacking the workshop edition…', { onClose: () => { open = false; }, choices: choices(staples) });
  edition().then(record => {
    if (!open) return;
    if (record.cycle !== cycle()) { openBoutique(items); return; }
    ctl.set(`Workshop edition ${record.cycle + 1} · through day ${record.cycle * 5 + 5}. ${record.generated ? 'AI invention' : 'House invention'}: ${record.item.desc}`,
      choices([...staples, record.item]));
  });
  function choices(stock) {
    return [...stock.map(it => ({ label: `${it.name} · ${money(it.price)}`, fn() {
      if (!staples.includes(it) && G.state.flags.circusEdition?.cycle !== cycle()) { toast('The workshop just changed editions.'); return; }
      if (!staples.includes(it) && G.state.flags.circusEdition.item.id !== it.id) { toast('That edition has ended.'); return; }
      if (G.state.player.money < it.price) { toast('Not enough cash.'); return; }
      if (!items.add(it)) return;
      G.addMoney(-it.price); G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
      bus.emit('log', { cat: 'shop', icon: '🛍', text: `Bought ${it.name} at Dog Circus`, money: -it.price });
    } })), { label: 'Just looking' }];
  }
}
