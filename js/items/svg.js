// Procedural SVG item icons (64x64, no external ids so many can live on one page).
// svg(item, {bg:true, size:64}) -> string. Shapes draw with item.palette = [main, accent, light] plus seeded decoration for generated items.
const K = '#2b1a3f';
const P = (d, f, o = '') => `<path d="${d}" fill="${f}" stroke="${K}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${o}/>`;
const N = (d, w = 2, c = K, o = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${o}/>`;
const R = (x, y, w, h, r, f, o = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${K}" stroke-width="2" ${o}/>`;
const C = (x, y, r, f, o = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${K}" stroke-width="2" ${o}/>`;
const E = (x, y, rx, ry, f, o = '') => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${K}" stroke-width="2" ${o}/>`;
const F = (d, f, op = 0.35) => `<path d="${d}" fill="${f}" fill-opacity="${op}"/>`;
const FC = (x, y, r, f, op = 0.35) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" fill-opacity="${op}"/>`;
const SH = '<ellipse cx="32" cy="56.5" rx="17" ry="3" fill="#000" fill-opacity="0.22"/>';
const W = '#fff7e6';

const SHAPES = {
  mug: (a, b, c) => R(14, 20, 30, 29, 7, a) + R(14, 30, 30, 6, 0, c, 'stroke="none" fill-opacity=".8"') + N('M44 27h3a7 7 0 0 1 0 15h-3', 4) + E(29, 21, 14, 3.5, b) + N('M24 14q-3-4 0-7M32 14q-3-4 0-7', 2, W, 'stroke-opacity=".75"') + F('M18 24h4v22h-4z', W, 0.3),
  bell: (a, b, c) => N('M32 8v5', 3) + P('M32 12c-9 0-13 8-13 17 0 9-5 11-7 14h40c-2-3-7-5-7-14 0-9-4-17-13-17z', a) + F('M24 18c-4 5-3 12-5 20h4c1-8 0-13 4-18z', W, 0.45) + E(32, 44, 20, 3.5, b) + C(32, 49, 4.5, c),
  postcard: (a, b, c) => '<g transform="rotate(-6 32 32)">' + R(8, 15, 48, 33, 3, a) + R(42, 19, 10, 12, 1, b) + N('M13 38h22M13 43h16', 2, K, 'stroke-opacity=".6"') + P('M13 31l6-8 5 6 4-4 7 6z', c) + '</g>',
  plush: (a, b, c) => E(28, 40, 21, 13, a) + E(26, 45, 12, 6, b, 'stroke="none"') + P('M44 38c5-6 3-15 9-17 2 4 0 6-1 9', a) + C(46, 22, 10, a) + E(51, 25, 5, 4, b, 'stroke="none"') + C(48, 20, 1.6, K, 'stroke="none"') + C(54, 24, 1.8, K, 'stroke="none"') + N('M54 27l6-1M54 28l5 3', 1.5) + P('M14 44c-5 2-8 6-6 9 4-1 8-3 12-6z', a),
  float: (a, b, c) => N('M32 8c-5 0-5 6 0 6s5-6 0-6z', 3, b) + C(32, 35, 21, a) + FC(26, 27, 7, c, 0.6) + N('M13 28c12 6 26 6 38 0M12 38c14 7 27 7 40 0M20 52c8-8 16-8 24 0M20 19c8 8 16 8 24 0M32 14v43', 2, b, 'stroke-opacity=".85"'),
  feather: (a, b, c) => P('M16 54C12 30 26 12 52 8c1 24-12 42-34 46z', a) + N('M16 54C26 38 38 24 52 8', 2.5, K) + F('M24 40c5-8 12-16 22-22-2 12-10 22-22 22z', c, 0.55) + F('M18 52c1-6 4-10 8-13-2 6-3 9-8 13z', b, 0.8),
  record: (a, b, c) => C(32, 32, 24, a) + `<circle cx="32" cy="32" r="18" fill="none" stroke="${c}" stroke-opacity=".5" stroke-width="1.2"/><circle cx="32" cy="32" r="14" fill="none" stroke="${c}" stroke-opacity=".4" stroke-width="1.2"/>` + F('M18 14a22 22 0 0 1 22-4l-8 22z', W, 0.18) + C(32, 32, 8, b) + C(32, 32, 1.8, K, 'stroke="none"'),
  key: (a, b, c) => `<g transform="rotate(40 32 32)"><path d="M16 32a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM21 32a4 4 0 1 1 8 0a4 4 0 1 1-8 0z" fill="${a}" fill-rule="evenodd" stroke="${K}" stroke-width="2"/>` + R(32, 29.5, 24, 5, 2, a) + R(46, 33, 4, 9, 1, a) + R(52, 33, 4, 7, 1, a) + `<path d="M18 27a9 9 0 0 1 8-3" stroke="${W}" stroke-width="2" fill="none" stroke-opacity=".6"/></g>`,
  knob: (a, b, c) => E(32, 50, 17, 4, b) + R(28, 36, 8, 14, 2, b) + P('M32 8l14 8 4 14-8 12H22l-8-12 4-14z', a, 'fill-opacity=".8"') + N('M32 8v34M18 16l14 12 14-12M14 30h36', 1.3, W, 'stroke-opacity=".85"') + FC(26, 20, 4, W, 0.5),
  globe: (a, b, c) => P('M16 52h32l3-9H13z', b) + C(32, 28, 21, a, 'fill-opacity=".35"') + P('M22 42v-8h4v-8h3v-6h6v6h3v8h4v8z', '#f08a2c', 'stroke-width="1.5"') + FC(24, 20, 1.6, c, 0.95) + FC(40, 16, 1.6, c, 0.95) + FC(46, 28, 1.6, c, 0.95) + FC(18, 32, 1.6, c, 0.95) + FC(34, 12, 1.4, c, 0.95) + F('M18 18a15 15 0 0 1 9-7l-5 12z', W, 0.55),
  compass: (a, b, c) => C(32, 33, 22, a) + C(32, 33, 17, c) + `<polygon points="32,19 36,33 32,47 28,33" fill="${b}" stroke="${K}" stroke-width="1.5"/><polygon points="32,47 36,33 28,33" fill="${W}" stroke="${K}" stroke-width="1.5"/>` + C(32, 33, 2, K) + R(29, 6, 6, 6, 2, a) + N('M32 17v-3M32 52v-3M17 33h-3M50 33h-3', 1.5),
  lantern: (a, b, c) => N('M22 14a10 10 0 0 1 20 0', 3, a) + R(20, 14, 24, 6, 2, a) + R(21, 20, 22, 26, 5, b, 'fill-opacity=".75"') + FC(32, 33, 9, c, 0.7) + P('M32 26c4 5 5 8 0 12-5-4-4-7 0-12z', '#ff9a3c', 'stroke-width="1.5"') + R(19, 46, 26, 6, 2, a) + N('M26 20v26M38 20v26', 1.5, a),
  teapot: (a, b, c) => E(30, 40, 19, 14, a) + N('M49 36c8 2 8 12-1 14', 4) + P('M12 36c-4-2-6-6-3-10 4 0 9 3 11 9z', a) + P('M18 30h24l-4-6H22z', b) + C(30, 22, 3, c) + N('M18 40q12 6 24 0', 2, c, 'stroke-opacity=".85"') + F('M18 34c2-4 6-6 10-6-4 3-6 6-6 12z', W, 0.35),
  book: (a, b, c) => R(14, 10, 36, 44, 3, a) + R(18, 12, 30, 40, 1, c, 'fill-opacity=".95"') + R(14, 10, 8, 44, 3, b) + N('M26 22h18M26 28h18M26 34h12', 2, K, 'stroke-opacity=".55"') + C(38, 45, 3, a, 'stroke-width="1.5"'),
  watch: (a, b, c) => N('M32 4v8', 3.5, a) + C(32, 36, 21, a) + C(32, 36, 16, b) + N('M32 36V25M32 36l8 4', 2.5, c) + N('M32 22v-1M32 51v-1M17 36h1M46 36h1', 2, c) + FC(24, 26, 5, W, 0.35),
  binoculars: (a, b, c) => R(12, 22, 16, 30, 7, a) + R(36, 22, 16, 30, 7, a) + R(24, 28, 16, 8, 2, b) + R(14, 14, 12, 12, 3, b) + R(38, 14, 12, 12, 3, b) + C(20, 48, 5.5, c) + C(44, 48, 5.5, c) + FC(18, 46, 2, W, 0.8) + FC(42, 46, 2, W, 0.8),
  cablecar: (a, b, c) => R(8, 22, 48, 22, 5, a) + R(10, 14, 44, 8, 3, b) + R(14, 26, 8, 9, 1, c) + R(28, 26, 8, 9, 1, c) + R(42, 26, 8, 9, 1, c) + C(18, 48, 4.5, K) + C(46, 48, 4.5, K) + N('M32 14V6M26 6h12', 2.5) + N('M8 44h48', 3, b),
  loaf: (a, b, c) => P('M8 40c0-13 10-20 24-20s24 7 24 20c0 6-4 9-8 9H16c-4 0-8-3-8-9z', a) + N('M20 30l5 8M30 27l5 9M40 30l5 8', 3, b) + F('M12 36c2-8 8-12 14-13-6 5-9 9-9 15z', W, 0.3),
  lighthouse: (a, b, c) => P('M24 52l4-30h8l4 30z', a) + P('M26.5 38h11l1 7h-13z', b, 'stroke-width="1.5"') + P('M27.5 28h9l1 6h-11z', b, 'stroke-width="1.5"') + R(24, 12, 16, 10, 2, c, 'fill-opacity=".9"') + P('M22 12l10-8 10 8z', b) + R(20, 52, 24, 4, 1, K, 'stroke="none"') + F('M30 12a6 6 0 0 1 4 0v10h-4z', '#ffb347', 0.8),
  shell: (a, b, c) => C(32, 33, 22, a) + `<path d="M32 12l5 14 15-1-12 9 5 15-13-9-13 9 5-15-12-9 15 1z" fill="${b}" fill-opacity=".45" stroke="${b}" stroke-width="1.5"/>` + C(32, 33, 4, c, 'stroke-width="1.5"') + N('M32 14v6M50 28l-6 3M44 50l-4-5M20 50l4-5M14 28l6 3', 1.3, K, 'stroke-opacity=".5"'),
  pennant: (a, b, c) => N('M12 8v48', 3.5, '#8a5a34') + P('M13 12l40 12-40 14z', a) + P('M13 22l26 3-26 7z', b, 'stroke-width="1"') + C(21, 18, 2.2, c, 'stroke-width="1"'),
  harmonica: (a, b, c) => R(6, 22, 52, 22, 4, a) + R(6, 22, 52, 5, 3, b, 'stroke-width="1.5"') + R(6, 39, 52, 5, 3, b, 'stroke-width="1.5"') + '<g fill="#2b1a3f">' + [0, 1, 2, 3, 4, 5, 6, 7].map(i => `<rect x="${11 + i * 5.6}" y="29" width="3.4" height="7" rx="1"/>`).join('') + '</g>' + FC(14, 25, 2, W, 0.5),
  kite: (a, b, c) => P('M32 4L52 26 32 48 12 26z', a) + P('M32 4L52 26 32 26z', b) + P('M12 26L32 48 32 26z', b) + N('M32 4v44M12 26h40', 1.5) + N('M32 48c-6 3-2 6 3 6s2 4-4 6', 2) + C(34, 52, 2.5, c, 'stroke-width="1.3"') + C(30, 58, 2.5, c, 'stroke-width="1.3"'),
  skateboard: (a, b, c) => P('M6 34c0-4 4-5 8-4l36 0c4 0 8 0 8 4s-4 5-8 4H14c-4 1-8 0-8-4z', a) + N('M14 34h36', 2, c) + C(18, 44, 4.5, b) + C(46, 44, 4.5, b) + R(16, 38, 4, 3, 1, K) + R(44, 38, 4, 3, 1, K),
  trophy: (a, b, c) => P('M18 10h28v14c0 10-6 15-14 15s-14-5-14-15z', a) + N('M18 14h-7c0 8 3 12 9 13M46 14h7c0 8-3 12-9 13', 3, a) + N('M18 14h-7c0 8 3 12 9 13M46 14h7c0 8-3 12-9 13', 1.2, K) + R(28, 38, 8, 9, 2, a) + R(20, 47, 24, 8, 2, b) + F('M22 14h5v18c-3-3-5-8-5-18z', c, 0.7) + C(32, 22, 4.5, c, 'stroke-width="1.5"'),
  luckycat: (a, b, c) => P('M16 28l-2-14 10 6h16l10-6-2 14c3 4 4 8 4 14 0 8-8 14-20 14S12 50 12 42c0-6 1-10 4-14z', a) + C(25, 30, 1.8, K, 'stroke="none"') + C(39, 30, 1.8, K, 'stroke="none"') + P('M30 34h4l-2 3z', c, 'stroke-width="1.2"') + N('M32 37q-3 3-6 1M32 37q3 3 6 1', 1.3) + P('M44 38c6-2 8-10 6-16-2 2-6 2-8 6z', a) + R(24, 44, 16, 8, 3, b) + C(32, 48, 3, c, 'stroke-width="1.3"') + N('M14 32l-4 1M14 35l-4 2', 1.2, K),
  crane: (a, b, c) => P('M6 22l24 10 10-6-2-12 8 12 12-4-14 14-6 14-8-12-22-4z', a) + P('M30 32l10-6 12 8-14 14z', b) + N('M30 32l-8 6M52 34l-14 6', 1.5) + F('M10 24l18 8-6 4z', W, 0.45) + C(55, 28, 1.3, K, 'stroke="none"'),
  fish: (a, b, c) => P('M6 32c8-14 24-16 36-6l14-10v32L42 38C30 48 14 46 6 32z', a) + P('M42 26l14-10v32L42 38z', b, 'fill-opacity=".85"') + C(18, 29, 3.4, c) + C(18, 29, 1.4, K, 'stroke="none"') + N('M26 24q4 8 0 16M33 26q3 6 0 12', 1.6, c, 'stroke-opacity=".8"'),
  cassette: (a, b, c) => R(6, 14, 52, 36, 5, a) + R(12, 18, 40, 16, 3, c) + C(23, 26, 4.5, K) + C(41, 26, 4.5, K) + C(23, 26, 1.8, W, 'stroke="none"') + C(41, 26, 1.8, W, 'stroke="none"') + P('M14 50l4-9h28l4 9z', b) + N('M17 22h30', 1.2, K, 'stroke-opacity=".5"'),
  radio: (a, b, c) => N('M44 16l8-10', 2.5) + R(8, 16, 48, 36, 7, a) + C(24, 36, 11, b) + `<g stroke="${K}" stroke-opacity=".5" stroke-width="1.6"><path d="M17 31l14 10M17 36l14 0M17 41l14-10M20 27l8 18" fill="none"/></g>` + R(39, 24, 12, 6, 2, c) + C(45, 40, 4, c, 'stroke-width="1.5"') + C(45, 48, 2, c, 'stroke-width="1.2"'),
  shades: (a, b, c) => N('M6 28l8 4M58 28l-8 4', 3) + C(20, 34, 12, a, 'fill-opacity=".9"') + C(44, 34, 12, a, 'fill-opacity=".9"') + N('M29 32q3-3 6 0', 3) + FC(15, 29, 3.5, W, 0.55) + FC(39, 29, 3.5, W, 0.55) + `<circle cx="20" cy="34" r="12" fill="none" stroke="${b}" stroke-width="2"/><circle cx="44" cy="34" r="12" fill="none" stroke="${b}" stroke-width="2"/>`,
  hat: (a, b, c) => P('M10 42c0-18 10-30 22-30s22 12 22 30z', a) + R(8, 38, 48, 12, 6, b) + N('M16 44h32', 1.6, c, 'stroke-opacity=".6"') + C(32, 11, 5.5, c) + F('M18 34c2-10 7-16 13-18-5 6-8 11-8 18z', W, 0.25),
  mask: (a, b, c) => P('M6 26c4-8 14-10 26-6 12-4 22-2 26 6-2 12-8 18-16 16-4-1-6-4-10-4s-6 3-10 4c-8 2-14-4-16-16z', a) + E(21, 30, 6.5, 4.5, K, 'stroke="none"') + E(43, 30, 6.5, 4.5, K, 'stroke="none"') + N('M8 26c8-4 14-6 24-4 10-2 16 0 24 4', 2, b) + P('M50 18c4-8 8-10 10-10-1 6-3 10-8 14z', b, 'stroke-width="1.5"') + P('M44 14c2-6 6-8 8-8 0 5-2 8-6 10z', c, 'stroke-width="1.5"'),
  dice: (a, b, c) => '<g transform="rotate(-10 32 32)">' + R(10, 18, 30, 30, 6, a) + R(28, 28, 26, 26, 6, a) + '<g fill="' + b + '">' + [[17, 25], [33, 41], [25, 33], [17, 41], [33, 25], [36, 36], [46, 46], [41, 41]].map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="2.6"/>`).join('') + '</g></g>',
  gem: (a, b, c) => P('M10 24l8-12h28l8 12-22 30z', a) + N('M10 24h44M18 12l6 12 8 30 8-30 6-12M24 24l8-12 8 12', 1.6, c, 'stroke-opacity=".9"') + F('M12 24l6-10 6 10z', W, 0.6) + F('M32 12l8 12H24z', b, 0.5),
  plant: (a, b, c) => P('M18 40h28l-4 15H22z', b) + R(16, 36, 32, 7, 3, b) + P('M32 36C16 34 12 20 14 12c10 2 17 10 18 24z', a) + P('M32 36c14-2 18-16 16-24-10 2-17 10-16 24z', c) + P('M32 36c-6-6-4-18 0-26 4 8 6 20 0 26z', a) + N('M22 46h20', 1.4, W, 'stroke-opacity=".5"'),
  wrench: (a, b, c) => '<g transform="rotate(-40 32 32)">' + P('M24 8a10 10 0 0 0-1 14v26a5 5 0 0 0 10 0V22a10 10 0 0 0-1-14l-3 5-4-2z', a) + C(28, 52, 2, c, 'stroke-width="1.5"') + N('M26 24v22', 1.6, W, 'stroke-opacity=".6"') + '</g>',
  flashlight: (a, b, c) => R(8, 26, 26, 12, 4, a) + P('M34 22h8l8-6v32l-8-6h-8z', b) + R(34, 24, 6, 16, 2, a) + F('M50 22l12-10v40L50 42z', c, 0.55) + R(14, 24, 4, 4, 1, c) + N('M12 31h14', 1.5, W, 'stroke-opacity=".5"'),
  thermos: (a, b, c) => R(20, 8, 24, 8, 3, b) + R(18, 16, 28, 38, 8, a) + R(18, 28, 28, 6, 0, c, 'stroke="none" fill-opacity=".9"') + R(18, 42, 28, 3, 0, b, 'stroke="none"') + N('M46 22c8 0 8 12 0 12', 3.5, b) + F('M23 20h4v30h-4z', W, 0.4),
  bottle: (a, b, c) => P('M26 6h12v10c6 3 10 8 10 16v18c0 4-3 7-7 7H23c-4 0-7-3-7-7V32c0-8 4-13 10-16z', a, 'fill-opacity=".7"') + R(27, 4, 10, 6, 2, '#8a5a34') + P('M24 30l16-2 2 16-16 2z', b, 'stroke-width="1.3"') + N('M27 34l10-1M27 39l10-1', 1, K, 'stroke-opacity=".55"') + F('M20 30c0-5 3-9 6-10v26c-4 0-6-4-6-16z', W, 0.35),
  coin: (a, b, c) => C(32, 32, 24, a) + `<circle cx="32" cy="32" r="19" fill="none" stroke="${b}" stroke-width="2.4"/>` + P('M32 17l4.6 9.6 10.4 1.4-7.6 7.2 1.9 10.4L32 40.5 22.7 45.6l1.9-10.4L17 28l10.4-1.4z', c, 'stroke-width="1.5"') + F('M14 24a20 20 0 0 1 14-10l-6 20z', W, 0.4),
  pin: (a, b, c) => C(32, 30, 20, a) + C(32, 30, 14, c) + P('M20 36l6-12h12l6 12z', b, 'stroke-width="1.5"') + C(24, 38, 2.4, K) + C(40, 38, 2.4, K) + P('M32 50l-4 8h8z', b, 'stroke-width="1.5"'),
  house: (a, b, c) => R(12, 28, 40, 26, 2, a) + P('M8 30L32 8l24 22z', c) + P('M26 28l6-8 6 8z', b) + R(26, 38, 12, 16, 6, b) + R(14, 34, 8, 10, 4, W) + R(42, 34, 8, 10, 4, W) + N('M12 30h40M20 44h-6M50 44h-6', 1.4, K, 'stroke-opacity=".6"'),
  scroll: (a, b, c) => R(14, 12, 36, 40, 3, a) + N('M14 22l12-4 12 4 12-4M14 34l12-4 12 4 12-4M26 18v32M38 22v32', 1.3, K, 'stroke-opacity=".45"') + C(34, 36, 3.5, b, 'stroke-width="1.5"') + N('M30 40l4 6', 1.6, b) + P('M8 12h8v40H8c-4 0-4-6 0-6V18c-4 0-4-6 0-6z', c, 'stroke-width="1.5"'),
  duck: (a, b, c) => P('M10 40c0-12 8-16 16-16 0-10 14-14 20-4 3 5 0 10-2 12 6 2 10 8 8 12-3 8-12 12-24 12S10 52 10 40z', a) + P('M40 18l-10 1 3 5 8-1z', b, 'stroke-width="1.5"') + C(38, 14, 2, K, 'stroke="none"') + N('M18 44c8 6 20 4 24-4', 2, b, 'stroke-opacity=".7"') + P('M24 4h14l-2 6H26z', c, 'stroke-width="1.5"') + F('M16 34c0-5 3-8 6-8-3 3-3 6-3 10z', W, 0.45),
  tin: (a, b, c) => E(32, 20, 22, 7, c) + P('M10 20v26c0 4 10 8 22 8s22-4 22-8V20c0 4-10 8-22 8S10 24 10 20z', a) + R(18, 31, 28, 15, 3, b, 'fill-opacity=".92"') + N('M23 36h18M23 41h12', 1.8, K, 'stroke-opacity=".6"') + F('M13 24v20c1 1 3 2 5 3V28z', W, 0.25),
  cookie: (a, b, c) => P('M6 38c0-14 10-22 22-22 10 0 14 8 12 14-2 6-8 8-8 14 0 4 6 4 0 10-12 4-26-2-26-16z', a) + P('M40 30c6-4 14-4 18 2-6 6-12 6-18 4z', b, 'stroke-width="1.5"') + N('M14 38c6-6 14-8 20-4', 1.6, K, 'stroke-opacity=".45"') + F('M12 34c2-8 8-14 14-15-6 5-8 10-8 18z', W, 0.35),
  umbrella: (a, b, c) => P('M6 34C8 18 20 8 32 8s24 10 26 26c-4-5-8-5-13-1-3-4-8-4-13 0-5-4-10-4-13 0-5-4-9-4-13 1z', a) + P('M32 8c-6 8-8 18-6 25 4-4 8-4 12 0 2-7 0-17-6-25z', b, 'opacity=".95"') + N('M32 34v18c0 5-8 5-8 0', 3.5) + N('M32 8V5', 2.5) + F('M12 22c3-6 8-10 14-11-6 5-9 10-10 17z', W, 0.35),
  cup: (a, b, c) => P('M16 18h32l-4 36H20z', a) + R(14, 12, 36, 8, 3, c) + P('M19 28h26l-1.5 14h-23z', b) + N('M26 6q-3-4 0-6M34 6q-3-4 0-6', 2, W, 'stroke-opacity=".7"') + F('M20 22h4l2 30h-4z', W, 0.3),
  bubble: (a, b, c) => P('M6 34c0-6 4-9 8-9h22l8 4v10l-8 3H14c-4 0-8-3-8-8z', a) + P('M42 26h8l4 3v10l-4 3h-8z', b) + C(48, 34, 4, c) + R(12, 22, 16, 5, 2, c, 'fill-opacity=".8"') + P('M16 42l-3 11h8l2-11', b) + `<circle cx="58" cy="22" r="4" fill="${c}" fill-opacity=".5" stroke="${K}" stroke-width="1.4"/><circle cx="54" cy="10" r="3" fill="${c}" fill-opacity=".5" stroke="${K}" stroke-width="1.2"/><circle cx="60" cy="38" r="2.4" fill="${c}" fill-opacity=".5" stroke="${K}" stroke-width="1"/>`,
  camera: (a, b, c) => R(6, 20, 52, 32, 6, a) + R(6, 20, 52, 9, 4, b, 'stroke-width="1.5"') + R(12, 12, 14, 8, 2, a) + C(32, 38, 12, K) + C(32, 38, 8, c) + C(32, 38, 3.5, K, 'stroke="none"') + FC(29, 35, 2.2, W, 0.9) + R(46, 24, 8, 5, 1, W) + C(14, 28, 1.8, c, 'stroke-width="1"'),
  drone: (a, b, c) => N('M16 28l10 8M48 28l-10 8M16 46l10-6M48 46l-10-6', 3, a) + E(32, 38, 12, 8, a) + C(32, 44, 3.2, K) + E(14, 26, 11, 3, c, 'fill-opacity=".6"') + E(50, 26, 11, 3, c, 'fill-opacity=".6"') + E(14, 46, 11, 3, c, 'fill-opacity=".6"') + E(50, 46, 11, 3, c, 'fill-opacity=".6"') + C(32, 36, 3, b, 'stroke-width="1.5"') + C(14, 28, 1.6, K, 'stroke="none"') + C(50, 28, 1.6, K, 'stroke="none"'),
  tent: (a, b, c) => P('M4 52L32 10l28 42z', a) + P('M32 10l28 42H40z', b, 'fill-opacity=".45"') + P('M24 52c0-10 4-18 8-22 4 4 8 12 8 22z', K) + P('M28 52c0-8 2-12 4-15 2 3 4 7 4 15z', c, 'stroke="none" fill-opacity=".85"') + N('M32 10v20', 2) + N('M4 52h56', 3, '#5e3d2a') + N('M8 56l-4 4M56 56l4 4', 2, '#8a5a34'),
  joint: (a, b, c) => '<g transform="rotate(-32 32 34)">' + P('M6 29h34l16 3.5v1L40 37H6z', a) + R(6, 29, 9, 8, 2, b, 'stroke-width="1.5"') + P('M50 31.5l8 1.8-8 2.6z', c, 'stroke-width="1.5"') + N('M22 31v6M30 30.5v6.5', 1, K, 'stroke-opacity=".35"') + F('M16 30h24v2H16z', W, 0.7) + '</g>' + N('M44 16q-4-4 0-8M52 18q-4-4 0-8', 2, W, 'stroke-opacity=".55"'),
  edible: (a, b, c) => P('M9 30l6-9h34l6 9v17c0 3-3 6-6 6H15c-3 0-6-3-6-6z', a) + P('M9 30l6-9h34l6 9c-6 5-12 0-18 3s-10-3-14 0-10 0-14-3z', b) + P('M32 31c6 0 10 4 10 10-6 0-10-4-10-10z', c, 'stroke-width="1.5"') + N('M32 31v13M32 38l-5-3', 1.4) + FC(16, 34, 2, a, 0.5) + F('M13 33c1-4 4-7 8-8-4 4-5 8-5 14z', W, 0.25),
  // generic "bag item" marker for items without their own art: a kraft parcel tied with twine and a green tag
  parcel: () => P('M10 22l22-10 22 10v22L32 54 10 44z', '#b77741') + P('M32 32l22-10v22L32 54z', '#d99d57') + P('M10 22l22-10 22 10-22 10z', '#f0ce8b')
    + N('M21 17l22 10v22M43 17L21 27v22', 2.5, W) + N('M43 30q3 2 3 5', 1.2) + P('M43 35l10-2 2 9-10 2z', '#9be8b8') + FC(47, 37.5, 1.3, K, 0.9),
  sandwich: (a, b, c) => P('M6 30c2-14 14-18 26-18s24 4 26 18z', a) + P('M6 36c4-3 8 3 13 0s8 3 13 0 8 3 13 0 8 2 13 0v4H6z', b) + P('M8 40h48c0 4-4 5-6 5H14c-2 0-6-1-6-5z', c) + R(8, 44, 48, 8, 4, a) + N('M16 22l3 2M26 19l3 2M38 20l3 2M46 24l3 2', 2, '#fff0c0', 'stroke-opacity=".8"') + F('M12 28c2-8 8-12 14-12-6 4-10 8-12 12z', W, 0.3),
  cone: (a, b, c) => P('M20 30h24L32 60z', '#d9993f') + N('M24 36l12 14M30 32l8 9M40 36L28 50M34 32l-8 9', 1.3, '#9a5f25') + C(32, 22, 13, a) + P('M20 26c4 4 8-2 12 2s8-2 12 2c0 3-3 4-12 4s-12-1-12-4z', b) + C(32, 9, 3, '#e5322d') + N('M32 6q2-4 5-4', 1.5) + F('M24 16c2-4 6-6 9-6-3 2-5 4-6 8z', W, 0.5) + FC(27, 22, 1.5, c, 0.95) + FC(37, 19, 1.5, c, 0.95) + FC(33, 26, 1.5, c, 0.95),
  dragon_kite: (a, b, c) => P('M10 22c2-10 12-14 20-10l4-6 2 8c6 2 8 8 4 12-4 4-12 2-14-2-6 6-12 4-16-2z', a) + C(26, 18, 2.4, c, 'stroke-width="1.3"') + C(26, 18, 1, K, 'stroke="none"') + N('M14 26l-4 4M18 28l-2 5', 1.6, b) + N('M38 26c6 4 2 10 8 12s4 8 10 8', 5, a) + N('M38 26c6 4 2 10 8 12s4 8 10 8', 2.2, b, 'stroke-dasharray="3 3"') + N('M56 46l4 6', 2, c) + N('M30 30L10 58', 1, K, 'stroke-opacity=".6"'),
  octo_kite: (a, b, c) => P('M16 26c0-12 7-18 16-18s16 6 16 18z', a) + F('M20 20c2-6 6-9 11-9-4 3-6 6-7 11z', W, 0.45) + C(26, 20, 2.5, W, 'stroke-width="1.2"') + C(38, 20, 2.5, W, 'stroke-width="1.2"') + C(26, 20, 1.1, K, 'stroke="none"') + C(38, 20, 1.1, K, 'stroke="none"') + [0, 1, 2, 3, 4].map(i => N(`M${18 + i * 7} 26c-2 8 4 12 0 20s3 10 1 12`, 4, ['#ff4fa3', '#ffb13b', '#ffe36e', '#5fe08a', '#4fc3ff'][i])).join('') + N('M32 26v4', 1, b),
};

function deco(seed, pal) {
  let s = (seed | 0) || 7; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  let o = '';
  const n = 1 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const x = r() < 0.5 ? 6 + r() * 8 : 50 + r() * 8, y = 6 + r() * 14, z = 1.6 + r() * 1.8, col = pal[(i + 1) % 3];
    o += r() < 0.5
      ? `<path d="M${x} ${y - z * 2}l${z * 0.6} ${z * 1.4} ${z * 1.4} ${z * 0.6}-${z * 1.4} ${z * 0.6}-${z * 0.6} ${z * 1.4}-${z * 0.6}-${z * 1.4}-${z * 1.4}-${z * 0.6} ${z * 1.4}-${z * 0.6}z" fill="${col}" fill-opacity=".9"/>`
      : `<circle cx="${x}" cy="${y}" r="${z * 0.8}" fill="${col}" fill-opacity=".85"/>`;
  }
  return o;
}

const RC = { common: '#cfc3e8', uncommon: '#9bd04a', rare: '#6fa8ff', epic: '#ff9a3c' };
const HIDDEN_SHAPES = new Set(['joint', 'edible', 'parcel']); // never offered to the product generator / AI
export const shapeNames = Object.keys(SHAPES).filter(k => !HIDDEN_SHAPES.has(k));
/** True when the item has its own icon art; anything else is drawn as the generic parcel. */
export const hasArt = (item) => !!item && typeof item.shape === 'string' && item.shape !== 'parcel' && Object.hasOwn(SHAPES, item.shape);

export function svg(item, o = {}) {
  const pal = (item && item.palette && item.palette.length >= 3) ? item.palette : ['#6a3aa0', '#f08a2c', '#f1e3c8'];
  const fn = hasArt(item) ? SHAPES[item.shape] : SHAPES.parcel;
  const size = o.size || 64, seed = (item && item.svgSeed) || 0;
  const tilt = item && item.generated ? ((seed % 13) - 6) : 0;
  const bg = o.bg === false ? '' : `<rect x="1.5" y="1.5" width="61" height="61" rx="14" fill="#ffffff" fill-opacity="0.1" stroke="${RC[item && item.rarity] || RC.common}" stroke-opacity=".75" stroke-width="1.5"/>`;
  const label = ((item && item.name) || 'item').replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${label}">${bg}${SH}<g transform="rotate(${tilt} 32 32)">${fn(pal[0], pal[1], pal[2])}</g>${item && item.generated ? deco(seed, pal) : ''}</svg>`;
}
export default svg;
