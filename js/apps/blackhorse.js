// BlackHorse: the phone-app version of the card room's blackjack, dressed as a day at the races.
// Same rules and real money (shared engine in interiors/blackjack.js). Your hand and the dealer's are horses racing to the 21 post.
import { G, el, money } from '../core.js';
import { toast } from '../ui.js';
import { value } from '../interiors/blackjack.js';
import { newBlackjackTable } from '../interiors/cards.js';

let table = null, lastMsg = null;

const SVG = body => `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true">${body}</svg>`;
const SUIT_ART = {
  '♠': { color: '#2b1a3f', html: SVG('<path fill="currentColor" d="M5 3v11a7 7 0 0 0 14 0V3h-4v11a3 3 0 0 1-6 0V3z"/><g fill="#fffaf0"><circle cx="7" cy="6" r="1"/><circle cx="7" cy="10" r="1"/><circle cx="17" cy="6" r="1"/><circle cx="17" cy="10" r="1"/></g>') },
  '♥': { color: '#c1272d', html: SVG('<path fill="currentColor" d="M8.4 14 5.5 22.5l4.3-2.2 2.2 2.4.9-8.7zM15.6 14l2.9 8.5-4.3-2.2-2.2 2.4-.9-8.7z"/><circle cx="12" cy="9" r="7.4" fill="currentColor"/><circle cx="12" cy="9" r="4.6" fill="#fffaf0" opacity=".85"/><circle cx="12" cy="9" r="2.3" fill="currentColor"/>') },
  '♦': { color: '#e8761a', html: SVG('<path fill="currentColor" d="M3 21 13 6q3-2 6 4 .5 3-2 4.5z"/><path fill="#2f8a4a" d="M14 6.5Q13 1 10 1.5q2 2 3 4.5zM16.5 7Q21 3 23 5q-4 .5-6 2.5zM15 5.5Q17 .5 20 1q-2 2-3 5z"/>') },
  '♣': { color: '#2b1a3f', glyph: '♞\uFE0E' },
};
const FACE = { J: '🏇', Q: '🐴', K: '🐎' };

function suitEl(s, size, extra = '') {
  const a = SUIT_ART[s];
  const e = el('span', { class: 'bh-suit ' + extra, style: `color:${a.color};width:${size}px;height:${size}px;font-size:${size}px` });
  if (a.html) e.innerHTML = a.html; else e.textContent = a.glyph;
  return e;
}

function cardEl(c, hidden) {
  if (hidden) return el('div', { class: 'bh-card back' }, el('span', {}, '♞\uFE0E'));
  const a = SUIT_ART[c.s];
  return el('div', { class: 'bh-card', style: `color:${a.color}` },
    el('b', { class: 'bh-rank' }, c.r),
    FACE[c.r] ? el('span', { class: 'bh-face' }, FACE[c.r]) : suitEl(c.s, 26),
    FACE[c.r] ? suitEl(c.s, 13, 'corner') : null);
}

function resultText(r) {
  switch (r.kind) {
    case 'blackjack': return `BlackHorse! Pays 3:2 — you win ${money(r.amount)}.`;
    case 'bjpush': return 'Dead heat — both of you hit BlackHorse. Bet returned.';
    case 'bust': return `Bust at ${r.p}: your horse bolted past the post. You lose ${money(r.amount)}.`;
    case 'doubleBust': return `Doubled down and bolted past the post at ${r.p}. Ouch.`;
    case 'dealerBust': return `The dealer's horse bolted at ${r.d}! You win ${money(r.amount)}.`;
    case 'win': return `${r.p} edges ${r.d} at the wire. You win ${money(r.amount)}.`;
    case 'push': return `Photo finish: ${r.p} each. Bet returned.`;
    default: return `The dealer's ${r.d} beats your ${r.p}. You lose ${money(r.amount)}.`;
  }
}

export function renderBlackHorse(root) {
  injectCss();
  if (!table) table = newBlackjackTable();
  const t = table;
  const sfx = n => G.audio?.sfx?.(n);

  const cash = el('span', { class: 'tag' });
  const lane = (label, icon) => {
    const horse = el('span', { class: 'bh-horse' }, icon), tot = el('span', { class: 'bh-tot' });
    return { horse, tot, row: el('div', { class: 'bh-lane' }, el('span', { class: 'bh-lbl' }, label, tot), el('div', { class: 'bh-run' }, horse, el('i', { class: 'bh-post' }))) };
  };
  const you = lane('You', '🐎'), house = lane('Dealer', '🐎');
  const track = el('div', { class: 'bh-track' }, house.row, you.row);
  const dealerHand = el('div', { class: 'bh-hand' }), youHand = el('div', { class: 'bh-hand' });
  const msg = el('div', { class: 'bh-msg' }), controls = el('div', {});
  root.append(
    el('div', { class: 'row sp' }, el('h3', { style: 'margin:4px 0;color:#ffd277' }, '🐴 BlackHorse'), cash),
    el('p', { class: 'fine', style: 'margin:0 0 6px' }, 'Race to 21 without bolting past the post. Blackjack pays 3:2.'),
    track,
    el('div', { class: 'bh-felt' }, el('div', { class: 'bh-cap' }, 'Dealer'), dealerHand, el('div', { class: 'bh-cap' }, 'You'), youHand),
    msg, controls);

  const place = (lane_, total, hiddenOnly) => {
    lane_.horse.style.left = `${Math.min(total, 21) / 21 * 100}%`;
    lane_.tot.textContent = hiddenOnly ? '?' : (total ? String(total) : '');
  };

  function update() {
    const playing = t.phase === 'play', r = t.result;
    cash.textContent = money(G.state.player.money);
    dealerHand.replaceChildren(...t.dealer.map((c, i) => cardEl(c, playing && i === 1)));
    youHand.replaceChildren(...t.player.map(c => cardEl(c)));
    const pv = value(t.player), dv = playing ? value(t.dealer.slice(0, 1)) : value(t.dealer);
    place(you, t.player.length ? pv : 0);
    place(house, t.dealer.length ? dv : 0, playing);
    you.row.classList.toggle('bolt', pv > 21); house.row.classList.toggle('bolt', !playing && dv > 21);
    you.row.classList.toggle('won', !!r && r.res > 0); house.row.classList.toggle('won', !!r && r.res < 0);
    msg.textContent = lastMsg || 'Place your bet at the window.';
    controls.replaceChildren();
    if (!playing) {
      const chips = el('div', { class: 'bh-chips' });
      for (const [v, col] of [[5, '#6a3aa0'], [10, '#2f7a8a'], [25, '#c1272d'], [50, '#b8862b'], [100, '#2b2b38']]) {
        chips.append(el('button', { class: 'bh-chip' + (t.bet === v ? ' on' : ''), style: `background:${col}`, onclick: () => { t.bet = v; update(); } }, '$' + v));
      }
      controls.append(chips, el('button', { class: 'btn primary', onclick: deal }, t.phase === 'done' ? `Back to the gate · ${money(t.bet)}` : `Deal · ${money(t.bet)}`));
    } else {
      const row = el('div', { class: 'row' });
      row.append(el('button', { class: 'btn primary', onclick: () => act(() => t.hit()) }, 'Hit'), el('button', { class: 'btn', onclick: () => act(() => t.stand()) }, 'Stand'));
      if (t.canDouble()) row.append(el('button', { class: 'btn', onclick: () => act(() => t.double()) }, 'Double'));
      controls.append(row);
    }
  }

  function act(fn) {
    fn();
    if (t.phase === 'done') { lastMsg = resultText(t.result); sfx(t.result.res > 0 ? 'win' : t.result.res < 0 ? 'lose' : 'ui'); } else { lastMsg = 'Hit or stand?'; sfx('ui'); }
    update();
  }
  function deal() {
    if (!t.deal()) { toast("You can't cover that bet."); if (G.state.player.money >= 5) t.bet = 5; update(); return; }
    lastMsg = 'Hit or stand?'; sfx('ui');
    if (t.phase === 'done') { lastMsg = resultText(t.result); sfx(t.result.res > 0 ? 'win' : 'ui'); }
    update();
  }
  update();
}

function injectCss() {
  if (document.getElementById('blackhorse-css')) return;
  const s = document.createElement('style'); s.id = 'blackhorse-css';
  s.textContent = `
.bh-track{border-radius:12px;overflow:hidden;border:2px solid #f2ead3;background:#6b4a2b;margin-bottom:8px;box-shadow:0 3px 10px rgba(0,0,0,.4)}
.bh-lane{padding:2px 8px 4px;background:repeating-linear-gradient(90deg,#8a6238 0 14px,#7e5a33 14px 28px);border-top:2px dashed rgba(255,255,255,.35)}
.bh-lane:first-child{border-top:0}
.bh-lbl{font-size:11px;font-weight:700;color:#fff;text-shadow:0 1px 2px #000;display:flex;gap:6px}
.bh-tot{color:#ffd277}
.bh-run{position:relative;height:30px;margin-right:26px}
.bh-post{position:absolute;right:-14px;top:0;bottom:0;width:8px;background:repeating-conic-gradient(#fff 0 25%,#222 0 50%) 0 0/8px 8px}
.bh-horse{position:absolute;left:0;top:0;font-size:24px;line-height:30px;transform:translateX(-50%) scaleX(-1);transition:left .6s cubic-bezier(.3,.8,.3,1);filter:drop-shadow(0 2px 2px rgba(0,0,0,.5))}
.bh-lane.bolt .bh-horse{animation:bh-bolt 1s ease-out forwards}
@keyframes bh-bolt{0%{transform:translateX(-50%) scaleX(-1)}40%{transform:translateX(-50%) scaleX(-1) rotate(-25deg) translateY(-6px)}100%{transform:translateX(-50%) scaleX(-1) rotate(-90deg) translateY(4px);opacity:.75}}
.bh-lane.won{box-shadow:inset 0 0 0 2px #ffd277,inset 0 0 18px rgba(255,210,119,.55)}
.bh-lane.won .bh-tot::after{content:' 🏆'}
.bh-felt{background:radial-gradient(ellipse at 50% 20%,#1f7a52,#0f3f2c);border:3px solid #5a3a1c;border-radius:16px;padding:6px 10px 10px;box-shadow:inset 0 0 40px rgba(0,0,0,.4)}
.bh-cap{font-size:11px;opacity:.85;margin:4px 2px 2px;letter-spacing:.06em;text-transform:uppercase}
.bh-hand{display:flex;gap:6px;min-height:76px;flex-wrap:wrap;align-items:center}
.bh-card{position:relative;width:46px;height:68px;border-radius:7px;background:#fffaf0;box-shadow:0 2px 6px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;animation:bh-deal .25s ease-out}
.bh-card .bh-rank{position:absolute;top:3px;left:5px;font-size:13px;line-height:1}
.bh-card>.bh-suit.corner{position:absolute;right:4px;bottom:3px}
.bh-suit{display:inline-block;line-height:1;text-align:center}
.bh-suit svg{display:block}
.bh-face{font-size:26px;margin-top:6px}
.bh-card.back{background:repeating-linear-gradient(135deg,#0f5a3b 0 6px,#d6a53a 6px 8px);border:2px solid #fffaf0;color:#fffaf0;font-size:24px}
@keyframes bh-deal{from{transform:translateY(-14px) scale(.9);opacity:0}to{transform:none;opacity:1}}
.bh-msg{min-height:40px;margin:8px 2px;font-size:14px;color:#ffe9b8}
.bh-chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}
.bh-chip{border-radius:50%;width:46px;height:46px;border:3px dashed rgba(255,255,255,.85);font-weight:800;color:#fff;font-size:13px}
.bh-chip.on{outline:3px solid #ffe9b8}`;
  document.head.append(s);
}
