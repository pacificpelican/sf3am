// Bloopy Labs interior: a bright startup loft. A sales desk (text businesses to sell the app), the LENNY computer (plug your phone in
// to reach the Developer app), a fridge of free drinks and snacks, a pen of anxious experimental robots that keep failing at shovels
// and hammers, and the people who work here (CEO Daphne Rourke, engineer Gideon Platt). Content lives in data/startup.json.
import * as THREE from 'three';
import { G, hashStr, rng, money } from '../core.js';
import { say, toast } from '../ui.js';
import { ai } from '../ai.js';
import { scaffold, person, patrons, hotspot, box, sphere, cyl, glowBox, glowSphere } from './kit.js';
import { converse } from './people.js';
import { openSalesDesk, dealStats, activateSalary } from '../apps/salesdesk.js';
import { openLenny } from '../apps/lenny.js';
import { connectPhone } from '../apps/developer.js';

const P2 = Math.PI / 2;
const DIM = { w: 18, d: 13, h: 3.4, doorX: 0 };
const pick = a => a[Math.floor(rng.next() * a.length) % a.length];
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');
const fl = () => G.state.flags;
const D = () => G.data.startup || {};

// ---------------------------------------------------------------- canvas screens and speech bubbles
export function canvasPlane(w, h, pw, ph, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = opts.sprite ? new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }) : new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: !!opts.transparent });
  let mesh;
  if (opts.sprite) { mesh = new THREE.Sprite(mat); mesh.scale.set(pw, ph, 1); mesh.renderOrder = 10; }
  else { mesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat); mesh.geometry.userData.own = true; }
  return { mesh, ctx: c.getContext('2d'), tex, mat, w, h, update() { tex.needsUpdate = true; } };
}

function roundRect(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r); x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}

function wrap(x, text, maxW) {
  const out = []; let line = '';
  for (const word of String(text).split(/\s+/)) {
    const t = line ? line + ' ' + word : word;
    if (x.measureText(t).width > maxW && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out.slice(0, 3);
}

/** LENNY's monitor: a blue text box on top, a cute monster below that blinks and changes face, and a word bubble. */
export function drawLenny(x, w, h, s) {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b2a7a'); g.addColorStop(1, '#2f6bff');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  roundRect(x, 14, 12, w - 28, 38, 10); x.fillStyle = 'rgba(255,255,255,.93)'; x.fill();
  x.fillStyle = '#5a6fa8'; x.font = '600 19px "Trebuchet MS",sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.fillText('Ask LENNY anything…' + (s.cursor ? ' |' : ''), 26, 32);
  const cx = w * 0.42, cy = h * 0.64, R = h * 0.26;
  for (const sx of [-1, 1]) { x.fillStyle = '#ffd36b'; x.beginPath(); x.moveTo(cx + sx * R * 0.62, cy - R * 0.78); x.lineTo(cx + sx * R * 0.92, cy - R * 1.28); x.lineTo(cx + sx * R * 0.26, cy - R * 0.96); x.fill(); }
  const hg = x.createRadialGradient(cx - R * 0.3, cy - R * 0.4, R * 0.1, cx, cy, R * 1.15); hg.addColorStop(0, '#c7dcff'); hg.addColorStop(1, '#5a82e8');
  x.fillStyle = hg; x.strokeStyle = '#27409a'; x.lineWidth = 3; x.beginPath(); x.ellipse(cx, cy, R * 1.08, R, 0, 0, 7); x.fill(); x.stroke();
  x.fillStyle = 'rgba(255,158,196,.85)'; for (const sx of [-1, 1]) { x.beginPath(); x.ellipse(cx + sx * R * 0.78, cy + R * 0.28, R * 0.16, R * 0.1, 0, 0, 7); x.fill(); }
  for (const sx of [-1, 1]) {
    const ex = cx + sx * R * 0.42, ey = cy - R * 0.1;
    if (s.eye === 'open') {
      x.fillStyle = '#fff'; x.strokeStyle = '#25205a'; x.lineWidth = 3; x.beginPath(); x.ellipse(ex, ey, R * 0.27, R * 0.32, 0, 0, 7); x.fill(); x.stroke();
      x.fillStyle = '#25205a'; x.beginPath(); x.ellipse(ex + s.look * R * 0.07, ey + R * 0.04, R * 0.16, R * 0.22, 0, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(ex + s.look * R * 0.07 - R * 0.05, ey - R * 0.07, R * 0.06, 0, 7); x.fill();
    } else {
      x.strokeStyle = '#25205a'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath();
      if (s.eye === 'happy') { x.moveTo(ex - R * 0.24, ey + R * 0.08); x.quadraticCurveTo(ex, ey - R * 0.3, ex + R * 0.24, ey + R * 0.08); }
      else { x.moveTo(ex - R * 0.24, ey); x.quadraticCurveTo(ex, ey + R * 0.14, ex + R * 0.24, ey); }
      x.stroke();
    }
  }
  x.strokeStyle = '#25205a'; x.fillStyle = '#7a2a55'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath();
  const my = cy + R * 0.42;
  if (s.mouth === 'o') { x.ellipse(cx, my + R * 0.04, R * 0.09, R * 0.12, 0, 0, 7); x.fill(); x.stroke(); }
  else if (s.mouth === 'grin') { x.moveTo(cx - R * 0.26, my - R * 0.04); x.quadraticCurveTo(cx, my + R * 0.4, cx + R * 0.26, my - R * 0.04); x.closePath(); x.fill(); x.stroke(); }
  else { x.moveTo(cx - R * 0.2, my); x.quadraticCurveTo(cx - R * 0.1, my + R * 0.14, cx, my + R * 0.04); x.quadraticCurveTo(cx + R * 0.1, my + R * 0.14, cx + R * 0.2, my); x.stroke(); }
  if (s.text) {
    const bx = w * 0.66, by = h * 0.3, bw = w * 0.31, bh = 46;
    roundRect(x, bx, by, bw, bh, 12); x.fillStyle = '#fff'; x.fill();
    x.beginPath(); x.moveTo(bx + 12, by + bh - 2); x.lineTo(bx - 8, by + bh + 14); x.lineTo(bx + 30, by + bh - 2); x.fill();
    x.fillStyle = '#27409a'; x.font = '700 17px "Trebuchet MS",sans-serif'; x.textAlign = 'center'; x.fillText(s.text, bx + bw / 2, by + bh / 2);
  }
  x.fillStyle = 'rgba(255,255,255,.55)'; x.font = '600 13px "Trebuchet MS",sans-serif'; x.textAlign = 'left'; x.fillText('LENNY v0.3 ALPHA', 18, h - 12);
}

function drawCrm(x, w, h) {
  x.fillStyle = '#10243a'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#2f6bff'; x.fillRect(0, 0, w, 40);
  x.fillStyle = '#fff'; x.font = '800 22px "Trebuchet MS",sans-serif'; x.textBaseline = 'middle'; x.fillText('BLOOPY CRM', 14, 21);
  const st = dealStats();
  x.font = '600 17px "Trebuchet MS",sans-serif'; x.fillStyle = '#9fd0ff'; x.fillText(`Deals today ${st.today}/${st.perDay}   ·   closed ${st.total}`, 14, 64);
  for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#162f4c' : '#1b3a5c'; x.fillRect(10, 84 + i * 30, w - 20, 26); x.fillStyle = '#cfe4ff'; x.font = '500 14px "Trebuchet MS",sans-serif'; x.fillText(['● New lead · coffee shop', '● Follow up · bookstore', '○ Cold · gym', '○ Cold · pawn shop'][i], 18, 98 + i * 30); }
  x.fillStyle = '#7fe0a0'; x.font = '700 15px "Trebuchet MS",sans-serif'; x.fillText('Press . to open the desk', 14, h - 16);
}

function drawCode(x, w, h, seed) {
  x.fillStyle = '#0d1117'; x.fillRect(0, 0, w, h);
  const cols = ['#79c0ff', '#ffa657', '#7ee787', '#d2a8ff', '#c9d1d9'];
  x.font = '600 13px Consolas,monospace'; x.textBaseline = 'top';
  for (let i = 0; i < 13; i++) {
    let px = 10 + ((seed + i) % 3) * 14;
    for (let k = 0; k < 4; k++) { const len = 28 + ((seed * 7 + i * 13 + k * 29) % 70); x.fillStyle = cols[(seed + i + k) % cols.length]; x.fillRect(px, 10 + i * 14, len, 7); px += len + 8; }
  }
}

// ---------------------------------------------------------------- furniture made here
function deskGroup(w, d, top = 0.74) {
  const g = new THREE.Group();
  g.add(box(0, top, 0, w, 0.06, d, 0xe9e2d4, { rough: 0.5 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(sx * (w / 2 - 0.07), top / 2, sz * (d / 2 - 0.07), 0.03, top, 0x4a4f66, { metal: 0.5 }));
  return g;
}

function monitor(w, h, screen) {
  const g = new THREE.Group();
  g.add(box(0, 0.12 + h / 2, 0, w + 0.07, h + 0.07, 0.05, 0x14182a, { rough: 0.4 }));
  g.add(cyl(0, 0.06, -0.04, 0.03, 0.12, 0x2a2f44), box(0, 0.01, -0.04, 0.3, 0.02, 0.2, 0x2a2f44));
  screen.mesh.position.set(0, 0.12 + h / 2, 0.03); g.add(screen.mesh);
  return g;
}

function makeShovel() {
  const g = new THREE.Group();
  g.add(cyl(0, -0.02, 0, 0.018, 1.05, 0x8a5a34, { rough: 0.9 }), box(0, 0.5, 0, 0.17, 0.035, 0.035, 0x8a5a34), box(0, -0.7, 0.01, 0.2, 0.3, 0.02, 0xb8bcc8, { metal: 0.6, rough: 0.4 }));
  return g;
}
function makeHammer() {
  const g = new THREE.Group();
  g.add(cyl(0, 0, 0, 0.02, 0.5, 0x8a5a34, { rough: 0.9 }), box(0, 0.27, 0, 0.24, 0.1, 0.1, 0x5a5f6e, { metal: 0.7, rough: 0.4 }), box(0.1, 0.27, 0, 0.05, 0.14, 0.12, 0x5a5f6e, { metal: 0.7 }));
  return g;
}

// ---------------------------------------------------------------- the anxious robots
/** Robot body. spec: {color, eye} plus optional `light` (second chest light) and `mono` (neutral greys) for the old models. Shared with the conference center. */
export function makeRobot(spec) {
  const g = new THREE.Group(), c = spec.color, trim = spec.mono ? 0xf4f4f4 : 0xf4f0e6;
  const [base, wheel, face, tear, mast, limb] = spec.mono ? [0x2c2c2c, 0x111111, 0x0a0a0a, 0xdcdcdc, 0x8e8e8e, 0xbcbcbc] : [0x2a2f44, 0x14182a, 0x14182e, 0x9fd8ff, 0x8a8f9e, 0xb8bcc8];
  g.add(box(0, 0.11, 0, 0.56, 0.2, 0.5, base, { rough: 0.6 }));
  for (const sx of [-1, 1]) { const w = cyl(sx * 0.31, 0.14, 0, 0.14, 0.12, wheel, { rough: 0.9 }); w.rotation.z = P2; g.add(w); }
  const body = new THREE.Group(); body.position.y = 0.2; g.add(body);
  body.add(sphere(0, 0.4, 0, 0.27, 0.34, 0.24, c, { rough: 0.35 }));
  body.add(box(0, 0.42, 0.22, 0.24, 0.18, 0.02, trim), glowBox(-0.06, 0.42, 0.235, 0.05, 0.05, 0.01, spec.eye), glowBox(0.07, 0.42, 0.235, 0.05, 0.05, 0.01, spec.light ?? 0xff6a8a));
  const head = new THREE.Group(); head.position.y = 0.88; body.add(head);
  head.add(sphere(0, 0, 0, 0.23, 0.2, 0.2, c, { rough: 0.3 }), box(0, 0.01, 0.15, 0.34, 0.14, 0.06, face, { rough: 0.2 }));
  head.add(cyl(0, 0.26, 0, 0.012, 0.16, mast), glowSphere(0, 0.36, 0, 0.04, spec.eye));
  const eyes = [glowSphere(-0.08, 0.015, 0.19, 0.04, spec.eye), glowSphere(0.08, 0.015, 0.19, 0.04, spec.eye)];
  head.add(...eyes);
  const sweat = sphere(0.2, 0.12, 0.12, 0.035, 0.05, 0.035, tear, { rough: 0.1, opacity: 0.85 }); sweat.visible = false; head.add(sweat);
  const arms = [-1, 1].map(sx => {
    const a = new THREE.Group(); a.position.set(sx * 0.31, 0.62, 0);
    a.add(cyl(0, -0.17, 0, 0.045, 0.34, limb, { metal: 0.5 }), sphere(0, -0.36, 0, 0.07, 0.07, 0.07, c, { rough: 0.35 }));
    body.add(a); return a;
  });
  return { g, body, head, eyes, sweat, armL: arms[0], armR: arms[1] };
}

/** Speech bubble floating over `parent`: speak(text, secs), tick(dt), showing. */
export function speechBubble(parent, y = 1.95) {
  const bub = canvasPlane(320, 128, 1.7, 0.68, { sprite: true }); bub.mesh.position.set(0, y, 0); bub.mesh.visible = false; parent.add(bub.mesh);
  let left = 0;
  return {
    get showing() { return left > 0; },
    speak(text, secs = 3) {
      const x = bub.ctx; x.clearRect(0, 0, 320, 128);
      x.font = '700 22px "Trebuchet MS",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      const lines = wrap(x, text, 270), bh = lines.length * 27 + 22, by = 6;
      roundRect(x, 10, by, 300, bh, 16); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 3; x.strokeStyle = '#25205a'; x.stroke();
      x.beginPath(); x.moveTo(150, by + bh - 1); x.lineTo(160, by + bh + 14); x.lineTo(172, by + bh - 1); x.fillStyle = '#fff'; x.fill();
      x.fillStyle = '#25205a'; lines.forEach((l, i) => x.fillText(l, 160, by + 18 + 14 + i * 27 - 8));
      bub.update(); bub.mesh.visible = true; left = secs;
    },
    tick(dt) { if (left > 0) { left -= dt; if (left <= 0) bub.mesh.visible = false; } },
  };
}

const REASSURE = ['That... actually helped. Thank you.', "You're right. I'm only 68 percent doomed.", "Okay. Okay. I'll try. Don't watch. Watch. Don't watch.", 'No one has ever said that to me before. I have written it down.'];
/** Talk to an anxious robot: AI chat with a written fallback. o: {tag, menu: extra choices, reassure: lines, onReassure} */
export function robotTalk(sp, o = {}) {
  const hist = [];
  const menu = () => [
    ...(o.menu || []),
    { label: '🤗 Reassure', keep: true, fn: ctl => { o.onReassure?.(); ctl.set(pick(o.reassure || REASSURE), menu()); } },
    { label: 'Chat', keep: true, fn: ctl => ctl.set(pick(sp.lines), menu()) },
    { label: 'Bye' },
  ];
  say(sp.name, sp.greet, {
    portrait: '🤖', tag: o.tag || 'Prototype robot', choices: menu(),
    free: async (text, ctl) => {
      let out = null, viaAi = false;
      if (ai.available) {
        ctl.set('…', [{ label: '…', keep: true, fn: () => {} }]);
        hist.push({ role: 'user', content: text });
        const r = await ai.chat({ system: `You are ${sp.name}. ${sp.persona} Reply in character in at most 2 short sentences (35 words), no emojis, no stage directions.`, messages: hist.slice(-6), max_tokens: 70 });
        if (r && r.text) { out = r.text.replace(/^["']|["']$/g, ''); viaAi = true; hist.push({ role: 'assistant', content: out }); }
      }
      ctl.set(out || pick(sp.lines), menu(), { ai: viaAi });
    },
  });
}

function buildRobots(S, room, rec) {
  const specs = D().robots || [];
  const hw = DIM.w / 2, hd = DIM.d / 2;
  // pen: rubber mat, caution border, low fence with a gate, dirt patch and a workbench
  room.group.add(box(-6.0, 0.012, -3.9, 5.6, 0.024, 4.6, 0x2d3b52, { rough: 0.95 }));
  for (const [x, z, w, d] of [[-6.0, -1.62, 5.6, 0.1], [-6.0, -6.18, 5.6, 0.1], [-8.75, -3.9, 0.1, 4.6], [-3.25, -3.9, 0.1, 4.6]]) room.group.add(box(x, 0.026, z, w, 0.03, d, 0xf2c230));
  const rail = (x, z, w, d) => { room.group.add(box(x, 0.55, z, w, 0.05, d, 0xcfd4e4, { metal: 0.4 }), box(x, 0.3, z, w, 0.04, d, 0xcfd4e4, { metal: 0.4 })); room.collider(x, z, Math.max(w, 0.12), Math.max(d, 0.12), 0); };
  rail(-7.55, -1.5, 2.5, 0.06); rail(-4.2, -1.5, 1.9, 0.06); rail(-3.15, -3.8, 0.06, 4.6);
  for (const [x, z] of [[-8.75, -1.5], [-6.3, -1.5], [-5.0, -1.5], [-3.15, -1.5], [-3.15, -6.1]]) room.group.add(cyl(x, 0.3, z, 0.035, 0.6, 0x8a8f9e, { metal: 0.5 }));
  room.group.add(cyl(-7.9, 0.04, -2.5, 0.75, 0.08, 0x6a4a2c, { rough: 1 }), sphere(-7.9, 0.08, -2.5, 0.55, 0.14, 0.55, 0x5a3c22, { rough: 1 }));
  room.group.add(box(-4.9, 0.4, -5.75, 1.7, 0.06, 0.75, 0x9a6a42, { rough: 0.8 }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) room.group.add(box(-4.9 + sx * 0.78, 0.2, -5.75 + sz * 0.3, 0.06, 0.4, 0.06, 0x5a3c22));
  room.group.add(box(-5.25, 0.44, -5.75, 0.5, 0.04, 0.3, 0xe9d6a6), glowBox(-5.25, 0.47, -5.75, 0.04, 0.04, 0.04, 0xb8bcc8));
  room.collider(-4.9, -5.75, 1.7, 0.75, 0);
  room.addSign('EXPERIMENTAL ROBOTS\nPLEASE DO NOT GIVE THEM TOOLS', 'left', -3.9, 2.2, 3.6, 0.9, { bg: '#f2c230', fg: '#1a1a22', border: '#1a1a22', px: 512, py: 128, fs: 30 });

  // tool stations
  const stations = {
    shovel: { tool: makeShovel(), busy: false, home: { x: -7.9, y: 0.82, z: -2.5, rz: 0.1 }, stand: { x: -7.0, z: -2.1 } },
    hammer: { tool: makeHammer(), busy: false, home: { x: -4.9, y: 0.5, z: -5.75, rx: P2, ry: 0.5 }, stand: { x: -5.1, z: -5.0 } },
  };
  const putBack = k => { const s = stations[k], h = s.home; room.group.add(s.tool); s.tool.position.set(h.x, h.y, h.z); s.tool.rotation.set(h.rx || 0, h.ry || 0, h.rz || 0); s.busy = false; s.lyingT = 0; };
  for (const k of Object.keys(stations)) putBack(k);

  const robots = specs.map(spec => {
    const m = makeRobot(spec), R = { spec, ...m, x: spec.x, z: spec.z, heading: 0, state: 'idle', t: 0, wait: 1 + rng.next() * 4, ph: rng.next() * 6, calm: 0, say: null, tool: null, kind: null, chat: 8 + rng.next() * 8, force: false };
    m.g.position.set(R.x, 0, R.z); room.group.add(m.g);
    R.bub = speechBubble(m.g); R.speak = R.bub.speak;
    return R;
  });

  const startTask = R => {
    const kinds = R.spec.tool === 'both' ? ['shovel', 'hammer'] : [R.spec.tool];
    const k = kinds.find(n => !stations[n].busy);
    R.t = 0; R.force = false;
    if (!k) { R.wait = 2 + rng.next() * 3; R.speak('the tool is... occupied. phew.', 2); return; }
    stations[k].busy = true; R.kind = k; R.state = 'walk';
    R.speak(pick(['okay okay okay', "I'm doing it. I'm doing it.", 'deep breath...', 'just a little tool', 'what if I just... try?']), 2.2);
  };

  const drop = R => {
    const t = R.tool; if (!t) return;
    room.group.attach(t);
    R.vel = new THREE.Vector3((rng.next() - 0.5) * 2.2, 2.6 + rng.next(), 1.2 + rng.next() * 1.5);
    R.spin = (rng.next() - 0.5) * 12; R.dropped = t; R.tool = null;
    stations[R.kind].lyingT = 0; stations[R.kind].flying = R.dropped;
  };

  const reset = (R, wait) => { R.state = 'idle'; R.t = 0; R.wait = wait ?? 5 + rng.next() * 6; R.kind = null; R.sweat.visible = false; };

  const pose = (R, tt, hug) => {
    const sh = (R.calm > 0 ? 0.35 : 1) * (R.state === 'fail' || R.state === 'panic' ? 3.2 : 1);
    R.body.rotation.z = Math.sin(tt * 19 + R.ph) * 0.018 * sh; R.body.rotation.x += (0 - R.body.rotation.x) * 0.2;
    if (hug) { R.armL.rotation.set(-0.9 + Math.sin(tt * 13 + R.ph) * 0.05 * sh, 0, -0.5); R.armR.rotation.set(-0.9 + Math.sin(tt * 11 + R.ph) * 0.05 * sh, 0, 0.5); }
  };

  const updateRobot = (R, dt, T, px, pz) => {
    R.t += dt; R.calm = Math.max(0, R.calm - dt);
    const nearP = Math.hypot(px - R.x, pz - R.z) < 5;
    const lookY = nearP ? Math.max(-0.9, Math.min(0.9, Math.atan2(px - R.x, pz - R.z) - R.heading)) : Math.sin(T * 0.7 + R.ph) * 0.5;
    R.head.rotation.y += (lookY - R.head.rotation.y) * Math.min(1, 4 * dt);
    const blink = (Math.sin(T * 1.3 + R.ph) > 0.985) ? 0.15 : 1;
    for (const e of R.eyes) e.scale.y = 0.04 * (R.calm > 0 ? 1 : 1 + Math.sin(T * 25 + R.ph) * 0.08) * blink;
    R.bub.tick(dt);

    switch (R.state) {
      case 'idle': {
        pose(R, T, true);
        R.heading += (0 - R.heading) * Math.min(1, 2 * dt);
        R.chat -= dt; if (R.chat <= 0 && !R.bub.showing) { R.chat = 9 + rng.next() * 8; R.speak(pick(D().robotQuips || ['...']), 2); }
        if (R.force || R.t > R.wait) startTask(R);
        break;
      }
      case 'walk': {
        const st = stations[R.kind].stand, dx = st.x - R.x, dz = st.z - R.z, d = Math.hypot(dx, dz);
        const hd = Math.atan2(dx, dz); let da = hd - R.heading; da = Math.atan2(Math.sin(da), Math.cos(da)); R.heading += da * Math.min(1, 6 * dt);
        if (d > 0.12) { R.x += (dx / d) * 0.85 * dt; R.z += (dz / d) * 0.85 * dt; R.body.position.y = 0.2 + Math.abs(Math.sin(T * 9)) * 0.02; }
        else { R.state = 'reach'; R.t = 0; R.body.position.y = 0.2; }
        pose(R, T, false); R.armL.rotation.set(-0.5, 0, -0.5); R.armR.rotation.set(-0.5 + Math.sin(T * 9) * 0.2, 0, 0.3);
        break;
      }
      case 'reach': {
        const k = Math.min(1, R.t / 0.9), t = stations[R.kind].tool;
        const tx = stations[R.kind].home.x - R.x, tz = stations[R.kind].home.z - R.z;
        let da = Math.atan2(tx, tz) - R.heading; da = Math.atan2(Math.sin(da), Math.cos(da)); R.heading += da * Math.min(1, 5 * dt);
        R.armR.rotation.set(-0.5 - k * 1.0, 0, 0.1); R.armL.rotation.set(-0.6, 0, -0.6);
        if (k >= 1) {
          R.armR.attach(t); t.position.set(0, -0.36, 0.04); t.rotation.set(0, 0, 0); R.tool = t;
          R.state = 'try'; R.t = 0; R.swing = 0; R.failAt = 0.3 + rng.next() * 0.5; R.ok = rng.next() < 0.12;
          R.speak(pick(['got it... I got it?', 'it is HEAVY', 'I am holding a tool. Help.']), 2);
        }
        break;
      }
      case 'try': {
        const dur = 1.15, p = (R.t % dur) / dur, s = Math.sin(p * Math.PI);
        pose(R, T, false); R.armL.rotation.set(-0.6, 0, -0.6);
        if (R.kind === 'shovel') { R.armR.rotation.set(-0.5 - 1.1 * s, 0, 0.1); R.body.rotation.x = 0.25 * s; }
        else { R.armR.rotation.set(-2.6 + 2.0 * Math.pow(p, 2.5) * (p < 0.7 ? 1 : 0.3), 0, 0.1); R.body.rotation.x = 0.12 * s; }
        if (R.t > dur * (1 + R.failAt)) { R.state = R.ok ? 'success' : 'fail'; R.t = 0; if (!R.ok) { drop(R); R.sweat.visible = true; R.speak(pick(R.spec.fail || ['oh no']), 3.2); G.audio?.sfx?.('lose'); } else { R.speak(pick(["I DID IT! I think I did it!", 'it worked?? it WORKED!']), 3); G.audio?.sfx?.('win'); } }
        break;
      }
      case 'success': {
        R.armL.rotation.set(-2.8, 0, -0.4); R.armR.rotation.set(-2.8, 0, 0.4);
        R.body.position.y = 0.2 + Math.abs(Math.sin(R.t * 8)) * 0.12;
        if (R.t > 1.6) { R.body.position.y = 0.2; const k = R.kind; if (R.tool) { R.tool = null; } putBack(k); reset(R, 6 + rng.next() * 6); }
        break;
      }
      case 'fail': {
        R.armL.rotation.set(-1.4, 0, -0.5); R.armR.rotation.set(-1.4, 0, 0.5);
        pose(R, T, false); R.head.rotation.z = Math.sin(T * 30) * 0.12;
        if (R.t > 1.8) { R.state = 'panic'; R.t = 0; R.head.rotation.z = 0; }
        break;
      }
      case 'panic': {
        R.armL.rotation.set(-2.7 + Math.sin(T * 20) * 0.15, 0, -0.7); R.armR.rotation.set(-2.7 + Math.sin(T * 22) * 0.15, 0, 0.7);
        const back = 0.35 * dt * (R.t < 1.3 ? 1 : 0);
        R.x -= Math.sin(R.heading) * back; R.z -= Math.cos(R.heading) * back;
        pose(R, T, false);
        if (R.t > 1.8) reset(R);
        break;
      }
      default: break;
    }
    R.x = Math.max(-8.4, Math.min(-3.6, R.x)); R.z = Math.max(-5.9, Math.min(-1.9, R.z));
    R.g.position.x = R.x; R.g.position.z = R.z; R.g.rotation.y = R.heading;
    if (R.i) { R.i.pos.x = rec.origin.x + R.x; R.i.pos.z = rec.origin.z + R.z; }
  };

  // dropped tools tumble across the mat, then get tidied back to their station
  const updateTools = dt => {
    for (const k of Object.keys(stations)) {
      const s = stations[k], t = s.flying;
      if (!t) continue;
      const R = robots.find(r => r.dropped === t);
      if (R && R.vel) {
        R.vel.y -= 9.8 * dt; t.position.addScaledVector(R.vel, dt); t.rotation.x += R.spin * dt * 0.4; t.rotation.z += R.spin * dt * 0.3;
        t.position.x = Math.max(-8.5, Math.min(-3.5, t.position.x)); t.position.z = Math.max(-6.0, Math.min(-1.7, t.position.z));
        if (t.position.y < 0.06) { t.position.y = 0.06; R.vel.y *= -0.35; R.vel.x *= 0.6; R.vel.z *= 0.6; R.spin *= 0.5; if (Math.abs(R.vel.y) < 0.4) { R.vel.set(0, 0, 0); t.rotation.set(P2, t.rotation.y, 0); } }
        if (R.vel.lengthSq() === 0) { s.lyingT = (s.lyingT || 0) + dt; if (s.lyingT > 4) { s.flying = null; R.dropped = null; putBack(k); } }
      } else { s.flying = null; putBack(k); }
    }
  };

  // talking to a robot and handing it a tool
  const handTool = R => { if (R.state !== 'idle') { R.speak(pick(['one thing at a time!', 'I am BUSY panicking']), 2); return; } R.force = true; R.speak("you want me to... okay.", 2); };
  const talk = R => robotTalk(R.spec, { menu: [{ label: '🛠 Hand over a tool', fn: () => handTool(R) }], onReassure: () => { R.calm = 25; } });
  for (const R of robots) {
    R.i = hotspot(S, 'startup_robot_' + R.spec.name, R.x, R.z, 2.6, R.spec.name + ' · Prototype', 'Hand a tool', () => handTool(R), () => talk(R), 'Talk');
    R.i.priority = 0.5;
  }
  return { robots, updateRobot, updateTools };
}

// ---------------------------------------------------------------- the room
export function buildStartup(b, api) {
  const { w, d, h, doorX } = DIM, hw = w / 2, hd = d / 2, hash = hashStr(b.id || b.name || 'bloopy');
  const S = scaffold(b, api, w, d, {
    h, floor: 'concrete', floor1: 0xb9c2d6, floor2: 0x9aa6c0, wall: 0xdfe8f8, wall2: 0xc4d2ee, style: 'plain', wainscotH: 0.5, wainscot: 0x9fb4e0, trim: 0xffffff, door: { x: doorX },
    ceilColor: 0xe8eefc, beamColor: 0xc4d0ea, walls: { back: { wall: 0x2f6bff, wall2: 0x2457d6, style: 'plain', wainscotH: 0 } },
  }, { bg: 0x0f1730, hemiSky: 0xe4eeff, hemiGround: 0x3a4a7a, hemiI: 1.05, dirColor: 0xf2f7ff, dirI: 0.8, fogNear: 26, fogFar: 80 });
  const { room, rec } = S;
  const Dt = D(), people = Dt.people || {}, screens = [];
  rec.origin = api.origin;

  // ---- walls, signs, windows
  room.addNeon('BLOOPY LABS', 'back', 0, 2.5, 4.2, 0.9, '#9fd0ff', { px: 512, py: 128, fg: '#ffffff' });
  room.addSign('Q4 GOALS\n☐ SHIP LENNY\n☐ ROBOTS: NO SHOVELS\n☐ BEAT GLIMMR', 'back', 4.4, 1.6, 2.6, 1.6, { bg: '#f4f7ff', fg: '#27409a', border: '#2f6bff', px: 320, py: 200, fs: 30 });
  room.addSign('FREE SNACKS ↓', 'left', 3.2, 2.4, 1.8, 0.45, { bg: '#2f6bff', fg: '#fff', border: '#ffd36b', px: 256, py: 64 });
  room.addWindow('right', -3.4, { w: 1.4, h: 1.5, y: 1.0, curtains: false }); room.addWindow('right', 2.4, { w: 1.5, h: 0.9, y: 1.7, curtains: false });
  room.addWindow('left', 0.6, { w: 1.4, h: 1.3, y: 1.4, curtains: false });
  room.wallPlace('poster', 'back', -2.2, 1.6); room.wallPlace('poster', 'back', 2.0, 1.6, { scale: 0.9 });
  room.addStringLights(-hw + 0.6, hd - 0.3, hw - 0.6, hd - 0.3, 3.0, { count: 22, sag: 0.35, colors: [0x9fd0ff, 0xffd36b, 0xffa6d0, 0xa6e8b6] });

  // ---- centre: rug, meeting table, plants
  room.place('rug', 1.4, 2.0, 0, { scale: 2.2 });
  room.place('table', 3.0, 1.3, 0); room.place('chair', 2.0, 1.3, P2); room.place('chair', 4.0, 1.3, -P2); room.place('chair', 3.0, 2.3, Math.PI);
  room.place('plant', 3.2, hd - 0.9, 0); room.place('plant', -3.0, -hd + 0.8, 0); room.place('plant', hw - 0.8, -1.2, 0);

  // ---- LENNY: standing desk with a blue text box and a monster that makes faces
  const lx = -1.6, lz = -0.4;
  const lenny = canvasPlane(448, 280, 1.3, 0.81);
  const state = { eye: 'open', mouth: 'smile', look: 0, cursor: true, text: 'right away, boss!' };
  const redrawLenny = () => { drawLenny(lenny.ctx, 448, 280, state); lenny.update(); };
  redrawLenny(); screens.push(lenny);
  const lg = deskGroup(1.6, 0.8, 1.0);
  const lm = monitor(1.3, 0.81, lenny); lm.position.set(0, 1.03, 0.05); lg.add(lm);
  lg.position.set(lx, 0, lz); room.group.add(lg); room.collider(lx, lz, 1.6, 0.8, 0);
  room.group.add(glowBox(lx, 0.03, lz + 0.52, 1.7, 0.03, 0.03, 0x4f9bff));
  room.lights.push({ x: lx, z: lz + 0.6, y: 1.6, color: 0x5aa0ff, intensity: 12, distance: 7 });
  room.addSign('LENNY\nalpha · do not trust', 'back', -5.6, 2.0, 1.8, 0.7, { bg: '#0b2a7a', fg: '#fff', border: '#9fd0ff', px: 288, py: 112, fs: 26 });
  const lennyAt = api.world(lx, lz + 1.5);
  hotspot(S, 'startup_lenny', lx, lz + 1.4, 2.4, 'LENNY (alpha)', 'Connect phone', () => connectPhone(lennyAt), () => openLenny(), 'Try LENNY');

  // ---- sales desk along the right wall
  const sx = hw - 0.9, sz = 2.4;
  const crm = canvasPlane(320, 220, 0.9, 0.62); drawCrm(crm.ctx, 320, 220); crm.update(); screens.push(crm);
  const sd = deskGroup(2.6, 0.8); const sm = monitor(0.9, 0.62, crm); sm.position.set(0, 0.77, 0); sd.add(sm);
  sd.add(box(0.8, 0.79, 0.15, 0.22, 0.03, 0.14, 0x2a2f44), box(-0.7, 0.8, 0.12, 0.14, 0.04, 0.14, 0xf08a2c));
  sd.position.set(sx, 0, sz); sd.rotation.y = -P2; room.group.add(sd); room.collider(sx, sz, 2.6, 0.8, -P2);
  room.addSign('SALES', 'right', sz, 2.5, 1.2, 0.4, { bg: '#2f6bff', fg: '#fff', border: '#ffd36b', px: 192, py: 64 });
  hotspot(S, 'startup_sales', sx - 1.3, sz, 2.2, 'Sales desk', 'Text a business', () => openSalesDesk());

  // ---- Oz's desk (back right): monitors face him
  const dx = 5.2, dz = -4.2;
  const code1 = canvasPlane(256, 160, 0.8, 0.5), code2 = canvasPlane(256, 160, 0.8, 0.5);
  drawCode(code1.ctx, 256, 160, 3); drawCode(code2.ctx, 256, 160, 8); code1.update(); code2.update(); screens.push(code1, code2);
  const dd = deskGroup(2.2, 0.8);
  for (const [mx, c] of [[-0.55, code1], [0.55, code2]]) { const m = monitor(0.8, 0.5, c); m.position.set(mx, 0.77, 0.1); m.rotation.y = Math.PI; dd.add(m); }
  dd.add(box(0, 0.79, -0.18, 0.5, 0.025, 0.16, 0x2a2f44), box(0.95, 0.8, 0.1, 0.18, 0.1, 0.18, 0xe9d6a6));
  dd.position.set(dx, 0, dz); room.group.add(dd); room.collider(dx, dz, 2.2, 0.8, 0);
  room.place('chair', dx, dz - 1.0, 0, { collide: false });
  const dd2 = deskGroup(2.0, 0.8); dd2.position.set(dx + 2.9, 0, dz); room.group.add(dd2); room.collider(dx + 2.9, dz, 2.0, 0.8, 0);
  const idle = canvasPlane(256, 160, 0.8, 0.5); idle.ctx.fillStyle = '#10243a'; idle.ctx.fillRect(0, 0, 256, 160); idle.ctx.fillStyle = '#9fd0ff'; idle.ctx.font = '700 22px "Trebuchet MS",sans-serif'; idle.ctx.textAlign = 'center'; idle.ctx.fillText('zzz', 128, 86); idle.update(); screens.push(idle);
  const m2 = monitor(0.8, 0.5, idle); m2.position.set(0, 0.77, 0.1); m2.rotation.y = Math.PI; dd2.add(m2);
  room.place('chair', dx + 2.9, dz - 1.0, 0.3, { collide: false });
  room.addPendant(dx + 1.4, dz + 0.4, { color: 0xdfe8ff, intensity: 10, distance: 8, shade: 0x2f6bff });

  // ---- kitchenette along the left wall: fridge, counter and a pile of beanbags
  room.place('fridge', -hw + 0.7, 0.4, P2);
  room.place('counter', -hw + 0.6, 2.2, P2); room.place('counter', -hw + 0.6, 4.3, P2);
  room.group.add(cyl(-hw + 0.6, 1.1, 2.2, 0.09, 0.2, 0xf1e3c8, { rough: 0.5 }), cyl(-hw + 0.7, 1.12, 3.3, 0.07, 0.24, 0x4fb59a, { rough: 0.2 }), cyl(-hw + 0.6, 1.12, 4.6, 0.07, 0.24, 0xf08a2c, { rough: 0.2 }));
  for (const [x, z, c] of [[-6.2, 4.9, 0x7a5be0], [-5.0, 5.6, 0xf08a2c], [-6.6, 3.5, 0x4fb59a]]) room.group.add(sphere(x, 0.3, z, 0.55, 0.3, 0.55, c, { rough: 1 }));
  room.lights.push({ x: -6.0, z: 2.0, y: 2.2, color: 0xfff0d0, intensity: 10, distance: 7 });
  const fridge = () => {
    const f = fl(); if (!f.startup_fridge || f.startup_fridge.day !== G.clock.day) f.startup_fridge = { day: G.clock.day, taken: [] };
    const F = Dt.fridge || {}, rows = ctl => (Dt.snacks || []).map(s => ({
      label: s.label + (f.startup_fridge.taken.includes(s.id) ? ' (taken)' : ''), keep: true,
      fn: c => {
        if (f.startup_fridge.taken.includes(s.id)) return c.set(F.taken || 'You already took one.', rows());
        if (G.mods.items?.add?.(s.id)) { f.startup_fridge.taken.push(s.id); c.set(`You grab it. ${s.label.replace(/^\S+\s/, '')}: yours. The fridge hums, satisfied.`, rows()); }
        else c.set(F.full || 'Your bag is full.', rows());
      },
    })).concat([{ label: 'Close' }]);
    say('Company Fridge', F.greet || 'Free snacks.', { portrait: '🧊', tag: 'Free for staff', choices: rows() });
  };
  hotspot(S, 'startup_fridge', -hw + 1.9, 1.0, 2.0, 'Company fridge', 'Grab a snack', fridge);

  // ---- people
  const ceo = people.ceo, dev = people.dev;
  const vars = () => { const s = dealStats(); return { deals: `${s.total} deal${s.total === 1 ? '' : 's'}`, today: s.today, rival: 6 + ((G.clock.day * 7) % 9) }; };
  if (ceo) {
    const text = (rec, t) => () => converse(rec, t);
    person(S, {
      name: ceo.name, title: ceo.title, x: 0.9, z: -5.0, rot: 0.1, look: ceo.look, portrait: ceo.portrait, persona: ceo.persona, lines: ceo.lines, topics: ceo.topics,
      greet: () => { const f = fl(); if (!f.startup_met) { f.startup_met = true; activateSalary(); G.log?.({ icon: '🚀', cat: 'people', text: `Met ${ceo.name}, CEO of Bloopy Labs` }); return ceo.greetFirst; } return pick(ceo.greet); },
      menu: rec => [
        ...(G.mods.taggers?.daphneMenu?.(rec, converse) || []),
        ...(G.mods.dogs?.collieMenu(rec, converse) || []),
        { label: '💼 What do I do here?', fn: text(rec, ceo.work) },
        { label: '📈 How are we doing?', fn: () => {
          const f = fl(), s = dealStats();
          if (s.total >= (Dt.pay?.bonusAfter ?? 3) && !f.startup_bonus) { f.startup_bonus = true; G.addMoney(Dt.pay?.bonus ?? 100); toast(`🎁 Bonus from Daphne: ${money(Dt.pay?.bonus ?? 100)}`); G.log?.({ icon: '🎁', cat: 'work', text: 'Got a bonus from Daphne Rourke at Bloopy Labs', money: Dt.pay?.bonus ?? 100 }); converse(rec, ceo.bonus); }
          else converse(rec, fill(pick(ceo.status), vars()));
        } },
        { label: '💻 About LENNY', fn: text(rec, ceo.lenny) },
        { label: '🏁 About Glimmr', fn: text(rec, ceo.topics['glimmr|rival|competitor|compet|mikki']) },
      ],
    });
  }
  if (dev) {
    const text = (rec, t) => () => converse(rec, t);
    person(S, {
      name: dev.name, title: dev.title, x: dx, z: dz - 1.0, y: 0.34, rot: 0, pose: 'sit', look: dev.look, portrait: dev.portrait, persona: dev.persona, lines: dev.lines, topics: dev.topics, turn: 0.5, r: 2.8,
      greet: () => pick(dev.greet),
      menu: rec => [
        { label: '👾 About Bloopy', fn: text(rec, dev.topics['lenny|bloopy|install|app']) },
        { label: '🤖 About the robots', fn: text(rec, dev.topics.robot) },
        { label: '🏁 About Glimmr', fn: text(rec, dev.topics['glimmr|rival|mikki|compet']) },
      ],
    });
  }
  patrons(S, [{ x: -6.8, z: 2.0, rot: 1.4, name: 'Sunny', title: 'Intern', lines: ['I was told there would be mentorship. There is a fridge.', 'I have been here three days. I have named a robot. Don\'t tell Daphne.', 'The cookie is just a brick with a Wi-Fi password.'] }]);

  // ---- the robots
  const R = buildRobots(S, room, rec);
  let T = 0, blinkT = 2, moodT = 4;
  rec.update = dt => {
    T += dt;
    const P = G.player, o = api.origin, px = P.pos.x - o.x, pz = P.pos.z - o.z;
    for (const r of R.robots) R.updateRobot(r, dt, T, px, pz);
    R.updateTools(dt);
    blinkT -= dt; moodT -= dt;
    let dirty = false;
    if (blinkT <= 0) { if (state.eye === 'blink') { state.eye = state.hold || 'open'; blinkT = 2 + rng.next() * 3; } else { state.hold = state.eye; state.eye = 'blink'; blinkT = 0.14; } dirty = true; }
    if (moodT <= 0) {
      moodT = 3 + rng.next() * 3;
      const near = Math.hypot(px - lx, pz - lz) < 5, r = rng.next();
      state.hold = r < 0.5 ? 'open' : 'happy'; if (state.eye !== 'blink') state.eye = state.hold;
      state.mouth = r < 0.25 ? 'o' : r < 0.6 ? 'grin' : 'smile';
      state.look = Math.max(-1, Math.min(1, near ? (px - lx) / 3 : (rng.next() - 0.5) * 2));
      state.text = near && rng.next() < 0.7 ? pick(['right away, boss!', 'on it, boss!', 'ooh, hi boss!']) : '';
      state.cursor = !state.cursor; dirty = true;
    }
    if (dirty) redrawLenny();
  };
  rec.dispose = () => { for (const s of screens) { s.tex.dispose(); s.mat.dispose(); } };

  rec.name = b.name || 'Bloopy Labs';
  rec.startup = { lenny: { x: lx, z: lz }, hash };
  return rec;
}
