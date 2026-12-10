import test from 'node:test';
import assert from 'node:assert/strict';
import { STANDARD, SUPPLY, validRoster, randomRoster, newGame, inCheck, legalMoves, playMove, outcome, computerMove } from '../../js/apps/fourchess-rules.js';

function position(pieces, turn = 'w') {
  const g = { board: Array(16).fill(null), turn, halfmoves: 0, positions: [], last: null };
  for (const [square, piece] of Object.entries(pieces)) {
    const index = (4 - Number(square[1])) * 4 + 'abcd'.indexOf(square[0]);
    g.board[index] = { side: piece[0], type: piece[1] };
  }
  return g;
}
const index = s => (4 - Number(s[1])) * 4 + 'abcd'.indexOf(s[0]);
const move = (a, b, promotion = null) => ({ from: index(a), to: index(b), promotion });
const has = (g, a, b) => legalMoves(g).some(m => m.from === index(a) && m.to === index(b));

test('standard and random rosters use separate standard sets and safe back rows', () => {
  const g = newGame();
  assert.deepEqual(g.board.slice(0, 4).map(p => p.type), ['R', 'Q', 'K', 'B']);
  assert.deepEqual(g.board.slice(12).map(p => p.type), ['R', 'Q', 'K', 'B']);
  assert.equal(g.board.filter(Boolean).length, 8);
  for (let i = 0; i < 100; i++) {
    const white = randomRoster(), black = randomRoster(), game = newGame(white, black);
    for (const roster of [white, black]) {
      assert.equal(validRoster(roster), true);
      for (const [type, count] of Object.entries(SUPPLY)) assert.ok(roster.filter(p => p === type).length <= count);
    }
    assert.equal(inCheck(game.board, 'w'), false);
    assert.equal(inCheck(game.board, 'b'), false);
  }
  assert.equal(validRoster(['Q', 'Q', 'R']), false);
  assert.equal(validRoster(['K', 'N', 'P']), false);
  assert.equal(validRoster(['R', 'R', 'R']), false);
  assert.equal(validRoster(['N', 'N', 'P']), true);
  assert.throws(() => newGame(['Q', 'Q', 'P']), /standard set/);
  assert.deepEqual(STANDARD, ['R', 'Q', 'B']);
});

test('sliding pieces obey blockers; knights jump and kings cannot be captured or meet', () => {
  const g = newGame();
  assert.equal(has(g, 'a1', 'a4'), true);
  assert.equal(has(g, 'a1', 'b1'), false);
  assert.equal(has(g, 'a1', 'b2'), false);
  assert.equal(has(g, 'b1', 'd3'), true);
  assert.equal(has(g, 'd1', 'a4'), true);
  const blocked = position({ a1: 'wR', a2: 'wP', d1: 'wK', c4: 'bK' });
  assert.equal(has(blocked, 'a1', 'a4'), false);
  const knight = position({ a1: 'wN', a2: 'wP', b1: 'wP', d1: 'wK', c4: 'bK' });
  assert.equal(has(knight, 'a1', 'c2'), true);
  assert.equal(has(knight, 'a1', 'a3'), false);
  const kings = position({ b2: 'wK', b4: 'bK' });
  assert.equal(has(kings, 'b2', 'b3'), false);
  const checked = position({ a1: 'wK', c4: 'bK', c1: 'wR' });
  assert.equal(has(checked, 'c1', 'c4'), false);
});

test('pinned pieces cannot expose their king, and check must be escaped', () => {
  const g = position({ a1: 'wK', a2: 'wR', a4: 'bR', d4: 'bK' });
  assert.equal(has(g, 'a2', 'b2'), false);
  assert.equal(has(g, 'a2', 'a4'), true);
  const check = position({ a1: 'wK', d1: 'wR', a4: 'bR', d4: 'bK' });
  assert.equal(inCheck(check.board, 'w'), true);
  assert.equal(has(check, 'd1', 'd2'), false);
  for (const m of legalMoves(check)) assert.equal(inCheck(playMove(check, m).board, 'w'), false);
  assert.throws(() => playMove(g, move('a2', 'b2')), /not legal/);
});

test('pawns move forward once, capture diagonally and offer all four promotions on both sides', () => {
  const g = position({ a1: 'wK', d4: 'bK', b2: 'wP', c3: 'bR' });
  assert.equal(has(g, 'b2', 'b3'), true);
  assert.equal(has(g, 'b2', 'b4'), false);
  assert.equal(has(g, 'b2', 'a3'), false);
  assert.equal(has(g, 'b2', 'c3'), true);
  const occupied = position({ a1: 'wK', d4: 'bK', b2: 'wP', b3: 'bN' });
  assert.equal(has(occupied, 'b2', 'b3'), false);
  for (const [side, from, to, pieces] of [
    ['w', 'a3', 'a4', { c1: 'wK', d4: 'bK', a3: 'wP' }],
    ['b', 'a2', 'a1', { d1: 'wK', c4: 'bK', a2: 'bP' }],
  ]) {
    const promoting = position(pieces, side);
    assert.deepEqual(legalMoves(promoting).filter(m => m.from === index(from) && m.to === index(to)).map(m => m.promotion), ['Q', 'R', 'B', 'N']);
    const next = playMove(promoting, move(from, to, 'N'));
    assert.deepEqual(next.board[index(to)], { type: 'N', side });
    assert.equal(next.halfmoves, 0);
    assert.throws(() => playMove(promoting, move(from, to)), /not legal/);
  }
});

test('mate, stalemate, bare kings, repetition and fifty-move draws end play', () => {
  const mate = position({ a4: 'bK', b3: 'wQ', c2: 'wK' }, 'b');
  assert.deepEqual(outcome(mate), { kind: 'mate', winner: 'w' });
  assert.equal(computerMove(mate), null);
  assert.throws(() => playMove(mate, move('a4', 'a3')), /ended/);
  assert.deepEqual(outcome(position({ a4: 'bK', c3: 'wQ', c2: 'wK' }, 'b')), { kind: 'stalemate' });
  assert.deepEqual(outcome(position({ a4: 'bK', d1: 'wK' })), { kind: 'bare-kings' });
  let g = newGame();
  for (let cycle = 0; cycle < 2; cycle++) {
    for (const m of [move('a1', 'a2'), move('a4', 'a3'), move('a2', 'a1'), move('a3', 'a4')]) g = playMove(g, m);
  }
  assert.deepEqual(outcome(g), { kind: 'repetition' });
  const fifty = newGame(); fifty.halfmoves = 99;
  assert.deepEqual(outcome(playMove(fifty, move('a1', 'a2'))), { kind: 'fifty-move' });
  const capture = newGame(); capture.halfmoves = 99;
  assert.equal(playMove(capture, move('a1', 'a4')).halfmoves, 0);
});

test('computer plays a legal mating move, and games survive a JSON save roundtrip', () => {
  const g = position({ a4: 'bK', d3: 'wQ', c2: 'wK' });
  const m = computerMove(g);
  assert.ok(legalMoves(g).some(legal => JSON.stringify(legal) === JSON.stringify(m)));
  assert.deepEqual(outcome(playMove(g, m)), { kind: 'mate', winner: 'w' });
  let saved = JSON.parse(JSON.stringify(newGame()));
  for (let turn = 0; turn < 12 && !outcome(saved); turn++) {
    const chosen = computerMove(saved);
    saved = JSON.parse(JSON.stringify(playMove(saved, chosen)));
    assert.equal(inCheck(saved.board, saved.turn === 'w' ? 'b' : 'w'), false);
  }
});
