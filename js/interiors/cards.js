// Playable blackjack for the Lucky Seven card room (modal UI, real money, 3:2 blackjack, double down, dealer stands on 17).
import { G, el, money, rng } from '../core.js';
import { openModal, toast } from '../ui.js';
import { createTable, value } from './blackjack.js';

/** Bookkeeping shared by every blackjack front end (card room and BlackHorse app). */
export function recordBlackjackResult(r) {
  const f = G.state.flags;
  f.cards_played = (f.cards_played || 0) + 1;
  if (r.res > 0) { f.cards_wins = (f.cards_wins || 0) + 1; G.state.stats.points = (G.state.stats.points || 0) + 1; }
  if (r.kind === 'blackjack') G.log({ icon: '🃏', cat: 'place', text: 'Blackjack! A natural 21', money: r.amount, pts: 1 });
}

export function newBlackjackTable() {
  return createTable({ getCash: () => G.state.player.money, addCash: d => G.addMoney(d), random: () => rng.next(), onSettle: recordBlackjackResult });
}

function resultText(r) {
  switch (r.kind) {
    case 'bjpush': return 'Both blackjack — push. Your bet comes back.';
    case 'blackjack': return `Blackjack! Pays 3:2 — you win ${money(r.amount)}.`;
    case 'bust': return `Bust with ${r.p}. The house takes ${money(r.amount)}.`;
    case 'doubleBust': return `Doubled and busted with ${r.p}. Ouch.`;
    case 'dealerBust': return `Dealer busts with ${r.d}! You win ${money(r.amount)}.`;
    case 'win': return `${r.p} beats ${r.d}. You win ${money(r.amount)}.`;
    case 'push': return `Push at ${r.p}. Bet returned.`;
    default: return `Dealer has ${r.d} to your ${r.p}. You lose ${money(r.amount)}.`;
  }
}

function injectCss() {
  if (document.getElementById('sf-cards-css')) return;
  const s = document.createElement('style'); s.id = 'sf-cards-css';
  s.textContent = `.sf-felt{background:radial-gradient(ellipse at 50% 30%,#2a8a62,#14503a);border:3px solid #5a3a1c;border-radius:18px;padding:10px 10px 12px;box-shadow:inset 0 0 40px rgba(0,0,0,.35)}
.sf-hand{display:flex;gap:6px;min-height:78px;align-items:center;flex-wrap:wrap}
.sf-lbl{font-size:12px;opacity:.85;margin:4px 2px}
.sf-card{width:48px;height:68px;border-radius:7px;background:#fffaf0;color:#2b1a3f;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:800;font-size:18px;line-height:1;box-shadow:0 2px 6px rgba(0,0,0,.4);animation:sfdeal .25s ease-out}
.sf-card.o{color:#d8501c}.sf-card small{font-size:20px}
.sf-card.back{background:repeating-linear-gradient(45deg,#6a3aa0,#6a3aa0 5px,#f08a2c 5px,#f08a2c 8px);color:transparent}
@keyframes sfdeal{from{transform:translateY(-14px) scale(.9);opacity:0}to{transform:none;opacity:1}}
.sf-chips{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
.sf-chip{border-radius:50%;width:46px;height:46px;border:3px dashed rgba(255,255,255,.8);font-weight:800;color:#fff;font-size:13px}
.sf-msg{min-height:38px;margin:8px 2px;font-size:14px;color:#ffe9b8}
.sf-total{font-weight:800;color:#ffd9a0;margin-left:6px}`;
  document.head.append(s);
}

const cardEl = (c, hidden) => hidden ? el('div', { class: 'sf-card back' }, '?') : el('div', { class: 'sf-card' + (c.s === '♥' || c.s === '♦' ? ' o' : '') }, el('span', {}, c.r), el('small', {}, c.s));

export function openBlackjack(opts = {}) {
  injectCss();
  const st = newBlackjackTable();
  let msg = `${opts.dealer || 'Dealer'}: Place your bet.`;
  const body = el('div', {});
  const render = () => {
    body.innerHTML = '';
    const P = value(st.player), D = value(st.dealer), hideD = st.phase === 'play';
    const felt = el('div', { class: 'sf-felt' },
      el('div', { class: 'sf-lbl' }, `Dealer${st.dealer.length ? '' : ''}`, st.dealer.length ? el('span', { class: 'sf-total' }, hideD ? '?' : String(D)) : null),
      el('div', { class: 'sf-hand' }, st.dealer.map((c, i) => cardEl(c, hideD && i === 1))),
      el('div', { class: 'sf-lbl' }, 'You', st.player.length ? el('span', { class: 'sf-total' }, String(P)) : null),
      el('div', { class: 'sf-hand' }, st.player.map(c => cardEl(c))));
    body.append(felt, el('div', { class: 'sf-msg' }, msg), el('div', { class: 'fine' }, `Cash: ${money(G.state.player.money)} · Bet: ${money(st.bet)}`));
    if (st.phase === 'bet' || st.phase === 'done') {
      const chips = el('div', { class: 'sf-chips' });
      for (const [v, col] of [[5, '#6a3aa0'], [10, '#2f7a8a'], [25, '#f08a2c'], [50, '#7d4cb8'], [100, '#3a3a4a']]) {
        chips.append(el('button', { class: 'sf-chip', style: `background:${col}${st.bet === v ? ';outline:3px solid #ffe9b8' : ''}`, onclick: () => { st.bet = v; render(); } }, '$' + v));
      }
      body.append(chips, el('button', { class: 'btn primary', onclick: deal }, st.phase === 'done' ? 'Deal again' : 'Deal'));
    } else {
      const row = el('div', { class: 'row' });
      row.append(el('button', { class: 'btn primary', onclick: hit }, 'Hit'), el('button', { class: 'btn', onclick: stand }, 'Stand'));
      if (st.canDouble()) row.append(el('button', { class: 'btn', onclick: dbl }, 'Double'));
      body.append(row);
    }
  };
  const sfx = n => { if (G.audio && G.audio.sfx) G.audio.sfx(n); };
  const after = () => { msg = st.phase === 'done' ? resultText(st.result) : 'Hit or stand?'; render(); };
  function deal() {
    if (!st.deal()) { toast("You can't cover that bet."); if (G.state.player.money >= 5) st.bet = 5; render(); return; }
    sfx('ui'); after();
  }
  function hit() { st.hit(); sfx('ui'); after(); }
  function dbl() { st.double(); after(); }
  function stand() { st.stand(); after(); }
  openModal('Blackjack — Lucky Seven', body, { buttons: [{ label: 'Leave the table' }] });
  render();
}
