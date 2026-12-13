// Player kite flight and the Crissy Field kite festival.
import * as THREE from 'three';
import { G, bus, RNG, hashStr, damp } from './core.js';
import { toast } from './ui.js';
import { makeSignTexture } from './world/textures.js';

const CENTER = { x: -1030, z: -1140 };
const KINDS = ['diamond', 'dragon', 'octopus'];
const COLORS = [0xe33e52, 0x7d45c2, 0x35a9dc, 0xe7a42c, 0x51b77a];
const nowHour = () => G.clock.day * 24 + G.clock.hour;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const kiteKind = it => it?.kite || (it?.id === 'dragon_kite' ? 'dragon' : it?.id === 'octopus_kite' ? 'octopus' : 'diamond');

let active = null, festivalActors = [], festivalDress = [], tick = 0, festivalTick = 0;
const vHand = new THREE.Vector3(), vKite = new THREE.Vector3(), vDir = new THREE.Vector3();

function makeKite(kind, color = 0xe33e52, scale = 1) {
  const root = new THREE.Group();
  const mat = (c, side = THREE.DoubleSide) => new THREE.MeshBasicMaterial({ color: c, side, toneMapped: false });
  if (kind === 'dragon') {
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.7 * scale, 2.2 * scale, 5), mat(color));
    body.rotation.z = Math.PI / 2; root.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42 * scale, 10, 7), mat(0xe9a33b));
    head.position.x = 1.05 * scale; root.add(head);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055 * scale, 6, 5), mat(0x17121c));
    eye.position.set(1.24 * scale, 0.12 * scale, 0.26 * scale); root.add(eye);
    for (let i = 0; i < 9; i++) {
      const seg = new THREE.Mesh(new THREE.SphereGeometry((0.27 - i * 0.018) * scale, 7, 5), mat(i % 2 ? color : 0xe9a33b));
      seg.position.x = (-0.9 - i * 0.42) * scale; root.add(seg);
    }
  } else if (kind === 'octopus') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.82 * scale, 12, 8), mat(color));
    dome.scale.y = 0.75; root.add(dome);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, t = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * scale, 0.09 * scale, 1.6 * scale, 5), mat(COLORS[i % COLORS.length]));
      t.position.set(Math.cos(a) * 0.6 * scale, -0.85 * scale, Math.sin(a) * 0.6 * scale);
      t.rotation.z = -Math.cos(a) * 0.45; t.rotation.x = Math.sin(a) * 0.45; root.add(t);
    }
    for (const x of [-0.25, 0.25]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.1 * scale, 7, 5), mat(0xffffff));
      e.position.set(x * scale, 0.08 * scale, 0.63 * scale); root.add(e);
    }
  } else {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.0, 0, 0.8, 0, 0, 0, -1.0, 0, -0.8, 0, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]); geo.computeVertexNormals();
    root.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false })));
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2 * scale, 5), mat(0xf6e8cd));
    root.add(spine);
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.6 * scale, 5), mat(0xf6e8cd));
    cross.rotation.z = Math.PI / 2; root.add(cross);
    for (let i = 0; i < 5; i++) {
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.12 * scale, 6, 4), mat(COLORS[i]));
      bow.position.set(Math.sin(i * 1.1) * 0.22 * scale, (-1.25 - i * 0.48) * scale, 0); root.add(bow);
    }
  }
  root.userData.kiteOwned = true;
  return root;
}

function makeLine(color = 0xfff1d6, pointCount = 2) {
  const geo = new THREE.BufferGeometry();
  geo.setFromPoints(Array.from({ length: pointCount }, () => new THREE.Vector3()));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 }));
  line.userData.kiteOwned = true;
  G.worldGroup.add(line);
  return line;
}

function releasePlayerKite() {
  if (!active) return;
  G.worldGroup?.remove(active.model);
  G.worldGroup?.remove(active.line);
  active.model?.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  active.line?.geometry.dispose(); active.line?.material.dispose();
  active = null;
}

export function flying() { return !!active; }
export function flightPosition() { return active ? active.model.position.clone() : null; }
export function status() {
  const st = festivalState();
  return {
    flying: !!active,
    festival: !!st?.accepted,
    started: !!st?.started,
    flew: !!st?.flew,
    guests: festivalActors.length,
  };
}

export function toggle(it) {
  if (active) {
    releasePlayerKite();
    toast('You reel the kite in.');
    return true;
  }
  if (!it || it.fn !== 'kite') return false;
  if (G.mode !== 'outside' || G.player.vehicle) { toast('You need open ground and two free feet to fly a kite.'); return false; }
  const kind = kiteKind(it);
  const model = makeKite(kind, it.palette?.[0] ? parseInt(it.palette[0].replace('#', ''), 16) || 0xe33e52 : 0xe33e52, kind === 'dragon' ? 0.7 : 0.9);
  model.position.copy(G.player.pos).add(new THREE.Vector3(0, 18, 30));
  G.worldGroup.add(model);
  active = { kind, model, line: makeLine(0xfff1d6, 13), x: model.position.x, y: model.position.y, z: model.position.z, t: 0 };
  toast(`🪁 ${it.name || 'Your kite'} catches the wind. Press . to reel it in.`);
  return true;
}

function festivalState() { return G.state.flags.kiteFest || null; }
function field() { return G.world.landmarks?.crissy_field || CENTER; }

function startFestival(st) {
  if (st.started) return;
  st.started = true;
  bus.emit('news', { title: 'Kites over Crissy Field', body: 'The Kite Festival is underway beneath the Golden Gate Bridge. The north shore is bright with dragons, octopuses and a dozen dancing tails.' });
  toast('🪁 The Crissy Field Kite Festival is underway!');
  G.log?.({ icon: '🪁', cat: 'people', text: 'The Crissy Field Kite Festival has started.' });
}

function clearFestival() {
  for (const n of festivalActors) G.mods.npcs?.remove?.(n);
  festivalActors = [];
  for (const o of festivalDress) {
    if (o.parent) o.parent.remove(o);
    if (o.userData?.kiteOwned) o.traverse(m => {
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (m.material.map) m.material.map.dispose();
        m.material.dispose();
      }
    });
  }
  festivalDress = [];
}

function makeFestivalDress(c) {
  const banner = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x8a6544, roughness: 0.8 });
  const postGeo = new THREE.CylinderGeometry(0.11, 0.11, 3.2, 7);
  for (const dx of [-5, 5]) {
    const p = new THREE.Mesh(postGeo, postMat); p.position.set(c.x + dx, G.world.groundAt(c.x + dx, c.z + 24) + 1.6, c.z + 24); banner.add(p);
  }
  const tex = makeSignTexture('CRISSY FIELD KITE FESTIVAL', { width: 768, height: 128, bg: '#153c4a', fg: '#fff0c0' });
  banner.userData.kiteOwned = true;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.7), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
  board.position.set(c.x, G.world.groundAt(c.x, c.z + 24) + 2.75, c.z + 24); banner.add(board);
  G.worldGroup.add(banner); festivalDress.push(banner);
  for (let i = 0; i < 3; i++) {
    const tent = G.models?.makeTent?.(COLORS[i]);
    if (!tent) continue;
    const x = c.x + (i - 1) * 14, z = c.z - 12;
    tent.position.set(x, G.world.groundAt(x, z), z); G.worldGroup.add(tent); festivalDress.push(tent);
  }
}

function spawnFestival(c) {
  if (festivalActors.length) return;
  const r = new RNG(hashStr(`crissy_kite_festival_${G.clock.day}_${Math.floor(nowHour())}`));
  makeFestivalDress(c);
  for (let i = 0; i < 14; i++) {
    const a = r.range(0, Math.PI * 2), rr = r.range(12, 46), x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
    const kind = KINDS[i % KINDS.length], n = G.mods.npcs?.spawnAt?.(x, z, {
      id: `crissy_kite_guest_${G.clock.day}_${i}`, fixed: true, keep: true, heading: r.range(0, Math.PI * 2), look: { outfit: 'casual', top: COLORS[i % COLORS.length], hat: null },
      title: 'Kite Festival Guest', name: ['Ari', 'Lena', 'Sol', 'Jules', 'Maya', 'Theo', 'Nico', 'Robin', 'Em', 'Kai', 'Bea', 'Sam', 'Rory', 'Inez'][i],
      lines: ['Look at that wind!', 'The bridge makes the best backdrop.', 'I have been flying this kite since breakfast.'],
    });
    if (!n) continue;
    n.pose = 'kite'; n.kind = 'post'; n.fixed = true; n.keep = true;
    const kite = makeKite(kind, COLORS[i % COLORS.length], kind === 'dragon' ? 0.58 : 0.65);
    const y = G.world.groundAt(x, z);
    kite.position.set(x + r.range(-9, 9), y + r.range(12, 24), z + r.range(-8, 8));
    G.worldGroup.add(kite);
    const line = makeLine(0xfff4dd); line.geometry.setFromPoints([new THREE.Vector3(x, y + 1.2, z), kite.position.clone()]);
    festivalDress.push(kite, line); festivalActors.push(n);
  }
}

function festivalUpdate() {
  const st = festivalState();
  if (!st?.accepted) { if (festivalActors.length || festivalDress.length) clearFestival(); return; }
  const now = nowHour(), c = field(), d = dist(G.player.pos, c);
  if (!st.start) st.start = (st.tipAt || now) + 1;
  if (!st.end) st.end = st.start + 18;
  if (now >= st.start && now <= st.end) {
    if (!st.started) startFestival(st);
    if (d < 420) {
      if (!festivalActors.length) spawnFestival(c);
      for (const n of festivalActors) {
        if (n?.obj && n.state !== 'talk') {
          n.pose = 'kite';
          if (n.obj.userData.setPose && n.obj.userData.pose !== 'kite') n.obj.userData.setPose('kite');
        }
      }
    } else if (festivalActors.length || festivalDress.length) clearFestival();
    if (active && d < 160) {
      if (!st.flew) {
        st.flew = true;
        G.log?.({ icon: '🪁', cat: 'people', text: 'Flew a kite at the Crissy Field Kite Festival.' });
        toast('🪁 You fly your kite at the festival! Goal complete!');
        bus.emit('kite:festival-flew');
      }
      if (now > st.end - 0.25) st.end = now + 0.5;
    }
  } else if (festivalActors.length || festivalDress.length) clearFestival();
}

export function acceptFestival() {
  const now = nowHour();
  const st = G.state.flags.kiteFest ||= {};
  st.accepted = true;
  st.tipAt = now;
  st.start = now + 1;
  st.end = st.start + 18;
  st.started = false;
  st.flew = false;
  toast('🪁 Festival invite accepted. Pick up a kite, then head north to Crissy Field!');
  G.log?.({ icon: '🪁', cat: 'people', text: 'Accepted an invitation to the Crissy Field Kite Festival. Buy a kite at Sky Haight Kites and head north.' });
  return 'The festival starts in about an hour and runs late. We have dragon and octopus kites here; grab one and ride north to Crissy Field!';
}

export function clerkMenu(b) {
  if (b?.key !== 'haight_kites') return [];
  return [{
    label: '🪁 Any cool events around here?',
    keep: true,
    fn: ctl => ctl.set('There is a Kite Festival at Crissy Field, right beneath the Golden Gate Bridge. Want an invite?', [
      { label: '🪁 I’m in!', keep: true, fn: c => c.set(acceptFestival(), [{ label: 'Thanks! I’ll grab a kite.' }]) },
      { label: 'Maybe later' },
    ]),
  }];
}

export function decorShop(S, b, dims) {
  if (b?.key !== 'haight_kites') return;
  const { room, rec } = S, { hw = 6, hd = 4.5 } = dims || {};
  const cols = [0xd8322a, 0x8a3fd0, 0x35a9dc, 0xffb13b];
  const displays = [];
  for (let i = 0; i < 4; i++) {
    const kite = makeKite(i % 2 ? 'octopus' : i === 0 ? 'dragon' : 'diamond', cols[i], 0.45);
    kite.position.set(-hw + 1.2 + i * 0.95, 2.25 + (i % 2) * 0.35, -hd + 0.45);
    kite.rotation.z = (i - 1.5) * 0.12; room.group.add(kite);
    displays.push(kite);
  }
  room.addStringLights?.(-hw + 0.5, -hd + 0.6, hw - 0.5, -hd + 0.6, 2.65, { count: 10, sag: 0.25 });
  rec.dispose = () => displays.forEach(root => root.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  }));
}

export function update(dt) {
  if (!G.started || !G.world || !G.player?.pos) return;
  tick += dt;
  festivalTick += dt;
  if (active) {
    const it = G.mods.items?.heldItem?.();
    if (G.mode !== 'outside' || G.player.vehicle || it?.fn !== 'kite') releasePlayerKite();
    else {
      active.t += dt;
      const hand = G.player.obj?.userData?.handR;
      if (hand) hand.getWorldPosition(vHand);
      else vHand.copy(G.player.pos).add(new THREE.Vector3(0, 1.1, 0));
      const wind = 0.78 + Math.sin(tick * 0.11) * 0.14;
      const reach = 33 * wind;
      const target = vKite.set(vHand.x + reach, vHand.y + 22 + Math.sin(active.t * 1.3) * 2.2, vHand.z + 14 + Math.cos(active.t * 0.65) * 3);
      active.x = damp(active.x, target.x, 2.4, dt);
      active.y = damp(active.y, target.y, 2.4, dt);
      active.z = damp(active.z, target.z, 2.4, dt);
      active.model.position.set(active.x, active.y, active.z);
      active.model.rotation.y = Math.sin(active.t * 0.4) * 0.15;
      vDir.set(active.x - vHand.x, active.y - vHand.y, active.z - vHand.z);
      const points = [];
      for (let i = 0; i <= 12; i++) {
        const q = i / 12;
        points.push(new THREE.Vector3(
          vHand.x + vDir.x * q,
          vHand.y + vDir.y * q - Math.sin(Math.PI * q) * 1.8,
          vHand.z + vDir.z * q,
        ));
      }
      active.line.geometry.setFromPoints(points);
      active.line.geometry.computeBoundingSphere();
    }
  }
  if (festivalTick >= 0.4) { festivalTick = 0; festivalUpdate(); }
}

export function init() {
  bus.on('state:loaded', () => { releasePlayerKite(); clearFestival(); });
  bus.on('game:start', () => { releasePlayerKite(); clearFestival(); });
}
