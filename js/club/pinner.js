import * as THREE from 'three';
import { G, RNG } from '../core.js';
import { say, toast } from '../ui.js';
import { scaffold, person, hotspot, box, plaque, crate } from '../interiors/kit.js';
import { DetroitEngine, makeTrackSpec, DETROIT_STYLES } from '../music/detroit.js';
import { NewarkEngine, makeBeat, NEWARK_BARS } from '../music/newark.js';

const inPinner = () => G.mode === 'inside' && G.interior?.b?.key === 'pinner_club';

export function tryPinnerDance() {
  if (!inPinner()) return false;
  const p = G.player, g = G.interior.group;
  if (Math.abs(p.pos.x - g.position.x) > 6 || Math.abs(p.pos.z - g.position.z) > 5) return false;
  p.dancing = !p.dancing;
  return true;
}

export function buildPinnerClub(b, api) {
  const S = scaffold(b, api, 18, 24, {
    h: 4.6, style: 'brick', wall: 0x5a5549, wall2: 0x262a24, trim: 0x454940,
    floor: 'concrete', floor1: 0x494d46, floor2: 0x343b34, door: { x: 0 },
  }, { bg: 0x050807, hemiSky: 0x77877a, hemiGround: 0x252b22, hemiI: 0.7, dirColor: 0x99a28c, dirI: 0.45 });
  const { room, rec, rnd } = S, g = room.group;
  g.name = 'pinner_club';
  const sign = plaque('111 PINNER', 6, 1, { bg: '#181c19', fg: '#a7ba82', border: '#454b40' });
  sign.position.set(0, 3.5, -11.9); g.add(sign);
  room.place('dj_booth', 0, -8.3, 0, { collide: true });
  const speakerMat = new THREE.MeshStandardMaterial({ color: 0x393d36 });
  for (const x of [-6.5, 6.5]) {
    g.add(box(x, 1.7, -9.8, 1.6, 3.4, 1.4, 0x151917));
    rec.colliders.push({ x, z: -9.8, w: 1.6, d: 1.4, rot: 0 });
    for (const y of [0.9, 2.2]) {
      const cone = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12), speakerMat);
      cone.position.set(x, y, -9.08); cone.geometry.userData.own = true; g.add(cone);
    }
  }
  for (const x of [-8, 8]) {
    g.add(box(x, 3.8, 0, 0.12, 0.12, 22, 0x535b53));
    room.place('poster', x, 6, x < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  room.place('counter', 7.3, 6, -Math.PI / 2, { collide: true });
  room.place('barstool', 5.7, 6);
  room.place('sofa', -7.5, 6, Math.PI / 2, { collide: true });
  const records = crate(0x75694f); records.position.set(-7.5, 0, 9); g.add(records);
  rec.colliders.push({ x: -7.5, z: 9, w: 0.6, d: 0.45, rot: 0 });
  rec.lights = [
    { x: 0, z: -8, y: 3.6, color: 0x78945c, intensity: 22, distance: 12 },
    { x: -4, z: 0, y: 3.5, color: 0x78945c, intensity: 24, distance: 12 },
    { x: 4, z: 1, y: 3.5, color: 0x8d744a, intensity: 20, distance: 12 },
    { x: 6, z: 7, y: 3.5, color: 0x8d744a, intensity: 12, distance: 10 },
  ];
  const dj = person(S, {
    name: 'DJ Solder', title: '111 Pinner resident', x: 0, z: -9.6, fixed: true,
    look: { outfit: 'dj', top: 0x252b27, hair: 0x211b16, accessories: ['headphones', 'glasses'] },
    greet: 'No velvet ropes here. Detroit Fire warehouse electronics, Newark Path sampler cuts, and a laser we soldered ourselves.',
    lines: ['That little green box is older than the mixer. Still lands on the kick.', 'Tech house, electro, deep house; then a dusty break to let the room breathe.'],
  });
  const dancers = [];
  const names = ['Patch', 'Mina', 'Loop', 'Jules', 'Bit', 'Tess', 'Crate'];
  for (let i = 0; i < names.length; i++) {
    const p = person(S, {
      name: names[i], title: 'Music geek', x: -3.5 + (i % 4) * 2.2, z: -2.5 + Math.floor(i / 4) * 3,
      rot: Math.PI, pose: 'dance', fixed: true, interact: true,
      look: { female: i % 2 === 1, outfit: rnd.pick(['hoodie', 'hipster', 'punk']), top: rnd.pick([0x424b43, 0x596050, 0x31393f]), hat: i % 3 === 0 ? 'beanie' : null, accessories: ['glasses'], seed: 111 + i },
      greet: ['Listen to that offbeat hat. That is the whole track right there.', 'I came for the sampler cuts; stayed for the acid bass.', 'Seven people and a homebuilt laser. Perfect room.'][i % 3],
      lines: ['Dead Wax up the lane has the good bins.', 'Detroit Fire and Newark Path on Scaffold are my commute. This is my night.'],
    });
    dancers.push(p);
  }
  const lasers = [];
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const mat = new THREE.LineBasicMaterial({ color: i === 2 ? 0xc18d4b : 0x91d959, transparent: true, opacity: 0.4, toneMapped: false });
    const line = new THREE.Line(geo, mat); line.name = 'pinner_laser_' + i; g.add(line); lasers.push(line);
  }
  g.add(box(0, 3.2, -8.8, 0.65, 0.28, 0.4, 0x202820));
  let engine = null, track = null, kind = 'detroit', serial = 0, queued = false, retry = 0, warned = false;
  const stop = () => { if (engine) engine.stop(0.3); engine = null; };
  const nextTrack = (type) => {
    const id = `pinner:${serial++}`, r = new RNG(id);
    if (type === 'newark') return { id, key: r.pick([0, 3, 5, 7]), bpm: r.int(88, 98), timbre: 0.36, beat: makeBeat(id), len: NEWARK_BARS };
    const spec = makeTrackSpec(id, { style: r.pick(['techhouse', 'electro', 'deephouse']), bars: 80 });
    const range = DETROIT_STYLES[spec.style].bpm;
    return { id, key: r.pick([9, 2, 7, 0]), bpm: r.int(...range), timbre: 0.4, spec, len: spec.bars };
  };
  const play = (type) => {
    const a = G.audio;
    if (!a?.ready) { a?.init(); a?.resume(); }
    if (!a?.ready) {
      if (!warned) { toast('111 Pinner: tap to enable sound.'); warned = true; }
      return false;
    }
    a.resume(); stop(); kind = type; track = nextTrack(type); queued = false;
    engine = type === 'newark' ? new NewarkEngine(a) : new DetroitEngine(a);
    engine.setTrack(track, true); engine.setOutsideMix(22000, 0.5); engine.start();
    G.musicHold = true; a.setDrone(0, 0.5);
    return true;
  };
  hotspot(S, 'pinner_crates', 0, -7.5, 3, 'DJ Solder / crates', 'Ask for a crate', () => say('DJ Solder', 'Which side of the crate?', { choices: [
    { label: 'Warehouse electronics (Detroit Fire)', fn: () => play('detroit') },
    { label: 'Dusty sampler cuts (Newark Path)', fn: () => play('newark') },
    { label: 'Keep it rolling' },
  ] }));
  hotspot(S, 'pinner_dance', 0, 1, 6, '111 Pinner dance floor', 'Dance / stop dancing', tryPinnerDance);
  rec.music = { get engine() { return engine; }, get kind() { return kind; }, get track() { return track; } };
  rec.update = dt => {
    if (G.clock.hour >= 4 && G.clock.hour < 20) {
      toast('111 Pinner is closing. Back at 8 PM.');
      G.mods.interiors.exit(); return;
    }
    retry -= dt;
    if (!engine && retry <= 0) { retry = 1; play(kind); }
    let bass = 0, energy = 0;
    if (engine) {
      const level = engine.level(); bass = level.bass; energy = level.all;
      const rb = engine.bar - engine.startBar;
      if (!queued && rb >= track.len - 1) {
        if (kind === 'detroit' && serial % 4 !== 3) {
          track = nextTrack(kind); engine.setTrack(track); queued = true;
        } else if (kind === 'newark') { play('detroit'); }
        else { play('newark'); }
      }
      if (queued && rb === 0) queued = false;
    }
    const t = G.audio?.ctx?.currentTime || 0, step = Math.floor(t * 6);
    // The cheap scanner and the DJ's nod share the actual low-frequency audio envelope.
    for (let i = 0; i < lasers.length; i++) {
      const a = lasers[i].geometry.attributes.position;
      a.setXYZ(0, 0, 3.2, -8.8);
      a.setXYZ(1, Math.sin(step * 0.31 + i * 1.9) * 7.5, 0.4 + bass * 2.2, 4 + i * 2);
      a.needsUpdate = true; lasers[i].geometry.computeBoundingSphere();
      lasers[i].material.opacity = Math.min(0.65, energy * 0.8 + bass * 0.5);
    }
    dj.obj.rotation.x = bass * 0.06; dj.obj.position.y = bass * 0.035;
    for (let i = 0; i < dancers.length; i++) {
      const p = dancers[i];
      p.obj.position.y = Math.max(0, Math.sin(t * 6 + i)) * bass * 0.1;
      p.obj.rotation.y = Math.PI + Math.sin(t * 1.4 + i) * 0.18;
    }
    if (G.player.dancing) G.player.danceRate = (track?.bpm || 124) / 124;
  };
  rec.dispose = () => {
    stop(); G.musicHold = false; G.player.dancing = false;
    const ch = G.state.flags.scaffold?.channel;
    if (!ch || ch === 'sfo') G.audio?.setDrone(1, 1);
    speakerMat.dispose(); sign.material.dispose();
    for (const l of lasers) { l.geometry.dispose(); l.material.dispose(); }
  };
  return rec;
}
