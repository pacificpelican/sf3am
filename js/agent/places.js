// Turns what a player types ("golden gate park", "a coffee shop in Japantown", "home") into a map position.
import { G } from '../core.js';
import { allPois } from '../apps/map.js';

const STOP = new Set(['the', 'a', 'an', 'to', 'at', 'in', 'of', 'my', 'me', 'go', 'near', 'nearest', 'closest', 'some', 'please', 'for', 'on', 'and', 'take', 'i', 'want', 'visit', 'area', 'district', 'neighborhood', 'around',
  'walk', 'run', 'drive', 'ride', 'head', 'get', 'find', 'taxi', 'robotaxi', 'robo', 'cab', 'uber', 'call', 'then', 'now', 'there', 'over', 'out', 'up', 'down', 'into', 'inside', 'enter', 'can', 'you', 'us', 'let', 'lets', 'bring', 'wanna', 'would', 'like']);
const KINDS = {
  cafe: ['cafe', 'coffee', 'espresso', 'latte'], bakery: ['bakery', 'pastry', 'pastries', 'bread'], bar: ['bar', 'pub', 'cocktail', 'cocktails', 'drink', 'drinks'],
  club: ['club', 'nightclub', 'dance'], comedy: ['comedy', 'comedian', 'standup', 'giggles', 'jokes'], park: ['park', 'garden'], shop: ['shop', 'store'], bookstore: ['bookstore', 'books', 'book'],
  pawn: ['pawn', 'pawnshop'], electronics: ['electronics', 'gadget', 'gadgets'], hotel: ['hotel', 'motel', 'inn'], library: ['library'], museum: ['museum'],
  gym: ['gym', 'fitness', 'workout'], police: ['police', 'cop', 'cops'], shelter: ['shelter', 'kennel'], cardroom: ['cardroom', 'cards', 'poker', 'casino'],
  race: ['race', 'racing', 'races'], startup: ['startup', 'startups', 'bloopy', 'lenny', 'labs'], conference: ['conference', 'convention', 'expo'], landmark: ['landmark', 'landmarks', 'sight', 'sights', 'attraction'], apartment: ['apartment', 'apartments'],
};

const norm = s => String(s || '').toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const toks = s => norm(s).split(' ').filter(t => t && !STOP.has(t));

let dcache = null;
function districts() {
  if (dcache && dcache.world === G.world) return dcache.list;
  const W = G.world, b = W.bounds, acc = new Map();
  for (let z = b.minZ + 50; z < b.maxZ; z += 100) for (let x = b.minX + 50; x < b.maxX; x += 100) {
    const n = W.district(x, z); if (!n) continue;
    const a = acc.get(n) || { pts: [], sx: 0, sz: 0 }; a.pts.push({ x, z }); a.sx += x; a.sz += z; acc.set(n, a);
  }
  const list = [];
  for (const [name, a] of acc) {
    if (a.pts.length < 3) continue;
    const cx = a.sx / a.pts.length, cz = a.sz / a.pts.length;
    const p = a.pts.reduce((m, q) => (Math.hypot(q.x - cx, q.z - cz) < Math.hypot(m.x - cx, m.z - cz) ? q : m));
    list.push({ name, x: p.x, z: p.z, kind: 'district' });
  }
  dcache = { world: G.world, list };
  return list;
}

const isOpenNow = p => {
  try {
    const b = p.building != null ? G.world.byId[p.building] : null;
    return !b || !G.mods.interiors?.isOpen || G.mods.interiors.isOpen(b);
  } catch { return true; }
};

const near = (p, from) => Math.hypot(p.x - from.x, p.z - from.z);

function nameScore(qt, name) {
  const nt = toks(name); if (!nt.length || !qt.length) return 0;
  const hit = qt.filter(t => nt.some(u => u === t || (t.length > 3 && u.length > 3 && (u.startsWith(t) || t.startsWith(u))))).length;
  if (!hit) return 0;
  let s = (hit / qt.length) * 0.7 + (hit / nt.length) * 0.3;
  if (norm(name) === qt.join(' ')) s += 0.5;
  return s;
}

/** resolvePlace(text) -> {x, z, name, kind, building?} | null. Kind words ("cafe") pick the nearest (open) one. */
export function resolvePlace(text, from = G.player.pos) {
  const q = norm(text); if (!q) return null;
  const pois = allPois();
  if (/\b(home|my (apartment|place|flat|house)|the flat)\b/.test(q)) {
    const h = pois.find(p => p.kind === 'home'); if (h) return h;
  }
  if (/\b(goal|objective|quest|mission|life coach)\b/.test(q)) {
    let t = null;
    try { t = G.mods.story?.tips?.().find(s => s.state === 'now')?.target; } catch { t = null; }
    if (t) return { x: t.x, z: t.z, name: t.name || 'Current goal', kind: 'goal' };
  }
  const qt = toks(q); if (!qt.length) return null;
  const all = [...pois, ...districts()];
  const generic = qt.every(t => Object.values(KINDS).some(ws => ws.includes(t))); // "a park", "coffee shop": pick by kind, not by name

  let best = null, bs = 0;
  for (const p of generic ? [] : all) {
    const s = nameScore(qt, p.name);
    if (s > bs + 1e-6 || (best && Math.abs(s - bs) < 1e-6 && s > 0 && near(p, from) < near(best, from))) { bs = s; best = p; }
  }
  if (best && bs >= 0.75) return best;

  let kinds = Object.keys(KINDS).filter(k => KINDS[k].some(w => qt.includes(w)));
  if (kinds.length > 1) kinds = kinds.filter(k => k !== 'shop');
  if (kinds.length) {
    const dist = districts().find(d => toks(d.name).every(t => qt.includes(t)));
    let pool = pois.filter(p => kinds.includes(p.kind));
    if (dist) { const inD = pool.filter(p => G.world.district(p.x, p.z) === dist.name); if (inD.length) pool = inD; }
    const open = pool.filter(isOpenNow);
    if (open.length) pool = open;
    if (pool.length) return pool.reduce((m, p) => (near(p, from) < near(m, from) ? p : m));
  }
  if (best && bs >= 0.5) return best;
  return null;
}

/** Short list of well-known destinations for the model's first prompt. */
export function knownPlaces(max = 1800) {
  const names = [];
  for (const p of allPois()) if (p.kind === 'landmark' || p.kind === 'park' || p.kind === 'race') names.push(p.name);
  for (const d of districts()) names.push(d.name);
  let s = ''; for (const n of [...new Set(names)]) { if (s.length + n.length > max) break; s += (s ? '; ' : '') + n; }
  return s;
}
