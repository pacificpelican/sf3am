// Settings smartphone app (8 tabs), screenshot engine, printable/PDF export.
import { G, $, el, esc, bus, stamp, fileStamp, WATERMARK, GAME_NAME, CREDIT_NAME, CREDIT_URL, isTouch, money, pad2 } from './core.js';
import { registerApp, openPhone } from './phoneshell.js';
import { openModal, closeModal, toast } from './ui.js';
import { storage, register, login, logout, deleteAccount } from './storage.js';

const STUDIO_URL = 'https://altaredwood.work';
export const LAST_UPDATED = '2026-12-08';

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
export function openSettingsInfo(tab) {
  const trigger = document.activeElement, body = el('div', {});
  TAB_RENDER[tab](body);
  openModal(tab, body, { buttons: [{ label: 'Close' }], onClose: () => trigger?.focus() });
  $('#modal-x').focus();
}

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
        const buttons = [...b.querySelectorAll('button')];
        buttons.forEach(button => { button.disabled = true; });
        msg.textContent = '…';
        try {
          const r = await fn($('input', u).value, $('input', p).value);
          if (r.ok) { await G.actions.loadAccount(); refresh(); } else msg.textContent = r.error;
        } finally {
          buttons.forEach(button => { button.disabled = false; });
        }
      };
      b.append(u, p, el('p', { class: 'fine' }, 'Signing in automatically loads your account save, replacing the game currently on screen. Saving is paused until the account save has been checked.'),
        el('div', { class: 'row' }, el('button', { class: 'btn primary', onclick: () => go(login) }, 'Log in'), el('button', { class: 'btn', onclick: () => go(register) }, 'Register')), msg);
    } else {
      if (storage.accountPending) b.append(el('div', { class: 'card' },
        el('p', {}, 'Your account save has not loaded. All saving is paused to protect it. Retry loading, or log out to keep playing this game as a guest.'),
        el('button', { class: 'btn primary', onclick: async e => {
          e.currentTarget.disabled = true;
          await G.actions.loadAccount(); refresh();
        } }, 'Retry loading account save')));
      b.append(el('button', { class: 'btn', onclick: async () => { const r = await logout(); if (!r.ok) { toast(r.error); return; } bus.emit('account:changed'); toast('Logged out.'); refresh(); } }, 'Log out'),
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
    const rows = [['W A S D / Arrows / D-pad', 'Move (camera-relative), drive, ride'], ['Number pad', 'Move in 8 directions; 7 9 1 3 are diagonals'], ['Shift / RUN', 'Run'], ['/  or 💬', 'Talk · start dialogue · 💡 headlights while driving'], ['.  or 👍', 'Interact · enter · pick up · use/describe held item · talk or honk while driving'],
      [',  or ⛔', 'Stop · brake · say no · exit vehicle / skateboard'], [';  or 💃', 'Dance at clubs and parties · phone app · walk to stop'], ['Space', 'Brake (hold)'], [',  or ⛔ (holding an item)', 'Tap: put item away · hold 0.6 s: drop it outdoors (on foot only)'], ["'  or 🎒", 'Bag: hold, use, put away or Drop · grab / ollie trick while skateboarding'], ['Skateboard', "Up or . paddle · Down brakes · / jump or leave rail · ' trick · arrows steer/balance"],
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
      el('p', { class: 'fine' }, 'SF3AM name created by Jessica McKeown.'),
      el('p', { class: 'fine' }, 'Artwork in the art folder by D. McKeown. 3D engine: three.js (MIT license, a free and open-source license). Dialogue is enhanced by Ollama or a cloud LLM when configured; otherwise deterministic fallback dialogue is used.'),
      el('p', { class: 'fine' }, 'SF3AM first appeared as a reference in the ', el('a', { href: 'https://github.com/pacificpelican/coffee-craft', target: '_blank', rel: 'noopener' }, 'Coffee Craft'), ' game.'),
      el('p', { class: 'fine' }, 'The Golden Sun Public Library features ', el('i', {}, 'White Fang'), ' by Jack London (first published in 1906; public domain). The game quotes only the novel’s opening line, plus a short summary written for the game; it does not reproduce a particular printed edition.'),
      el('p', { class: 'fine' }, 'The University of the City library features ', el('i', {}, 'Don Quixote'), ' by Miguel de Cervantes in John Ormsby’s 1885 English translation (public domain). The game quotes the opening of Chapter I. Library books link to free editions at ', el('a', { href: 'https://standardebooks.org', target: '_blank', rel: 'noopener' }, 'Standard Ebooks'), '.'),
      el('p', { class: 'fine' }, 'Classic Literature on Scaffold links to free copies of the classics at ', el('a', { href: 'https://www.gutenberg.org', target: '_blank', rel: 'noopener' }, 'Project Gutenberg'), '.')));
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

const AGE_REQUIREMENT = 'SF3AM is for people aged 18 or older only.';
const TERMS = `<h4>1. The game</h4>SF3AM is a free browser game created by ${CREDIT_NAME}, provided as-is for entertainment, with no warranty.
<h4>2. Who runs this site</h4><p>The person or organization that deploys and runs this particular copy of the game (the "site operator") controls its hosting, configuration, connected services and any changes to the code. The operator is responsible for this deployment's operation and security, accounts and stored data, privacy notices, retention practices and compliance with applicable law.</p><p>Obtaining the code from GitHub does not make the game's author the operator of someone else's deployment. Each operator must provide contact information and deployment-specific notices where required. Questions about a particular site's hosting, tracking or data should go to that site's operator.</p>
<h4>3. Eligibility and accounts</h4><p>${AGE_REQUIREMENT} If you are under 18, do not play or create an account. The age requirement is for data privacy reasons, not a content rating.</p>Accounts are optional. You are responsible for your password. Usernames must not be offensive or impersonate others.
<h4>4. Fiction and generated content</h4>In-game news, messages, rides, payments and currencies such as SlewCoin are part of the simulation, not real reports, services or transactions. Characters and businesses may be inspired by real people or places. AI-generated dialogue, art and other content may be inaccurate or unpredictable.
<h4>5. Acceptable use</h4>Do not attack the server, scrape accounts, or use the game to harass others. Do not enter anyone else's private information without permission. Accounts abusing the service may be removed by the site operator.
<h4>6. Content you export</h4>Keep the game's attribution on screenshots and printable pages when sharing. Check exports for information you don't want to disclose and respect the rights that apply to what you share.
<h4>7. Third-party services</h4>The site operator may use cloud hosting, analytics or other outside tools to operate, secure and improve this site. These services may process data or use their own tracking technologies, as described in the Privacy Policy and any additional notices from the operator. Those services have their own terms and privacy policies, and the game's author does not control them. The operator is responsible for identifying the services actually used and providing required disclosures, choices and consent mechanisms. These Terms do not replace any legally required notice or consent.
<h4>8. Changes</h4>These terms may change; the date above shows the latest revision.`;
const PRIVACY = `<h4>Age requirement</h4>${AGE_REQUIREMENT} This requirement is based on data privacy considerations, not on the game's content.
<h4>What we store</h4><p>Your save can include your player name, progress, stats, in-game messages, conversation logs and gallery images. Guest saves stay in this browser (IndexedDB/localStorage). For a server account, the server stores your username and a salted password hash, and the game saves your progress both in this browser and on the server. On a static host without the game server, accounts and saves stay in this browser.</p>
<h4>AI features</h4><p>When AI is available, typed dialogue, in-game messages, prompts and relevant game context (such as your character's location and recent replies) can be sent to the AI service. Features such as generated news, gallery art, comedy and radio commentary may also make requests in the background.</p><p>Requests can go from your browser to Ollama on your device or through the game server to an Ollama instance or cloud provider configured by the site operator. The server may try the cloud provider if Ollama does not answer. The game does not attach login credentials to these requests, but anything you type into a prompt may be sent. Don't enter passwords or sensitive personal information in chats or prompts. Ask the site operator which services are used and how they handle requests.</p>
<h4>Camera, voice and sharing</h4><p>The in-game Camera captures the rendered game, not your device camera. Map positions are in-game coordinates, not your device's GPS location. Scaffold's spoken stations use your browser's speech synthesis; depending on the voice, it may use an online service.</p><p>Screenshots and printable exports are created on your device and aren't automatically published. They may include timestamps, your player name, conversations or stats, depending on what you export. If you share an export or follow an external link, the receiving app or site has its own privacy practices.</p>
<h4>Cookies and logs</h4>This version of the game has no built-in advertising or analytics code. A PHP-enabled host can set a session cookie when the game checks sign-in status, including before you log in. The server uses IP addresses to rate-limit requests such as login attempts and AI calls.
<h4>Hosting, analytics and outside tools</h4><p>The site operator controls this deployment's hosting, configuration and connected services, including for copies obtained from GitHub. The operator may use third-party or cloud web hosts, content delivery networks, security services, analytics or other outside tools. Depending on the deployment, these providers may collect IP addresses, browser and device information, requested URLs, referrers, timestamps and usage events. They may use server logs, cookies, pixels or similar technologies for service delivery, security, performance monitoring or usage analysis. Providers may also process data for their own purposes under their privacy policies.</p><p>This describes possible deployment choices, not a claim that analytics or every listed tool is currently active. The site operator must identify the providers actually used, explain their data practices and retention, and provide any notices, consent mechanisms or privacy choices required by applicable law. See the operator's additional notices and the relevant providers' privacy policies for details.</p>
<h4>Deleting your data</h4>Settings → Account → Delete account removes your account and associated save from the game's storage in this browser and, for server accounts, from the live server. Guests can remove local saves by clearing site data. Account deletion does not remove exported files, copies in other browsers or data retained separately by the host or AI provider.
<h4>Contact and choices</h4>For privacy questions about this copy of the game, including the services in use, tracking choices, retention and deletion requests, contact the site operator. Where available, use the operator's privacy controls to manage optional tracking. Your browser also provides cookie and storage controls; disabling necessary storage may prevent sign-in or saving. For questions about the game itself, see <a href="${CREDIT_URL}" target="_blank" rel="noopener">${CREDIT_URL}</a>.`;
