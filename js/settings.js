// Settings smartphone app (8 tabs), screenshot engine, printable/PDF export.
import { G, $, el, esc, bus, stamp, fileStamp, WATERMARK, GAME_NAME, CREDIT_NAME, CREDIT_URL, isTouch, money, pad2 } from './core.js';
import { registerApp, openPhone } from './phoneshell.js';
import { openModal, closeModal, toast } from './ui.js';
import { storage, register, login, logout, deleteAccount } from './storage.js';

const STUDIO_URL = 'https://altaredwood.work';
export const LAST_UPDATED = '2026-11-12';

// ------------------------------------------------------------------ screenshot
export async function takeScreenshot(opts = {}) {
  const r = G.renderer;
  let src = opts.canvas;
  if (!src) { r.render(G.scene, G.camera); src = r.domElement; bus.emit('photo:taken', { camera: G.camera, title: opts.title || 'Screenshot' }); } // same task as the copy so the buffer is valid
  const lineH = Math.max(26, Math.round(src.height * 0.045)), pad = Math.round(lineH * 0.4);
  const c = document.createElement('canvas'), x = c.getContext('2d');
  const mark = WATERMARK(), font = px => `600 ${px}px 'Trebuchet MS',system-ui,sans-serif`;
  let px = Math.round(lineH * 0.5); x.font = font(px);
  // Narrow captures (phone, bag) put the timestamp on its own line, shrinking the text if the credit still overflows.
  const lines = x.measureText(mark).width > src.width - pad * 2 ? mark.split(' -- ') : [mark];
  const widest = Math.max(...lines.map(s => x.measureText(s).width));
  if (widest > src.width - pad * 2) px = Math.max(8, Math.floor(px * (src.width - pad * 2) / widest));
  const barH = lines.length * lineH;
  c.width = src.width; c.height = src.height + (opts.canvas ? barH : 0);
  if (opts.filter === 'bw') x.filter = 'grayscale(1) contrast(1.15) sepia(.25)';
  x.drawImage(src, 0, 0); x.filter = 'none';
  x.fillStyle = 'rgba(27,16,51,.82)'; x.fillRect(0, c.height - barH, c.width, barH);
  x.fillStyle = '#ffb454'; x.font = font(px); x.textBaseline = 'middle';
  lines.forEach((s, i) => x.fillText(s, pad, c.height - barH + lineH * (i + 0.5)));
  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  const name = `${GAME_NAME}_${fileStamp()}.png`;
  const file = new File([blob], name, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const mobile = isTouch || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  const download = () => { const a = el('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); };
  const body = el('div', {}, el('img', { class: 'shot', src: url, alt: 'Screenshot preview' }), el('p', { class: 'fine' }, WATERMARK()));
  openModal(opts.title || 'Screenshot', body, {
    onClose: () => { setTimeout(() => URL.revokeObjectURL(url), 2000); if (opts.onClose) setTimeout(opts.onClose, 0); },
    buttons: [
      { label: 'Close' },
      {
        label: mobile && canShare ? 'Save / Share' : 'Save', cls: 'primary', close: false,
        fn: async () => {
          if (mobile && canShare) {
            try { await navigator.share({ files: [file], title: name }); toast('Shared!'); }
            catch (e) { if (e && e.name === 'AbortError') return; toast('Sharing unavailable — downloading instead.'); download(); }
          } else { download(); toast('Screenshot saved.'); }
        },
      },
    ],
  });
}
G.screenshot = takeScreenshot;

// ------------------------------------------------------------------ printable / PDF
const clockText = () => `${pad2(Math.floor(G.clock.hour))}:${pad2(Math.floor((G.clock.hour % 1) * 60))}`;
/** exportPrintable({title, kind:'conversation'|'stats', sections:[{h, html}], css?, fileName?}) — the page <title> becomes the default PDF name. */
export function exportPrintable({ title, kind = 'report', sections = [], css = '', fileName }) {
  const name = fileName || `${GAME_NAME}__${kind}_${fileStamp()}`;
  const who = (G.state && G.state.player.name) || 'Player 1';
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(name)}</title><style>
body{font:14px/1.5 'Trebuchet MS',Arial,sans-serif;color:#1b1033;max-width:760px;margin:24px auto;padding:0 18px}
header{display:flex;align-items:center;gap:16px;border-bottom:3px solid #ff8a2b;padding-bottom:10px;margin-bottom:14px}
header img{height:70px;border-radius:10px}h1{margin:0;color:#4b2188;font-size:22px}h2{color:#7a2f8f;border-bottom:1px solid #ddd;margin-top:22px}
.meta{color:#666;font-size:12px}table{width:100%;border-collapse:collapse}td{padding:4px 6px;border-bottom:1px solid #eee}td:last-child{text-align:right}
.line{margin:4px 0}.line b{color:#4b2188}footer{margin-top:30px;border-top:1px solid #ccc;padding-top:8px;font-size:12px;color:#555}
@media print{body{margin:0}}${css}</style></head><body>
<header><img src="${new URL('art/sf3am-logo-twilight.svg', location.href).href}" alt="SF3AM"><div><h1>${esc(title)}</h1>
<div class="meta">Player: ${esc(who)} · Session: Day ${G.clock.day}, ${clockText()} · Generated ${esc(stamp())}</div></div></header>
${sections.map(s => `<h2>${esc(s.h)}</h2>${s.html}`).join('')}
<footer>Created by ${CREDIT_NAME} <a href="${CREDIT_URL}">${CREDIT_URL}</a> · ${esc(stamp())}</footer>
<script>addEventListener('load',()=>setTimeout(()=>print(),300))<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); return; }
  const blob = new Blob([html], { type: 'text/html' });
  const a = el('a', { href: URL.createObjectURL(blob), download: name + '.html' });
  document.body.append(a); a.click(); a.remove(); toast('Pop-up blocked — downloaded a printable page instead.');
}
G.exportPrintable = exportPrintable;

export function exportConversations() {
  const log = (G.state && G.state.log) || [];
  if (!log.length) return toast('No conversations to export yet.');
  exportPrintable({ title: 'Conversation Log', kind: 'conversation', sections: [{ h: 'Transcript', html: log.map(l => `<div class="line"><b>${esc(l.who)}:</b> ${esc(l.text)}${l.ai ? ' <span style="font:9px Consolas,monospace;color:#999">AI</span>' : ''}</div>`).join('') }] });
}
function statRows() {
  const s = G.state, st = s.stats || {};
  const mins = Math.floor((st.playedSec || 0) / 60);
  return [
    ['Time played', `${Math.floor(mins / 60)}h ${mins % 60}m`], ['Cash', money(s.player.money)], ['Points', String(Math.round(st.points || 0))],
    ['Items in bag', `${(s.inventory || []).length}`], ['Dogs walked', String(st.dogsWalked || 0)], ['Races won', String(st.racesWon || 0)],
    ['People met', String(st.npcsMet || 0)], ['Distance travelled', `${((st.distance || 0) / 1000).toFixed(1)} km`],
    ['Items sold', String(st.itemsSold || 0)], ['Items bought', String(st.itemsBought || 0)], ['Nights slept', String(st.nightsSlept || 0)],
    ['Drinks had', String(st.drinks || 0)], ['Days elapsed', String(G.clock.day)],
  ];
}
export function exportStats() {
  const rows = statRows().map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('');
  exportPrintable({ title: 'Player Stats Summary', kind: 'stats', sections: [{ h: 'Stats', html: `<table>${rows}</table>` }] });
}

// ------------------------------------------------------------------ settings app
const TABS = ['Account', 'Stats', 'Save/Load', 'Controls', 'Debug', 'Credits', 'Terms', 'Privacy Policy'];
let curTab = 'Account';

registerApp({
  id: 'settings', name: 'Settings', icon: '⚙️', color: '#4b2188',
  render(root) {
    const bar = el('div', { class: 'tabs rows' }); const body = el('div', {});
    const show = t => {
      curTab = t; [...bar.children].forEach(b => b.classList.toggle('on', b.dataset.t === t));
      body.innerHTML = ''; TAB_RENDER[t](body, () => show(t));
    };
    TABS.forEach(t => bar.append(el('button', { 'data-t': t, onclick: () => show(t) }, t)));
    root.append(bar, body); show(curTab);
  },
});
export function openSettings(tab) { if (tab) curTab = tab; openPhone('settings'); }

const field = (label, attrs) => el('label', { class: 'fld' }, label, el('input', attrs));

const TAB_RENDER = {
  Account(b, refresh) {
    const name = storage.user;
    b.append(el('div', { class: 'card' }, el('b', {}, name ? `Signed in as ${name}` : 'Playing as Player 1 (guest)'),
      el('p', { class: 'fine' }, storage.php ? 'Accounts are stored on the game server — your save follows you to any browser.' : 'No PHP server detected — accounts and saves live in this browser only.')));
    const msg = el('p', { class: 'fine' });
    if (!name) {
      const u = field('Username', { autocomplete: 'username', maxlength: 24 });
      const p = field('Password (6+ characters)', { type: 'password', autocomplete: 'current-password' });
      const go = async fn => {
        msg.textContent = '…';
        const r = await fn($('input', u).value, $('input', p).value);
        if (r.ok) { toast('Welcome, ' + storage.user + '!'); bus.emit('account:changed'); refresh(); } else msg.textContent = r.error;
      };
      b.append(u, p, el('div', { class: 'row' }, el('button', { class: 'btn primary', onclick: () => go(login) }, 'Log in'), el('button', { class: 'btn', onclick: () => go(register) }, 'Register')), msg);
    } else {
      b.append(el('button', { class: 'btn', onclick: async () => { await logout(); bus.emit('account:changed'); toast('Logged out.'); refresh(); } }, 'Log out'),
        el('button', { class: 'btn danger', onclick: deleteFlow }, 'Delete account & data…'));
    }
  },
  Stats(b) {
    b.append(el('table', { class: 'kv' }, statRows().map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, v)))));
    b.append(el('div', { class: 'row', style: 'margin-top:8px' }, el('button', { class: 'btn small', onclick: exportStats }, '🖨 Stats PDF'), el('button', { class: 'btn small', onclick: exportConversations }, '🖨 Conversations PDF')));
    b.append(el('h4', {}, 'Wallet'), el('div', { class: 'card' }, `Cash on hand: ${money(G.state.player.money)}`));
  },
  'Save/Load'(b, refresh) {
    const last = storage.lastSaved ? new Date(storage.lastSaved).toLocaleString() : 'not yet this session';
    b.append(el('div', { class: 'card' }, `Last saved: ${last}`, el('p', { class: 'fine' }, storage.user ? (storage.php ? 'Saves go to the server and to this browser.' : 'Saves stay in this browser.') : 'Guest saves stay in this browser. Register an account to carry progress between browsers.')));
    b.append(el('button', { class: 'btn primary', onclick: async () => { await G.actions.save(); refresh(); } }, '💾 Save game'),
      el('button', { class: 'btn', onclick: async () => { const ok = await G.actions.load(); toast(ok ? 'Game loaded.' : 'No save found.'); } }, '📂 Load saved game'),
      el('p', { class: 'fine' }, 'The game also autosaves every minute and when you sleep.'));
  },
  Controls(b) {
    const rows = [['W A S D / Arrows / D-pad', 'Move (camera-relative), drive, ride'], ['Number pad', 'Move in 8 directions; 7 9 1 3 are diagonals'], ['Shift / RUN', 'Run'], ['/  (top button)', '💬 Talk · start dialogue · 💡 headlights while driving'], ['.  (right button)', '👍 Interact · enter · pick up · use held item · talk or honk while driving'],
      [',  or Space (bottom)', '⛔ Stop · brake · say no · exit vehicle / skateboard'], ["'  (left button)", '🎒 Bag normally · grab / ollie trick while skateboarding'], ['Skateboard', "Up or . paddle · Down brakes · / jump or leave rail · ' trick · arrows steer/balance"],
      ['Skate at high speed', 'Left/right balance instead of turning; slow below 14.5 m/s to steer normally again'], ['Drag · Q · Shift+E', 'Orbit camera'], ['Wheel · pinch · + / −', 'Zoom camera (UI never resizes)'],
      ['P / Tab', 'Phone'], ['M', 'Mute'], ['Esc', 'Pause menu'], ['C', 'Reset camera']];
    b.append(el('table', { class: 'kv' }, rows.map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', { style: 'text-align:right;color:#fbf3e6' }, v)))));
  },
  Debug(b) {
    const info = G.debugInfo ? G.debugInfo() : {};
    const rows = [['PHP Status', storage.php ? 'PHP Available' : 'PHP Unavailable (static host)'], ['Active Storage Driver', storage.driver],
      ['Session Storage', storage.php ? 'PHP Session' : 'Browser'], ['AI API Connection', storage.aiTier],
      ['AI Model', storage.aiTier === 'Fallback Mode' ? 'none' : (storage.aiModel || 'unknown')],
      ['FPS', info.fps ?? '-'], ['Draw calls', info.calls ?? '-'], ['Triangles', info.tris ?? '-'], ['Crowd (npc/veh/animal)', info.ents || '-']];
    b.append(el('table', { class: 'kv' }, rows.map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, String(v))))));
  },
  Credits(b) {
    b.append(el('div', { style: 'text-align:center' }, el('img', { src: 'art/sf3am-logo-twilight.svg', alt: 'SF3AM', style: 'width:78%;border-radius:12px' }),
      el('p', {}, 'A game by ', el('a', { href: CREDIT_URL, target: '_blank', rel: 'noopener' }, CREDIT_NAME)),
      el('p', { class: 'fine' }, 'Read the ', el('a', { href: 'https://danieljmckeown.com/news/sf3am-announcement.html', target: '_blank', rel: 'noopener' }, 'announcement post'), '.'),
      el('p', { class: 'fine' }, 'Built to the ', el('a', { href: STUDIO_URL, target: '_blank', rel: 'noopener' }, 'Alta Redwood'), ' standards for game design.'),
      el('p', { class: 'fine' }, 'Created in 2026 in Washington state.'),
      el('p', { class: 'fine' }, 'Artwork in the art folder by D. McKeown. 3D engine: three.js (MIT license, a free and open-source license). Dialogue is enhanced by Ollama or a cloud LLM when configured; otherwise deterministic fallback dialogue is used.'),
      el('p', { class: 'fine' }, 'SF3AM first appeared as a reference in the ', el('a', { href: 'https://github.com/pacificpelican/coffee-craft', target: '_blank', rel: 'noopener' }, 'Coffee Craft'), ' game.'),
      el('p', { class: 'fine' }, 'The Golden Sun Public Library features ', el('i', {}, 'White Fang'), ' by Jack London (first published in 1906; public domain). The game quotes only the novel’s opening line, plus a short summary written for the game; it does not reproduce a particular printed edition.'),
      el('p', { class: 'fine' }, 'The University of the City library features ', el('i', {}, 'Don Quixote'), ' by Miguel de Cervantes in John Ormsby’s 1885 English translation (public domain). The game quotes the opening of Chapter I. In-game books link to free editions at ', el('a', { href: 'https://standardebooks.org', target: '_blank', rel: 'noopener' }, 'Standard Ebooks'), '.')));
  },
  Terms(b) { b.append(el('p', { class: 'fine' }, 'Last updated: ' + LAST_UPDATED), el('div', { class: 'sys-term', html: TERMS })); },
  'Privacy Policy'(b) { b.append(el('p', { class: 'fine' }, 'Last updated: ' + LAST_UPDATED), el('div', { class: 'sys-term', html: PRIVACY })); },
};

function deleteFlow() {
  const pw = el('input', { type: 'password', placeholder: 'Confirm your password', autocomplete: 'current-password' });
  const err = el('p', { class: 'fine' });
  openModal('Delete account?', el('div', {}, el('p', {}, 'Warning: This action will permanently erase your account, profile stats, and all saved game progress. This operation cannot be undone.'), pw, err), {
    buttons: [{ label: 'Cancel' }, {
      label: 'Permanently delete', cls: 'danger', close: false,
      fn: async () => {
        const r = await deleteAccount(pw.value);
        if (!r.ok) { err.textContent = r.error; return; }
        closeModal(); toast('Account deleted. Game reset.'); bus.emit('account:changed'); G.actions.reset(true);
      },
    }],
  });
}

const TERMS = `<h4>1. The game</h4>SF3AM is a free browser game created by ${CREDIT_NAME}, provided as-is for entertainment, with no warranty.
<h4>2. Who runs this site</h4>The person or organization that deployed and hosts this particular copy of the game (the "site operator") is responsible for this site: its server and web host, its accounts and stored data, its availability, any analytics, and any AI services it connects to. The game's author is not responsible for copies deployed or modified by others. Questions or problems with a specific site should go to whoever runs it.
<h4>3. Accounts</h4>Accounts are optional. You are responsible for your password. Usernames must not be offensive or impersonate others.
<h4>4. Fiction</h4>All characters, businesses, dialogue and events are fictional, even where they share names with real places. AI-generated dialogue and items may be unpredictable.
<h4>5. Acceptable use</h4>Do not attack the server, scrape accounts, or use the game to harass others. Accounts abusing the service may be removed by the site operator.
<h4>6. Content you export</h4>Screenshots and printable pages carry an attribution bar crediting the game; please keep it when sharing.
<h4>7. Changes</h4>These terms may change; the date above shows the latest revision.`;
const PRIVACY = `<h4>What we store</h4>If you play as a guest, your save stays in your browser (IndexedDB/localStorage). If you register, your username, a salted password hash and your save data are stored on the game server (SQLite or MySQL) or, without a server, only on your device.
<h4>AI features</h4>When an AI endpoint is configured, short NPC dialogue prompts (never your password or account details) are sent to that endpoint — a local Ollama server or a cloud provider chosen by the site operator. Without one, built-in fallback dialogue is used. Messages written by the AI are marked with a small gray "AI".
<h4>Tracking and analytics</h4>The game itself does not include advertising or analytics code. However, tracking may happen depending on how this copy of the game is deployed: the site operator or their web host may collect server logs, IP addresses or analytics, and in some cases may use analytics tools or cookies. Check with whoever runs this site for the details. A PHP session cookie is used only when you log in on a PHP-enabled host.
<h4>Deleting your data</h4>Settings → Account → Delete account permanently erases your account, stats and saves. Guests can clear site data in their browser. Data kept by a web host or analytics provider is controlled by the site operator.
<h4>Contact</h4>For this site, contact whoever runs it. For the game itself, see <a href="${CREDIT_URL}" target="_blank" rel="noopener">${CREDIT_URL}</a>.`;
