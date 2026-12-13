// SF3AM phone apps: SF3AM Store (download/delete apps), Car Rental, News, Map (+ waypoint beacon), Cracker, Messages, Helper (AI agent console), Bloopy (installed at Bloopy Labs), Developer (only while plugged into the LENNY computer), Life Coach, Bird Monitor, Coder's Challenge, BlackHorse, Scaffold, NextGossip, Sendro, Adverse Incentives, AR Headset, Data Broker, Tokyo Harbor, Bag, Camera.
// API: init, update, setWaypoint(x,z,name), clearWaypoint(), taxiTo(dest), openProfile(npc), setCrackerOn(bool), pushMessage({from,text}), notify({title,body}), unreadNews(), allPois().
import { G, bus, el, esc, clockStr, $ } from './core.js';
import { registerApp, openPhone, closePhone } from './phoneshell.js';
import { toast } from './ui.js';
import { setWaypoint as _setWp, clearWaypoint as _clrWp, initWaypoint, updateWaypoint, syncWaypoint } from './apps/waypoint.js';
import { renderMap, allPois as _allPois } from './apps/map.js';
import { renderCars, updateCars, callRobotaxi } from './apps/cars.js';
import { renderNews, pushNews, ensureDaily, unread, onNewsClose } from './apps/news.js';
import { initCracker, updateCracker, renderCracker, setOn, isOn, openProfile as _openProfile, lookup } from './apps/cracker.js';
import { renderMessages, unreadCount as unreadMsgs, init as initMessages, update as updateMessages } from './apps/messages.js';
import { renderHelper, closeHelper, initHelper, updateHelper } from './apps/helper.js';
import { renderBirdCam, closeBirdCam } from './apps/birdcam.js';
import { renderLifeCoach } from './apps/lifecoach.js';
import { renderComedyApp, closeComedyApp, updateComedyApp } from './apps/comedy.js';
import { renderCoder, closeCoder } from './apps/coder.js';
import { renderBlackHorse } from './apps/blackhorse.js';
import { renderFourChess, closeFourChess } from './apps/fourchess.js';
import { renderScaffold, closeScaffold } from './apps/scaffold.js';
import { init as initScaffold, update as updateScaffold } from './music/scaffold.js';
import { renderGossip, closeGossip, initGossip, updateGossip, unread as unreadGossip } from './apps/gossip.js';
import { renderPlusOne } from './apps/plusone.js';
import { renderSendro, initSendro, updateSendro, pendingRequests } from './apps/sendro.js';
import { renderAR, initAR, updateAR, isWearing, removeHeadset } from './apps/ar.js';
import { renderBroker, closeBroker, initBroker, unread as unreadBroker } from './apps/databroker.js';
import { renderHarbor, closeHarbor } from './apps/harbor.js';
import { renderAdverse, closeAdverse, initAdverse, updateAdverse } from './apps/adverse.js';
import { renderBloopy, closeBloopy } from './apps/bloopy.js';
import { renderDeveloper, closeDeveloper, updateDeveloper, isConnected as developerConnected } from './apps/developer.js';
import { initSales, resetSales } from './apps/salesdesk.js';
import { initStore, isInstalled, develop as developApp } from './apps/appstore.js';
import { openPointAndShoot } from './apps/camera.js';
import { danceVenue, toggleDance } from './player.js';

export const arActive = isWearing;
export { removeHeadset, developApp };

export const setWaypoint = _setWp;
export const clearWaypoint = _clrWp;
export const allPois = _allPois;
export const openProfile = _openProfile;
export const setCrackerOn = setOn;
export const lookupHex = lookup;
export const unreadNews = unread;
export const notify = pushNews;
/** Robotaxi to a destination {x,z,name}: calls one (or re-routes the one you are riding). */
export const taxiTo = dest => callRobotaxi(dest);

export { pushMessage, addContact, isContact, isBlocked, canOfferContact, postToContact } from './apps/messages.js';
export { postAs as gossipPost } from './apps/gossip.js';
export { wolfyTip } from './apps/adverse.js';

let mapStop = null, hookedStart = false;

export async function init() {
  if (!G.data.news || !G.data.news.headlines) { try { const r = await fetch('data/news.json'); if (r.ok) G.data.news = await r.json(); } catch { /* optional */ } }
  injectCss();
  initWaypoint(); initCracker(); initMessages(); initHelper(); initScaffold(); initGossip(); initSendro();   initAR(); initBroker(); initAdverse();
  initStore();
  initSales();
  bus.on('store:remove', id => { if (id === 'ar') removeHeadset(); else if (id === 'cracker') setOn(false); });

  registerApp({ id: 'cars', name: 'Car Rental', icon: '🚗', color: '#4b2188', render: renderCars });
  registerApp({ id: 'map', name: 'Map', icon: '🗺', color: '#2f6d8f', render: (root, api) => { mapStop = renderMap(root, api) || null; }, onClose() { if (mapStop) { mapStop(); mapStop = null; } } });
  registerApp({ id: 'camera', name: 'Camera', icon: '📷', color: '#5a4a8f', render: renderCamera });
  registerApp({ id: 'dance', name: 'Dance', icon: '💃', color: '#b5367a', hidden: () => !danceVenue(), render(root) {
    root.append(el('p', { class: 'fine', style: 'text-align:center;margin-top:40px' }, 'One moment…'));
    setTimeout(() => { closePhone(); toggleDance(); }, 60);
  } });
  registerApp({ id: 'news', name: 'News', icon: '📰', color: '#ff8a2b', badge: unread, render: renderNews, onClose: onNewsClose });
  registerApp({ id: 'cracker', name: 'Cracker', icon: '⌗', color: '#1d3b2a', hidden: () => !G.state.flags.crackerOwned, render: renderCracker });
  registerApp({ id: 'messages', name: 'Messages', icon: '💬', color: '#3a8f5a', badge: unreadMsgs, render: renderMessages });
  registerApp({ id: 'helper', name: 'Helper', icon: '>_', color: '#0b2914', iconStyle: 'color:#33ff66;font:800 22px Consolas,monospace;text-shadow:0 0 8px #33ff66', overlay: true, render: renderHelper, onClose: closeHelper });
  registerApp({ id: 'bloopy', name: 'Bloopy', icon: '👾', color: '#2f6bff', hidden: () => !G.state.flags.bloopyOwned, overlay: true, render: renderBloopy, onClose: closeBloopy });
  registerApp({ id: 'developer', name: 'Developer', icon: '⚙', color: '#1b1f2e', iconStyle: 'color:#9fd0ff', hidden: () => !developerConnected(), render: renderDeveloper, onClose: closeDeveloper });
  registerApp({ id: 'lifecoach', name: 'Life Coach', icon: '🌱', color: '#2f8f5a', render: renderLifeCoach });
  registerApp({ id: 'bag', name: 'Bag', icon: '🎒', color: '#7a2f8f', render(root) { root.append(el('p', { class: 'fine', style: 'text-align:center;margin-top:40px' }, 'Opening your bag…')); setTimeout(() => { closePhone(); if (G.mods.items?.openBag) G.mods.items.openBag(); else toast('Your bag is empty.'); }, 60); } });
  registerApp({ id: 'birdcam', name: 'Bird Monitor', icon: '🦜', color: '#2f8f6a', render: renderBirdCam, onClose: closeBirdCam });
  registerApp({ id: 'scaffold', name: 'Scaffold', icon: '🎧', color: '#3b1f8f', render: renderScaffold, onClose: closeScaffold });
  registerApp({ id: 'comedy', name: 'Comedy Decentralized', icon: '🎭', color: '#b5367a', render: renderComedyApp, onClose: closeComedyApp });
  registerApp({ id: 'coder', name: 'Coder\u2019s Challenge', icon: '</>', color: '#1f3a5f', iconStyle: 'color:#7fdcff;font:800 19px Consolas,monospace', render: renderCoder, onClose: closeCoder });
  registerApp({ id: 'harbor', name: 'Tokyo Harbor', icon: '⚓', color: '#1f6fb5', render: renderHarbor, onClose: closeHarbor });
  registerApp({ id: 'databroker', name: 'Data Broker', icon: '🗂', color: '#2f3a44', badge: unreadBroker, render: renderBroker, onClose: closeBroker });
  registerApp({ id: 'ar', name: 'AR Headset', icon: '🥽', color: '#0e9aa7', render: renderAR });
  registerApp({ id: 'adverse', name: 'Adverse Incentives', icon: '📉', color: '#8a1f3d', render: renderAdverse, onClose: closeAdverse });
  registerApp({ id: 'sendro', name: 'Sendro', icon: '💸', color: '#1f8f5a', badge: pendingRequests, render: renderSendro });
  registerApp({ id: 'gossip', name: 'NextGossip', icon: '🗣️', color: '#d9622b', badge: unreadGossip, render: renderGossip, onClose: closeGossip });
  registerApp({ id: 'parties', name: 'Plus One', icon: '🎉', color: '#c2337a', badge: () => G.mods.parties?.badge?.() || 0, render: renderPlusOne });
  registerApp({ id: 'blackhorse', name: 'BlackHorse', icon: '🐴', color: '#14503a', render: renderBlackHorse });
  registerApp({ id: 'fourchess', name: 'Four Piece Chess', icon: '♞', color: '#88553e', render: renderFourChess, onClose: closeFourChess });

  bus.on('news', n => { if (n && !n.fromApps) { pushNews(n); if (!n.silent) toast(`📰 ${n.title}`); } });
  bus.on('newday', () => { ensureDaily(); });
  bus.on('state:loaded', () => { syncWaypoint(); setOn(isOn()); ensureDaily(); resetSales(); });
  bus.on('game:start', () => { ensureDaily(); });
  hookedStart = true;
}

function renderCamera(root) {
  root.append(el('h3', { style: 'margin:4px 0;color:var(--amber)' }, '📷 Camera'), el('p', { class: 'fine' }, 'Snap the city. Photos carry the SF3AM watermark. Tip: hold the ● home button on any phone screen to screenshot it.'));
  const shot = f => { closePhone(); setTimeout(() => (G.screenshot ? G.screenshot(f ? { filter: f } : {}) : toast('Camera unavailable.')), 120); };
  root.append(el('button', { class: 'btn primary', onclick: () => shot(null) }, '📸 Take photo'), el('button', { class: 'btn', onclick: () => shot('bw') }, '🎞 Black & white'));
  root.append(el('button', { class: 'btn', onclick: openPointAndShoot }, 'Point and shoot'));
}

export function update(dt) {
  if (!G.world) return;
  updateWaypoint(dt);
  updateCracker(dt);
  updateCars(dt);
  updateMessages(dt);
  updateHelper(dt);
  updateComedyApp(dt);
  updateScaffold();
  updateGossip(dt);
  updateAdverse();
  if (isInstalled('sendro')) updateSendro(dt);
  if (isInstalled('ar') || isWearing()) updateAR(dt);
  updateDeveloper();
}

function injectCss() {
  if (document.getElementById('apps-css')) return;
  const s = document.createElement('style'); s.id = 'apps-css';
  s.textContent = `
#wp-hud{position:absolute;top:calc(104px + var(--safe-t));left:calc(8px + var(--safe-l));display:flex;align-items:center;gap:8px;background:var(--glass);border:1px solid rgba(127,220,255,.55);border-radius:999px;padding:4px 6px 4px 10px;font-size:12px;max-width:62vw;pointer-events:auto;box-shadow:0 0 14px rgba(127,220,255,.25)}
#wp-hud .wp-arrow{display:inline-block;color:#7fdcff;font-size:17px;text-shadow:0 0 8px #4fc3ff;transition:transform .1s}
#wp-hud .wp-txt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#wp-hud .wp-x{background:rgba(255,255,255,.12);border:0;border-radius:50%;width:22px;height:22px;font-size:11px;line-height:22px;padding:0}
.hexcode{box-shadow:0 0 8px rgba(154,217,74,.45);text-shadow:0 0 6px rgba(154,217,74,.7);backdrop-filter:blur(2px)}`;
  document.head.append(s);
}
