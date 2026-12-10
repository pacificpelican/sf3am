// Four Piece Chess: pure 4x4 rules shared by the phone and tests.
export const NAMES = { R: 'Rook', Q: 'Queen', K: 'King', B: 'Bishop', N: 'Knight', P: 'Pawn' };
export const SUPPLY = { Q: 1, R: 2, B: 2, N: 2, P: 8 };
export const STANDARD = ['R', 'Q', 'B'];
export const PROMOTIONS = ['Q', 'R', 'B', 'N'];
export const other = side => side === 'w' ? 'b' : 'w';
const inside = (x, y) => x >= 0 && x < 4 && y >= 0 && y < 4;
const key = g => g.turn + ':' + g.board.map(p => p ? p.side + p.type : '-').join(',');

export function validRoster(roster) {
  return Array.isArray(roster) && roster.length === 3 &&
    roster.every(t => SUPPLY[t] && roster.filter(p => p === t).length <= SUPPLY[t]);
}

export function randomRoster(random = Math.random) {
  const pool = Object.entries(SUPPLY).flatMap(([t, n]) => Array(n).fill(t));
  return Array.from({ length: 3 }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
}

export function newGame(white = STANDARD, black = STANDARD) {
  if (!validRoster(white) || !validRoster(black)) throw new Error('Choose three pieces within each standard set.');
  const board = Array(16).fill(null);
  for (const [side, roster, row] of [['w', white, 3], ['b', black, 0]]) {
    [roster[0], roster[1], 'K', roster[2]].forEach((type, x) => { board[row * 4 + x] = { side, type }; });
  }
  const g = { board, turn: 'w', halfmoves: 0, positions: [], last: null };
  g.positions.push(key(g));
  return g;
}

function reaches(board, from, to, attack = false) {
  const p = board[from], target = board[to];
  if (!p || from === to) return false;
  const x = from % 4, y = Math.floor(from / 4), tx = to % 4, ty = Math.floor(to / 4);
  const dx = tx - x, dy = ty - y, ax = Math.abs(dx), ay = Math.abs(dy);
  if (p.type === 'P') {
    const forward = p.side === 'w' ? -1 : 1;
    return dy === forward && (attack ? ax === 1 : target ? ax === 1 : dx === 0);
  }
  if (p.type === 'N') return ax * ay === 2;
  if (p.type === 'K') return Math.max(ax, ay) === 1;
  if (!(p.type === 'Q' && (dx === 0 || dy === 0 || ax === ay) ||
        p.type === 'R' && (dx === 0 || dy === 0) || p.type === 'B' && ax === ay)) return false;
  const sx = Math.sign(dx), sy = Math.sign(dy);
  for (let cx = x + sx, cy = y + sy; inside(cx, cy) && (cx !== tx || cy !== ty); cx += sx, cy += sy) {
    if (board[cy * 4 + cx]) return false;
  }
  return true;
}

export function inCheck(board, side) {
  const king = board.findIndex(p => p?.side === side && p.type === 'K');
  return king < 0 || board.some((p, i) => p?.side === other(side) && reaches(board, i, king, true));
}

function movedBoard(board, move) {
  const next = board.slice(), piece = board[move.from];
  next[move.to] = { side: piece.side, type: move.promotion || piece.type };
  next[move.from] = null;
  return next;
}

export function legalMoves(g) {
  const moves = [];
  g.board.forEach((p, from) => {
    if (p?.side !== g.turn) return;
    for (let to = 0; to < 16; to++) {
      if (g.board[to]?.side === p.side || g.board[to]?.type === 'K' || !reaches(g.board, from, to)) continue;
      const promotions = p.type === 'P' && Math.floor(to / 4) === (p.side === 'w' ? 0 : 3) ? PROMOTIONS : [null];
      for (const promotion of promotions) {
        const move = { from, to, promotion };
        if (!inCheck(movedBoard(g.board, move), p.side)) moves.push(move);
      }
    }
  });
  return moves;
}

export function outcome(g, moves = legalMoves(g)) {
  if (!moves.length) return inCheck(g.board, g.turn) ? { kind: 'mate', winner: other(g.turn) } : { kind: 'stalemate' };
  if (g.board.every(p => !p || p.type === 'K')) return { kind: 'bare-kings' };
  if (g.positions.filter(p => p === key(g)).length >= 3) return { kind: 'repetition' };
  if (g.halfmoves >= 100) return { kind: 'fifty-move' };
  return null;
}

function advance(g, move) {
  const next = {
    board: movedBoard(g.board, move), turn: other(g.turn),
    halfmoves: g.board[move.to] || g.board[move.from].type === 'P' ? 0 : g.halfmoves + 1,
    positions: g.positions.slice(), last: move,
  };
  next.positions.push(key(next));
  return next;
}

export function playMove(g, move) {
  if (outcome(g)) throw new Error('This game has ended.');
  const legal = legalMoves(g).find(m => m.from === move.from && m.to === move.to && m.promotion === (move.promotion || null));
  if (!legal) throw new Error('That move is not legal.');
  return advance(g, legal);
}

const VALUES = { P: 100, N: 300, B: 320, R: 500, Q: 900, K: 0 };
export function computerMove(g) {
  function search(state, depth, alpha, beta) {
    const moves = legalMoves(state), result = outcome(state, moves);
    if (result) return result.kind === 'mate' ? -100000 - depth : 0;
    if (!depth) return state.board.reduce((n, p) => n + (p ? VALUES[p.type] * (p.side === state.turn ? 1 : -1) : 0), 0);
    let best = -Infinity;
    moves.sort((a, b) => (VALUES[state.board[b.to]?.type] || 0) - (VALUES[state.board[a.to]?.type] || 0));
    for (const move of moves) {
      best = Math.max(best, -search(advance(state, move), depth - 1, -beta, -alpha));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  if (outcome(g)) return null;
  let best = -Infinity, choice = null;
  for (const move of legalMoves(g)) {
    const score = -search(advance(g, move), 2, -Infinity, Infinity);
    if (score > best) { best = score; choice = move; }
  }
  return choice;
}
