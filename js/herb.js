// Herb: SF weed. Joints and edibles (bought from park regulars with "special":"herb" in data/npcs.json, e.g. at Sharon Meadow) give a
// random mix of effects: a wobbly camera (like a drink), shifted colours, a breathing field of view, giggles, and not being able
// to find your phone for a while. Edibles are slow to start and last much longer. State lives in flags.herb so it saves with the game.
// API (G.mods.herb): use(item) -> true when consumed, dealerMenu(npc, ctl, back), active(), level().
import { G, bus, clamp, damp, rng } from './core.js';
import { toast } from './ui.js';
import { input } from './input.js';

const PRICE = 20, DAILY_STOCK = 3, MAX_HOURS = 14;
const flags = () => G.state.flags;
const absHours = () => (G.clock.day - 1) * 24 + G.clock.hour;
const S = () => flags().herb || null;
const pick = a => a[Math.floor(Math.random() * a.length) % a.length];

let lvl = 0, prevSway = 0, tint = null, baseFov = 52, fovOn = false, giggleT = 20, lastFumble = -9;

const ONSET = {
  wobble: 'The ground has a gentle sway to it. Lovely.',
  colors: 'The colors are… louder. Why are they so loud?',
  breathe: 'The whole world is breathing. In. Out. In.',
  giggle: "You can't stop smiling. Nothing is even funny.",
  phone: null,
};
const GIGGLES = [
  'That pigeon looks extremely judgmental.', 'Wow. Hands. Have you really looked at your hands?', 'You are suddenly, intensely hungry.',
  'You forgot what you were doing. It is fine. It is great, actually.', 'The fog is just the city thinking.', 'You giggle at a parking meter.',
];
const FUMBLE = [
  'You pat down your pockets. Keys, lint, a feather… where is your phone?', "Phone? You had a phone. You're pretty sure you had a phone.",
  'You check the same pocket four times. Still no phone.', 'Your phone is definitely somewhere. Somewhere is very big.', 'You look at your hands. No phone. Just hands.',
];
const WITNESS = ['Mmm. Is that…? Ah. The Haight.', 'Cute. Just don’t wave that near the kids.', 'Smells like 1967 over here.', 'Ah, a fellow connoisseur.', 'Hey, pass that—oh, never mind.'];

export function init() {
  tint = document.createElement('div'); tint.id = 'herb-tint';
  tint.style.cssText = 'position:fixed;inset:0;pointer-events:none;display:none';
  const v = document.getElementById('vignette');
  if (v) v.after(tint); else document.body.append(tint);
  if (G.camera) baseFov = G.camera.fov;
  G.phoneBlocked = () => {
    const s = S(); if (!s || !(s.phoneUntil > absHours())) return null;
    return pick(FUMBLE);
  };
  bus.on('state:loaded', () => { lvl = 0; prevSway = 0; giggleT = 20; resetVisuals(); });
}

export const active = () => { const s = S(); return !!s && (s.until > absHours() || !!s.pending); };
export const level = () => lvl;

// ------------------------------------------------------------------------------------------------ using it
/** Smoke / eat one. Returns true when the item was used up. */
export function use(item) {
  const P = G.player;
  if (G.mode === 'inside' && !(G.interior && G.interior.b && G.interior.b.key === 'player_apartment')) { toast('Not in here. Step outside, or take it home.'); return false; }
  const now = absHours(), s = S();
  if (s && s.uses >= 3 && s.until - now > 4) toast('That might have been one too many. The floor is very interesting right now.');
  if (item.fn === 'edible') {
    toast('😋 You eat the brownie. Chocolate, and something grassy. Nothing yet… give it time.');
    const st = flags().herb ||= blank(now);
    st.pending = { at: now + 0.7 + Math.random() * 0.6, strength: 1.5, hours: 8 + Math.random() * 3 }; st.uses++;
    G.audio?.sfx?.('pop');
  } else {
    toast('🌿 You light up. It smells exactly like Haight Street.');
    apply(1, 3.5 + Math.random() * 2);
    G.audio?.sfx?.('pop');
    const n = G.mods.npcs?.nearest?.(P.pos.x, P.pos.z, 7);
    if (n && Math.random() < 0.6) G.mods.npcs.bubble?.(n, pick(WITNESS), 3.2);
  }
  return true;
}

function blank(now) { return { from: now, until: now, wobble: 0, hue: 0, sat: 0, breathe: 0, giggle: false, phoneUntil: 0, pending: null, uses: 0 }; }

function apply(strength, hours) {
  const now = absHours(), s = flags().herb ||= blank(now), was = s.until > now;
  if (!was) { s.from = now; s.wobble = s.hue = s.sat = s.breathe = 0; s.giggle = false; s.uses = 0; }
  s.uses++;
  s.until = Math.min(now + MAX_HOURS, Math.max(s.until, now + hours) + (was ? hours * 0.25 : 0));
  // every dose rolls a different mix, so no two sessions feel the same
  const n = clamp(1 + (rng.chance(0.55) ? 1 : 0) + (rng.chance(0.2) ? 1 : 0) + (strength > 1.2 ? 1 : 0), 1, 4);
  const got = rng.shuffle(['wobble', 'colors', 'phone', 'breathe', 'giggle']).slice(0, n);
  for (const e of got) {
    if (e === 'wobble') s.wobble = Math.min(1.6, s.wobble + rng.range(0.5, 0.9) * strength);
    else if (e === 'colors') { s.hue = (rng.chance(0.5) ? 1 : -1) * rng.range(20, 75); s.sat = rng.range(1.2, 1.65); }
    else if (e === 'breathe') s.breathe = Math.min(1.5, s.breathe + rng.range(0.5, 1) * strength);
    else if (e === 'giggle') s.giggle = true;
    else if (e === 'phone') s.phoneUntil = Math.max(s.phoneUntil, now + rng.range(1.5, 3) * strength);
  }
  got.filter(e => ONSET[e]).forEach((e, i) => setTimeout(() => toast('🌿 ' + ONSET[e]), 1200 + i * 2200));
}

// ------------------------------------------------------------------------------------------------ per frame
export function update(dt) {
  if (!G.started) return;
  const s = S(), now = absHours();
  if (s && s.pending && now >= s.pending.at) { const p = s.pending; s.pending = null; toast('🌿 Oh. Oh, there it is.'); apply(p.strength, p.hours); }
  const rem = s ? s.until - now : 0, on = !!s && rem > 0;
  if (s && s.phoneUntil && now >= s.phoneUntil) { s.phoneUntil = 0; toast('📱 You find your phone. It was in your hand the whole time.'); }
  const target = on ? clamp(rem / 1.5, 0, 1) * clamp(0.25 + (now - s.from) / 0.25, 0, 1) : 0;
  lvl = damp(lvl, target, 0.8, dt);
  if (!on && lvl < 0.02 && s && !s.pending) {
    if (!(s.phoneUntil > now)) { flags().herb = null; resetVisuals(); toast('🌿 The world comes back into focus.'); return; }
  }
  if (!s || lvl < 0.01) { if (!s) lvl = 0; if (fovOn || tint.style.display !== 'none') resetVisuals(); return; }
  const t = G.time;
  if (s.wobble) {
    const sw = Math.sin(t * 0.9) * 0.035 + Math.sin(t * 1.7) * 0.02;
    input.cam.yaw += (sw - prevSway) * lvl * s.wobble * 2.4; prevSway = sw;
  }
  if (s.hue) {
    const h = Math.round(s.hue * lvl * (0.75 + 0.25 * Math.sin(t * 0.4))), sat = (1 + (s.sat - 1) * lvl).toFixed(2);
    const css = `hue-rotate(${h}deg) saturate(${sat})`;
    if (tint.dataset.f !== css) { tint.dataset.f = css; tint.style.backdropFilter = tint.style.webkitBackdropFilter = css; }
    tint.style.display = 'block';
  } else if (tint.style.display !== 'none') tint.style.display = 'none';
  if (s.breathe && G.camera) {
    G.camera.fov = baseFov + Math.sin(t * 1.1) * 3.6 * lvl * s.breathe; G.camera.updateProjectionMatrix(); fovOn = true;
  }
  if (s.giggle && lvl > 0.3 && G.mode !== 'race') { giggleT -= dt; if (giggleT <= 0) { giggleT = 18 + Math.random() * 22; toast('🌿 ' + pick(GIGGLES)); } }
}

function resetVisuals() {
  if (tint) { tint.style.display = 'none'; tint.dataset.f = ''; }
  if (fovOn && G.camera) { G.camera.fov = baseFov; G.camera.updateProjectionMatrix(); }
  fovOn = false;
}

// ------------------------------------------------------------------------------------------------ dealers
/** Called from an NPC's talk menu. `back(text)` returns to that NPC's normal menu. */
export function dealerMenu(n, ctl, back) {
  const d = n.def || {}, h = d.herb || {}, item = d.sells || 'joint', name = item === 'edible' ? 'Special Brownie' : 'Joint';
  const f = flags(); f.herb_sold ||= {};
  let rec = f.herb_sold[n.id]; if (!rec || rec.day !== G.clock.day) rec = f.herb_sold[n.id] = { day: G.clock.day, n: 0 };
  const offer = (text) => {
    const left = DAILY_STOCK - rec.n;
    if (left <= 0) return back(h.out || "That's all I've got today. Come back tomorrow, friend.");
    ctl.set(text, [
      { label: `Buy a ${name} ($${PRICE})`, keep: true, fn: c => buy(c) },
      { label: 'Never mind', keep: true, fn: () => back(h.no || "No pressure. You didn't see me. I didn't see you.") },
    ]);
  };
  const buy = (c) => {
    const items = G.mods.items;
    if (G.state.player.money < PRICE) return back(h.broke || `Twenty bucks, friend. You're a little short.`);
    if (!items || !items.add) return back('Not today.');
    if (!items.add(item, { silent: true })) return back(`Your bag's full, friend. Make some room.`);
    G.addMoney(-PRICE); rec.n++;
    G.audio?.sfx?.('coin'); toast(`🎒 ${name} added to your bag. (−$${PRICE})`);
    if (rec.n >= DAILY_STOCK) return back(h.sold || 'Pleasure. And that’s the last of it for today. Keep it low-key.');
    offer(h.more || 'Anything else?');
  };
  offer(h.pitch || (n.herbMet ? 'Back again? Same deal.' : "Depends who's asking. You're not a cop. Cops can't drum. Twenty bucks."));
  n.herbMet = true;
}
