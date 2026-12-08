// Bloopy Labs nighttime taggers mission (Life Coach Goal #19):
// Accept from CEO Daphne Rourke at Bloopy Labs -> stake out across the street in a car from 7:00 PM (taggers arrive 7:30–10:00 PM)
// -> wait while they tag without getting too close -> follow their SUV (floating arrow) to a tall eastern-edge tower
// -> watch them slip into a new locked service door -> photograph their SUV for a $1,000 bonus (+ extra points for photographing
// the taggers and cracking their phone with Cracker to acquire a name).
import * as THREE from 'three';
import { G, bus, money, clamp } from './core.js';
import { toast, setObjective, say } from './ui.js';
import {
  BONUS_CASH, BASE_POINTS, PHOTO_TAGGERS_POINTS, CRACKER_POINTS, TAGGER_SPECS,
  isCarVehicle, planArrivalHour, pickHideoutTower, buildEscapeRoute, scoreRewards,
} from './taggers/plan.js';

export {
  BONUS_CASH, BASE_POINTS, PHOTO_TAGGERS_POINTS, CRACKER_POINTS,
  isCarVehicle, planArrivalHour, pickHideoutTower, buildEscapeRoute, scoreRewards,
};

// ---------------------------------------------------------------- runtime state
const MS = () => (G.state.flags.bloopyTaggers ||= {
  status: 'idle', // 'idle' | 'accepted' | 'done'
  declined: false,
  photoCar: false,
  photoTaggers: false,
  crackedName: null,
  paidBonus: false,
  photoTaggersPaid: false,
  crackedPaid: false,
  done: false,
  completedDay: null,
});

let W = null;
let hideout = null;     // { tower, frontX, doorZ, parkZ }
let bloopyInfo = null;  // { door, fx, fz, lx, lz, stake, curb, tagWall }
let doorGroup = null, doorLed = null, doorHotspot = null, doorLocked = true;
let graffitiMesh = null, graffitiMat = null;

// Active encounter objects
let phase = 'none'; // 'none' | 'waiting' | 'approaching' | 'tagging' | 'boarding' | 'tailing' | 'walking_door' | 'photo'
let phaseT = 0, doorOpenT = 0, arriveAt = 20, tooCloseT = 0, tailCloseT = 0, tailFarT = 0, warnCool = 0;
let suv = null, arrow = null, route = [], routeIdx = 0;
let taggers = []; // NPC records from G.mods.npcs

// ---------------------------------------------------------------- visual builders
function buildHideoutDoor() {
  if (!W || !hideout || doorGroup) return;
  const { frontX, doorZ } = hideout;
  const y = W.groundAt(frontX - 0.5, doorZ);
  const g = new THREE.Group();
  g.position.set(frontX - 0.04, y, doorZ);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x262a34, roughness: 0.45, metalness: 0.65 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.4, metalness: 0.5 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd0d6e0, roughness: 0.3, metalness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2638, roughness: 0.15, metalness: 0.3 });

  // Outer recessed steel frame facing west (-x)
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.75, 2.2), frameMat);
  frame.position.set(-0.08, 1.375, 0); g.add(frame);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.55, 1.84), leafMat);
  leaf.position.set(-0.14, 1.275, 0); g.add(leaf);
  const slit = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.15, 0.32), glassMat);
  slit.position.set(-0.22, 1.65, -0.35); g.add(slit);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.06), trimMat);
  handle.position.set(-0.25, 1.15, 0.58); g.add(handle);

  // Keypad + glowing lock LED
  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.18), frameMat);
  pad.position.set(-0.2, 1.32, 1.25); g.add(pad);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xe5322d });
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.08), ledMat);
  led.position.set(-0.25, 1.4, 1.25); g.add(led);
  doorLed = ledMat;

  // Small plaque above the door
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#181c26'; ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#9aa6bf'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#e8eefc'; ctx.font = '700 20px "Trebuchet MS",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('PRIVATE · KEYCARD ONLY', 128, 33);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.45), new THREE.MeshBasicMaterial({ map: tex }));
  sign.rotation.y = -Math.PI / 2;
  sign.position.set(-0.21, 3.05, 0); g.add(sign);

  G.worldGroup.add(g);
  doorGroup = g;
  doorLocked = true;

  doorHotspot = G.interact.add({
    id: 'bloopy_taggers_door',
    pos: new THREE.Vector3(frontX - 1.4, y, doorZ),
    r: 3.2,
    label: 'Tower Service Door',
    actLabel: 'Try door',
    active: () => G.mode !== 'inside',
    act: () => {
      G.audio?.sfx?.('deny');
      if (phase === 'photo' || MS().done) {
        toast('🔒 Locked behind them. Keycard required — get a photo of their SUV outside!');
      } else {
        toast('🔒 Locked service entrance — keycard only.');
      }
    },
  });
}

function setDoorLed(unlocked) {
  doorLocked = !unlocked;
  if (doorLed) doorLed.color.setHex(unlocked ? 0x22cc66 : 0xe5322d);
}

function buildGraffiti() {
  if (!bloopyInfo || graffitiMesh) return;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);
  // Stylized spray-paint splatter & tag
  ctx.fillStyle = 'rgba(255, 58, 148, 0.85)';
  ctx.beginPath(); ctx.ellipse(256, 130, 210, 74, -0.08, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(54, 232, 255, 0.8)';
  ctx.beginPath(); ctx.ellipse(250, 140, 175, 48, 0.06, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.translate(256, 136); ctx.rotate(-0.07);
  ctx.font = '900 72px "Trebuchet MS",Impact,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = '#180c24'; ctx.strokeText('TAGGED!', 0, 0);
  ctx.fillStyle = '#ffe24a'; ctx.fillText('TAGGED!', 0, 0);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  graffitiMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  graffitiMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), graffitiMat);
  const tw = bloopyInfo.tagWall;
  graffitiMesh.position.set(tw.x, tw.y, tw.z);
  graffitiMesh.rotation.y = Math.atan2(bloopyInfo.fx, bloopyInfo.fz);
  graffitiMesh.visible = false;
  G.worldGroup.add(graffitiMesh);
}

function makeArrow() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffb42a });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.95, 6), mat);
  cone.rotation.x = Math.PI;
  cone.position.y = 0.5;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.75, 6), mat);
  shaft.position.y = 1.25;
  g.add(cone, shaft);
  return g;
}

function spawnSuv(x, z, heading) {
  despawnSuv();
  const obj = G.models.makeVehicle('suv', { color: 0x1b1826, color2: 0xc0392b, plate: 'TAG-3AM' });
  const y = W.groundAt(x, z);
  obj.position.set(x, y, z);
  obj.rotation.y = heading;
  // Subtle night headlights + taillights
  const hl = new THREE.MeshBasicMaterial({ color: 0xfff2cc }), tl = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  for (const sx of [-0.65, 0.65]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hl); f.position.set(sx, 0.72, 2.38); obj.add(f);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), tl); r.position.set(sx, 0.78, -2.38); obj.add(r);
  }
  arrow = makeArrow();
  arrow.position.set(0, 2.7, 0);
  arrow.visible = false;
  obj.add(arrow);
  G.worldGroup.add(obj);
  suv = { obj, x, z, y, heading, speed: 0 };
}

function despawnSuv() {
  if (suv?.obj?.parent) suv.obj.parent.remove(suv.obj);
  suv = null; arrow = null;
}

function spawnTaggersAt(x, z, heading) {
  despawnTaggers();
  const N = G.mods.npcs;
  if (!N?.spawnAt) return;
  taggers = TAGGER_SPECS.map((sp, i) => {
    const ox = x + (i === 0 ? -0.7 : 0.7), oz = z + (i === 0 ? -0.4 : 0.4);
    const n = N.spawnAt(ox, oz, {
      id: sp.id, name: sp.name, title: sp.title, female: sp.female, look: sp.look,
      heading, fixed: true, keep: true, state: 'stand',
    });
    if (n) {
      n.profile = { ...(n.profile || {}), ...sp.profile };
      n.texts = sp.texts.map(m => ({ ...m }));
      n.lines = ['Hey — mind your own business.', 'Nothing to see here. Keep moving.'];
    }
    return n;
  }).filter(Boolean);
}

function despawnTaggers() {
  const N = G.mods.npcs;
  for (const n of taggers) if (n) { n.keep = false; n.fixed = false; N?.remove?.(n); }
  taggers = [];
}

function setTaggersVisible(v) {
  for (const n of taggers) {
    if (!n) continue;
    n.hidden = !v;
    if (n.obj) n.obj.visible = v;
  }
}

function moveNpcToward(n, tx, tz, speed, dt) {
  if (!n) return true;
  const dx = tx - n.pos.x, dz = tz - n.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.25) return true;
  const step = Math.min(d, speed * dt);
  n.pos.x += (dx / d) * step;
  n.pos.z += (dz / d) * step;
  n.pos.y = W.groundAt(n.pos.x, n.pos.z);
  n.heading = Math.atan2(dx, dz);
  if (n.obj) {
    n.obj.position.copy(n.pos);
    n.obj.rotation.y = n.heading;
    if (n.obj.userData?.animate) n.obj.userData.animate(dt, speed);
  }
  return false;
}

function resetEncounter(clearGraffiti = false) {
  phase = 'none'; phaseT = 0; doorOpenT = 0; tooCloseT = 0; tailCloseT = 0; tailFarT = 0; warnCool = 0;
  route = []; routeIdx = 0;
  despawnSuv();
  despawnTaggers();
  setDoorLed(false);
  if (clearGraffiti && graffitiMesh) { graffitiMesh.visible = false; graffitiMat.opacity = 0; }
}

// ---------------------------------------------------------------- photo & Cracker detection
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _pv = new THREE.Vector3();

function pointInCamera(wx, wy, wz, heightRef, cam, minFrac = 0.025) {
  if (!cam || !W || G.mode === 'inside') return false;
  cam.updateMatrixWorld();
  _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  _fr.setFromProjectionMatrix(_pm);
  _pv.set(wx, wy, wz);
  if (!_fr.containsPoint(_pv)) return false;
  const cp = cam.position, d = cp.distanceTo(_pv);
  if (d > 110) return false;
  const tanH = Math.tan(cam.fov * Math.PI / 360);
  if (heightRef / (2 * Math.max(1, d) * tanH) < minFrac) return false;
  for (let s = 1.5; s < d - 1.2; s += 2.5) {
    const k = s / d, x = cp.x + (wx - cp.x) * k, z = cp.z + (wz - cp.z) * k, y = cp.y + (wy - cp.y) * k;
    const g = W.groundAt(x, z);
    if (g > y + 0.3 || (W.surfaceAt(x, z) === 'building' && y - g < 22)) return false;
  }
  return true;
}

export function checkPhoto(cam = G.camera) {
  const st = MS();
  if (st.status !== 'accepted' || st.done) return { car: false, taggers: false };
  let gotTaggers = false, gotCar = false;

  // Taggers photo bonus (available whenever taggers are visible outside)
  if (!st.photoTaggers && (phase === 'tagging' || phase === 'boarding' || phase === 'walking_door')) {
    for (const n of taggers) {
      if (n?.obj?.visible && pointInCamera(n.pos.x, n.pos.y + 1.0, n.pos.z, 1.7, cam, 0.02)) {
        gotTaggers = true;
        break;
      }
    }
    if (gotTaggers) {
      st.photoTaggers = true;
      if (!st.photoTaggersPaid) {
        st.photoTaggersPaid = true;
        G.state.stats.points = (G.state.stats.points || 0) + PHOTO_TAGGERS_POINTS;
      }
      toast(`📸 Bonus: photographed the taggers! +${PHOTO_TAGGERS_POINTS} pts`);
      G.log?.({ icon: '📸', cat: 'work', text: 'Photographed the Bloopy Labs taggers', pts: PHOTO_TAGGERS_POINTS });
    }
  }

  // Car photo completes the mission once the SUV has parked at the eastern-edge tower
  if (suv?.obj?.visible && (phase === 'photo' || phase === 'walking_door')) {
    if (pointInCamera(suv.x, suv.y + 0.95, suv.z, 2.0, cam, 0.03)) {
      gotCar = true;
      completeMission();
    }
  }
  return { car: gotCar, taggers: gotTaggers };
}

function handleCrackerProfile(npc) {
  if (!npc) return;
  const st = MS();
  if (st.status === 'idle') return;
  const isTagger = TAGGER_SPECS.some(sp => sp.id === npc.id);
  if (!isTagger) return;
  const name = npc.profile?.fullName || npc.name;
  if (!st.crackedName) {
    st.crackedName = name;
    if (!st.crackedPaid) {
      st.crackedPaid = true;
      G.state.stats.points = (G.state.stats.points || 0) + CRACKER_POINTS;
    }
    toast(`📱 Cracker ID acquired: ${name}! +${CRACKER_POINTS} pts`);
    G.log?.({ icon: '📱', cat: 'work', text: `Identified Bloopy Labs tagger via Cracker: ${name}`, pts: CRACKER_POINTS });
  }
}

function completeMission() {
  const st = MS();
  if (st.done) return;
  st.photoCar = true;
  st.done = true;
  st.status = 'done';
  st.completedDay = G.clock.day;
  if (!st.paidBonus) {
    st.paidBonus = true;
    G.addMoney(BONUS_CASH);
    G.state.stats.points = (G.state.stats.points || 0) + BASE_POINTS;
  }
  if (arrow) arrow.visible = false;
  G.audio?.sfx?.('win');
  const rw = scoreRewards(st);
  const extras = [
    st.photoTaggers ? `tagger photo (+${PHOTO_TAGGERS_POINTS} pts)` : null,
    st.crackedName ? `Cracker ID: ${st.crackedName} (+${CRACKER_POINTS} pts)` : null,
  ].filter(Boolean);
  const extraStr = extras.length ? ` · Extras: ${extras.join(', ')}` : '';
  toast(`🎉 Bloopy Labs stakeout complete! ${money(rw.cash)} bonus + ${BASE_POINTS} pts${extraStr}`);
  G.log?.({ icon: '🎨', cat: 'work', text: `Photographed the Bloopy Labs taggers' SUV (${money(rw.cash)} bonus)`, money: rw.cash, pts: BASE_POINTS });
  bus.emit('bloopy:taggersDone', st);
}

// ---------------------------------------------------------------- Daphne Rourke dialogue integration
export function acceptMission() {
  const st = MS();
  if (st.done) return false;
  st.status = 'accepted';
  st.declined = false;
  resetEncounter(true);
  if (bloopyInfo) G.mods.apps?.setWaypoint?.(bloopyInfo.stake.x, bloopyInfo.stake.z, 'Bloopy Labs stakeout');
  toast('🎨 Stakeout accepted: sit in a car across from Bloopy Labs after 7:00 PM.');
  G.log?.({ icon: '🎨', cat: 'work', text: 'Accepted Bloopy Labs nighttime taggers stakeout from Daphne Rourke' });
  return true;
}

export function declineMission() {
  const st = MS();
  if (st.status === 'idle') st.declined = true;
}

/** Menu item(s) for CEO Daphne Rourke inside Bloopy Labs. */
export function daphneMenu(rec, converse) {
  const st = MS();
  if (st.done) {
    return [{
      label: '🎨 About the taggers',
      fn: () => {
        const parts = [`You got the SUV photo — that ${money(BONUS_CASH)} bonus was the best money Bloopy Labs ever spent.`];
        if (st.crackedName) parts.push(`And getting ${st.crackedName}'s name off their phone? Legal is having a field day.`);
        if (st.photoTaggers) parts.push('Plus a photo of the taggers themselves. Frame it next to the Q4 goals.');
        converse(rec, parts.join(' '));
      },
    }];
  }
  if (st.status === 'accepted') {
    return [{
      label: '🎨 Stakeout details',
      fn: () => {
        const msg = phase === 'photo'
          ? 'You followed them to the tall tower on Polk St! Open your Camera app (Point and shoot) and snap a photo of their parked SUV to wrap this up.'
          : 'Sit in a car across the street from Bloopy Labs from 7:00 PM on. The taggers show up between 7:30 and 10:00 PM. Don’t get too close while they tag, follow their SUV to wherever they hide out, and snap a photo of the car. Extra credit if you photograph the taggers or scan them with Cracker!';
        say(rec.def.name, msg, {
          portrait: rec.def.portrait, tag: rec.def.title,
          choices: [
            { label: '📍 Mark stakeout spot', fn: () => { if (bloopyInfo) G.mods.apps?.setWaypoint?.(bloopyInfo.stake.x, bloopyInfo.stake.z, 'Bloopy Labs stakeout'); } },
            { label: 'Got it' },
          ],
        });
      },
    }];
  }
  return [{
    label: '🎨 Nighttime taggers?',
    fn: () => {
      const pitch = 'Okay, off the record: someone’s been tagging Bloopy Labs after dark. I think it’s hired work from across town. If you sit in a car across the street from 7:00 PM on, wait for them (usually 7:30 to 10:00 PM), keep your distance, tail their SUV, and get me a photo of their car, I’ll pay a $1,000 bonus. Extra points if you also photograph the taggers or pull a name off their phone with Cracker. Are you in?';
      say(rec.def.name, pitch, {
        portrait: rec.def.portrait, tag: rec.def.title,
        choices: [
          { label: `✅ Accept stakeout (${money(BONUS_CASH)} bonus)`, fn: () => { acceptMission(); converse(rec, 'Awesome. Park across the street in a car after 7:00 PM and keep it subtle. Snap a photo of their SUV once they stop!'); } },
          { label: '❌ Not right now', fn: () => { declineMission(); converse(rec, 'Totally fair — late-night stakeouts aren’t in the handbook. Offer stands whenever you’re ready.'); } },
        ],
      });
    },
  }];
}

export function goalTarget() {
  const st = MS();
  if (st.done) return null;
  if (st.status === 'accepted') {
    if ((phase === 'photo' || phase === 'walking_door') && suv) return { x: suv.x, z: suv.z, name: 'Taggers’ SUV (photograph it)' };
    if (phase === 'tailing' && suv) return { x: suv.x, z: suv.z, name: 'Follow the SUV' };
    if (bloopyInfo) return { x: bloopyInfo.stake.x, z: bloopyInfo.stake.z, name: 'Stakeout across from Bloopy Labs' };
  }
  const d = G.world.byKey?.bloopy_labs?.door;
  return d ? { x: d.x, z: d.z, name: 'Bloopy Labs · Daphne Rourke' } : null;
}

// ---------------------------------------------------------------- geometry setup
function setupGeometry() {
  W = G.world;
  if (!W) return;
  const b = W.byKey?.bloopy_labs;
  if (b && b.door) {
    const [fx, fz] = b.f || [Math.sin(b.rot || 0), Math.cos(b.rot || 0)];
    const lx = -fz, lz = fx;
    const stakeX = b.door.x + fx * 22, stakeZ = b.door.z + fz * 22;
    const curbX = b.door.x + fx * 6.5 + lx * 3.0, curbZ = b.door.z + fz * 6.5 + lz * 3.0;
    const wallX = b.x + fx * (b.d / 2 + 0.08) + lx * 2.2, wallZ = b.z + fz * (b.d / 2 + 0.08) + lz * 2.2;
    bloopyInfo = {
      b, door: b.door, fx, fz, lx, lz,
      stake: { x: stakeX, z: stakeZ },
      curb: { x: curbX, z: curbZ, heading: Math.atan2(lx, lz) },
      tagWall: { x: wallX, y: W.groundAt(wallX + fx * 0.5, wallZ + fz * 0.5) + 1.5, z: wallZ },
    };
    buildGraffiti();
  }
  hideout = pickHideoutTower(W.buildings, W.eastEdge);
  if (hideout) buildHideoutDoor();
}

// ---------------------------------------------------------------- phase transitions & update
function startApproach() {
  if (!bloopyInfo) return;
  phase = 'approaching'; phaseT = 0; tooCloseT = 0;
  const startX = bloopyInfo.curb.x - bloopyInfo.lx * 38;
  const startZ = bloopyInfo.curb.z - bloopyInfo.lz * 38;
  spawnSuv(startX, startZ, bloopyInfo.curb.heading);
  if (arrow) arrow.visible = true;
  toast('👀 A dark SUV is pulling up to Bloopy Labs… stay back and watch!');
}

function startTagging() {
  phase = 'tagging'; phaseT = 0; tooCloseT = 0;
  spawnTaggersAt(suv.x - bloopyInfo.fx * 1.6, suv.z - bloopyInfo.fz * 1.6, Math.atan2(-bloopyInfo.fx, -bloopyInfo.fz));
  if (graffitiMesh) { graffitiMesh.visible = true; graffitiMat.opacity = 0; }
}

function startTailing() {
  phase = 'tailing'; phaseT = 0; tailCloseT = 0; tailFarT = 0;
  setTaggersVisible(false);
  if (W.roads?.nearestNode && W.roads?.findPath) {
    const a = W.roads.nearestNode(suv.x, suv.z);
    const mid = W.roads.nearestNode(1367, Math.min(1000, hideout.parkZ + 180));
    const end = W.roads.nearestNode(hideout.parkX, hideout.parkZ);
    const p1 = a && mid ? W.roads.findPath(a.id, mid.id) : null;
    const p2 = mid && end ? W.roads.findPath(mid.id, end.id) : null;
    if (p1 && p2) {
      const ids = [...p1, ...p2.slice(1)];
      route = [{ x: suv.x, z: suv.z }, ...ids.map(id => ({ x: W.roads.nodes[id].x, z: W.roads.nodes[id].z })), { x: hideout.parkX, z: hideout.parkZ }];
    } else {
      route = buildEscapeRoute({ x: suv.x, z: suv.z }, W.grid, hideout);
    }
  } else {
    route = buildEscapeRoute({ x: suv.x, z: suv.z }, W.grid, hideout);
  }
  routeIdx = 1;
  if (arrow) arrow.visible = true;
  toast('🚗 The taggers are pulling away! Follow the SUV — keep a little distance.');
}

function startWalkingToDoor() {
  phase = 'walking_door'; phaseT = 0; doorOpenT = 0;
  setDoorLed(false);
  spawnTaggersAt(suv.x + 1.8, suv.z, Math.PI);
  if (arrow) arrow.visible = true;
  toast('👀 They parked by the tall east-edge tower — watch where they go!');
}

function failEncounter(reason) {
  toast(reason);
  resetEncounter(true);
}

function updateObjectiveHint() {
  const st = MS();
  if (st.status !== 'accepted' || st.done) return;
  if (phase === 'waiting') setObjective('Stakeout: stay in your car across from Bloopy Labs (taggers arrive 7:30–10:00 PM).', 'taggers:waiting');
  else if (phase === 'approaching' || phase === 'tagging') setObjective('Watch the taggers at Bloopy Labs — don’t get too close! (Bonus: photo or Cracker)', 'taggers:tagging');
  else if (phase === 'boarding' || phase === 'tailing') setObjective('Follow the taggers’ SUV (floating arrow) and keep a little distance.', 'taggers:tailing');
  else if (phase === 'walking_door') setObjective('Watch the taggers head for the tower door — keep your camera ready.', 'taggers:door');
  else if (phase === 'photo') setObjective('Take a Point-and-Shoot photo of the taggers’ parked SUV to complete the mission!', 'taggers:photo');
}

export function init() {
  setupGeometry();
  bus.on('photo:taken', e => { if (e) checkPhoto(e.camera); });
  bus.on('cracker:profile', handleCrackerProfile);
  bus.on('state:loaded', () => {
    resetEncounter(!MS().done);
    if (MS().done && graffitiMesh) { graffitiMesh.visible = true; graffitiMat.opacity = 1; }
  });
  bus.on('game:start', () => { resetEncounter(!MS().done); });
}

export function update(dt) {
  if (!G.started || G.paused || !W || !bloopyInfo || !hideout) return;
  const st = MS();
  if (st.status !== 'accepted' || st.done) return;

  if (warnCool > 0) warnCool -= dt;
  if (arrow && arrow.visible) {
    arrow.position.y = 2.85 + Math.sin(G.time * 4.5) * 0.28;
    arrow.rotation.y += dt * 1.8;
  }

  const pp = G.player.pos;
  const inCar = G.mode !== 'inside' && isCarVehicle(G.player.vehicle);
  const dBloopy = Math.hypot(pp.x - bloopyInfo.door.x, pp.z - bloopyInfo.door.z);
  const hr = G.clock.hour;

  // Only reset an unfinished encounter once daytime arrives (e.g., player slept until morning), never at midnight mid-chase.
  if (phase !== 'none' && hr >= 6.0 && hr < 18.5) {
    resetEncounter(true);
    return;
  }

  if (phase === 'none') {
    if (inCar && hr >= 19.0 && hr < 23.5) {
      if (dBloopy >= 10 && dBloopy <= 70) {
        phase = 'waiting'; phaseT = 0;
        arriveAt = planArrivalHour(G.clock.day, hr);
        toast('🕵️ Stakeout started — sit tight across from Bloopy Labs for the taggers.');
        updateObjectiveHint();
      } else if (dBloopy < 10 && warnCool <= 0) {
        warnCool = 8;
        toast('👀 Too close to Bloopy Labs for a stakeout — pull back across the street.');
      }
    }
    return;
  }

  if (phase === 'waiting') {
    if (!inCar || dBloopy < 9 || dBloopy > 78 || hr < 18.8 || hr >= 23.8) {
      phase = 'none';
      return;
    }
    phaseT += dt;
    if (hr >= arriveAt) {
      startApproach();
      updateObjectiveHint();
    }
    return;
  }

  if (phase === 'approaching' && suv) {
    const dx = bloopyInfo.curb.x - suv.x, dz = bloopyInfo.curb.z - suv.z, d = Math.hypot(dx, dz);
    const spd = clamp(d * 0.9, 3.5, 11);
    if (d <= 0.6) {
      suv.x = bloopyInfo.curb.x; suv.z = bloopyInfo.curb.z; suv.heading = bloopyInfo.curb.heading;
      suv.y = W.groundAt(suv.x, suv.z);
      suv.obj.position.set(suv.x, suv.y, suv.z); suv.obj.rotation.y = suv.heading;
      startTagging();
      updateObjectiveHint();
    } else {
      suv.x += (dx / d) * spd * dt; suv.z += (dz / d) * spd * dt;
      suv.y = W.groundAt(suv.x, suv.z); suv.heading = Math.atan2(dx, dz);
      suv.obj.position.set(suv.x, suv.y, suv.z); suv.obj.rotation.y = suv.heading;
    }
    return;
  }

  if (phase === 'tagging') {
    phaseT += dt;
    // Move taggers up to the Bloopy front wall and spray-paint
    const tx0 = bloopyInfo.tagWall.x + bloopyInfo.fx * 1.3;
    const tz0 = bloopyInfo.tagWall.z + bloopyInfo.fz * 1.3;
    let atWall = true;
    taggers.forEach((n, i) => {
      const gx = tx0 + bloopyInfo.lx * (i === 0 ? -0.8 : 0.9);
      const gz = tz0 + bloopyInfo.lz * (i === 0 ? -0.8 : 0.9);
      if (!moveNpcToward(n, gx, gz, 2.2, dt)) atWall = false;
      else {
        n.heading = Math.atan2(-bloopyInfo.fx, -bloopyInfo.fz);
        if (n.obj) n.obj.rotation.y = n.heading;
      }
    });
    if (atWall && graffitiMat) graffitiMat.opacity = clamp((phaseT - 1.5) / 8, 0, 1);

    // Don't get too close!
    const dTag = taggers[0] ? Math.hypot(pp.x - taggers[0].pos.x, pp.z - taggers[0].pos.z) : dBloopy;
    if (dTag < 10) {
      tooCloseT += dt;
      if (warnCool <= 0) { warnCool = 3; toast('⚠️ Too close! Back off or you’ll spook the taggers.'); }
      if (tooCloseT > 1.8) {
        G.mods.npcs?.bubble?.(taggers[0], 'Someone’s watching! Bounce!');
        failEncounter('😬 You got too close and spooked the taggers! Park across from Bloopy Labs after 7:00 PM to retry.');
        return;
      }
    } else {
      tooCloseT = Math.max(0, tooCloseT - dt);
    }

    if (phaseT >= 13) {
      phase = 'boarding'; phaseT = 0;
      G.mods.npcs?.bubble?.(taggers[0], 'Clean work. Let’s roll.');
    }
    return;
  }

  if (phase === 'boarding' && suv) {
    phaseT += dt;
    let allIn = true;
    for (const n of taggers) {
      if (!moveNpcToward(n, suv.x, suv.z, 2.6, dt)) allIn = false;
    }
    if (allIn || phaseT > 5) {
      startTailing();
      updateObjectiveHint();
    }
    return;
  }

  if (phase === 'tailing' && suv) {
    phaseT += dt;
    const wp = route[routeIdx];
    if (!wp) {
      startWalkingToDoor();
      updateObjectiveHint();
      return;
    }
    const dx = wp.x - suv.x, dz = wp.z - suv.z, d = Math.hypot(dx, dz);
    const dPlayer = Math.hypot(pp.x - suv.x, pp.z - suv.z);
    // Keep pace fair: cruise ~14 m/s, slow near turns or if player lags a bit
    let spd = d < 18 ? 9.5 : 14.0;
    if (dPlayer > 80) spd = Math.min(spd, 9.5);
    if (d <= 2.2) {
      routeIdx++;
      if (routeIdx >= route.length) {
        suv.x = wp.x; suv.z = wp.z; suv.y = W.groundAt(suv.x, suv.z);
        suv.heading = Math.PI; // facing north along Polk St curb
        suv.obj.position.set(suv.x, suv.y, suv.z); suv.obj.rotation.y = suv.heading;
        startWalkingToDoor();
        updateObjectiveHint();
        return;
      }
    } else {
      suv.x += (dx / d) * spd * dt; suv.z += (dz / d) * spd * dt;
      suv.y = W.groundAt(suv.x, suv.z);
      const wantH = Math.atan2(dx, dz);
      let da = wantH - suv.heading; da = Math.atan2(Math.sin(da), Math.cos(da));
      suv.heading += da * Math.min(1, 6 * dt);
      suv.obj.position.set(suv.x, suv.y, suv.z); suv.obj.rotation.y = suv.heading;
    }

    // Distance checks: keep a little distance, don't lose them
    if (dPlayer < 8.5) {
      tailCloseT += dt;
      if (warnCool <= 0) { warnCool = 4; toast('⚠️ Back off a little — don’t tailgate the SUV!'); }
      if (tailCloseT > 8) {
        failEncounter('😬 You got too close while tailing the SUV and they ditched you! Retry from Bloopy Labs after 7:00 PM.');
        return;
      }
    } else {
      tailCloseT = Math.max(0, tailCloseT - dt);
    }

    if (dPlayer > 200) {
      tailFarT += dt;
      if (warnCool <= 0) { warnCool = 4; toast('⚠️ You’re losing the SUV! Follow the floating arrow.'); }
      if (dPlayer > 280 || tailFarT > 16) {
        failEncounter('😬 You lost the taggers’ SUV! Park across from Bloopy Labs after 7:00 PM to try again.');
        return;
      }
    } else {
      tailFarT = Math.max(0, tailFarT - dt);
    }
    return;
  }

  if (phase === 'walking_door') {
    phaseT += dt;
    const dxDoor = hideout.frontX - 1.1, dzDoor = hideout.doorZ;
    let arrived = true;
    taggers.forEach((n, i) => {
      if (!moveNpcToward(n, dxDoor - i * 0.4, dzDoor + (i === 0 ? -0.4 : 0.5), 2.1, dt)) arrived = false;
    });
    if (arrived) {
      doorOpenT += dt;
      setDoorLed(true);
      if (doorOpenT > 1.2) {
        setTaggersVisible(false);
        setDoorLed(false);
        G.audio?.sfx?.('deny');
        phase = 'photo'; phaseT = 0; doorOpenT = 0;
        toast('🔒 The taggers ducked into the tall tower and the door locked behind them. Snap a photo of their SUV!');
        updateObjectiveHint();
      }
    }
  }
}

// ---------------------------------------------------------------- debug / test hooks
export function state() { return MS(); }
export function currentPhase() { return phase; }
export function info() { return { bloopyInfo, hideout, suv, taggers, doorLocked, phase, arriveAt }; }
/** Jump straight to a phase for deterministic automated tests (not used in normal play). */
export function _testJump(targetPhase) {
  if (!bloopyInfo || !hideout) setupGeometry();
  const st = MS();
  st.status = 'accepted';
  if (targetPhase === 'tagging') {
    spawnSuv(bloopyInfo.curb.x, bloopyInfo.curb.z, bloopyInfo.curb.heading);
    if (arrow) arrow.visible = true;
    startTagging();
    updateObjectiveHint();
  } else if (targetPhase === 'photo') {
    spawnSuv(hideout.parkX, hideout.parkZ, Math.PI);
    if (arrow) arrow.visible = true;
    setTaggersVisible(false);
    setDoorLed(false);
    phase = 'photo'; phaseT = 0;
    updateObjectiveHint();
  }
}
