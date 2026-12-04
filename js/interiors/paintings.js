// Framed paintings for museum interiors: public-domain works (art/paintings/, scans via Wikimedia Commons) plus one
// procedurally generated grid portrait, an homage to Chuck Close's style (his own works are still under copyright).
import * as THREE from 'three';
import { el, hashStr, RNG } from '../core.js';
import { openModal } from '../ui.js';
import { box } from './room.js';
import { hotspot } from './kit.js';

const C = 'https://commons.wikimedia.org/wiki/File:';
export const PAINTINGS = [
  { id: 'elgreco_toledo', title: 'View of Toledo', artist: 'El Greco', year: 'c. 1599–1600', src: C + 'El_Greco_-_View_of_Toledo_-_Google_Art_Project.jpg', note: 'A storm rolls over Toledo, Spain. One of the first pure landscapes in Spanish painting, and the sky looks like it is about to do something personal.' },
  { id: 'elgreco_martin', title: 'Saint Martin and the Beggar', artist: 'El Greco', year: '1597–1599', src: C + 'El_Greco_(Domenikos_Theotokopoulos),_Saint_Martin_and_the_Beggar,_1597-1599,_NGA_1164.jpg', note: 'A Roman soldier cuts his cloak in half to share it with a stranger. El Greco stretches the beggar long and pale, like a flame.' },
  { id: 'vangogh_starry', title: 'The Starry Night', artist: 'Vincent van Gogh', year: '1889', src: C + 'VanGogh-starry_night_ballance1.jpg', note: 'Painted from memory of the view from his window at the asylum in Saint-Rémy. The cypress in front is the only thing not spinning.' },
  { id: 'vangogh_almond', title: 'Almond Blossom', artist: 'Vincent van Gogh', year: '1890', src: C + 'Vincent_van_Gogh_-_Almond_blossom_-_Google_Art_Project.jpg', note: 'A gift for his newborn nephew. Blossoms against a blue sky, borrowed from Japanese prints: new life, early spring.' },
  { id: 'vangogh_wheat', title: 'Wheat Field with Cypresses', artist: 'Vincent van Gogh', year: '1889', src: C + 'Vincent_van_Gogh_-_Wheat_Field_with_Cypresses_-_Google_Art_Project.jpg', note: 'He called the cypresses "beautiful as an Egyptian obelisk." The clouds here look like they were piped from a frosting bag.' },
  { id: 'monet_magpie', title: 'The Magpie', artist: 'Claude Monet', year: '1868–1869', src: C + 'Claude_Monet_-_The_Magpie_-_Google_Art_Project.jpg', note: 'Snow that is somehow blue, gold and lilac at once, and a single black magpie on a gate. The Salon rejected it. The museum takes it personally.' },
  { id: 'fabritius_goldfinch', title: 'The Goldfinch', artist: 'Carel Fabritius', year: '1654', src: C + 'Carel_Fabritius_-_The_Goldfinch_-_605_-_Mauritshuis.jpg', note: 'A tiny pet bird chained to its perch. Fabritius died the same year, in the Delft gunpowder explosion; only about a dozen of his paintings survive.' },
  { id: 'asselijn_swan', title: 'The Threatened Swan', artist: 'Jan Asselijn', year: 'c. 1650', src: C + 'De_bedreigde_zwaan_Rijksmuseum_SK-A-4.jpeg', note: 'A swan defends its nest from a dog. Later someone painted labels on it and turned it into a political allegory. The swan did not consent.' },
  { id: 'avercamp_ice', title: 'Winter Landscape with Ice Skaters', artist: 'Hendrick Avercamp', year: 'c. 1608', src: C + 'Hendrick_Avercamp_-_Winterlandschap_met_ijsvermaak.jpg', note: 'Avercamp, who was deaf and mute, filled frozen Dutch canals with hundreds of tiny people: skaters, gossips, and at least one person falling over.' },
  { id: 'coorte_strawberries', title: 'Strawberries on a Stone Plinth', artist: 'Adriaen Coorte', year: '1700', src: C + 'Adriaen_Coorte_-_Strawberries_on_a_Stone_Plinth_-_1700.jpg', note: 'Coorte painted small things on stone ledges, quietly, for decades, and was nearly forgotten until the 1950s. Look at the one berry tipping over the edge.' },
  { id: 'keith_oaks', title: 'California Oaks and Field', artist: 'William Keith', year: 'late 1800s', src: C + 'California_Oaks_and_Field_by_William_Keith.jpg', note: 'Keith worked out of a San Francisco studio and lost most of his paintings in the 1906 fire. He went straight back to painting oaks.' },
  { id: 'hill_yosemite', title: 'Yosemite Valley', artist: 'Thomas Hill', year: '1800s', src: C + 'Thomas_Hill_-_Yosemite_Valley.jpg', note: 'Hill ran a studio at Wawona and sold Yosemite to tourists one canvas at a time. A local, in a sense: he painted out of San Francisco for years.' },
  { id: 'grid_study', title: 'Grid Study No. 7 (after Chuck Close)', artist: 'R. Lindqvist, University of the City MFA', year: '2026', grid: true, note: 'A student homage to Chuck Close: stand close and it is a field of little rings and diamonds; step back and a face appears. Close\'s own portraits are still under copyright, so this one was made from scratch.' },
];
const BY = Object.fromEntries(PAINTINGS.map(p => [p.id, p]));
const CURATED = {
  'Magpie Museum': ['monet_magpie', 'vangogh_starry', 'elgreco_toledo', 'fabritius_goldfinch', 'asselijn_swan', 'grid_study'],
  'Garden Museum': ['keith_oaks', 'vangogh_almond', 'elgreco_martin', 'coorte_strawberries', 'avercamp_ice', 'hill_yosemite'],
};
const imageOf = p => p.grid ? gridPortrait(p.id).toDataURL('image/jpeg', 0.85) : `art/paintings/${p.id}.jpg`;

/** Which works hang in a museum: a curated six for the named museums, a seeded pick for generated ones. */
export function hangingFor(name, n = 6) {
  if (CURATED[name]) return CURATED[name].slice(0, n).map(id => BY[id]);
  const r = new RNG(hashStr('paintings:' + name)), pool = PAINTINGS.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n);
}

/** A Close-style grid portrait: sample a soft procedural face per cell, then paint each cell as a ring-and-blob that averages to it. */
function gridPortrait(seed) {
  const N = 26, M = 32, cell = 24, cv = document.createElement('canvas'); cv.width = N * cell; cv.height = M * cell;
  const x = cv.getContext('2d'), r = new RNG(hashStr(seed));
  const f = document.createElement('canvas'); f.width = N; f.height = M; const fx = f.getContext('2d');
  fx.fillStyle = '#5a7a9a'; fx.fillRect(0, 0, N, M);
  fx.fillStyle = '#2a2230'; fx.beginPath(); fx.ellipse(13, 13, 10, 12, 0, 0, 7); fx.fill(); // hair
  fx.fillStyle = '#d49a78'; fx.beginPath(); fx.ellipse(13, 16, 8, 10.5, 0, 0, 7); fx.fill(); // face
  fx.fillRect(10, 24, 6, 8); fx.fillStyle = '#7a3a4a'; fx.fillRect(4, 29, 18, 3); // neck, shirt
  fx.fillStyle = '#b07858'; fx.fillRect(12, 15, 2, 5); fx.fillRect(5, 16, 2, 3); fx.fillRect(19, 16, 2, 3); // nose, cheeks shade
  fx.fillStyle = '#1a1420'; fx.fillRect(8, 13, 3, 2); fx.fillRect(15, 13, 3, 2); fx.fillRect(7, 11, 4, 1); fx.fillRect(15, 11, 4, 1); // eyes, brows
  fx.fillStyle = '#8a3a3a'; fx.fillRect(10, 22, 6, 1.5); // mouth
  const px = fx.getImageData(0, 0, N, M).data;
  const hex = (rr, g, b) => `rgb(${Math.max(0, Math.min(255, rr | 0))},${Math.max(0, Math.min(255, g | 0))},${Math.max(0, Math.min(255, b | 0))})`;
  x.fillStyle = '#e8e0d0'; x.fillRect(0, 0, cv.width, cv.height);
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, R = px[k], Gc = px[k + 1], B = px[k + 2], cx = i * cell + cell / 2, cy = j * cell + cell / 2;
    const hue = r.next() * 3 | 0, d = 50 + r.next() * 40, sh = [[d, -d / 2, -d / 2], [-d / 2, d, -d / 2], [-d / 2, -d / 2, d]][hue];
    x.fillStyle = hex(R * 0.8, Gc * 0.8, B * 0.8); x.fillRect(i * cell, j * cell, cell, cell);
    x.save(); x.translate(cx, cy); x.rotate(Math.PI / 4);
    x.fillStyle = hex(R - sh[0], Gc - sh[1], B - sh[2]); x.fillRect(-cell * 0.36, -cell * 0.36, cell * 0.72, cell * 0.72); // tinted diamond
    x.restore();
    x.fillStyle = hex(R + sh[0], Gc + sh[1], B + sh[2]); x.beginPath(); x.arc(cx, cy, cell * (0.18 + r.next() * 0.1), 0, 7); x.fill(); // complementary blob
    if (r.next() < 0.45) { x.strokeStyle = hex(R * 0.7, Gc * 0.7, B * 0.7); x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, cell * 0.3, 0, 7); x.stroke(); }
  }
  return cv;
}

function inspect(p, src) {
  const body = el('div', {},
    el('img', { src, alt: p.title, style: 'display:block;max-width:100%;max-height:52vh;margin:auto;object-fit:contain;border:6px solid #8a6a2a' }),
    el('p', { style: 'margin:8px 0 2px' }, el('b', {}, p.title), ` · ${p.artist}, ${p.year}`),
    el('p', { class: 'fine', style: 'margin:0 0 6px' }, p.note),
    p.src ? el('a', { class: 'fine', href: p.src, target: '_blank', rel: 'noopener', title: 'Source scan on Wikimedia Commons (new tab)', style: 'color:inherit;opacity:.7' }, '🖼 Public domain · Wikimedia Commons') : el('p', { class: 'fine', style: 'opacity:.7' }, 'Generated in-game. No Chuck Closes were harmed.'));
  openModal(p.title, body, { buttons: [{ label: 'Close' }] });
}

/** Hang gilt-framed works at the given wall spots ({x, z, rot, maxW, maxH}); returns a dispose function for the textures. */
export function hangPaintings(S, works, spots, y = 1.95) {
  const loader = new THREE.TextureLoader(), owned = [];
  let disposed = false;
  spots.forEach((s, i) => {
    const p = works[i]; if (!p) return;
    const src = imageOf(p), g = new THREE.Group();
    g.position.set(s.x, y, s.z); g.rotation.y = s.rot;
    const frame = box(0, 0, 0, 1, 1, 0.08, 0x9a7a32, { metal: 0.55, rough: 0.4 }), mat = new THREE.MeshBasicMaterial({ color: 0xffffff }), geo = new THREE.PlaneGeometry(1, 1);
    const pic = new THREE.Mesh(geo, mat); pic.position.z = 0.05; pic.visible = frame.visible = false;
    g.add(frame, pic); S.room.group.add(g); owned.push(geo, mat);
    loader.load(src, tex => {
      if (disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace; owned.push(tex);
      const a = tex.image.width / tex.image.height, w = Math.min(s.maxW, s.maxH * a), h = w / a;
      pic.scale.set(w, h, 1); frame.scale.x = w + 0.18; frame.scale.y = h + 0.18; mat.map = tex; mat.needsUpdate = true;
      pic.visible = frame.visible = true;
    }, undefined, e => console.error('[museum] painting failed to load', p.id, e));
    hotspot(S, 'painting_' + i, s.x + Math.sin(s.rot) * 1.3, s.z + Math.cos(s.rot) * 1.3, 1.6, `🖼 ${p.title}`, 'Look closer', () => inspect(p, src));
  });
  return () => { disposed = true; for (const o of owned) o.dispose(); };
}
