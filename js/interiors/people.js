// Interior staff / patrons: little people that idle, face the player and talk (AI-flavoured when available, deterministic otherwise).
import { G, damp, angDiff, rng, hashStr } from '../core.js';
import { say } from '../ui.js';
import { ai } from '../ai.js';
import { OFFER_LINES, NO_FAKE_NUMBERS, asksForNumber, declineNumber, swapNumbers } from '../phonenumbers.js';

const GENERIC = [
  'Fog\'s thick today, isn\'t it?', 'Can\'t complain. Well, I can, but nobody pays me to.', 'You look like someone who knows where the good coffee is.',
  'Things have been quiet. I like quiet.', 'If you see a sea lion down at the pier, tell it I said hi.', 'Busy week. Everyone\'s in a hurry to nowhere.',
];

/** addPerson(ctx, room, o): ctx = {persons:[], api}. o: {name,title,x,z,rot,look,pose,persona,greet,lines,topics,menu,portrait,tag,r,actLabel,act,talkLabel} */
export function addPerson(ctx, room, o) {
  const models = G.models;
  const obj = models.makePerson({ seed: hashStr(o.name || 'p') % 1000, ...(o.look || {}) });
  obj.position.set(o.x, o.y || 0, o.z); obj.rotation.y = o.rot || 0;
  if (obj.userData.setPose) obj.userData.setPose(o.pose || 'stand');
  room.group.add(obj);
  const rec = { obj, name: o.name, x: o.x, z: o.z, baseRot: o.rot || 0, def: o, turn: o.turn ?? 1.1, pose: o.pose || 'stand', hist: [] };
  ctx.persons.push(rec);
  if (o.interact !== false) {
    const pos = ctx.api.world(o.x, o.z);
    const talk = () => converse(rec);
    ctx.api.addInteractable({
      id: 'npc_' + (o.name || '').replace(/\W+/g, '_'), pos, r: o.r || 2.4, label: o.name + (o.title ? ' · ' + o.title : ''), talkLabel: o.talkLabel || 'Talk', actLabel: o.actLabel,
      talk, act: o.act ? () => o.act(rec) : null,
    });
  }
  return rec;
}

export function updatePersons(list, dt) {
  const P = G.player, g = list.length && list[0].obj.parent;
  if (!g) return;
  const px = P.pos.x - g.position.x, pz = P.pos.z - g.position.z;
  for (const r of list) {
    const u = r.obj.userData;
    if (u.animate) u.animate(dt, 0);
    if (r.def.fixed) continue;
    const dx = px - r.x, dz = pz - r.z, d2 = dx * dx + dz * dz;
    let target = r.baseRot;
    if (d2 < 36) { const want = Math.atan2(dx, dz), delta = angDiff(r.baseRot, want); target = r.baseRot + Math.max(-r.turn, Math.min(r.turn, delta)); }
    r.obj.rotation.y += angDiff(r.obj.rotation.y, target) * Math.min(1, 4 * dt);
  }
}

function menuFor(rec) {
  const d = rec.def;
  const base = d.menu ? d.menu(rec) : [];
  const swap = rec.offered && canSwap(rec) ? [{ label: '📱 Swap numbers', keep: true, fn: ctl => ctl.set(swapWith(rec), menuFor(rec)) }] : [];
  return [...swap, ...base, { label: 'Chat', keep: true, fn: ctl => { const line = pick(d.lines || GENERIC); ctl.set(withOffer(rec, line), menuFor(rec)); } }, { label: 'Bye' }];
}
const pick = (a) => a[Math.floor(rng.next() * a.length) % a.length];

// Only people backed by a named NPC (o.npcId) have a phone number to give; everyone else politely declines.
const npcOf = (rec) => (rec.def.npcId && G.mods.npcs?.byId?.(rec.def.npcId)) || null;
const canSwap = (rec) => !!npcOf(rec) && !!G.mods.apps?.canOfferContact?.(rec.def.npcId);
function swapWith(rec) {
  const n = npcOf(rec);
  rec.offered = false;
  return n ? swapNumbers(G.mods.npcs.contactInfo(n)) : declineNumber();
}
/** After a few exchanges a named NPC may offer their number (at most twice per visit). */
function withOffer(rec, line) {
  rec.turns = (rec.turns || 0) + 1;
  if (rec.offered || rec.turns < 3 || (rec.offerTries || 0) >= 2 || !canSwap(rec) || rng.next() > 0.6) return line;
  rec.offered = true; rec.offerTries = (rec.offerTries || 0) + 1;
  return `${line} ${pick(OFFER_LINES)}`;
}

export function converse(rec, text) {
  const d = rec.def;
  const greet = typeof d.greet === 'function' ? d.greet(rec) : (Array.isArray(d.greet) ? pick(d.greet) : (d.greet || `Hi there. I'm ${d.name}.`));
  say(d.name, text || greet, {
    portrait: d.portrait || '🙂', tag: d.tag || d.title || '', choices: menuFor(rec),
    free: (t, ctl) => reply(rec, t, ctl),
  });
}

async function reply(rec, text, ctl) {
  const d = rec.def, low = text.toLowerCase();
  if (asksForNumber(text)) { ctl.set(swapWith(rec), menuFor(rec)); return; }
  let out = null, viaAi = false;
  if (d.topics) for (const k in d.topics) if (new RegExp(k, 'i').test(low)) { const v = d.topics[k]; out = typeof v === 'function' ? v(rec) : Array.isArray(v) ? pick(v) : v; break; }
  if (!out && ai.available) {
    ctl.set('…', [{ label: '…', keep: true, fn: () => {} }]);
    rec.hist.push({ role: 'user', content: text });
    const sys = `You are ${d.name}, ${d.title || 'a local'} in San Francisco. ${d.persona || ''} Reply in character in at most 2 short sentences (35 words), no emojis, no stage directions. ${NO_FAKE_NUMBERS} It is ${Math.floor(G.clock.hour)}:00 on day ${G.clock.day}.`;
    const r = await ai.chat({ system: sys, messages: rec.hist.slice(-6), max_tokens: 70 });
    if (r && r.text) { out = r.text.replace(/^["']|["']$/g, ''); viaAi = true; rec.hist.push({ role: 'assistant', content: out }); }
  }
  if (!out) {
    if (/hello|hi\b|hey/.test(low)) out = pick(['Hey, welcome in.', 'Hello! Look around, take your time.', 'Well hi there.']);
    else if (/thank/.test(low)) out = 'Any time. Really.';
    else if (/weather|rain|fog/.test(low)) out = G.weather && G.weather.rain > 0.3 ? 'Wet one. Perfect for staying in.' : 'Fog comes and goes. That\'s the deal with this city.';
    else out = pick(d.lines || GENERIC);
  }
  ctl.set(withOffer(rec, out), menuFor(rec), { ai: viaAi });
}
