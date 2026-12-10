import * as THREE from 'three';
import { G } from '../core.js';
import { say } from '../ui.js';
import { collection, inspect, openCounter, HANG_DAYS } from '../gallery.js';
import { scaffold, person, hotspot, box, cyl } from './kit.js';

export function buildGallery(b, api) {
  const S = scaffold(b, api, 14, 12, {
    h: 3.8, floor: 'concrete', floor1: 0x282b2d,
    wall: 0x14191c, wall2: 0x1b2023, style: 'plain', wainscotH: 0,
    trim: 0x303738, ceilColor: 0x161b1d, door: { x: 0 },
  }, { bg: 0x0b1012, hemiSky: 0xd4dedb, hemiGround: 0x212a2d, hemiI: 0.65, dirColor: 0xe9e1d0, dirI: 0.55 });
  const { room, rec } = S;
  room.addWindow('back', -3.4, { w: 1.1, h: 1.3, y: 1.8, curtains: false });
  room.addWindow('back', 3.4, { w: 1.1, h: 1.3, y: 1.8, curtains: false });
  room.addSign('SEATTLE GALLERY\nTHE CITY IS A WORK IN PROGRESS', 'back', 0, 2.6, 3.5, 0.7,
    { bg: '#14191c', fg: '#e4dfce', border: '#303738', px: 512, py: 128, fs: 25 });

  room.place('counter', -1.05, -4.1, 0);
  room.place('counter', 1.05, -4.1, 0);
  room.group.add(box(-1.3, 1.16, -4.1, 0.7, 0.4, 0.45, 0x9badaa, { metal: 0.65, rough: 0.3 }),
    box(-1.3, 1.4, -4.1, 0.6, 0.08, 0.42, 0x202626),
    cyl(-0.65, 1.08, -3.95, 0.08, 0.18, 0xe5dfcd),
    box(1.25, 1.02, -4.1, 0.65, 0.06, 0.85, 0xe5dfcd));
  room.addSign('COFFEE  $4\nPRINTS  $18-24', 'back', 0, 1.65, 2.1, 0.65,
    { bg: '#14191c', fg: '#d9cfb4', border: '#303738', px: 320, py: 112, fs: 28 });
  room.place('table', 3.8, 3.1, 0, { scale: 0.8 });
  room.place('chair', 4.7, 3.1, -Math.PI / 2);
  room.place('chair', 2.9, 3.1, Math.PI / 2);
  room.place('plant', -5.9, 4.9, 0);
  for (const x of [-4.3, 4.3]) room.addPendant(x, 0, { y: 3.3, color: 0xffefd7, intensity: 22, distance: 9, shade: 0x202629 });
  room.addPendant(0, -3.3, { y: 3.2, color: 0xffd9a1, intensity: 18, distance: 7, shade: 0x202629 });

  const loader = new THREE.TextureLoader(), frames = [], textures = new Set();
  let disposed = false, shown = null;
  const spots = [
    { x: -6.86, z: -2.7, rot: Math.PI / 2 }, { x: -6.86, z: 0.7, rot: Math.PI / 2 }, { x: -6.86, z: 4.0, rot: Math.PI / 2 },
    { x: 6.86, z: -2.7, rot: -Math.PI / 2 }, { x: 6.86, z: 0.7, rot: -Math.PI / 2 }, { x: 6.86, z: 4.0, rot: -Math.PI / 2 },
  ];
  spots.forEach((s, i) => {
    const frame = new THREE.Group();
    frame.name = 'gallery_frame_' + i;
    frame.position.set(s.x, 1.95, s.z); frame.rotation.y = s.rot;
    frame.add(box(0, 0, 0, 2.35, 1.85, 0.08, 0x070b0d), box(0, 0, 0.05, 2.19, 1.69, 0.03, 0xd6d2c7));
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const picture = new THREE.Mesh(geometry, material);
    picture.name = 'gallery_image_' + i;
    picture.position.z = 0.075; picture.visible = false;
    frame.add(picture); room.group.add(frame);
    frames.push({ picture, geometry, material, work: null });
    hotspot(S, 'gallery_work_' + i, s.x + Math.sin(s.rot) * 1.2, s.z + Math.cos(s.rot) * 1.2, 1.8,
      'Gallery work', 'Look at artwork', () => inspect(collection().works[i]));
  });
  function hang() {
    const works = collection().works;
    if (shown === works) return;
    shown = works;
    frames.forEach((frame, i) => {
      const work = works[i];
      if (frame.work === work) return;
      frame.work = work;
      loader.load(work.image, texture => {
        if (disposed || frame.work !== work) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        const aspect = texture.image.width / texture.image.height;
        const w = Math.min(2.03, 1.53 * aspect), h = w / aspect;
        frame.picture.scale.set(w, h, 1);
        const old = frame.material.map;
        if (old) { old.dispose(); textures.delete(old); }
        textures.add(texture); frame.material.map = texture; frame.material.needsUpdate = true;
        frame.picture.visible = true;
      }, undefined, error => {
        console.error('[gallery] Artwork failed to load', work.id, error);
        if (!disposed && frame.work === work) frame.picture.visible = false;
      });
    });
  }
  hang();

  // Dan takes Sundays off; the self-service register stays available.
  const onDuty = () => G.clock.day % 7 !== 0 && G.clock.hour >= 9 && G.clock.hour < 21;
  const dan = person(S, {
    name: 'Dan', title: 'Gallery owner', x: 0.7, z: -5.15, rot: 0,
    look: { female: false, outfit: 'hoodie', top: 0x34754b, bottom: 0x283238, hat: 'cap', accent: 0xf3f2e9, build: 1.45, height: 1.13, seed: 4652 },
    portrait: 'D', act: openCounter, actLabel: 'Coffee & prints',
    greet: "Welcome to Seattle Gallery. This is the concept factory from which the city is slowly assembled. Everyone just comes here to buy gifts from their visit, though. Coffee?",
    persona: "A big, enthusiastic gallery owner from Seattle in a green hoodie and white ball cap. He calls his gallery the concept factory from which San Francisco is slowly assembled, but jokes everyone only buys tourist gifts. He loves Seattle, coffee, AI and art history, insists Chuck Close is the GOAT, and often ends an observation with 'and that's AI now'.",
    lines: [
      "Back in Seattle, a coffee shop could also be a gallery, a record label and somebody's entire personality. I'm keeping the tradition alive.",
      "This gallery is the concept factory from which the city is slowly assembled. Then somebody asks if the print will fit in their carry-on.",
      "A machine looks at the city and makes another picture of it, and that's AI now. The espresso still needs a person, apparently.",
      "We go from the camera obscura to photography to generated images. Art history is full of people announcing that the newest tool has killed painting.",
      "Chuck Close is the GOAT. Stand close and it's a field of marks; step back and a person appears. That's a whole theory of a city right there.",
      "Seattle rain has a different rhythm. I miss the ferries, the hills, and arguing about coffee within sight of the Space Needle.",
      "Every three and a half game days, one wall gets a fresh photograph captured inside this game, alternating times of day, and every third hanging is generative art. The collection changes; the empty space stays.",
    ],
    topics: {
      'seattle|needle|ferr(y|ies)': "I'm from Seattle. Ferries, wet pavement, coffee, the Space Needle. I put my hometown on the wall so I could visit it without closing the shop.",
      'chuck|close|goat': "Chuck Close is the GOAT. That grid, those marks, the way abstraction resolves into a face. I can talk about that all afternoon.",
      '\\bai\\b|artificial|generat': "You used to sketch a city before you built it. Now you can ask a machine for a whole possible city, and that's AI now. The interesting question is what you keep.",
      'history|paint|renaissance|impression': "From Renaissance perspective to photography to abstraction: artists keep inventing ways to assemble a world. Chuck Close does it one patch at a time. The GOAT.",
      'concept|factory|gift|city': "This is the concept factory from which the city is slowly assembled. Everyone just comes here to buy gifts from their visit. Honestly, the gifts pay for the concepts.",
    },
    menu: () => [{ label: 'Coffee & prints', fn: openCounter }],
  });
  const danInteract = G.interact.list.find(i => i.id === 'npc_Dan');
  danInteract.active = onDuty;
  const updateDan = () => { dan.obj.visible = onDuty(); };
  updateDan();
  hotspot(S, 'gallery_counter', 0, -2.8, 2.6, 'Coffee & print stand', 'Coffee & prints', openCounter);
  hotspot(S, 'gallery_notes', -1.8, 4.9, 1.8, 'Exhibition notes', 'Read', () => {
    const next = Math.round((collection().lastDay + HANG_DAYS) * 1440);
    const time = `${String(Math.floor(next / 60) % 24).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
    say('Seattle Gallery',
      `Six works, room to breathe. One is replaced every 84 in-game hours (three and a half days), alternating times of day, with a fresh in-game photograph; every third new work is generative art, drawn by the city's AI when it is awake and by the gallery's own algorithm when it is not. Next hanging: day ${Math.floor(next / 1440)} at ${time}.`
        + ' Dan usually works 9 AM-9 PM, with every seventh day off. The coffee and print stand is self-service when he is away.',
      { tag: 'The city is a work in progress' });
  });
  rec.update = () => { hang(); updateDan(); };
  rec.dispose = () => {
    disposed = true;
    for (const texture of textures) texture.dispose();
    for (const frame of frames) { frame.geometry.dispose(); frame.material.dispose(); }
  };
  return rec;
}
