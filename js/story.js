// SF3AM story: onboarding objectives, light city events feeding the News app, rain announcements, and the D. McKeown mural easter egg.
import * as THREE from 'three';
import { G, bus, RNG, hashStr, rng } from './core.js';
import { setObjective } from './ui.js';
import { fillText, ensureDaily } from './apps/news.js';

const SS = () => (G.state.flags.story ||= { step: 0, wp: {}, next: 0, mural: false, rain: false, rainAt: -9, goalsVersion: 8 });
let checkT = 0, objT = 0, lastText = '', mural = null;

const dist = (x, z) => Math.hypot(x - G.player.pos.x, z - G.player.pos.z);
const poi = pred => (G.world.pois || []).filter(pred);
const nearestOf = list => { let b = null, bd = 1e18; for (const p of list) { const d = dist(p.x, p.z); if (d < bd) { bd = d; b = p; } } return b; };
const door = key => G.world.byKey?.[key]?.door;
const raceTarget = id => {
  const r = G.mods.races?.list?.().find(q => q.id === id);
  return r && { x: r.x, z: r.z, name: `${r.npcName} · ${r.name}` };
};
// Seattle Gallery is a named special; the Magpie Museum is a generated Fisherman's Wharf museum, so match it by name.
const isGallery = b => !!b && (b.key === 'seattle_gallery' || b.name === 'Magpie Museum');
let galleryCache = null;
const galleries = () => galleryCache ||= (G.world.buildings || []).filter(b => b.door && isGallery(b)).map(b => ({ x: b.door.x, z: b.door.z, name: b.name }));

const STEPS = [
  { id: 'phone', text: 'Press P (or tap 📱) to open your phone and read the welcome message.', done: () => !!SS().phoneOpened },
  {
    id: 'cafe', text: 'Find a café nearby. Open the Map app, search “Eats” and set a waypoint.',
    target: () => nearestOf(poi(p => p.kind === 'cafe')),
    done() { const c = nearestOf(poi(p => p.kind === 'cafe')); return !!c && dist(c.x, c.z) < 14 || !!SS().enteredCafe; },
  },
  { id: 'talk', text: 'Say hello to someone: stand close and press / (talk).', done: () => G.state.stats.npcsMet >= 1 || !!SS().talked },
  {
    id: 'circuits', text: 'Visit Fillmore Circuits in the Western Addition to look for a special app.',
    target: () => { const d = door('electronics_wa'); return d && { x: d.x, z: d.z, name: 'Fillmore Circuits' }; },
    done() { const d = door('electronics_wa'); return !!G.state.flags.crackerOwned || !!SS().enteredCircuits || (d && dist(d.x, d.z) < 10); },
  },
  {
    id: 'bloopy', text: 'Visit Bloopy Labs and talk to CEO Daphne Rourke.',
    target: () => { const d = door('bloopy_labs'); return d && { x: d.x, z: d.z, name: 'Bloopy Labs' }; },
    done: () => !!G.state.flags.startup_met,
  },
  {
    id: 'race', text: 'Find Dex Okafor at the Marina and accept his Marina Sprint challenge to unlock Hot Rod rental.',
    target: () => raceTarget('marina_sprint'),
    done: () => !!G.state.flags.races_dexAccepted,
  },
  {
    id: 'horse', text: 'Ride the Polo Derby with Marguerite at the Polo Field in Golden Gate Park.',
    target: () => raceTarget('polo_derby'),
    done: () => !!G.state.flags.races_firstHorseRaceDone,
  },
  {
    id: 'camera', text: 'Open the Camera app on your phone and take a point-and-shoot picture.',
    done: () => !!SS().pointShot,
  },
  {
    id: 'wolfy', text: 'Visit the University of the City on Lone Mountain and find Wolfy the mascot for a bike race.',
    target: () => { const t = raceTarget('lone_mountain_crit'); return t && { ...t, name: 'University of the City · Wolfy' }; },
    done: () => !!G.state.flags.races_firstBikeRaceDone,
  },
  {
    id: 'theo', text: 'Talk to Theo at the University’s Cervantes Library about photography opportunities.',
    target: () => { const d = door('uni_library'); return d && { x: d.x, z: d.z, name: 'Cervantes Library · Theo' }; },
    done: () => !!G.state.flags.coyoteBriefed,
  },
  {
    id: 'whidbey', text: 'Drop by Padre Whidbey’s office in Mission Hall and get his new number.',
    target: () => { const d = door('uni_hall'); return d && { x: d.x, z: d.z, name: 'Mission Hall · Padre Whidbey' }; },
    done: () => !!G.mods.apps?.isContact?.('padre_whidbey'),
  },
  {
    id: 'gallery', text: 'Take in some art: visit the Seattle Gallery or the Magpie Museum.',
    target: () => { const g = nearestOf(galleries()); return g && { x: g.x, z: g.z, name: g.name }; },
    done: () => !!SS().visitedGallery,
  },
  {
    id: 'animal', text: 'Photograph an animal: gulls, sea lions, squirrels… Bonus: a coyote is worth $500 to Theo’s archive.',
    done: () => !!SS().animalShot || (G.state.flags.coyoteArchive?.photos || 0) > 0,
  },
  {
    id: 'nightlife', text: 'Go out at night: dance at Foundation Nightclub after 8 PM or 111 Pinner, or attend a party (check Plus One on your phone).',
    target: () => { const c = nearestOf(['foundation_club', 'pinner_club'].map(k => { const d = door(k); return d && { x: d.x, z: d.z, name: G.world.byKey[k].name }; }).filter(Boolean)); return c; },
    done: () => !!SS().nightlife || (G.state.stats.partiesAttended || 0) > 0,
  },
  {
    id: 'shelter', text: 'Stop by the Hayes Green Dog Shelter, or visit the Golden Sun Public Library.',
    target: () => nearestOf(SHELTER_LIBRARY.map(k => { const d = door(k); return d && { x: d.x, z: d.z, name: G.world.byKey[k].name }; }).filter(Boolean)),
    done: () => !!SS().shelterOrLibrary || (G.mode === 'inside' && isShelterOrLibrary(G.interior?.b)),
  },
  {
    id: 'store', text: 'Open the SF3AM Store app and download a new app to your phone.',
    done: () => !!SS().storeInstall,
  },
  {
    id: 'bloopy_taggers', text: 'Talk to Daphne Rourke at Bloopy Labs about the nighttime taggers, stake out the street in a car after 7 PM, follow their SUV to the east edge, and photograph their car.',
    target() {
      const t = G.mods.taggers?.goalTarget?.();
      if (t) return t;
      const d = door('bloopy_labs');
      return d && { x: d.x, z: d.z, name: 'Bloopy Labs · Daphne Rourke' };
    },
    done: () => !!G.state.flags.bloopyTaggers?.done,
  },
  {
    id: 'openroad', text: 'Ask the customer browsing in Marigold Market about races, then win or finish the Open Road Run to Quill Roasters.',
    target() {
      if (G.state.flags.races_openRoadTip) return raceTarget('open_road_run');
      const b = (G.world.buildings || []).find(q => q.name === 'Marigold Market' && q.door);
      return b && { x: b.door.x, z: b.door.z, name: 'Marigold Market · Customer' };
    },
    done: () => (G.state.flags.races?.done?.open_road_run || 0) > 0,
  },
  {
    id: 'collie_delivery', text: 'Talk to Daphne at Bloopy Labs, pick up her border collie Pip at the Dog Circus, and take Pip to Daphne’s home.',
    target() {
      const job = G.state.flags.collieJob;
      const key = job === 'accepted' ? 'dog_circus' : job === 'escort' ? 'daphne_home' : 'bloopy_labs';
      const b = G.world.byKey?.[key];
      return b?.door && { x: b.door.x, z: b.door.z, name: b.name };
    },
    done: () => G.state.flags.collieJob === 'done',
  },
  {
    id: 'kites', text: 'Ask the clerk at Sky Haight Kites about events, buy a kite, and fly it at the Crissy Field Kite Festival.',
    target() {
      if (G.state.flags.kiteFest?.accepted) {
        const c = G.world.landmarks?.crissy_field;
        return c && { x: c.x, z: c.z, name: 'Crissy Field Kite Festival' };
      }
      const d = door('haight_kites');
      return d && { x: d.x, z: d.z, name: 'Sky Haight Kites' };
    },
    done: () => !!G.state.flags.kiteFest?.flew,
  },
];
const SHELTER_LIBRARY = ['dog_shelter', 'golden_sun_library'];
const isShelterOrLibrary = b => !!b && SHELTER_LIBRARY.includes(b.key);
const reached = id => SS().step >= STEPS.findIndex(st => st.id === id);

export function init() {
  const s = migrateGoals(SS());
  if (!s.startDay) s.startDay = G.clock.day;
  buildMural();
  bus.on('phone:open', () => { SS().phoneOpened = true; });
  bus.on('npc:talk', () => { SS().talked = true; });
  bus.on('objective:dismiss', key => { if (String(key).startsWith('story:')) SS().hidden = String(key).slice(6); });
  bus.on('interior:enter', it => {
    const b = it && (it.b || it.building), kind = b?.interior || b?.type || it?.name || '';
    if (/cafe|bakery/i.test(kind) || /cafe|coffee|roaster/i.test(b?.name || '')) SS().enteredCafe = true;
    if (b?.key === 'electronics_wa') SS().enteredCircuits = true;
    if (isGallery(b)) SS().visitedGallery = true;
    if (b?.type === 'club' || b?.key === 'foundation_club' || b?.key === 'pinner_club') SS().nightlife = true;
    // Only visits made once this goal is up count.
    if (isShelterOrLibrary(b) && reached('shelter')) SS().shelterOrLibrary = true;
  });
  bus.on('store:install', () => { SS().storeInstall = true; });
  bus.on('photo:taken', e => {
    if (!e) return;
    if (e.title === 'Point and Shoot') SS().pointShot = true;
    if (!SS().animalShot && G.mods.animals?.inPhoto?.(null, e.camera).length) SS().animalShot = true;
  });
  bus.on('dj:start', () => { SS().nightlife = true; });
  bus.on('state:loaded', () => { lastText = ''; const st = migrateGoals(SS()); if (!st.startDay) st.startDay = G.clock.day; st.next = 0; });
  bus.on('game:start', () => { lastText = ''; });
  bus.on('newday', day => {
    const d = ensureDaily();
    bus.emit('news', { title: `Day ${day} in San Francisco`, body: d.items[0]?.title || 'A new day begins.', silent: true });
    SS().next = 0;
  });
}

function migrateGoals(s) {
  if ((s.goalsVersion || 1) < 2) {
    const bloopyIndex = 4;
    if (s.step > bloopyIndex) s.step = G.state.flags.startup_met ? s.step + 1 : bloopyIndex;
    s.goalsVersion = 2;
  }
  if (s.goalsVersion < 3) {
    // v3 inserted the camera/campus/gallery goals before 'explore'; step back so they show up (finished ones re-tick on their own).
    const camIndex = 8; // index in v3
    if (s.step > camIndex) s.step = camIndex;
    s.goalsVersion = 3;
  }
  if (s.goalsVersion < 4) {
    // v4 replaced the final 'explore' goal with nightlife, shelter/library, store and Open Road Run goals.
    const nightIndex = 14; // index in v4
    if (s.step > nightIndex) s.step = nightIndex;
    if (s.explored) s.nightlife = true;
    s.goalsVersion = 4;
  }
  if (s.goalsVersion < 5) {
    // v5 appended the Bloopy Labs nighttime taggers stakeout as goal #19 (index 18).
    s.goalsVersion = 5;
  }
  if (s.goalsVersion < 6) {
    // Drop v5's finish goal (index 6). A finished list now points to the new delivery.
    if (s.step >= 6) G.state.flags.races_hotRodUnlocked = true;
    if (s.step > 6) s.step = Math.min(s.step - 1, STEPS.length - 1);
    if (s.hidden === 'finish') delete s.hidden;
    if (s.wp) delete s.wp.finish;
    s.goalsVersion = 6;
  }
  if (s.goalsVersion < 7) {
    // Recheck the swapped pair; completed missions still tick off from their saved flags.
    if (s.step === 16 || s.step === 17) s.step = 16;
    s.goalsVersion = 7;
  }
  if (s.goalsVersion < 8) s.goalsVersion = 8;
  return s;
}

const gameTime = () => G.clock.day + G.clock.hour / 24;

export function update(dt) {
  if (!G.started || !G.world) return;
  checkT -= dt; objT -= dt;
  if (checkT <= 0) { checkT = 0.5; objectives(); events(); rain(); }
  if (objT <= 0) { objT = 1; if (mural) mural.visible = G.mode !== 'inside'; }
}

function objectives() {
  const s = SS();
  while (s.step < STEPS.length) {
    let ok = false;
    try { ok = STEPS[s.step].done(); } catch { ok = false; }
    if (!ok) break;
    s.step++; lastText = '';
    G.audio?.sfx('ui');
    if (s.step < STEPS.length) bus.emit('toast', '✔ Step complete!');
  }
  if (s.step >= STEPS.length) { if (lastText !== '-') { lastText = '-'; setObjective(''); } return; }
  const st = STEPS[s.step], tg = st.target && st.target();
  const source = 'story:' + st.id;
  const moveAutoWp = G.waypoint?.source === source && (Math.abs(G.waypoint.x - tg?.x) > 1 || Math.abs(G.waypoint.z - tg?.z) > 1);
  const legacyWp = (st.id === 'race' && G.waypoint?.name === 'Marina Sprint start')
    || (st.id === 'horse' && G.waypoint?.name === 'Polo Field grandstand');
  if (tg && (!s.wp[st.id] || moveAutoWp || legacyWp) && (!G.waypoint || moveAutoWp || legacyWp) && G.mods.apps?.setWaypoint) {
    s.wp[st.id] = true;
    G.mods.apps.setWaypoint(tg.x, tg.z, tg.name || 'Objective', { source });
  }
  let txt = st.text;
  if (tg && G.mode !== 'inside') { const d = dist(tg.x, tg.z); txt += ` (${d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m'})`; }
  if (txt !== lastText) { lastText = txt; setObjective(txt, 'story:' + st.id, s.hidden === st.id); }
}

/** For the Life Coach app: every objective with its state ('done' | 'now' | 'todo'). */
export function tips() {
  const s = migrateGoals(SS());
  return STEPS.map((st, i) => ({ id: st.id, text: st.text, state: i < s.step ? 'done' : i === s.step ? 'now' : 'todo', hidden: s.hidden === st.id, target: st.target ? st.target() : null }));
}
/** Bring a dismissed tip back onto the screen. */
export function showTip() { SS().hidden = null; lastText = ''; }

function events() {
  const s = SS(), t = gameTime();
  if (!s.next) s.next = t + 0.06 + rng.range(0, 0.04);
  const h = G.clock.hour;
  if (t < s.next || G.mode === 'inside') return;
  const E = (G.data.news && G.data.news.events) || [];
  if (!s.mural && G.clock.day === (s.startDay || 1) && h > 9.8) { s.mural = true; fire(E.find(e => e.id === 'mural')); s.next = t + 0.12; return; }
  const ok = e => e.weight > 0 && (e.when === 'any' || (e.when === 'day' && h >= 7 && h < 18) || (e.when === 'evening' && h >= 17 && h < 22) || (e.when === 'night' && (h >= 22 || h < 5)));
  const pool = E.filter(ok); if (!pool.length) { s.next = t + 0.2; return; }
  const total = pool.reduce((a, e) => a + e.weight, 0); let r = rng.next() * total, pick = pool[0];
  for (const e of pool) { r -= e.weight; if (r <= 0) { pick = e; break; } }
  fire(pick);
  s.next = t + 0.1 + rng.range(0.07, 0.2); // every 2.5 to 7 in-game hours
}
function fire(e) {
  if (!e) return;
  const seed = hashStr(e.id + G.clock.day);
  bus.emit('news', { title: fillText(e.title, seed), body: fillText(e.body, seed + 1), silent: false });
}

function rain() {
  const s = SS(), w = G.weather ? G.weather.rain : 0, t = gameTime(), R = G.data.news?.rain;
  if (!R) return;
  if (!s.rain && w > 0.5 && t - s.rainAt > 0.05) { s.rain = true; s.rainAt = t; bus.emit('news', { title: 'Rain over the city', body: fillText(rng.pick(R.start), hashStr('r' + t)) }); }
  else if (s.rain && w < 0.2) { s.rain = false; s.rainAt = t; bus.emit('news', { title: 'Skies clearing', body: fillText(rng.pick(R.stop), hashStr('c' + t)), silent: true }); }
}

// ------------------------------------------------------------------ mural easter egg
function muralTexture() {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), rn = new RNG(2026);
  const sky = x.createLinearGradient(0, 0, 0, H * 0.7); sky.addColorStop(0, '#2a1252'); sky.addColorStop(0.5, '#8a3f9a'); sky.addColorStop(0.85, '#ff8a2b'); sky.addColorStop(1, '#ffd27a');
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffe9b0'; x.beginPath(); x.arc(W * 0.7, H * 0.55, 62, 0, 7); x.fill();
  x.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 5; i++) { x.beginPath(); x.ellipse(rn.range(60, W - 60), rn.range(40, 200), rn.range(60, 140), rn.range(8, 18), 0, 0, 7); x.fill(); }
  // hills
  x.fillStyle = '#3a1d5e'; x.beginPath(); x.moveTo(0, H); x.lineTo(0, H * 0.72); for (let i = 0; i <= 16; i++) x.lineTo(i * W / 16, H * 0.68 - Math.sin(i * 0.8) * 30 - rn.range(0, 12)); x.lineTo(W, H); x.fill();
  // painted-lady row
  const cols = ['#9bb7e8', '#e8a0c8', '#f2d27a', '#8fd0b0', '#c9a6f0', '#f09a6a', '#a9d36a'];
  for (let i = 0; i < 7; i++) {
    const bx = 70 + i * 82, bw = 66, bh = rn.range(96, 140), by = H * 0.86 - bh;
    x.fillStyle = cols[i]; x.fillRect(bx, by, bw, bh);
    x.fillStyle = '#fff6e6'; x.beginPath(); x.moveTo(bx - 4, by); x.lineTo(bx + bw / 2, by - 40); x.lineTo(bx + bw + 4, by); x.fill();
    x.fillStyle = '#2a1252'; for (let r = 0; r < 2; r++) for (let q = 0; q < 2; q++) { x.beginPath(); x.arc(bx + 18 + q * 30, by + 28 + r * 38, 9, Math.PI, 0); x.fillRect(bx + 9 + q * 30, by + 28 + r * 38, 18, 14); x.fill(); }
  }
  x.fillStyle = '#4fbf6a'; x.fillRect(0, H * 0.86, W, H * 0.14);
  // cypress silhouettes
  x.fillStyle = '#14301f';
  for (const px of [30, 130, 900]) { x.beginPath(); x.ellipse(px, H * 0.62, 20, 96, 0, 0, 7); x.fill(); }
  // pagoda-ish tower + radio tower hints
  x.strokeStyle = '#ffe9b0'; x.lineWidth = 3; x.beginPath(); x.moveTo(800, H * 0.7); x.lineTo(810, H * 0.28); x.lineTo(820, H * 0.7); x.moveTo(802, H * 0.5); x.lineTo(818, H * 0.5); x.stroke();
  // signature
  x.fillStyle = 'rgba(20,8,40,.35)'; x.fillRect(W - 300, H - 70, 280, 52);
  x.fillStyle = '#fff6e6'; x.font = "italic 700 40px 'Trebuchet MS',Georgia,serif"; x.textBaseline = 'middle'; x.fillText('D. McKeown', W - 288, H - 50);
  x.font = '600 14px system-ui,sans-serif'; x.fillStyle = '#ffd27a'; x.fillText("SF3AM '26 · danieljmckeown.com", W - 296, H - 28);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}

function buildMural() {
  const d = door('player_apartment'); if (!d) return;
  const x = d.x + 14, z = d.z + 36, W = G.world, gy = W.groundAt(x, z);
  const g = new THREE.Group(); g.name = 'mural-billboard';
  const tex = muralTexture();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.9 }));
  front.position.set(0, 4.2, -0.16); front.rotation.y = Math.PI; // faces -z (toward the apartment)
  const back = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), front.material); back.position.set(0, 4.2, 0.16);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.5, 0.3), new THREE.MeshStandardMaterial({ color: 0x24123f, roughness: 0.8 })); frame.position.set(0, 4.2, 0);
  const postM = new THREE.MeshStandardMaterial({ color: 0x3a2a55, roughness: 0.8 });
  for (const sx of [-3.6, 3.6]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.2, 8), postM); p.position.set(sx, 2.1, 0); g.add(p); }
  g.add(frame, front, back);
  g.position.set(x, gy, z);
  G.worldGroup.add(g); mural = g;
}
