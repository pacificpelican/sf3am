import { G, el } from '../core.js';
import { ai } from '../ai.js';
import { NAMES, SUPPLY, STANDARD, randomRoster, validRoster, newGame, legalMoves, inCheck, outcome, playMove, computerMove } from './fourchess-rules.js';

let timer = null, artId = 0, turnToken = 0;
export function closeFourChess() { clearTimeout(timer); timer = null; turnToken++; }
const sideName = side => side === 'w' ? 'Cream' : 'Terracotta';
const squareName = i => 'abcd'[i % 4] + (4 - Math.floor(i / 4));
const ART = {
  P: '<circle cx="32" cy="19" r="9"/><path d="M27 29h10l4 24H23z"/>',
  R: '<path d="M19 11h7v8h6v-8h7v8h6v-8h4v18l-9 5 3 19H22l3-19-6-5z"/>',
  B: '<path d="M32 7q-20 15-8 25l3 5-6 16h23l-7-16 3-5Q50 22 32 7z"/><path class="fc-detail" d="m36 15-9 12"/>',
  Q: '<path d="m17 18 7 8 8-14 8 14 8-8-7 21 3 14H20l3-14z"/><circle cx="17" cy="16" r="3"/><circle cx="32" cy="10" r="3"/><circle cx="48" cy="16" r="3"/>',
  K: '<path d="M29 6h6v6h6v6h-6v8q12 2 7 11l-4 5 5 11H21l5-11-4-5q-5-9 7-11v-8h-6v-6h6z"/>',
  N: '<path d="m23 53 3-14-10-2-2-9 11-12 1-10 8 7 9-5-1 14q10 10 5 31z"/><path class="fc-mane" d="m42 17 6 6-4 3 6 5-4 4 4 6-5 3"/><circle class="fc-eye" cx="30" cy="23" r="2"/><path class="fc-detail" d="m17 32 7 1m5-20 1 4"/>',
};
function pieceArt(type, side) {
  const id = 'fc-clay-' + ++artId;
  const colors = side === 'w' ? ['#fff0d4', '#e3c69d', '#b08a66'] : ['#d88b65', '#ae593f', '#703c30'];
  return el('span', { class: 'fc-piece ' + side, html: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${id}" x2="1" y2=".3"><stop stop-color="${colors[0]}"/><stop offset=".45" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient></defs><ellipse class="fc-shadow" cx="33" cy="58" rx="23" ry="4"/><g class="fc-clay" style="fill:url(#${id})">${ART[type]}<path d="M21 51h23l5 8H16z"/></g><path class="fc-shine" d="M22 55h20"/></svg>` });
}

export function renderFourChess(root) {
  closeFourChess();
  injectCss();
  const saved = G.state.flags.fourchess ||= { mode: 'standard', opponent: 'computer', game: null };
  let setup = !saved.game, selected = null, promoting = null, computerNote = '';
  let modeChoice = saved.mode, opponentChoice = saved.opponent;
  const rosters = { w: STANDARD.slice(), b: STANDARD.slice() };
  const app = el('section', { class: 'fc-app' });
  root.append(app);

  function start() {
    saved.mode = modeChoice; saved.opponent = opponentChoice;
    const white = saved.mode === 'vegas' ? randomRoster() : saved.mode === 'pick' ? rosters.w : STANDARD;
    const black = saved.mode === 'vegas' || saved.mode === 'pick' && saved.opponent === 'computer' ? randomRoster() : saved.mode === 'pick' ? rosters.b : STANDARD;
    saved.game = newGame(white, black);
    setup = false; selected = null; promoting = null; computerNote = '';
    draw();
    root.scrollTop = 0;
  }

  function commit(move) {
    if (saved.opponent === 'computer' && saved.game.turn === 'w') computerNote = '';
    saved.game = playMove(saved.game, move);
    selected = null; promoting = null;
    draw();
  }

  function draw() {
    closeFourChess();
    app.replaceChildren(el('h3', {}, 'Four Piece Chess'), el('p', { class: 'fc-sub' }, 'A little board. A whole lot of horse sense.'));
    if (setup) { drawSetup(); return; }
    const g = saved.game, moves = legalMoves(g), result = outcome(g, moves);
    const thinking = !result && saved.opponent === 'computer' && g.turn === 'b';
    const endings = { stalemate: 'Draw by stalemate.', 'bare-kings': 'Draw: only kings remain.', repetition: 'Draw by threefold repetition.', 'fifty-move': 'Draw by the fifty-move rule.' };
    const waiting = thinking ? (ai.available ? ' AI thinking...' : ' Local opponent thinking...') : computerNote ? ` ${computerNote}` : '';
    const status = result ? result.kind === 'mate' ? `${sideName(result.winner)} wins by checkmate!` : endings[result.kind] :
      `${sideName(g.turn)} to move${inCheck(g.board, g.turn) ? ' - check!' : '.'}${waiting}`;
    app.append(el('div', { class: 'fc-status', role: 'status', 'aria-live': 'polite' }, status));
    const board = el('div', { class: 'fc-board', role: 'group', 'aria-label': 'Four by four chessboard' });
    for (let i = 0; i < 16; i++) {
      const p = g.board[i], available = moves.filter(m => m.from === selected && m.to === i);
      const cell = el('button', {
        class: 'fc-square' + ((i + Math.floor(i / 4)) % 2 ? ' dark' : '') + (selected === i ? ' selected' : '') + (available.length ? ' legal' : '') + (g.last && (g.last.from === i || g.last.to === i) ? ' last' : ''),
        'aria-label': `${squareName(i)}${p ? ` ${sideName(p.side)} ${NAMES[p.type]}` : ' empty'}${available.length ? ', legal move' : ''}`,
        'aria-pressed': selected === i ? 'true' : 'false',
        disabled: !!result || thinking || !!promoting,
        onclick: () => {
          if (available.length) {
            if (available[0].promotion) { promoting = available; draw(); }
            else commit(available[0]);
          } else {
            selected = p?.side === g.turn ? (selected === i ? null : i) : null;
            draw();
          }
        },
      }, el('small', { class: 'fc-coord' }, squareName(i)), p ? pieceArt(p.type, p.side) : null);
      board.append(cell);
    }
    app.append(board);
    if (promoting) {
      const choices = el('div', { class: 'fc-promotion', role: 'group', 'aria-label': 'Promote pawn' }, el('b', {}, 'Promote to:'));
      for (const move of promoting) choices.append(el('button', { class: 'btn small', onclick: () => commit(move) }, NAMES[move.promotion]));
      app.append(choices);
    }
    app.append(el('p', { class: 'fc-sub' }, `${{ standard: 'Standard', vegas: 'Las Vegas', pick: "Pick 'em" }[saved.mode]} / ${saved.opponent === 'computer' ? `You: Cream / Computer: Terracotta · ${ai.available ? '🤖 AI' : 'Local engine'}` : 'Local two-player'}`),
      el('button', { class: 'btn', onclick: () => { setup = true; selected = null; promoting = null; draw(); root.scrollTop = 0; } }, 'New game'),
      el('p', { class: 'fine' }, 'Tap a piece, then a marked square. The horse-shaped knight jumps in an L.'));
    if (thinking) {
      const token = turnToken;
      timer = setTimeout(() => {
        timer = null;
        void computerTurn(g, saved, root, token, commit);
      }, 250);
    }
  }

  async function computerTurn(g, gameState, root, token, makeMove) {
    let move = null;
    if (!ai.available) computerNote = 'AI unavailable; local engine moved.';
    else {
      const legal = legalMoves(g);
      const choices = legal.map(m => ({
        move: m,
        option: { from: squareName(m.from), to: squareName(m.to), ...(m.promotion ? { promotion: m.promotion } : {}) },
      }));
      const result = await ai.chat({
        system: 'You play chess. Select exactly one move from the supplied legal move list. Return only a JSON object with string fields "from" and "to", and include "promotion" only when listed. Never invent or alter a move.',
        messages: [{ role: 'user', content: JSON.stringify({
          position: g.board.map((_, i) => i % 4 === 0 ? g.board.slice(i, i + 4).map(p => p ? p.side + p.type : '--') : null).filter(row => row !== null),
          turn: 'b',
          legalMoves: choices.map(c => c.option),
        }) }],
        json: true,
        max_tokens: 60,
        timeout: 10000,
      });
      if (result) {
        const answer = ai.parseJSON(result.text);
        const chosen = choices.find(c => answer && answer.from === c.option.from &&
          answer.to === c.option.to && (answer.promotion || undefined) === c.option.promotion);
        if (chosen) move = chosen.move;
        else computerNote = 'AI move was invalid; local engine moved.';
      } else computerNote = 'AI did not respond; local engine moved.';
    }
    if (computerNote) console.warn(`[Four Piece Chess] ${computerNote}`);
    move ||= computerMove(g);
    if (token === turnToken && root.isConnected && G.state.flags.fourchess === gameState && gameState.game === g && move) makeMove(move);
  }

  function drawSetup() {
    const mode = el('select', { 'aria-label': 'Game mode', onchange: () => { modeChoice = mode.value; draw(); } });
    for (const [value, text] of [['standard', 'Standard'], ['vegas', 'Las Vegas'], ['pick', "Pick 'em"]]) mode.append(el('option', { value }, text));
    mode.value = modeChoice;
    const opponent = el('select', { 'aria-label': 'Opponent', onchange: () => { opponentChoice = opponent.value; draw(); } },
      el('option', { value: 'computer' }, 'Computer'), el('option', { value: 'local' }, 'Local two-player'));
    opponent.value = opponentChoice;
    app.append(el('label', {}, 'Mode', mode), el('label', {}, 'Opponent', opponent));
    const descriptions = {
      standard: 'Rook, queen, king, bishop on each back row.',
      vegas: 'Three random pieces from each standard chess set, plus a king. A fresh deal every game.',
      pick: 'Pick three pieces per side from its own standard set. The king stays in the third file.',
    };
    app.append(el('p', { class: 'fine' }, descriptions[modeChoice]));
    if (modeChoice === 'pick') {
      for (const side of opponentChoice === 'local' ? ['w', 'b'] : ['w']) {
        app.append(el('h4', {}, `${sideName(side)} pieces`));
        const row = el('div', { class: 'fc-picks' });
        for (let slot = 0; slot < 3; slot++) {
          const pick = el('select', { 'aria-label': `${sideName(side)} piece ${slot + 1}`, onchange: () => { rosters[side][slot] = pick.value; draw(); } });
          for (const type of Object.keys(SUPPLY)) {
            const trial = rosters[side].slice(); trial[slot] = type;
            pick.append(el('option', { value: type, disabled: !validRoster(trial) }, NAMES[type]));
          }
          pick.value = rosters[side][slot];
          row.append(pick);
        }
        app.append(row);
      }
      if (opponentChoice === 'computer') app.append(el('p', { class: 'fine' }, 'The computer picks its own three pieces.'));
    }
    app.append(el('button', { class: 'btn primary', onclick: start }, 'Start game'));
    if (saved.game) app.append(el('button', { class: 'btn', onclick: () => { setup = false; draw(); root.scrollTop = 0; } }, 'Resume game'));
    app.append(el('p', { class: 'fine' }, 'Cream moves first, toward rank 4. Standard chess moves, check, checkmate and stalemate. No castling, double pawn moves or en passant. Pawns promote to queen, rook, bishop or knight. Threefold repetition, fifty moves without a pawn move or capture, and bare kings are draws. Games are kept with your save.'));
    const legend = el('div', { class: 'fc-legend' });
    for (const type of ['R', 'Q', 'K', 'B', 'N', 'P']) legend.append(el('span', {}, pieceArt(type, 'w'), NAMES[type]));
    app.append(legend);
  }
  draw();
}

function injectCss() {
  if (document.getElementById('fourchess-css')) return;
  document.head.append(el('style', { id: 'fourchess-css' }, `
.fc-app{color:#f5e4ce}.fc-app h3{margin:4px 0;color:#f4c18c}.fc-sub{font-size:12px;margin:6px 0 10px;color:#e4c7af}
.fc-app label{display:block;margin:10px 0}.fc-app select{display:block;width:100%;margin-top:4px;background:#322335;color:#fff0dd;border:1px solid #ac8262;border-radius:6px;padding:8px;min-width:0}
.fc-picks{display:flex;gap:4px}.fc-picks select{width:33.33%;font-size:12px;padding:8px 2px}.fc-status{min-height:36px;font-weight:bold;font-size:14px}
.fc-board{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));width:min(100%,max(160px,calc(min(86vh,720px) - 220px)));margin:auto;border:5px solid #76513c;border-radius:8px;overflow:hidden;box-shadow:0 6px 16px #0006}
.fc-square{position:relative;display:grid;place-items:center;aspect-ratio:1;border:0;border-radius:0;padding:4px;background:#d9bd97;color:#30231d;cursor:pointer;min-width:0}
.fc-square.dark{background:#886d58}.fc-square:disabled{opacity:1;cursor:default}.fc-square.last{box-shadow:inset 0 0 0 3px #f4d18488}
.fc-square.selected{box-shadow:inset 0 0 0 4px #ffe394}.fc-square.legal::after{content:'';position:absolute;inset:8%;border:3px dashed #244e3b;border-radius:50%;pointer-events:none}
.fc-square:focus-visible{outline:3px solid #80dcff;outline-offset:-4px;z-index:1}.fc-coord{position:absolute;left:3px;top:2px;font-size:9px;color:#241a16}
.fc-piece{display:block;width:100%;max-width:70px;filter:drop-shadow(1px 3px 2px #24150c66)}.fc-piece svg{display:block;width:100%}
.fc-clay{fill:#f4dfbb;stroke:#ad8967;stroke-width:1.6;stroke-linejoin:round}.fc-piece.b .fc-clay{fill:#ae593f;stroke:#653527}
.fc-shadow{fill:#21130d;opacity:.23}.fc-detail{fill:none;stroke:#6c4734;stroke-width:2.5;stroke-linecap:round}.fc-eye{fill:#33221b;stroke:none}
.fc-mane{fill:none;stroke:#6c4734;stroke-width:4;stroke-linejoin:round}.fc-shine{fill:none;stroke:#fff1d2;stroke-width:2;stroke-linecap:round;opacity:.55}
.fc-legend{display:grid;grid-template-columns:repeat(6,1fr);gap:3px;font-size:10px;text-align:center}.fc-legend .fc-piece{width:100%;margin:auto}
.fc-promotion{display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin-top:8px}`));
}
