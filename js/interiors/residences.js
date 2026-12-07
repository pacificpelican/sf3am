// Two private homes that only open their doors for parties (js/parties.js decorates them with guests, bar, music and art):
// a long Hayes Valley railroad flat and a Haight Street Victorian parlor with a fireplace and a piano.
import { scaffold, box, glowBox } from './kit.js';

const P2 = Math.PI / 2;

export function buildRailroadFlat(b, api) {
  const S = scaffold(b, api, 8, 17, {
    floor: 'wood', floor1: 0xa8703a, wall: 0xe4d2b4, wall2: 0xc9b08c, style: 'stripes', wainscot: 0x6a3a2a, trim: 0xf6efdd, door: { x: 0 }, h: 3.4,
  }, { bg: 0x160c22, hemiSky: 0xffe0c0, hemiGround: 0x4a2a4a, hemiI: 0.85, dirColor: 0xffc890, dirI: 0.7 });
  const { room, rec } = S;
  room.addWindow('back', -1.8, { w: 1.1, h: 1.9, y: 0.7 }); room.addWindow('back', 1.8, { w: 1.1, h: 1.9, y: 0.7 });
  room.addWindow('right', -4.5, { w: 1.0, curtain: 0x2f6d8f });
  // back room: couch, records, the good lamp
  room.place('rug', 0, -5.8, 0, { scale: 1.5 });
  room.place('sofa', 0, -7.6, 0); room.place('lamp', -3.3, -7.7, 0); room.place('plant', 3.3, -7.7, 0);
  room.place('bookshelf', -3.6, -4.8, P2); room.place('shelf', 3.65, -3.2, -P2);
  // galley kitchen along the right wall, middle of the flat
  room.place('fridge', 3.45, 0.6, -P2); room.place('counter', 3.45, 2.2, -P2);
  // front room by the door
  room.place('chair', -3.2, 4.6, P2); room.place('plant', 3.3, 7.4, 0); room.place('lamp', -3.4, 7.3, 0);
  room.wallPlace('poster', 'left', 1.5, 1.4); room.wallPlace('poster', 'left', -1.8, 1.4); room.wallPlace('poster', 'right', 5.0, 1.4);
  for (const z of [-5.5, -0.5, 4.5]) room.addPendant(0, z, { color: 0xffd08a, intensity: 12, shade: 0xb8603a, r: 0.28, y: 2.9 });
  rec.name = b.name || 'Railroad Flat';
  return rec;
}

export function buildVictorianParlor(b, api) {
  const S = scaffold(b, api, 14, 11, {
    floor: 'wood', floor1: 0x7a4a2a, wall: 0x6a2f4a, wall2: 0x4a1f36, style: 'damask', wainscot: 0x2e1a24, trim: 0xf0e2c8, door: { x: 0 }, h: 3.9,
  }, { bg: 0x140a1c, hemiSky: 0xffd8b8, hemiGround: 0x4a2a3a, hemiI: 0.8, dirColor: 0xffc080, dirI: 0.65 });
  const { room, rec } = S, g = room.group;
  // bay window wall
  for (const x of [-2.2, 0, 2.2]) room.addWindow('back', x, { w: 1.2, h: 2.2, y: 0.6, curtain: 0x8a2a3a });
  // fireplace on the left wall
  g.add(box(-6.75, 0.65, 0, 0.5, 1.3, 2.2, 0xe8dcc8, { rough: 0.6 }));
  g.add(box(-6.55, 0.45, 0, 0.2, 0.75, 1.2, 0x1a1014, { rough: 1 }));
  g.add(glowBox(-6.45, 0.25, 0, 0.12, 0.3, 0.9, 0xff8a3a));
  g.add(box(-6.65, 1.36, 0, 0.7, 0.1, 2.5, 0x5a3a2a));
  room.collider(-6.75, 0, 0.7, 2.3); room.lights.push({ x: -5.8, z: 0, y: 0.6, color: 0xff9a4a, intensity: 10, distance: 6 });
  room.place('piano', 5.6, -3.4, -P2);
  room.place('rug', -2.4, 0.4, 0, { scale: 2.0 });
  room.place('sofa', -4.2, -0.2, P2); room.place('sofa', -2.4, -3.6, 0);
  room.place('bookshelf', 6.6, 1.2, -P2); room.place('plant', 6.2, 4.4, 0); room.place('plant', -6.2, -4.4, 0); room.place('lamp', -6.2, 4.4, 0);
  room.wallPlace('poster', 'right', 3.6, 1.5, { scale: 1.4 });
  room.addPendant(-2.4, 0.4, { color: 0xffe0a8, intensity: 16, shade: 0xd8a030, r: 0.4, y: 3.1 });
  room.addPendant(3.0, 0.4, { color: 0xffe0a8, intensity: 14, shade: 0xd8a030, r: 0.34, y: 3.1 });
  rec.name = b.name || 'Victorian';
  return rec;
}
