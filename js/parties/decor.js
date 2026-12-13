// Turns an interior into a party while one is on: guests in conversation circles (named NPCs among them), the host,
// a temporary bar, a banner, string lights and balloons, optional easel art, and a music engine from js/music.
import * as THREE from 'three';
import { G, RNG, hashStr, bus } from '../core.js';
import { toast } from '../ui.js';
import { addPerson } from '../interiors/people.js';
import { balloon, bottleRow, cyl } from '../interiors/kit.js';
import { textSign } from '../interiors/room.js';
import { hangPaintings, hangingFor } from '../interiors/paintings.js';
import { NewarkEngine, makeBeat, NEWARK_BARS } from '../music/newark.js';
import { PortlandJazzEngine, GROOVES, LEADS, PROGRESSIONS } from '../music/portland.js';
import { DetroitEngine, makeTrackSpec, DETROIT_STYLES } from '../music/detroit.js';

const OUTFITS = ['casual', 'hoodie', 'coat', 'hipster', 'dress', 'casual'];

// ------------------------------------------------------------------------------------------------ free floor space
function blocked(cols, x, z, m) {
  for (const c of cols) {
    const dx = x - c.x, dz = z - c.z, cs = Math.cos(c.rot || 0), sn = Math.sin(c.rot || 0);
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    if (Math.abs(lx) < c.w / 2 + m && Math.abs(lz) < c.d / 2 + m) return true;
  }
  return false;
}
/** Floor-space finder over the interior's local coordinates: keeps clear of colliders, the doorway, people and hotspots. */
export function floorPlan(rec) {
  const { w, d } = rec.size, doorX = rec.room?.doorX ?? 0, o = rec.origin || { x: 0, z: 0 };
  const taken = [];
  for (const p of rec.persons || []) taken.push({ x: p.x, z: p.z, r: 0.75 });
  for (const i of rec.interactables || []) if (i.pos) taken.push({ x: i.pos.x - o.x, z: i.pos.z - o.z, r: 0.7 });
  const sp = rec.spawn || { x: doorX, z: d / 2 - 2.6 };
  const fp = {
    taken,
    free(x, z, clear = 0.45, gap = 0.75) {
      if (Math.abs(x) > w / 2 - 0.6 - clear * 0.5 || Math.abs(z) > d / 2 - 0.6 - clear * 0.5) return false;
      if (Math.hypot(x - doorX, z - d / 2) < 3.0 || Math.hypot(x - sp.x, z - sp.z) < 1.4) return false;
      if (blocked(rec.colliders || [], x, z, clear)) return false;
      return taken.every(t => Math.hypot(x - t.x, z - t.z) >= Math.max(gap, (t.r || 0) + clear * 0.5));
    },
    /** Shuffled candidate points on a jittered grid. */
    candidates(rnd, clear = 0.45) {
      const out = [];
      for (let x = -w / 2 + 0.8; x <= w / 2 - 0.8; x += 0.6) for (let z = -d / 2 + 0.8; z <= d / 2 - 0.8; z += 0.6) {
        const px = x + (rnd.next() - 0.5) * 0.25, pz = z + (rnd.next() - 0.5) * 0.25;
        if (fp.free(px, pz, clear)) out.push({ x: px, z: pz });
      }
      for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd.next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
      return out;
    },
    spot(rnd, clear) { return fp.candidates(rnd, clear)[0] || null; },
    claim(x, z, r = 0.75) { taken.push({ x, z, r }); },
  };
  return fp;
}

/** Positions for n guests, grouped in small circles facing each other. Returns [{x, z, rot}]. */
export function guestSpots(fp, n, rnd) {
  const out = [];
  let guard = 0;
  while (out.length < n && guard++ < 30) {
    const c = fp.spot(rnd, 0.9); if (!c) break;
    const k = Math.min(n - out.length, rnd.int(2, 4)), a0 = rnd.next() * Math.PI * 2, rad = k === 2 ? 0.55 : 0.78;
    let placed = 0;
    for (let j = 0; j < k; j++) {
      const a = a0 + (j / k) * Math.PI * 2, x = c.x + Math.sin(a) * rad, z = c.z + Math.cos(a) * rad;
      if (!fp.free(x, z, 0.35, 0.6)) continue;
      out.push({ x, z, rot: Math.atan2(c.x - x, c.z - z) }); placed++;
    }
    for (const p of out.slice(out.length - placed)) fp.claim(p.x, p.z, 0.6);
    fp.claim(c.x, c.z, 0.5);
  }
  // leftovers stand alone wherever there is room
  for (const p of fp.candidates(rnd, 0.35)) {
    if (out.length >= n) break;
    if (!fp.free(p.x, p.z, 0.35, 0.8)) continue;
    out.push({ x: p.x, z: p.z, rot: rnd.next() * Math.PI * 2 }); fp.claim(p.x, p.z, 0.6);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ music
let music = null; // {engine, kind, track, queued, retry, warned}
function nextTrack(kind, id, r) {
  if (kind === 'newark') return { id, key: r.pick([0, 3, 5, 7]), bpm: r.int(86, 98), timbre: 0.36, beat: makeBeat(id), len: NEWARK_BARS };
  if (kind === 'detroit') {
    const spec = makeTrackSpec(id, { style: r.pick(['techhouse', 'electro', 'deephouse']), bars: 80 });
    return { id, key: r.pick([9, 2, 7, 0]), bpm: r.int(...DETROIT_STYLES[spec.style].bpm), timbre: 0.4, spec, len: spec.bars };
  }
  const groove = r.pick(Object.keys(GROOVES)), progs = PROGRESSIONS[groove];
  return { key: r.int(0, 11), bpm: r.int(84, 104), timbre: 0.55, groove, lead: r.pick(LEADS), progression: r.pick(progs), swing: 0.55 };
}
function startMusic(kind, seed) {
  const a = G.audio; if (!a) return false;
  a.init?.(); a.resume?.();
  if (!a.ready) return false;
  stopMusic(0.2, true);
  const r = new RNG(hashStr(seed + ':' + Date.now()));
  const track = nextTrack(kind, `party:${seed}:${r.int(0, 9999)}`, r);
  const engine = kind === 'newark' ? new NewarkEngine(a) : kind === 'detroit' ? new DetroitEngine(a) : new PortlandJazzEngine(a);
  engine.setTrack(track, true); engine.setOutsideMix(22000, 0.42); engine.start();
  music = { engine, kind, track, queued: false, seed, r };
  G.musicHold = true; a.setDrone?.(0, 0.6);
  return true;
}
/** Stops the party's music (also called by the Music Lab when the player starts a session). */
export function stopMusic(fade = 0.8, keepHold = false) {
  if (music && music.engine) { try { music.engine.stop(fade); } catch { /* ignore */ } }
  const had = !!music; music = null;
  if (keepHold || !had) return;
  G.musicHold = false;
  const ch = G.state?.flags?.scaffold?.channel;
  if (G.audio?.ready && (!ch || ch === 'sfo')) G.audio.setDrone(1, 1.2);
}
export const musicNow = () => music;
function updateMusic() {
  const m = music; if (!m || !m.engine || m.kind === 'portland') return;
  const rb = m.engine.bar - m.engine.startBar;
  if (!m.queued && rb >= m.track.len - 1) { m.track = nextTrack(m.kind, `party:${m.seed}:${m.r.int(0, 9999)}`, m.r); m.engine.setTrack(m.track); m.queued = true; }
  if (m.queued && rb === 0) m.queued = false;
}

// ------------------------------------------------------------------------------------------------ props
function banner(text, w = 3.2) {
  const c = textSign(text, { px: 512, py: 128, bg: '#2a1240', fg: '#ffd27a', border: '#f08a2c', glow: '#f08a2c' });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, toneMapped: false }));
  m.scale.set(w, w / 4, 1); m.name = 'party_banner';
  return m;
}
function easel() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) { const l = cyl(s * 0.32, 0.85, 0.05, 0.025, 1.75, 0x8a5a2a); l.rotation.z = s * 0.12; g.add(l); }
  const back = cyl(0, 0.8, -0.32, 0.025, 1.65, 0x8a5a2a); back.rotation.x = -0.25; g.add(back);
  g.add(cyl(0, 0.95, 0.08, 0.03, 0.9, 0x6a4020)); g.children[g.children.length - 1].rotation.z = Math.PI / 2;
  return g;
}

// ------------------------------------------------------------------------------------------------ decorate
/**
 * decorate(rec, party, o) — o: {theme, data, guestDefs: [{id, name, title, look, lines, persona}], host: def|null,
 *   onTalk(id), drink(kind)}. Adds everything to rec and chains rec.update / rec.dispose.
 */
export function decorate(rec, p, o) {
  const room = rec.room, g = rec.group, rnd = new RNG(hashStr('party-decor:' + p.id));
  const persons = (rec.persons ||= []);
  const api = { world: (x, z) => rec.toWorld(x, z), addInteractable(i) { G.interact.add(i); rec.interactables.push(i); return i; } };
  const ctx = { persons, api, room };
  const S = { room, api, b: rec.b, ctx };
  const fp = floorPlan(rec);
  const theme = o.theme || {}, lines = theme.lines || [], extra = o.data?.guests || {};
  const { w, d } = rec.size, h = room?.h || 3.2;
  const added = [];
  const keep = (obj) => { g.add(obj); added.push(obj); return obj; };

  // banner across the room, string lights, balloons
  const bz = -d / 2 + Math.min(2.2, d * 0.22);
  const ban = keep(banner(p.sign || theme.sign || 'PARTY', Math.min(4, w * 0.45))); ban.position.set(0, h - 0.55, bz);
  room.addStringLights?.(-w / 2 + 0.4, bz + 0.6, w / 2 - 0.4, bz + 0.6, h - 0.3, { count: 18, sag: 0.35 });
  room.addStringLights?.(-w / 2 + 0.4, d / 4, w / 2 - 0.4, d / 4, h - 0.3, { count: 16, sag: 0.3 });
  const colors = [0xff5a8a, 0xffd23a, 0x5ad0ff, 0x9bd04a, 0xb57aff];
  for (let i = 0; i < 6; i++) {
    const s = fp.spot(rnd, 0.3); if (!s) break;
    const bl = keep(balloon(colors[i % colors.length])); bl.position.set(s.x, 0, s.z); bl.scale.setScalar(0.9 + rnd.next() * 0.3);
  }

  // theme furniture (tv, card tables, piano...)
  for (const kind of theme.props || []) {
    const s = fp.spot(rnd, 1.1); if (!s) continue;
    try { room.place(kind, s.x, s.z, Math.atan2(-s.x, -s.z)); fp.claim(s.x, s.z, 1.2); } catch { /* unknown furniture kind */ }
  }

  // temporary bar
  if (p.bar) {
    const s = fp.spot(rnd, 1.4);
    if (s) {
      const rot = Math.atan2(-s.x, -s.z);
      room.place('counter', s.x, s.z, rot);
      const bottles = keep(bottleRow(6, 0.98, 1.6, [0x3a8a4a, 0xd8a030, 0x8a2a3a, 0xf6efdd]));
      bottles.position.set(s.x, 0, s.z); bottles.rotation.y = rot;
      fp.claim(s.x, s.z, 1.5);
      const bx = s.x - Math.sin(rot) * 0.9, bzz = s.z - Math.cos(rot) * 0.9;
      const free = p.private;
      addPerson(ctx, room, {
        name: p.private ? 'Friend on drinks' : 'Pop-up Bartender', title: 'Bar', x: bx, z: bzz, rot, look: { female: rnd.chance(0.5), outfit: 'casual', seed: rnd.int(0, 999), hat: null },
        portrait: '🍹', greet: free ? 'Drinks are on the house. Well, on the host. Same thing tonight.' : 'Pop-up bar! Six bucks a drink, sodas are free.',
        lines: ['Pace yourself, it\'s a long night.', 'Water is the secret ingredient of every good party.', 'Somebody keeps asking for a cocktail called "The Fog". I\'m improvising.'],
        actLabel: 'Get a drink', act: () => o.drink?.(free),
        menu: () => [{ label: free ? 'Grab a drink (free)' : 'Buy a drink ($6)', fn: () => o.drink?.(free) }, { label: 'Just a soda', fn: () => o.drink?.(free, true) }],
      });
    }
  }

  // easel art
  let disposeArt = null;
  if (p.art) {
    const works = hangingFor('party:' + p.id, 3), spots = [];
    for (let i = 0; i < works.length; i++) {
      const s = fp.spot(rnd, 0.9); if (!s) break;
      const rot = Math.atan2(-s.x, -s.z), e = keep(easel()); e.position.set(s.x, 0, s.z); e.rotation.y = rot;
      room.collider(s.x, s.z, 0.8, 0.5, rot); fp.claim(s.x, s.z, 1.1);
      spots.push({ x: s.x + Math.sin(rot) * 0.06, z: s.z + Math.cos(rot) * 0.06, rot, maxW: 0.95, maxH: 1.0 });
    }
    if (spots.length) disposeArt = hangPaintings(S, works, spots, 1.45);
  }

  // host
  const people = [];
  if (o.host) {
    const s = fp.spot(rnd, 0.6) || { x: 0, z: 0 };
    fp.claim(s.x, s.z, 0.9);
    people.push(addPerson(ctx, room, {
      ...o.host, npcId: o.host.id, x: s.x, z: s.z, rot: Math.atan2(rec.spawn.x - s.x, rec.spawn.z - s.z), turn: 1.4, portrait: '🎉', tag: 'Host · ' + p.themeName,
      greet: () => { o.onTalk?.(o.host.id); return o.host.partyGreet; },
    }));
  }
  // guests: named friends first, then strangers
  const dancing = p.music ? (theme.dance || 0) : 0;
  const spots = guestSpots(fp, Math.max(0, p.guests - (o.host ? 1 : 0)), rnd);
  const defs = o.guestDefs || [];
  spots.forEach((s, i) => {
    const def = defs[i];
    const pose = rnd.next() < dancing ? 'dance' : rnd.chance(0.5) ? 'talk' : 'stand';
    if (def) {
      people.push(addPerson(ctx, room, {
        name: def.name, title: def.title, npcId: def.id, x: s.x, z: s.z, rot: s.rot, pose, look: def.look, portrait: '🙂', turn: 0.8,
        persona: (def.persona || '') + ` You are at a party: ${p.themeName}.`, lines: [...(def.lines || []).slice(0, 2), ...lines].filter(Boolean),
        greet: () => { o.onTalk?.(def.id); return def.partyGreet; },
      }));
      return;
    }
    const fn = extra.first || ['Sam'], tt = extra.titles || ['Guest'];
    const name = fn[rnd.int(0, fn.length - 1)], title = tt[rnd.int(0, tt.length - 1)];
    people.push(addPerson(ctx, room, {
      name, title, x: s.x, z: s.z, rot: s.rot, pose, turn: 0.6, interact: rnd.chance(0.7),
      look: { female: rnd.chance(0.5), outfit: OUTFITS[rnd.int(0, OUTFITS.length - 1)], seed: rnd.int(0, 999), hat: null },
      persona: `A ${title.toLowerCase()} enjoying a ${p.themeName} in San Francisco. Friendly, a little tipsy, chatty.`,
      lines: [...lines, ...(extra.lines || [])],
    }));
  });

  // music + party clock
  const prevUpdate = rec.update, prevDispose = rec.dispose;
  let retry = 0, t = 0;
  if (p.music) startMusic(p.music, p.id);
  rec.party = { id: p.id, people, get music() { return music; } };
  rec.update = (dt) => {
    prevUpdate?.(dt);
    t += dt;
    if (p.music) {
      retry -= dt;
      if (!music && retry <= 0) { retry = 2; startMusic(p.music, p.id); }
      updateMusic();
    }
    for (let i = 0; i < people.length; i++) {
      const q = people[i]; if (q.pose !== 'dance' || !q.obj) continue;
      q.obj.position.y = Math.max(0, Math.sin(t * 6 + i)) * 0.06;
    }
    if (o.isOver?.()) { o.isOver = null; toast('🌙 The lights come up. The party is winding down — time to head home.'); setTimeout(() => G.mods.interiors?.exit?.(), 1500); }
  };
  rec.dispose = () => {
    stopMusic(0.8);
    if (G.player) { G.player.dancing = false; G.player.danceRate = 1; }
    try { disposeArt?.(); } catch { /* ignore */ }
    ban.geometry.dispose(); ban.material.map?.dispose(); ban.material.dispose();
    prevDispose?.();
  };
  bus.emit('party:decorated', { rec, party: p });
  return rec.party;
}
