// Pure logic for the Bloopy Labs nighttime taggers mission (no Three.js or DOM dependencies).
function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export const BONUS_CASH = 1000;
export const BASE_POINTS = 100;
export const PHOTO_TAGGERS_POINTS = 100;
export const CRACKER_POINTS = 100;

const CAR_KINDS = new Set(['sedan', 'hatch', 'suv', 'van', 'taxi', 'robotaxi', 'pickup', 'truck', 'racer', 'hotrod']);

export const TAGGER_SPECS = [
  {
    id: 'bloopy_tagger_1', name: 'Vex Morales', title: 'Night muralist', female: false,
    look: { female: false, outfit: 'hoodie', top: 0x261d3a, bottom: 0x1b1b24, hair: 0x19161c, hat: 'beanie', seed: 911 },
    profile: {
      fullName: 'Vex Morales', age: 27, occupation: 'Freelance signage & street art', employer: 'Cash gig (Glimmr annex)',
      vehicle: 'Matte Black SUV (TAG-3AM)', secret: 'Paid cash to tag Bloopy Labs after dark and stash the cans at the Polk St tower.',
    },
    texts: [
      { from: 'Sable Reyes', to: 'Vex Morales', text: 'you got the cyan and magenta cans ready?' },
      { from: 'Vex Morales', to: 'Sable Reyes', text: 'trunk is packed. Bloopy Labs after 7:30, in and out fast.' },
      { from: 'Sable Reyes', to: 'Vex Morales', text: 'client said dump the gear behind the keycard door on Polk St.' },
      { from: 'Vex Morales', to: 'Sable Reyes', text: 'copy. keep an eye out for anyone sitting across the street.' },
    ],
  },
  {
    id: 'bloopy_tagger_2', name: 'Sable Reyes', title: 'Lookout', female: true,
    look: { female: true, outfit: 'jacket', top: 0x6b2142, bottom: 0x1d202b, hair: 0x2a1b18, hairStyle: 'ponytail', seed: 912 },
    profile: {
      fullName: 'Sable Reyes', age: 25, occupation: 'Courier & lookout', employer: 'Cash gig (Glimmr annex)',
      vehicle: 'Matte Black SUV (TAG-3AM)', secret: 'Holds the keycard for the Polk St east-edge service entrance.',
    },
    texts: [
      { from: 'Vex Morales', to: 'Sable Reyes', text: 'keycard still works on the Polk tower side door?' },
      { from: 'Sable Reyes', to: 'Vex Morales', text: 'yeah, blinks green then deadbolts right behind us.' },
      { from: 'Vex Morales', to: 'Sable Reyes', text: 'sweet. parking right out front after the Bloopy drop.' },
    ],
  },
];

export function isCarVehicle(veh) {
  return !!veh && CAR_KINDS.has(veh.kind);
}

/** Deterministic arrival hour in [19.5, 22.0] (7:30 PM – 10:00 PM) for a given day; if parked later in the window, arrives soon. */
export function planArrivalHour(day, nowHour = 19) {
  const frac = (hashStr(`bloopy_taggers:${day | 0}`) % 1000) / 1000;
  const base = 19.55 + frac * 1.7;
  if (nowHour >= base && nowHour < 22.0) return Math.min(22.0, nowHour + 0.08);
  return base;
}

/** Pick one of the tallest west-facing eastEdge towers along Polk St (z in [350, 850]). */
export function pickHideoutTower(buildings, eastEdge = null) {
  if (!buildings) return null;
  const cands = buildings.filter(b => (b.eastEdge === 'wall' || b.eastEdge === 'cover') && b.z >= 350 && b.z <= 850 && b.floors >= 16);
  if (!cands.length) return null;
  cands.sort((a, b) => (b.floors - a.floors) || (a.z - b.z));
  const tower = cands[0];
  const frontX = eastEdge?.front ?? (tower.x - tower.d / 2);
  const parkX = frontX - 9.0; // Polk St eastern curb lane (~1604.5)
  const doorZ = tower.z + Math.min(7, Math.max(3, tower.w * 0.2));
  const parkZ = doorZ + 15;
  return { tower, frontX, parkX, doorZ, parkZ };
}

/** Build a clean street-grid driving route from Bloopy Labs to the curb in front of the east-edge hideout tower. */
export function buildEscapeRoute(start, grid, hideout) {
  const aves = grid?.avenues || [], sts = grid?.streets || [];
  const findAve = name => aves.find(a => a.name === name) || aves[aves.length - 1];
  const findSt = name => sts.find(s => s.name === name) || sts[sts.length - 1];
  const vanNess = findAve('Van Ness Ave') || { x: 1500, w: 21 };
  const franklin = findAve('Franklin St') || { x: 1367, w: 16 };
  const polk = findAve('Polk St') || { x: 1600, w: 16 };
  const market = findSt('Market St') || { z: 1180, w: 26 };
  const crossSt = sts.filter(s => s.z >= 300 && s.z <= 960).sort((a, b) => Math.abs(a.z - (hideout.parkZ + 90)) - Math.abs(b.z - (hideout.parkZ + 90)))[0]
    || findSt('Fell St') || { z: 800, w: 16 };

  const parkX = polk.x + (polk.w || 16) * 0.28;
  const pts = [
    { x: start.x, z: start.z },
    { x: vanNess.x + 4, z: start.z },
    { x: vanNess.x + 4, z: market.z - 4 },
    { x: franklin.x + 3.5, z: market.z - 4 },
    { x: franklin.x + 3.5, z: crossSt.z + 3 },
    { x: polk.x + 3.5, z: crossSt.z + 3 },
    { x: parkX, z: hideout.parkZ },
  ];
  const clean = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(pts[i].x - prev.x, pts[i].z - prev.z) > 2) clean.push(pts[i]);
  }
  return clean;
}

export function scoreRewards(st) {
  const cash = BONUS_CASH;
  const basePoints = BASE_POINTS;
  const taggerPhotoPoints = st?.photoTaggers ? PHOTO_TAGGERS_POINTS : 0;
  const crackerPoints = st?.crackedName ? CRACKER_POINTS : 0;
  return { cash, basePoints, taggerPhotoPoints, crackerPoints, totalPoints: basePoints + taggerPhotoPoints + crackerPoints };
}
