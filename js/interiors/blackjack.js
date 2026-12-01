// Blackjack rules engine shared by the Lucky Seven card room (cards.js) and the BlackHorse phone app.
// 6-deck shoe, dealer stands on 17, blackjack pays 3:2, double down on the first two cards.
// UI-free: cash goes through the injected getCash/addCash.
export const SUITS = ['♠', '♥', '♦', '♣'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function value(hand) {
  let t = 0, aces = 0;
  for (const c of hand) { if (c.r === 'A') { aces++; t += 11; } else if ('JQK'.includes(c.r)) t += 10; else t += +c.r; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return t;
}
export const isBJ = (h) => h.length === 2 && value(h) === 21;

/** result.kind: blackjack | bjpush | dealerBust | win | push | bust | doubleBust | lose; result.res: 1 win, 0 push, -1 loss; result.amount: money won/lost/returned. */
export function createTable({ getCash, addCash, random = Math.random, onSettle } = {}) {
  let shoe = [];
  const fresh = () => {
    shoe = [];
    for (let d = 0; d < 6; d++) for (const s of SUITS) for (const r of RANKS) shoe.push({ r, s });
    for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
  };
  const draw = () => { if (shoe.length < 40) fresh(); return shoe.pop(); };
  const t = {
    phase: 'bet', bet: 10, player: [], dealer: [], doubled: false, result: null,
    get stake() { return t.bet * (t.doubled ? 2 : 1); },
    canDouble() { return t.phase === 'play' && t.player.length === 2 && getCash() >= t.bet; },
    /** Returns false (and deals nothing) when the bet can't be covered. */
    deal() {
      if (getCash() < t.bet) return false;
      addCash(-t.bet); t.doubled = false; t.result = null;
      t.player = [draw(), draw()]; t.dealer = [draw(), draw()]; t.phase = 'play';
      if (isBJ(t.player)) {
        if (isBJ(t.dealer)) { addCash(t.bet); settle('bjpush', 0, t.bet); return true; }
        addCash(Math.round(t.bet * 2.5)); settle('blackjack', 1, t.bet * 1.5); return true;
      }
      return true;
    },
    hit() {
      if (t.phase !== 'play') return;
      t.player.push(draw());
      const v = value(t.player);
      if (v > 21) return settle('bust', -1, t.stake);
      if (v === 21) return t.stand();
    },
    double() {
      if (!t.canDouble()) return;
      addCash(-t.bet); t.doubled = true; t.player.push(draw());
      if (value(t.player) > 21) return settle('doubleBust', -1, t.stake);
      t.stand();
    },
    stand() {
      if (t.phase !== 'play') return;
      while (value(t.dealer) < 17) t.dealer.push(draw());
      const p = value(t.player), d = value(t.dealer), stake = t.stake;
      if (d > 21) { addCash(stake * 2); return settle('dealerBust', 1, stake); }
      if (p > d) { addCash(stake * 2); return settle('win', 1, stake); }
      if (p === d) { addCash(stake); return settle('push', 0, stake); }
      return settle('lose', -1, stake);
    },
  };
  function settle(kind, res, amount) {
    t.phase = 'done';
    t.result = { kind, res, amount, p: value(t.player), d: value(t.dealer) };
    if (onSettle) onSettle(t.result);
  }
  fresh();
  return t;
}
