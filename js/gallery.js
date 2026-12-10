// Seattle Gallery's saved, six-work collection and its 84-game-hour hanging schedule.
import { G, bus, el, money, WATERMARK, RNG, hashStr } from './core.js';
import { ai } from './ai.js';
import { openModal, say, toast, lightbox } from './ui.js';

// Every ART_EVERY-th hanging is generative art (an AI-drawn SVG, or the procedural painter); the rest are in-game photos.
export const ART_EVERY = 3;
export const HANG_DAYS = 3.5;
export const isGenerative = serial => serial % ART_EVERY === ART_EVERY - 1;
export const ART_SUBJECTS = [
  'the Golden Gate Bridge in fog', 'a cable car climbing a steep hill', 'the Painted Ladies at dusk',
  'Coit Tower on Telegraph Hill', 'sea lions sunbathing on a pier', 'the Transamerica Pyramid at night',
  'a sunset over Ocean Beach', 'Sutro Tower poking out of the fog', 'a foil-wrapped Mission burrito',
  'the Ferry Building clock tower', 'the Lombard Street switchbacks', 'the Palace of Fine Arts',
  'a streetcar on Market Street', 'the Space Needle, remembered from Seattle', 'a parrot on a telephone wire',
  'a pure abstract composition of shapes and colour', "an abstract map of the city's hills", 'a dream of a city still being assembled',
];
const ART_W = 512, ART_H = 384, STRIP = 24;

export const SPACE_NEEDLE = { id: 'space_needle', title: 'Space Needle', image: 'art/IMG_4652--compressed.jpg', medium: 'Ink drawing by Daniel McKeown', price: 24 };
export const SASQUATCH = { id: 'seattle_sasquatch', title: 'Coffee with Sasquatch', image: 'art/SeattleSasquatch.jpg', medium: 'AI-created Seattle mural artwork', price: 24 };
export const INITIAL_WORKS = [
  ['marina', 'Marina, Between Arrivals', 'SanFranciscoMarina.jpg'],
  ['night', 'The City After Dark', 'SanFranciscoNight.jpg'],
  ['lands_end', 'Lands End', 'SanFranciscoLandsEnd.jpg'],
  ['streetcar', 'A Moving Room', 'SanFranciscoStreetcar.jpg'],
  ['haight', 'Haight / Ashbury', 'SanFranciscoHaightAshbury.jpg'],
  ['park', 'A Clearing in the City', 'SanFranciscoGoldenGatePark.jpg'],
].map(([id, title, file]) => ({ id, title, image: 'art/' + file, medium: 'From the city collection', price: 18 }));

export function collection() {
  return G.state.flags.seattleGallery ||= {
    lastDay: G.clock.day + G.clock.hour / 24, rotations: 0, works: INITIAL_WORKS.map(w => ({ ...w })),
  };
}

export function rotateCollection(state, day, capture) {
  const due = Math.floor((day - state.lastDay) / HANG_DAYS);
  if (due < 1) return false;
  const works = state.works.slice();
  // Only the last six missed hangings survive a long sleep or time jump.
  for (let i = Math.max(0, due - works.length); i < due; i++) {
    const serial = state.rotations + i;
    works[serial % works.length] = capture(state.lastDay + (i + 1) * HANG_DAYS, serial);
  }
  state.works = works;
  state.lastDay += due * HANG_DAYS;
  state.rotations += due;
  return true;
}

// Draws into a canvas with the game attribution strip underneath and returns a bounded JPEG data URL.
function framed(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h + STRIP;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  ctx.fillStyle = '#121719'; ctx.fillRect(0, h, w, STRIP);
  ctx.fillStyle = '#ddd5bc'; ctx.font = '9px sans-serif';
  ctx.fillText(WATERMARK(), 6, h + STRIP - 9, w - 12);
  return canvas.toDataURL('image/jpeg', 0.72);
}

function captureWork(day, serial) {
  G.renderer.render(G.scene, G.camera);
  const src = G.renderer.domElement;
  const scale = Math.min(1, 512 / Math.max(src.width, src.height));
  return {
    id: 'gallery_capture_' + day + '_' + serial,
    title: `City in Assembly No. ${serial + 1}`,
    image: framed(Math.max(1, Math.round(src.width * scale)), Math.max(1, Math.round(src.height * scale)), (ctx, w, h) => ctx.drawImage(src, 0, 0, w, h)),
    medium: `In-game photograph, captured day ${G.clock.day} at ${G.interior?.name || G.world.district(G.player.pos.x, G.player.pos.z)}`,
    hungDay: day, price: 20,
  };
}

const decode = s => s.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Extracts a self-contained SVG drawing (plus <title>/<desc>) from model text; null if missing, trivial or referencing anything external. */
export function parseSvgArt(text) {
  const m = typeof text === 'string' && text.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!m) return null;
  let svg = m[0];
  if (svg.length > 24000) return null;
  if (/<(script|foreignObject|image|iframe|use|a)\b|\son\w+\s*=|(?:xlink:)?href\s*=\s*(?!["']?#)|url\(\s*(?!["']?#)|@import|javascript:/i.test(svg)) return null;
  if ((svg.match(/<(rect|circle|ellipse|polygon|polyline|path|line)\b/gi) || []).length < 3) return null;
  const tag = name => decode(svg.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1] || '');
  const open = svg.match(/<svg\b[^>]*>/i)[0];
  const vb = open.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  const aspect = vb && +vb[1] > 0 && +vb[2] > 0 ? Math.min(2, Math.max(0.5, vb[1] / vb[2])) : ART_W / ART_H;
  // Give the root an explicit raster size so every browser draws it at the gallery's resolution.
  const w = ART_W, h = Math.round(ART_W / aspect);
  let root = open.replace(/\s(width|height)\s*=\s*(["'])[^"']*\2/gi, '');
  if (!/xmlns\s*=/.test(root)) root = root.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  if (!vb) root = root.replace(/<svg/i, '<svg viewBox="0 0 400 300"');
  root = root.replace(/<svg/i, `<svg width="${w}" height="${h}"`);
  svg = svg.replace(open, root);
  return { svg, w, h, title: tag('title').slice(0, 60), statement: tag('desc').slice(0, 160) };
}

/** Asks the configured text model to draw one artwork as SVG. Resolves null whenever the AI is unavailable or the drawing is unusable. */
export async function requestSvgArt(serial) {
  const subject = new RNG(hashStr('gallery_subject_' + serial)).pick(ART_SUBJECTS);
  const res = await ai.chat({
    system: 'You are a painter who works only in SVG, making art for the Seattle Gallery inside a San Francisco video game. '
      + 'Reply with one complete SVG document and nothing else, starting <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">. '
      + 'Put a short artwork title (at most 6 words) in <title> and a one-sentence artist statement in <desc>. '
      + 'Use only basic shapes (rect, circle, ellipse, polygon, polyline, path, line), fills, strokes and optional linearGradient or radialGradient. '
      + 'Fill the whole canvas with a background. No text elements, images, scripts, links or animation. Use 10 to 40 shapes. ' + ai.tone,
    messages: [{ role: 'user', content: `Paint ${subject}.` }],
    max_tokens: 1024, timeout: 90000,
  });
  const art = parseSvgArt(res?.text);
  return art && { ...art, subject, model: res.model || res.tier };
}

function rasterize(art) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(framed(art.w, art.h, (ctx, w, h) => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h); }));
      } catch (error) { reject(error); }
    };
    img.onerror = () => reject(new Error('The SVG drawing did not render'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art.svg);
  });
}

const FORMS = ['Study for', 'Variation on', 'Notes toward', 'Weather over', 'Signal from', 'Memory of'];
const PLACES = ['the Sunset', 'Market Street', 'Twin Peaks', 'the Mission', 'the Marina', 'Lands End', 'the Fog Line', 'a Seattle Morning', 'the Bay'];
const PAINTERS = {
  fields(c, r, p, W, H) {
    c.fillStyle = p[0]; c.fillRect(0, 0, W, H);
    const n = r.int(2, 3), band = (H * 0.84) / n;
    for (let i = 0; i < n; i++) for (let k = 0; k < 7; k++) {
      c.globalAlpha = 0.16; c.fillStyle = p[1 + (i % (p.length - 1))];
      c.fillRect(40 + r.range(-7, 7), H * 0.08 + i * band + r.range(-7, 7), W - 80, band - 16);
    }
  },
  stripes(c, r, p, W, H) {
    c.save(); c.translate(W / 2, H / 2); c.rotate(r.range(-0.5, 0.5)); c.translate(-W, -H);
    for (let x = 0; x < W * 2;) { const w = r.range(8, 64); c.fillStyle = r.pick(p); c.fillRect(x, 0, w, H * 2); x += w; }
    c.restore();
  },
  orbits(c, r, p, W, H) {
    c.fillStyle = p[0]; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 22; i++) {
      c.globalAlpha = r.range(0.45, 0.9); c.strokeStyle = r.pick(p.slice(1)); c.lineWidth = r.range(2, 20);
      c.beginPath(); c.arc(r.range(0, W), r.range(0, H), r.range(20, 220), r.range(0, 6.3), r.range(0, 6.3)); c.stroke();
    }
  },
  grid(c, r, p, W, H) {
    c.fillStyle = p[0]; c.fillRect(0, 0, W, H);
    const s = 32;
    for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
      c.fillStyle = r.pick(p.slice(1)); c.beginPath();
      c.ellipse(x + s / 2, y + s / 2, r.range(5, 15), r.range(5, 15), r.range(0, 3.2), 0, 6.3); c.fill();
      c.fillStyle = r.pick(p); c.beginPath(); c.arc(x + s / 2, y + s / 2, r.range(1, 5), 0, 6.3); c.fill();
    }
  },
  skyline(c, r, p, W, H) {
    const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, p[1]); sky.addColorStop(1, p[2]);
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = p[3]; c.beginPath(); c.arc(r.range(60, W - 60), r.range(60, H * 0.45), r.range(22, 48), 0, 6.3); c.fill();
    for (let layer = 0; layer < 3; layer++) {
      c.globalAlpha = 0.55 + layer * 0.22; c.fillStyle = layer === 2 ? '#101418' : p[0];
      for (let x = -10; x < W;) {
        const w = r.range(18, 52), h = r.range(40, 150) * (1 - layer * 0.18);
        c.fillRect(x, H - h - layer * 8, w, h + layer * 8);
        if (layer === 2) { c.fillStyle = '#ffd98a'; for (let k = 0; k < 6; k++) c.fillRect(x + r.range(3, w - 6), H - r.range(8, h), 3, 4); c.fillStyle = '#101418'; }
        x += w + r.range(0, 8);
      }
    }
    c.globalAlpha = 0.35; const fog = c.createLinearGradient(0, H * 0.55, 0, H); fog.addColorStop(0, 'rgba(255,255,255,0)'); fog.addColorStop(1, '#ffffff');
    c.fillStyle = fog; c.fillRect(0, 0, W, H);
  },
  waves(c, r, p, W, H) {
    c.fillStyle = p[0]; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) {
      const y0 = H * (0.2 + i * 0.09), a = r.range(6, 24), f = r.range(0.008, 0.03), ph = r.range(0, 6.3);
      c.fillStyle = p[1 + (i % (p.length - 1))]; c.globalAlpha = 0.85; c.beginPath(); c.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) c.lineTo(x, y0 + Math.sin(x * f + ph) * a);
      c.lineTo(W, H); c.fill();
    }
  },
};
export const PAINTER_STYLES = Object.keys(PAINTERS);

/** Deterministic no-AI generative work, so a generative hanging never depends on a model being available. */
export function fallbackArt(serial) {
  const r = new RNG(hashStr('gallery_art_' + serial)), style = r.pick(PAINTER_STYLES), hue = r.int(0, 359);
  const palette = [0, 1, 2, 3, 4].map(i => `hsl(${(hue + i * r.int(25, 70)) % 360} ${r.int(35, 80)}% ${i === 0 ? r.int(10, 30) : r.int(40, 78)}%)`);
  return { style, palette, seed: r.int(1, 1e9), title: `${r.pick(FORMS)} ${r.pick(PLACES)}` };
}

function paintFallback(day, serial) {
  const art = fallbackArt(serial);
  return {
    id: 'gallery_art_' + day + '_' + serial, title: art.title, generative: true,
    image: framed(ART_W, ART_H, (ctx, w, h) => { PAINTERS[art.style](ctx, new RNG(art.seed), art.palette, w, h); ctx.globalAlpha = 1; }),
    medium: `Generative canvas (${art.style}) painted by the gallery's own algorithm, hung day ${day}`,
    hungDay: day, price: 20,
  };
}

let pending = null, preparing = false, askAfter = 0, epoch = 0;

async function prepareArt(serial) {
  const mine = epoch;
  preparing = true;
  try {
    const art = await requestSvgArt(serial);
    if (!art) throw new Error('No usable drawing');
    const image = await rasterize(art);
    if (mine === epoch) pending = { serial, image, art };
  } catch (error) {
    console.warn('[gallery] AI drawing unavailable; the procedural painter will be used', error?.message || error);
    if (mine === epoch) askAfter = G.clock.day * 24 + G.clock.hour + 12;
  } finally { preparing = false; }
}

function makeWork(day, serial) {
  if (!isGenerative(serial)) return captureWork(day, serial);
  if (pending?.serial !== serial) return paintFallback(day, serial);
  const { image, art } = pending;
  return {
    id: 'gallery_art_' + day + '_' + serial, title: art.title || art.subject.replace(/^./, ch => ch.toUpperCase()), generative: true, image,
    medium: `AI-drawn SVG of ${art.subject}, by ${art.model}${art.statement ? '. ' + art.statement : ''}`,
    hungDay: day, price: 20,
  };
}

export function buy(work) {
  const price = work.price;
  if (G.state.player.money < price) { toast(`That costs ${money(price)}. You don't have enough cash.`); return false; }
  const item = work.id === 'gallery_coffee'
    ? { id: work.id, name: 'Seattle Gallery Coffee', desc: 'A dark-roasted gallery coffee.', shape: 'mug', fn: 'drink', value: 2 }
    : { id: 'print_' + work.id, name: work.title + ' - print', desc: work.medium + '. A souvenir from Seattle Gallery.', image: work.image, medium: work.medium, shape: 'postcard', fn: 'gallery_print', value: Math.round(price / 2) };
  if (!G.mods.items?.add) { toast('The gallery register is unavailable. Please try again later.'); return false; }
  if (!G.mods.items.add(item)) return false;
  G.addMoney(-price);
  G.state.stats.itemsBought = (G.state.stats.itemsBought || 0) + 1;
  return true;
}

export function openPrint(item) {
  lightbox(item.image, item.title || item.name);
}

export function inspect(work) {
  openModal(work.title, el('div', {},
    el('img', { src: work.image, alt: work.title, style: 'display:block;max-width:100%;max-height:50vh;margin:auto;object-fit:contain' }),
    el('p', { class: 'fine' }, work.medium),
    el('p', {}, `A print is ${money(work.price)} at the coffee stand.`),
  ), { buttons: [{ label: 'Close' }, { label: `Buy print - ${money(work.price)}`, fn: () => buy(work) }] });
}

export function openCounter() {
  say('Seattle Gallery', 'Coffee, prints, or a gift from your visit? Prints go into your bag; hold one and use it to look at the artwork.', {
    tag: 'Coffee & editions',
    choices: [
      { label: 'Gallery coffee - $4', fn: () => buy({ id: 'gallery_coffee', price: 4 }) },
      ...[SPACE_NEEDLE, SASQUATCH, ...collection().works].map(work => ({ label: `${work.title} - ${money(work.price)}`, fn: () => inspect(work) })),
      { label: 'Just looking' },
    ],
  });
}

let retryAfter = 0;
export function init() {
  collection();
  const reset = () => { retryAfter = 0; askAfter = 0; pending = null; epoch++; collection(); };
  bus.on('state:loaded', reset);
  bus.on('game:start', reset);
}

export function update() {
  if (!G.started || G.paused) return;
  const state = collection(), now = G.clock.day * 24 + G.clock.hour;
  // Prepare the next generative hanging in the background; it is used only if ready in time.
  let next = state.rotations;
  while (!isGenerative(next)) next++;
  if (!preparing && pending?.serial !== next && now >= askAfter && ai.available) prepareArt(next);
  const day = G.clock.day + G.clock.hour / 24;
  if (day - state.lastDay < HANG_DAYS || now < retryAfter) return;
  try {
    if (rotateCollection(state, day, makeWork)) {
      if (pending && pending.serial < state.rotations) pending = null;
      bus.emit('gallery:changed', state);
      const hung = state.works[(state.rotations - 1) % state.works.length];
      toast(hung.generative
        ? `Seattle Gallery has hung a new generative work, "${hung.title}". Drop in to see the collection.`
        : 'Seattle Gallery has hung a new in-game photograph. Drop in to see the collection.');
    }
  } catch (error) {
    console.error('[gallery] Could not capture the next work', error);
    toast('Seattle Gallery could not hang its next work. It will try again in one game hour.');
    retryAfter = now + 1;
  }
}
