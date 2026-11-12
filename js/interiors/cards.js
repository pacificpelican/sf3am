// Playable blackjack for the Lucky Seven card room (modal UI, real money, 3:2 blackjack, double down, dealer stands on 17).
import { G, el, money, rng } from '../core.js';
import { openModal, toast } from '../ui.js';

const SUITS = ['♠', '♥', '♦', '♣'], RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
let shoe = [];
function newShoe() {
  shoe = [];
  for (let d = 0; d < 6; d++) for (const s of SUITS) for (const r of RANKS) shoe.push({ r, s });
  for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
}
const draw = () => { if (shoe.length < 40) newShoe(); return shoe.pop(); };
function value(hand) {
  let t = 0, aces = 0;
  for (const c of hand) { if (c.r === 'A') { aces++; t += 11; } else if ('JQK'.includes(c.r)) t += 10; else t += +c.r; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return t;
}
const isBJ = (h) => h.length === 2 && value(h) === 21;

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
  if (!shoe.length) newShoe();
  const f = G.state.flags;
  const st = { phase: 'bet', bet: 10, player: [], dealer: [], msg: `${opts.dealer || 'Dealer'}: Place your bet.`, doubled: false };
  const body = el('div', {});
  const render = () => {
    body.innerHTML = '';
    const P = value(st.player), D = value(st.dealer), hideD = st.phase === 'play';
    const felt = el('div', { class: 'sf-felt' },
      el('div', { class: 'sf-lbl' }, `Dealer${st.dealer.length ? '' : ''}`, st.dealer.length ? el('span', { class: 'sf-total' }, hideD ? '?' : String(D)) : null),
      el('div', { class: 'sf-hand' }, st.dealer.map((c, i) => cardEl(c, hideD && i === 1))),
      el('div', { class: 'sf-lbl' }, 'You', st.player.length ? el('span', { class: 'sf-total' }, String(P)) : null),
      el('div', { class: 'sf-hand' }, st.player.map(c => cardEl(c))));
    body.append(felt, el('div', { class: 'sf-msg' }, st.msg), el('div', { class: 'fine' }, `Cash: ${money(G.state.player.money)} · Bet: ${money(st.bet)}${st.phase === 'bet' ? '' : ''}`));
    if (st.phase === 'bet' || st.phase === 'done') {
      const chips = el('div', { class: 'sf-chips' });
      for (const [v, col] of [[5, '#6a3aa0'], [10, '#2f7a8a'], [25, '#f08a2c'], [50, '#7d4cb8'], [100, '#3a3a4a']]) {
        chips.append(el('button', { class: 'sf-chip', style: `background:${col}${st.bet === v ? ';outline:3px solid #ffe9b8' : ''}`, onclick: () => { st.bet = v; render(); } }, '$' + v));
      }
      body.append(chips, el('button', { class: 'btn primary', onclick: deal }, st.phase === 'done' ? 'Deal again' : 'Deal'));
    } else {
      const row = el('div', { class: 'row' });
      row.append(el('button', { class: 'btn primary', onclick: hit }, 'Hit'), el('button', { class: 'btn', onclick: stand }, 'Stand'));
      if (st.player.length === 2 && G.state.player.money >= st.bet) row.append(el('button', { class: 'btn', onclick: dbl }, 'Double'));
      body.append(row);
    }
  };
  const settle = (res, text) => {
    st.phase = 'done'; st.msg = text;
    f.cards_played = (f.cards_played || 0) + 1;
    if (res > 0) { f.cards_wins = (f.cards_wins || 0) + 1; G.state.stats.points = (G.state.stats.points || 0) + 1; }
    render();
  };
  const bet = st.bet;
  function deal() {
    if (G.state.player.money < st.bet) { toast("You can't cover that bet."); if (G.state.player.money >= 5) st.bet = 5; render(); return; }
    G.addMoney(-st.bet); st.doubled = false;
    st.player = [draw(), draw()]; st.dealer = [draw(), draw()]; st.phase = 'play';
    G.audio && G.audio.sfx && G.audio.sfx('ui');
    if (isBJ(st.player)) {
      st.dealer = st.dealer.slice();
      if (isBJ(st.dealer)) { G.addMoney(st.bet); return settle(0, 'Both blackjack — push. Your bet comes back.'); }
      G.addMoney(Math.round(st.bet * 2.5)); return settle(1, `Blackjack! Pays 3:2 — you win ${money(st.bet * 1.5)}.`);
    }
    st.msg = 'Hit or stand?'; render();
  }
  function hit() {
    st.player.push(draw()); G.audio && G.audio.sfx && G.audio.sfx('ui');
    const v = value(st.player);
    if (v > 21) return settle(-1, `Bust with ${v}. The house takes ${money(st.bet * (st.doubled ? 2 : 1))}.`);
    if (v === 21) return stand();
    st.msg = 'Hit or stand?'; render();
  }
  function dbl() {
    if (G.state.player.money < st.bet) return;
    G.addMoney(-st.bet); st.doubled = true; st.player.push(draw());
    const v = value(st.player);
    if (v > 21) { st.bet *= 2; const r = settle(-1, `Doubled and busted with ${v}. Ouch.`); st.bet /= 2; return r; }
    stand();
  }
  function stand() {
    while (value(st.dealer) < 17) st.dealer.push(draw());
    const p = value(st.player), d = value(st.dealer), stake = st.bet * (st.doubled ? 2 : 1);
    if (d > 21) { G.addMoney(stake * 2); return settle(1, `Dealer busts with ${d}! You win ${money(stake)}.`); }
    if (p > d) { G.addMoney(stake * 2); return settle(1, `${p} beats ${d}. You win ${money(stake)}.`); }
    if (p === d) { G.addMoney(stake); return settle(0, `Push at ${p}. Bet returned.`); }
    return settle(-1, `Dealer has ${d} to your ${p}. You lose ${money(stake)}.`);
  }
  openModal('Blackjack — Lucky Seven', body, { buttons: [{ label: 'Leave the table' }] });
  void bet;
  render();
}
