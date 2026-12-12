import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const world = JSON.parse(await readFile(resolve(root, 'data/world.json'), 'utf8'));
const out = resolve(root, 'art/sf3am-printable-map.svg');
const W = 850, H = 1100;
const map = { x: 42, y: 132, w: 766, h: 650 };
const b = world.bounds;
const sx = x => map.x + (x - b.minX) / (b.maxX - b.minX) * map.w;
const sy = z => map.y + (z - b.minZ) / (b.maxZ - b.minZ) * map.h;
const f = n => Number(n).toFixed(2);
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function hash2(ix, iz, seed = 0) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function lerpAxis(list, min, max, key, seed) {
  const pos = list.map(item => item[key] ?? null);
  if (pos[0] == null) pos[0] = min;
  if (pos.at(-1) == null) pos.at(-1) = max;
  let last = 0;
  for (let i = 1; i < list.length; i++) {
    if (pos[i] == null) continue;
    for (let k = last + 1; k < i; k++) {
      const t = (k - last) / (i - last);
      pos[k] = pos[last] + (pos[i] - pos[last]) * t + (hash2(k, seed, 7) - 0.5) * 10;
    }
    last = i;
  }
  return pos;
}

const axes = {
  x: lerpAxis(world.avenues, b.minX + 120, b.maxX, 'x', 11),
  z: lerpAxis(world.streets, b.minZ + 200, b.maxZ, 'z', 23),
};
const inVoid = (x, z) => world.voids.some(v => v.kind === 'rect'
  ? x > v.x0 && x < v.x1 && z > v.z0 && z < v.z1
  : (x - v.x) ** 2 + (z - v.z) ** 2 < v.r ** 2);

const featuredKeys = [
  'psychedelic_icecream', 'king_of_snake', 'dog_circus', 'oregon_coffee',
  'seattle_gallery', 'haight_kites', 'redwood_hotel', 'foundation_club',
  'golden_sun_library', 'giggles_comedy_club', 'electronics_wa',
  'music_shop', 'bloopy_labs', 'pinner_club', 'penny_arcade', 'museum_gg',
];
const specials = [
  ...world.specials,
  ...world.wharf.buildings,
  ...world.southEdge.buildings,
];
const featured = featuredKeys.map(key => {
  const item = specials.find(s => s.key === key);
  if (!item) throw new Error(`Missing printable-map feature: ${key}`);
  const [x, z] = item.at || item.near;
  return { key, name: item.name, x, z };
});

const roads = [];
function addGridRoad(name, axis, value, source) {
  const width = source.major ? 4.1 : source.type === 'blvd' || source.type === 'avenue' ? 2.9 : 1.7;
  const coords = axis === 'x' ? axes.z : axes.x;
  for (let i = 0; i < coords.length - 1; i++) {
    const p = (coords[i] + coords[i + 1]) / 2;
    const x = axis === 'x' ? value : p;
    const z = axis === 'x' ? p : value;
    if (inVoid(x, z)) continue;
    roads.push({
      name, width,
      x1: axis === 'x' ? value : coords[i], z1: axis === 'x' ? coords[i] : value,
      x2: axis === 'x' ? value : coords[i + 1], z2: axis === 'x' ? coords[i + 1] : value,
    });
  }
}
world.avenues.forEach((a, i) => addGridRoad(a.name, 'x', axes.x[i], a));
world.streets.forEach((s, i) => addGridRoad(s.name, 'z', axes.z[i], s));

const specialRoads = world.specialRoads.map(r => {
  const pts = r.pts.map(p => {
    if (Array.isArray(p)) return p;
    return [axes.x[p.g[0]], axes.z[p.g[1]]];
  });
  return { ...r, pts };
});

const roadSvg = roads.sort((a, b) => a.width - b.width).map(r =>
  `<line x1="${f(sx(r.x1))}" y1="${f(sy(r.z1))}" x2="${f(sx(r.x2))}" y2="${f(sy(r.z2))}" stroke="${r.width > 3 ? '#d99a52' : '#d9cbb5'}" stroke-width="${r.width}" stroke-linecap="round"/>`
).join('');
const specialSvg = specialRoads.map(r => `<polyline points="${r.pts.map(([x, z]) => `${f(sx(x))},${f(sy(z))}`).join(' ')}" fill="none" stroke="${r.type === 'blvd' || r.type === 'avenue' ? '#d99a52' : '#d9cbb5'}" stroke-width="${r.type === 'blvd' ? 4.2 : r.type === 'avenue' ? 3 : 1.8}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');

const parksSvg = world.bigParks.map(p =>
  `<rect x="${f(sx(p.x - p.w / 2))}" y="${f(sy(p.z - p.d / 2))}" width="${f(p.w / (b.maxX - b.minX) * map.w)}" height="${f(p.d / (b.maxZ - b.minZ) * map.h)}" rx="8" fill="#9ecb91" stroke="#487b52" stroke-width="1.4"/>
   <text class="park-label" x="${f(sx(p.x))}" y="${f(sy(p.z))}">${esc(p.name.toUpperCase())}</text>`
).join('');

const lakesSvg = world.terrain.lakes.map(l =>
  `<ellipse cx="${f(sx(l.x))}" cy="${f(sy(l.z))}" rx="${f(l.rx / (b.maxX - b.minX) * map.w)}" ry="${f(l.rz / (b.maxZ - b.minZ) * map.h)}" fill="#69aeb8" opacity=".82"/>`
).join('');
const coastPoints = world.terrain.coastNorth.map(([x, z]) => `${f(sx(x))},${f(sy(z))}`);
const coastPath = `M${f(map.x)} ${f(map.y)}H${f(map.x + map.w)}L${[...coastPoints].reverse().join(' L')}Z`;

const streetLabels = [
  ['Marina Blvd', 0, -1100], ['Lombard St', 250, axes.z[2]], ['California St', 520, axes.z[7]],
  ['Geary Blvd', 350, axes.z[12]], ['Fulton St', 80, axes.z[15]], ['Haight St', 20, axes.z[20]],
  ['Market St', 300, 1180], ['Park Presidio Blvd', -1480, 80], ['Divisadero St', axes.x[10], 280],
  ['Fillmore St', axes.x[14], 250], ['Van Ness Ave', axes.x[21], 500],
];
const labelSvg = streetLabels.map(([name, x, z]) => {
  const vertical = /Presidio Blvd|Divisadero|Fillmore|Van Ness/.test(name);
  return `<text class="street-label" x="${f(sx(x))}" y="${f(sy(z))}"${vertical ? ` transform="rotate(90 ${f(sx(x))} ${f(sy(z))})"` : ''}>${esc(name.toUpperCase())}</text>`;
}).join('');

const mapLandmarks = [
  ['Golden Gate Bridge', -1500, -1280, 'bridge'],
  ['Crissy Field', -1030, -1140, 'park'],
  ['Fisherman’s Wharf', 900, -1170, 'sight'],
  ['Japantown', 50, 120, 'sight'],
  ['Twin Peaks', -250, 1000, 'sight'],
  ['Painted Ladies', 480, 730, 'sight'],
  ['University of the City', -470, -116, 'sight'],
  ['Polo Field', -1150, 700, 'park'],
];
const landmarkSvg = mapLandmarks.map(([name, x, z, kind]) => {
  const color = kind === 'park' ? '#3e7651' : kind === 'bridge' ? '#c74e3f' : '#5a477f';
  const textY = sy(z) < map.y + 12 ? sy(z) + 13 : sy(z) - 5;
  return `<g><circle cx="${f(sx(x))}" cy="${f(sy(z))}" r="${kind === 'park' ? 4 : 5}" fill="${color}" stroke="#fffaf0" stroke-width="2"/>
  <text class="landmark-label" x="${f(sx(x) + 7)}" y="${f(textY)}">${esc(name)}</text></g>`;
}).join('');

const markerSvg = featured.map((p, i) => `<g><circle cx="${f(sx(p.x))}" cy="${f(sy(p.z))}" r="9" fill="#ef6f35" stroke="#fffaf0" stroke-width="2.5"/>
  <text class="marker" x="${f(sx(p.x))}" y="${f(sy(p.z) + 3.8)}">${i + 1}</text></g>`).join('');

const directorySvg = featured.map((p, i) => {
  const col = i % 2, row = Math.floor(i / 2), x = col ? 444 : 78, y = 850 + row * 22;
  return `<circle cx="${x}" cy="${y - 4}" r="7.5" fill="#ef6f35"/><text class="marker" x="${x}" y="${y - .5}">${i + 1}</text>
  <text class="directory" x="${x + 13}" y="${y}">${esc(p.name)}</text>`;
}).join('');

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="8.5in" height="11in" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">SF3AM printable city map</title>
<desc id="desc">A print-ready US Letter map of the simplified San Francisco in SF3AM, featuring its streets, parks, landmarks, and businesses. Available Winter 2027 at sf3am.com.</desc>
<defs>
  <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fffaf0"/><stop offset="1" stop-color="#f1e6d4"/></linearGradient>
  <linearGradient id="bay" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#356d8a"/><stop offset="1" stop-color="#7cb7c0"/></linearGradient>
  <clipPath id="mapClip"><rect x="${map.x}" y="${map.y}" width="${map.w}" height="${map.h}" rx="14"/></clipPath>
  <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="#2d1840" flood-opacity=".18"/></filter>
</defs>
<style>
  text{font-family:"Trebuchet MS","Segoe UI",Arial,sans-serif}.street-label{font-size:8px;font-weight:700;letter-spacing:1.4px;fill:#8e735e;text-anchor:middle;paint-order:stroke;stroke:#f7f0e4;stroke-width:2px}
  .park-label{font-size:12px;font-weight:800;letter-spacing:2px;fill:#315b3d;text-anchor:middle;paint-order:stroke;stroke:#c9e1bb;stroke-width:3px}
  .landmark-label{font-size:10px;font-weight:700;fill:#4c3b65;paint-order:stroke;stroke:#fff9ef;stroke-width:3px;stroke-linejoin:round}
  .marker{font-size:9px;font-weight:900;fill:#fff;text-anchor:middle}.directory{font-size:11px;font-weight:700;fill:#342149}
</style>
<rect width="${W}" height="${H}" fill="url(#paper)"/>
<path d="M0 0H850V18C690 42 190 8 0 30Z" fill="#2b1749"/>
<path d="M0 0H850V11C670 22 200 2 0 18Z" fill="#ef6f35"/>
<text x="42" y="66" font-size="49" font-weight="900" fill="#2b1749" letter-spacing="1">SF<tspan fill="#ef6f35">3</tspan>AM</text>
<text x="46" y="91" font-size="13" font-weight="700" fill="#6c557f" letter-spacing="4">A SIMPLIFIED SAN FRANCISCO</text>
<text x="808" y="61" font-size="12" font-weight="800" fill="#2b1749" text-anchor="end">VISITOR’S MAP</text>
<text x="808" y="83" font-size="10" font-weight="600" fill="#745f82" text-anchor="end">STREETS · SHOPS · HILLS · HAUNTS</text>
<rect x="${map.x}" y="${map.y}" width="${map.w}" height="${map.h}" rx="14" fill="#f4eadb" stroke="#2b1749" stroke-width="3" filter="url(#shadow)"/>
<g clip-path="url(#mapClip)">
  <rect x="${map.x}" y="${map.y}" width="${map.w}" height="${map.h}" fill="#f7f0e4"/>
  <path d="${coastPath}" fill="url(#bay)"/>
  <polyline points="${coastPoints.join(' ')}" fill="none" stroke="#d7edf0" stroke-width="2" opacity=".75"/>
  ${parksSvg}${lakesSvg}${roadSvg}${specialSvg}${labelSvg}${landmarkSvg}${markerSvg}
  <g transform="translate(775 148)"><path d="M0 19L8 0L16 19L8 14Z" fill="#2b1749"/><text x="8" y="-4" font-size="10" font-weight="900" fill="#2b1749" text-anchor="middle">N</text></g>
</g>
<rect x="62" y="754" width="726" height="28" rx="14" fill="#2b1749"/>
<text x="78" y="773" font-size="12" font-weight="800" fill="#fffaf0">PLACES TO FIND</text>
<text x="772" y="773" font-size="10" font-weight="700" fill="#f2c46e" text-anchor="end">The geography is playful, not a street-for-street recreation.</text>
<text x="64" y="819" font-size="12" font-weight="900" fill="#6c557f" letter-spacing="2">LOCAL FAVORITES &amp; NIGHT-LIFE</text>
${directorySvg}
<path d="M42 1042H808" stroke="#cbb8a3" stroke-width="2"/>
<text x="42" y="1068" font-size="14" font-weight="900" fill="#2b1749">An open-world game of foggy hills, Victorians and robotaxis.</text>
<text x="808" y="1068" font-size="13" font-weight="900" fill="#ef6f35" text-anchor="end">AVAILABLE WINTER 2027 AT SF3AM.COM</text>
<text x="42" y="1090" font-size="11" font-weight="700" fill="#6c557f">Walk, ride, race, shop, take photos, make friends, and explore after dark.</text>
<a href="https://danieljmckeown.com"><text x="808" y="1090" font-size="14" font-weight="900" fill="#2b1749" text-anchor="end">DANIELJMCKEOWN.COM</text></a>
</svg>`;

await mkdir(dirname(out), { recursive: true });
await writeFile(out, svg);
console.log(`Wrote ${out}`);
