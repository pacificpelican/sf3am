// Shared singleton + small helpers used by every module.
export const G = {
  data: {}, state: null, mode: 'outside', paused: false, started: false,
  time: 0, dt: 0, quality: { shadows: true, trees: 1, pixel: 1 },
};

export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const dist2 = (ax, az, bx, bz) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz);

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export class RNG {
  constructor(seed = 1) { this.s = (typeof seed === 'string' ? hashStr(seed) : seed) >>> 0 || 1; }
  next() {
    let t = (this.s += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length) % arr.length]; }
  weighted(obj) {
    const keys = Object.keys(obj); let tot = 0;
    for (const k of keys) tot += obj[k];
    let r = this.next() * tot;
    for (const k of keys) { r -= obj[k]; if (r <= 0) return k; }
    return keys[keys.length - 1];
  }
  shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
}
export const rng = new RNG(Date.now() & 0xffffff); // non-deterministic gameplay randomness

// minimal event bus
const handlers = {};
export const bus = {
  on(e, f) { (handlers[e] ||= []).push(f); },
  emit(e, d) { (handlers[e] || []).forEach(f => { try { f(d); } catch (err) { console.error(e, err); } }); },
};

export const $ = (s, r = document) => r.querySelector(s);
/** Journal hook for the Data Broker app: G.log({icon, text, cat, pts, money, key, gap}). */
G.log = (e) => bus.emit('log', e);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k === 'html') e.innerHTML = attrs[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = n => '$' + Math.round(n).toLocaleString();
export const pad2 = n => String(n).padStart(2, '0');
export function clockStr(h) { const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60); const ap = hh >= 12 ? 'PM' : 'AM'; return `${((hh + 11) % 12) + 1}:${pad2(mm)} ${ap}`; }
export function stamp(d = new Date()) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; }
export function fileStamp(d = new Date()) { return stamp(d).replace(/[: ]/g, m => m === ' ' ? '_' : '-'); }

export const GAME_NAME = 'SF3AM';
export const CREDIT_NAME = 'Daniel McKeown';
export const CREDIT_URL = 'https://danieljmckeown.com';
export const WATERMARK = () => `${GAME_NAME} by ${CREDIT_NAME} ${CREDIT_URL} -- ${stamp()}`;

export const isTouch = matchMedia('(pointer: coarse)').matches;
