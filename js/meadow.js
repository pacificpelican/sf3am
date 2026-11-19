// Meadow: the drum circle's sound. A relaxed bongo/djembe groove drifts across the east end of Golden Gate Park while the circle's
// drummers are around (their hours and the weather are handled by npcs.js, see def.hours / def.fair), louder the closer you get.
import { G } from './core.js';

const STEP = 0.19, RANGE = 75;
const BONGO = [
  [1, 0, 0, 2, 0, 0, 1, 0, 1, 0, 0, 2, 0, 1, 0, 0],
  [2, 0, 1, 0, 0, 1, 0, 0, 1, 0, 2, 0, 0, 1, 0, 1],
  [1, 0, 0, 1, 0, 2, 0, 0, 1, 0, 0, 1, 1, 0, 2, 0],
];
const BASS = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0], SLAP = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
let acc = 0, step = 0, bar = 0, pat = 0, drummers = null, centre = null;

export function init() {
  const L = G.world && G.world.landmarks && G.world.landmarks.sharon_meadow;
  if (L) centre = L;
}

const hit = (f, vol, dur = 0.09) => {
  const a = G.audio; if (!a) return;
  a.tone(f, dur, 'sine', vol, 0.002);
  a.tone(f * 2.3, dur * 0.4, 'triangle', vol * 0.45, 0.001);
};

export function update(dt) {
  const a = G.audio;
  if (!centre || !a || !a.ready || !G.started || G.mode === 'inside') return;
  const p = G.player.pos, d = Math.hypot(p.x - centre.x, p.z - centre.z);
  if (d > RANGE) return;
  const npcs = G.mods.npcs;
  if (!drummers && npcs) drummers = npcs.named.filter(n => n.def && n.def.hold === 'drum');
  if (!drummers || !drummers.some(n => n.spawned && !npcs.offDuty(n))) return;
  const vol = 0.2 * Math.pow(1 - d / RANGE, 1.6);
  if (vol < 0.004) return;
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP;
    const i = step++ % 16;
    if (i === 0) { bar++; if (bar % 4 === 1) pat = (Math.random() * BONGO.length) | 0; }
    if (bar % 9 === 0) continue;                      // every so often the circle drops out for a bar
    const b = BONGO[pat][i], ghost = Math.random() < 0.1;
    if (b) hit(b === 2 ? 540 : 410, vol * (b === 2 ? 1 : 0.75) * (0.85 + Math.random() * 0.3));
    else if (ghost) hit(470, vol * 0.3, 0.05);
    if (BASS[i]) hit(105, vol * 1.5, 0.22);
    if (SLAP[i]) hit(300, vol * 0.8, 0.07);
  }
}
