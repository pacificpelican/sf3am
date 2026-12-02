// Generated apps for the SF3AM Store. Each concept {id,name,icon,tagline,category,premise,persona,lines} is played by one of three small
// runtimes: "game" (a five-turn text adventure), "chat" (an in-character chat) and "oracle" (a one-tap generator).
// The AI writes the content when it is available; every runtime has a scripted fallback built from the concept's own `lines`.
import { G, el } from '../core.js';
import { ai } from '../ai.js';

const MAX_TURNS = 5;
const store = () => (G.state.flags.store ||= {});
const data = id => ((store().data ||= {})[id] ||= {});
const pick = a => a[Math.floor(Math.random() * a.length)];
const clip = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);
const lines = app => (app.lines && app.lines.length ? app.lines : ['...']);

/** Shortens to at most n characters, ending on a sentence boundary when there is one (else a word boundary with an ellipsis). */
const fit = (t, n) => (t.length <= n ? t : t.slice(0, n).match(/^.*[.!?](?=\s|$)/)?.[0] || t.slice(0, n).replace(/\s+\S*$/, '') + '…');

/** Small models wrap answers: "Sure! Here's one: "…"". Strips up to two filler lead-ins (ending in ! or :) and one pair of wrapping quotes. */
export function tidyLine(text) {
  let t = String(text || '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 2; i++) {
    const m = t.match(/^(?:sure|certainly|of course|absolutely|here(?:'s| is| are))\b[^!:]*[!:]\s+(?=\S)/i);
    if (!m) break;
    t = t.slice(m[0].length);
  }
  const q = t.match(/^["“'](.+)["”']$/);
  return (q ? q[1] : t).replace(/\s*#\w+/g, '').replace(/\s*\(?\bseed\b:?\s*\d+\)?\.?/gi, '').trim();
}
/** Adventure options often come back numbered ("Option 1: Raid the fridge"). */
export const tidyChoice = c => clip(typeof c === 'string' ? c : c?.text || c?.label, 80).replace(/^(?:option\s*[a-c0-9]+\s*[.):-]\s*|\d+\s*[.):-]\s*|[a-c][.)]\s+)/i, '');

/** Reads {scene, choices} from the model's JSON. Some models put "Choices: 1. … 2. …" inside the scene text and leave the array empty. */
export function parseTurn(j) {
  let scene = String(j.scene || ''), choices = Array.isArray(j.choices) ? j.choices : [];
  const at = scene.search(/\bchoices?\s*:/i);
  if (at >= 0) {
    if (!choices.length) choices = scene.slice(at).replace(/^[^:]*:/, '').split(/\n+|(?:^|\s)\d+[.)]\s+/);
    scene = scene.slice(0, at);
  }
  return { scene: clip(scene, 320), choices: choices.map(tidyChoice).filter(c => c.length > 1).slice(0, 3) };
}

export function renderGenApp(app, root) {
  const body = el('div', { class: 'ga' });
  root.append(
    el('div', { class: 'row', style: 'gap:10px;margin-bottom:8px' },
      el('span', { style: `font-size:26px;width:46px;height:46px;border-radius:13px;display:grid;place-items:center;background:${app.color}` }, app.icon),
      el('div', {}, el('b', {}, app.name), el('div', { class: 'fine', style: 'margin:0' }, app.tagline || ''))),
    body);
  ({ game: renderGame, chat: renderChat }[app.category] || renderOracle)(app, body, data(app.id));
}

// ------------------------------------------------------------------ chat
function renderChat(app, body, d) {
  d.log ||= [];
  const feed = el('div', { style: 'max-height:300px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin-bottom:8px' });
  const input = el('input', { type: 'text', maxlength: '160', placeholder: 'Say something…', style: 'flex:1;min-width:0' });
  const send = el('button', { class: 'btn small', type: 'button' }, 'Send');
  let busy = false;
  const draw = () => {
    feed.innerHTML = '';
    if (!d.log.length) feed.append(el('p', { class: 'fine' }, `Say hi to ${app.name}.`));
    for (const m of d.log) feed.append(el('div', { style: `align-self:${m.me ? 'flex-end' : 'flex-start'};max-width:85%;padding:6px 10px;border-radius:12px;background:${m.me ? 'var(--violet)' : 'rgba(255,255,255,.12)'};font-size:13px` }, m.t));
    feed.scrollTop = feed.scrollHeight;
  };
  const say = async () => {
    const text = clip(input.value, 160);
    if (!text || busy) return;
    busy = true; send.disabled = true; input.value = '';
    d.log.push({ me: true, t: text }); draw();
    const res = await ai.chat({
      system: `You are a character in a chat app called "${app.name}", set in San Francisco at 3 AM. Character: ${app.persona || app.tagline}. Stay in character and never mention apps or games. Reply in one or two short sentences, plain text. ${ai.tone}`,
      messages: d.log.slice(-8).map(m => ({ role: m.me ? 'user' : 'assistant', content: m.t })), max_tokens: 90, timeout: 9000,
    });
    d.log.push({ me: false, t: clip(res?.text, 220) || pick(lines(app)) });
    if (d.log.length > 24) d.log.splice(0, d.log.length - 24);
    busy = false; send.disabled = false;
    if (body.isConnected) { draw(); input.focus(); }
  };
  send.addEventListener('click', say);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') say(); });
  body.append(feed, el('div', { class: 'row' }, input, send));
  draw();
}

// ------------------------------------------------------------------ game
function renderGame(app, body, d) {
  let busy = false;
  const draw = () => {
    body.innerHTML = '';
    const run = d.run;
    if (!run) {
      body.append(el('p', { style: 'font-size:13px' }, app.premise || app.tagline), el('button', { class: 'btn primary', onclick: () => step(null) }, '▶ New game'));
      if (d.wins) body.append(el('p', { class: 'fine' }, `Finished ${d.wins} time${d.wins === 1 ? '' : 's'}.`));
      return;
    }
    body.append(el('p', { class: 'fine', style: 'margin:0 0 4px' }, `Turn ${Math.min(run.turn, MAX_TURNS)} of ${MAX_TURNS}`), el('p', { style: 'font-size:14px;line-height:1.4' }, run.scene));
    if (busy) body.append(el('p', { class: 'fine' }, 'Thinking…'));
    else if (run.end) body.append(el('p', { style: 'text-align:center;font-weight:800' }, 'The end.'), el('button', { class: 'btn primary', onclick: () => { d.run = null; draw(); } }, 'Play again'));
    else for (const c of run.choices) body.append(el('button', { class: 'btn', onclick: () => step(c) }, c));
  };
  async function step(choice) {
    if (busy) return;
    const run = d.run ||= { turn: 0, scene: '', choices: [], end: false, hist: [] };
    run.turn++; busy = true; draw();
    const prompt = choice ? `Turn ${run.turn} of ${MAX_TURNS}. The player chose: ${choice}` : `Begin the adventure. Turn 1 of ${MAX_TURNS}.`;
    const res = await ai.chat({
      system: `You run a short, funny text adventure in a phone app called "${app.name}". Premise: ${app.premise || app.tagline}. Reply ONLY with JSON: {"scene":"two short sentences","choices":["option","option","option"],"end":false}. Each scene under 260 characters, and choices are plain actions with no numbering. On turn ${MAX_TURNS} set "end" to true, write the ending, and use an empty choices list. ${ai.tone}`,
      messages: [...run.hist.slice(-6), { role: 'user', content: prompt }], json: true, max_tokens: 260, timeout: 12000,
    });
    const j = res && ai.parseJSON(res.text);
    const last = run.turn >= MAX_TURNS;
    if (j && j.scene) {
      const turn = parseTurn(j);
      run.scene = turn.scene;
      run.choices = turn.choices.length ? turn.choices : ['Press on', 'Try something else', 'Wait and see'];
      run.end = last || j.end === true;
      run.hist.push({ role: 'user', content: prompt }, { role: 'assistant', content: res.text.slice(0, 500) });
    } else {
      run.scene = `${pick(lines(app))} ${last ? 'Somehow, you make it through. Nobody will believe you.' : 'Something is about to happen.'}`;
      run.choices = ['Go left', 'Go right', 'Wait and see'];
      run.end = last;
      run.hist.push({ role: 'user', content: prompt });
    }
    if (run.hist.length > 12) run.hist.splice(0, run.hist.length - 12);
    if (run.end) d.wins = (d.wins || 0) + 1;
    busy = false;
    if (body.isConnected) draw();
  }
  draw();
}

// ------------------------------------------------------------------ oracle
function renderOracle(app, body, d) {
  d.hist ||= [];
  let busy = false;
  const draw = () => {
    body.innerHTML = '';
    body.append(el('button', { class: 'btn primary', disabled: busy || null, onclick: roll }, busy ? 'Working…' : '✨ Generate'));
    for (const [i, t] of d.hist.entries()) body.append(el('div', { style: `padding:8px 10px;margin:6px 0;border-radius:12px;background:rgba(255,255,255,.${i ? '06' : '14'});font-size:${i ? 12 : 14}px;opacity:${i ? 0.7 : 1}` }, t));
  };
  async function roll() {
    if (busy) return;
    busy = true; draw();
    const res = await ai.chat({
      system: `You power a one-tap generator in a phone app called "${app.name}" (${app.tagline}), set in San Francisco at 3 AM. Task: ${app.premise || app.tagline}. Write the result itself, never a description of the app. Output exactly one funny sentence, at most 140 characters, plain text, no quotes, no hashtags, no preamble. ${ai.tone}`,
      messages: [{ role: 'user', content: d.hist.length ? `Another one, different from these: ${d.hist.slice(0, 3).join(' / ')}` : 'Give me one.' }], max_tokens: 70, timeout: 9000,
    });
    const t = fit(tidyLine(res?.text), 160);
    d.hist.unshift(t.length >= 6 ? t : pick(lines(app)));
    if (d.hist.length > 5) d.hist.length = 5;
    busy = false;
    if (body.isConnected) draw();
  }
  draw();
}
