// What the Helper agent (Karl / Bloopy) knows about the player's phone and life, plus actions that operate the phone instead of
// moving the character. Actions resolve to {ok, note}; risky ones (texting a contact) return {ok, confirm, pending} until the
// player confirms, and brain.js asks for that confirmation in the chat.
import { G } from '../core.js';
import { toast } from '../ui.js';
import { homeApps, openPhone } from '../phoneshell.js';
import { available as storeApps, install } from '../apps/appstore.js';
import { contactList, sendText } from '../apps/messages.js';
import { CHANNELS, nowPlaying, setChannel, setVolume, skip as skipTrack } from '../music/scaffold.js';
import { openPointAndShoot, pointAndShootOpen } from '../apps/camera.js';
import { resolvePlace } from './places.js';

const ok = note => ({ ok: true, note });
const fail = note => ({ ok: false, note });
const norm = s => String(s ?? '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const clip = (s, n) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const safe = (fn, dflt) => { try { return fn(); } catch { return dflt; } };
const FILLER = new Set(['the', 'a', 'an', 'my', 'to', 'on', 'in', 'of', 'app', 'apps', 'please', 'phone', 'open', 'launch', 'start', 'show', 'me', 'up', 'some', 'station', 'channel', 'item', 'from', 'bag']);

/** Best match for free text among list items; names(x) gives the strings to compare against. */
export function bestMatch(q, list, names) {
  const nq = norm(q); if (!nq) return null;
  const qt = nq.split(' ').filter(t => !FILLER.has(t));
  let top = null, ts = 0;
  for (const x of list) {
    let s = 0;
    for (const n of names(x)) {
      const nn = norm(n); if (!nn) continue;
      if (nn === nq || nn === qt.join(' ')) s = Math.max(s, 3);
      else if (nn.length > 2 && ` ${nq} `.includes(` ${nn} `)) s = Math.max(s, 2 + nn.length / 100);
      else if (qt.length && nn.includes(qt.join(' '))) s = Math.max(s, 1.5);
      else if (qt.length) {
        const nt = nn.split(' ');
        const hit = qt.filter(t => nt.some(u => u === t || (t.length > 3 && u.length > 3 && (u.startsWith(t) || t.startsWith(u))))).length;
        if (hit) s = Math.max(s, (hit / qt.length) * 0.7 + (hit / nt.length) * 0.3);
      }
    }
    if (s > ts) { ts = s; top = x; }
  }
  return ts >= 0.5 ? top : null;
}

// ------------------------------------------------------------------------------------------------ lookups
const APP_WORDS = {
  messages: ['texts', 'text', 'sms', 'inbox', 'chat'], lifecoach: ['goals', 'goal', 'objectives', 'coach', 'quests'], parties: ['party', 'parties', 'plus one', 'invites'],
  scaffold: ['radio', 'music', 'songs'], gossip: ['gossip', 'rumors'], cars: ['car', 'rental', 'rent a car'], camera: ['photo', 'photos', 'pictures'],
  bag: ['inventory', 'items', 'backpack'], appstore: ['app store', 'store', 'downloads'], fourchess: ['chess'], blackhorse: ['horse betting', 'bets', 'betting'],
  sendro: ['money', 'payments', 'pay'], news: ['headlines'], birdcam: ['bird', 'birds', 'parrot'], settings: ['options'], map: ['maps'],
};
const findApp = (q, list) => bestMatch(q, list, a => [a.name, a.id, ...(APP_WORDS[a.id] || [])]);
const contacts = () => contactList().filter(c => !c.sys && !c.blocked);
const findContact = q => bestMatch(q, contacts(), c => [c.name, c.name.replace(/^(Mr\.|Ms\.|Mrs\.|Officer|Dr\.|Padre)\s+/, '').split(' ')[0]]);
const bag = () => safe(() => G.mods.items.list(), []) || [];
const findItem = q => bestMatch(q, bag(), i => [i.name, i.id, i.fn || '']);
const findStation = q => bestMatch(q, CHANNELS, c => [c.name, c.id, c.genre, ...c.genre.split(/ & | /)]);
const stationLine = () => { const np = nowPlaying(), t = np.track; return `${np.channel.name} (${np.channel.genre})${t?.title ? `, "${clip(t.title, 40)}" by ${clip(t.artist, 30)}` : ''}, volume ${Math.round(np.volume * 100)}%`; };
const fmtH = h => `${((h + 11) % 12) + 1} ${h % 24 >= 12 ? 'PM' : 'AM'}`;
const goals = () => safe(() => G.mods.story.tips(), []) || [];
const partyLine = x => `${x.p.themeName || x.theme?.name || 'Party'} at ${x.venue}${x.live ? ' (on now)' : x.startsIn > 0 ? ` (starts in ${Math.ceil(x.startsIn)}h)` : ''}${x.host ? `, host ${x.host}` : ''}${x.friends?.length ? `, friends: ${x.friends.slice(0, 3).join(', ')}` : ''}${x.attended ? ', attended' : ''}`;
const lastFrom = c => [...c.thread].reverse().find(m => !m.me);

/** One line about a place: kind, district, distance and opening hours. */
export function placeLine(p) {
  if (!p) return '';
  const I = G.mods.interiors, b = p.building != null ? G.world.byId?.[p.building] : null;
  const d = Math.hypot(p.x - G.player.pos.x, p.z - G.player.pos.z);
  const district = safe(() => G.world.district(p.x, p.z), '');
  let hours = '';
  if (b && I?.hoursOf) {
    const h = I.hoursOf(b);
    hours = h ? `; ${I.isOpen(b) ? 'open now' : 'closed now'} (hours ${fmtH(h[0])} to ${fmtH(h[1])})` : '; open any time';
    const party = safe(() => G.mods.parties.listing().find(x => x.b === b), null);
    if (party) hours += `; party: ${partyLine(party)}`;
  }
  return `${p.name} (${p.kind}${district ? `, ${district}` : ''}), ${d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d) + ' m'} away${hours}`;
}

/** Compact view of the phone and the player's life for the model's first prompt. */
export function insight() {
  const f = G.state.flags, out = {};
  out.goal = clip(goals().find(t => t.state === 'now')?.text || 'all Life Coach goals done', 170);
  out.apps = homeApps().map(a => { const n = safe(() => (a.badge ? a.badge() : 0), 0); return n ? `${a.name} (${n})` : a.name; }).join(', ');
  out.storeDownloads = safe(() => storeApps().map(a => a.name).slice(0, 10).join(', '), '') || 'none';
  out.contacts = contacts().map(c => c.name).slice(0, 15).join(', ') || 'none';
  out.unreadTexts = contactList().filter(c => !c.blocked && c.unread > 0).slice(0, 3).map(c => `${c.name}: ${clip(lastFrom(c)?.text, 90)}`);
  out.news = (f.news?.log || []).filter(n => !n.read).slice(0, 3).map(n => clip(n.title, 70));
  out.gossip = (f.gossip?.posts || []).filter(p => !p.read).slice(0, 2).map(p => `${p.a?.name || '?'}: ${clip(p.text, 80)}`);
  out.parties = safe(() => G.mods.parties.listing().slice(0, 3).map(partyLine), []);
  const held = safe(() => G.mods.items.heldItem(), null);
  out.bag = bag().map(i => i.name).slice(0, 12).join(', ') || 'empty';
  out.holding = held ? held.name : 'nothing';
  out.radio = safe(stationLine, 'off');
  return out;
}

// ------------------------------------------------------------------------------------------------ check: read more
const CHECK = {
  texts(a) {
    const who = a.from ?? a.contact ?? a.person ?? a.name;
    if (who) {
      const c = bestMatch(who, contactList().filter(x => !x.blocked), x => [x.name, x.name.split(' ')[0]]);
      if (!c) return fail(`no contact called "${who}". Contacts: ${contacts().map(x => x.name).join(', ') || 'none'}`);
      c.unread = 0;
      const first = c.name.split(' ')[0];
      return ok(`${c.name} thread (oldest first): ${c.thread.slice(-6).map(m => `${m.me ? 'You' : first}: ${clip(m.text, 110)}`).join(' | ') || 'no messages yet'}`);
    }
    const list = contactList().filter(c => !c.blocked).sort((x, y) => (y.last?.t || 0) - (x.last?.t || 0)).slice(0, 6);
    return ok(list.map(c => { const m = c.thread[c.thread.length - 1]; return `${c.name}${c.unread ? ` (${c.unread} unread)` : ''}: ${m ? (m.me ? 'You: ' : '') + clip(m.text, 70) : '-'}`; }).join(' | ') || 'no conversations yet');
  },
  news() {
    const log = (G.state.flags.news?.log || []).slice(0, 5);
    log.forEach(n => { n.read = true; });
    return ok(log.map(n => `${n.title}: ${clip(n.body, 90)}`).join(' | ') || 'no news');
  },
  gossip() {
    const posts = (G.state.flags.gossip?.posts || []).slice(0, 4);
    posts.forEach(p => { p.read = true; });
    return ok(posts.map(p => `${p.a?.name || '?'} (${p.district || 'SF'}): ${clip(p.text, 100)}`).join(' | ') || 'no gossip');
  },
  parties() {
    const l = safe(() => G.mods.parties.listing(), []);
    return ok(l.length ? l.map(partyLine).join(' | ') : 'no parties known today; invites show up in Plus One as you meet people');
  },
  goals() {
    const t = goals(), i = t.findIndex(g => g.state === 'now');
    if (i < 0) return ok(`all ${t.length} Life Coach goals are done`);
    const tg = t[i].target;
    return ok(`Goal ${i + 1} of ${t.length} (now): ${t[i].text}${tg ? ` Target: ${tg.name || 'on the map'} (use place "goal").` : ''}${t[i + 1] ? ` Next: ${t[i + 1].text}` : ''}`);
  },
  bag() {
    const held = safe(() => G.mods.items.heldItem(), null);
    return ok(bag().map(i => `${i.name}${i.fn ? ` [${i.fn}]` : ''}${held && held.id === i.id ? ' (in hand)' : ''}`).join(', ') || 'the bag is empty');
  },
  apps() {
    return ok(`Installed: ${homeApps().map(a => a.name).join(', ')}. In the SF3AM Store: ${safe(() => storeApps().map(a => `${a.name} (${a.category}: ${clip(a.desc, 40)})`).join(', '), '') || 'nothing new'}`);
  },
  radio() { return ok(`Scaffold is playing ${stationLine()}. Stations: ${CHANNELS.map(c => `${c.name} (${c.genre})`).join(', ')}`); },
  place(a) { const q = a.place ?? a.from ?? ''; const p = resolvePlace(q); return p ? ok(placeLine(p)) : fail(`"${q}" is not a place in this game`); },
};
const CHECK_WORDS = { texts: ['text', 'messages', 'message', 'sms', 'inbox'], news: ['headlines'], gossip: ['nextgossip', 'rumors'], parties: ['party', 'plus one', 'invites'], goals: ['goal', 'life coach', 'objective', 'objectives'], bag: ['inventory', 'items'], apps: ['app', 'store', 'phone'], radio: ['music', 'scaffold', 'station'], place: ['hours'] };

// ------------------------------------------------------------------------------------------------ actions
/** Phone actions; each is (args, ctx, {until, sleep}) -> {ok, note}. */
export const PHONE_ACTIONS = {
  async check(a) {
    const what = String(a.what ?? a.app ?? a.topic ?? a.target ?? '');
    const from = /\b(?:from|with)\s+(.+)$/i.exec(what);
    if (from && !a.from) a = { ...a, from: from[1] };
    const k = bestMatch(what.replace(/\b(?:from|with)\s+.+$/i, ''), Object.keys(CHECK), id => [id, ...(CHECK_WORDS[id] || [])]);
    if (!k) return fail(`check what? Use one of: ${Object.keys(CHECK).join(', ')}`);
    const r = CHECK[k](a);
    return { ...r, note: clip(r.note, 700) };
  },

  async info(a) { return CHECK.place({ place: a.place ?? a.target ?? a.name ?? '' }); },

  async open_app(a) {
    const q = a.app ?? a.name ?? a.target ?? a.place ?? '';
    const app = findApp(q, homeApps());
    if (!app) {
      const s = safe(() => findApp(q, storeApps()), null);
      return fail(s ? `${s.name} is not installed; download it first with install_app` : `there is no "${q}" app on this phone`);
    }
    openPhone(app.id);
    return ok(`opened ${app.name} on the phone`);
  },

  async install_app(a) {
    const q = a.app ?? a.name ?? a.target ?? '';
    const s = findApp(q, storeApps());
    if (!s) { const have = findApp(q, homeApps()); return have ? ok(`${have.name} is already installed`) : fail(`the SF3AM Store has no "${q}" app`); }
    install(s.id);
    toast(`⬇ ${s.name} downloaded.`);
    return ok(`downloaded ${s.name} from the SF3AM Store; it is on the home screen now`);
  },

  async send_text(a, ctx, h) {
    const to = a.to ?? a.contact ?? a.person ?? a.target ?? '', msg = clip(a.message ?? a.text ?? a.body ?? '', 160);
    const c = findContact(to);
    if (!c) return fail(`"${to}" is not in the player's contacts. Contacts: ${contacts().map(x => x.name).join(', ') || 'none'}`);
    if (!msg) return fail('no message text given');
    if (!ctx.confirmed) return { ok: true, note: 'waiting for the player to confirm', confirm: `Text ${c.name}: "${msg}"?`, pending: { do: 'send_text', to: c.name, message: msg } };
    const before = c.thread.length;
    if (!sendText(c.id, msg)) return fail(`could not text ${c.name}`);
    toast(`💬 Sent to ${c.name}`);
    ctx.status(`waiting for ${c.name.split(' ')[0]} to reply…`);
    const r = await h.until(ctx, () => c.thread.length > before + 1 && !c.thread[c.thread.length - 1].me, 25);
    const last = c.thread[c.thread.length - 1];
    return ok(r === 'ok' && last && !last.me ? `sent. ${c.name} replied: "${clip(last.text, 200)}"` : `sent to ${c.name}; no reply yet`);
  },

  async radio(a) {
    const notes = [], st = String(a.station ?? a.channel ?? a.genre ?? '').trim();
    if (st && !/^(next|skip)$/i.test(st)) {
      const ch = findStation(st);
      if (!ch) return fail(`no Scaffold station like "${st}". Stations: ${CHANNELS.map(c => `${c.name} (${c.genre})`).join(', ')}`);
      setChannel(ch.id); notes.push(`tuned Scaffold to ${ch.name} (${ch.genre})`);
    }
    if (a.skip === true || /^(next|skip)$/i.test(st)) { skipTrack(); notes.push('skipped to the next track'); }
    if (a.volume != null && a.volume !== '') {
      let v = parseFloat(a.volume);
      if (!Number.isFinite(v)) return fail('volume must be a number from 0 to 100');
      if (v > 1) v /= 100;
      v = Math.max(0, Math.min(1, v));
      setVolume(v); notes.push(`volume ${Math.round(v * 100)}%`);
    }
    return ok(notes.length ? notes.join(', ') : `playing ${stationLine()}`);
  },

  async hold(a) {
    const I = G.mods.items, q = String(a.item ?? a.target ?? a.name ?? '').trim();
    if (!I?.hold) return fail('the bag is unavailable');
    if (!q || /^(nothing|none|empty|away|put away|put it away)$/i.test(q)) { I.hold(null); return ok('hands are empty now'); }
    const it = findItem(q);
    if (!it) return fail(`there is no "${q}" in the bag. Bag: ${bag().map(i => i.name).join(', ') || 'empty'}`);
    I.hold(it.uid);
    return ok(`now holding ${it.name}${it.fn ? ' (it can be used with use_item)' : ''}`);
  },

  async drop_item(a, ctx) {
    const I = G.mods.items, q = String(a.item ?? a.target ?? a.name ?? '').trim();
    if (!I?.drop) return fail('the bag is unavailable');
    if (G.mode === 'inside') return fail('items cannot be dropped inside; use the bag to put the item away');
    const it = q ? findItem(q) : I.heldItem();
    if (!it) return fail(q ? `there is no "${q}" in the bag. Bag: ${bag().map(i => i.name).join(', ') || 'empty'}` : 'nothing in hand; name an item from the bag');
    if (!ctx.confirmed) return { ok: true, note: 'waiting for the player to confirm', confirm: `Drop ${it.name} on the ground?`, pending: { do: 'drop_item', item: it.name } };
    return I.drop(it.uid) ? ok(`dropped ${it.name}; it can be picked up again`) : fail(`could not drop ${it.name}`);
  },

  async use_item(a, ctx, h) {
    const I = G.mods.items, q = String(a.item ?? a.target ?? a.name ?? '').trim();
    if (!I?.useHeld) return fail('the bag is unavailable');
    if (q) {
      const it = findItem(q);
      if (!it) return fail(`there is no "${q}" in the bag. Bag: ${bag().map(i => i.name).join(', ') || 'empty'}`);
      if (I.heldItem()?.id !== it.id) I.hold(it.uid, true);
    }
    const it = I.heldItem();
    if (!it) return fail('nothing in hand; name an item from the bag');
    if (G.player.vehicle) return fail('items cannot be used while riding; leave the vehicle first');
    const used = I.useHeld();
    await h.sleep(ctx, 0.4);
    return used ? ok(`used ${it.name}`) : fail(`could not use ${it.name} right now`);
  },

  async photo(a) {
    const mode = norm(a.mode ?? a.style ?? a.filter ?? '');
    if (/point|aim|viewfinder|zoom/.test(mode)) {
      openPointAndShoot();
      return pointAndShootOpen() ? ok('opened the point-and-shoot camera; the player aims and presses Shoot') : fail('the camera is unavailable right now');
    }
    if (!G.screenshot) return fail('the camera is unavailable');
    const bw = /bw|black|white|mono|noir/.test(mode);
    await G.screenshot(bw ? { filter: 'bw' } : {});
    return ok(`took a ${bw ? 'black and white ' : ''}photo of the scene`);
  },
};

export const PHONE_ALIAS = {
  read: 'check', look: 'check', check_phone: 'check', lookup: 'info', look_up: 'info', hours: 'info', place_info: 'info',
  open: 'open_app', launch: 'open_app', open_phone: 'open_app', install: 'install_app', download: 'install_app', download_app: 'install_app',
  text: 'send_text', send_message: 'send_text', sms: 'send_text', music: 'radio', play_music: 'radio', set_station: 'radio', scaffold: 'radio',
  hold_item: 'hold', equip: 'hold', put_down: 'drop_item', drop: 'drop_item', drop_item: 'drop_item',
  use_held: 'use_item', eat: 'use_item', drink: 'use_item', take_photo: 'photo', camera: 'photo', snap: 'photo',
};
