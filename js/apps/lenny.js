// LENNY: the half-finished desktop version of Bloopy at the Bloopy Labs computer. It only chats (it cannot drive the game yet);
// connecting your phone to it opens the Developer app (developer.js) where the real Bloopy can be installed.
import { G, el } from '../core.js';
import { openModal } from '../ui.js';
import { ai } from '../ai.js';
import { makeMonster, wireTyping } from './bloopy.js';

const D = () => G.data.startup?.lenny || {};
const pick = a => a[Math.floor(Math.random() * a.length)];
const GAME_REQUEST = /\b(take|go|walk|drive|taxi|robotaxi|find|call|enter|head|ride|bring|get me)\b/i;

async function answer(text) {
  const d = D();
  if (GAME_REQUEST.test(text)) return { text: d.unsupported || 'I cannot do that yet!', mood: 'worried' };
  const r = await ai.chat({ system: `${d.persona || ''} Reply in at most two short sentences, no emojis.`, messages: [{ role: 'user', content: text }], max_tokens: 70 });
  if (r && r.text) return { text: r.text.replace(/^["']|["']$/g, ''), mood: 'happy', ai: true };
  return { text: pick(d.quips || ['Right away, boss!']), mood: 'happy' };
}

export function openLenny() {
  const d = D(), mon = makeMonster();
  let busy = false, timer = 0;
  const note = el('div', { class: 'bl-note' }, 'Plug your phone in (press . at the computer) to install the real Bloopy.');
  const input = el('input', { class: 'bl-in', maxlength: 160, autocomplete: 'off', spellcheck: 'false', placeholder: 'Ask LENNY anything…' });
  const send = async () => {
    const v = input.value.trim(); if (!v || busy) return;
    input.value = ''; busy = true;
    mon.setMood('happy'); mon.say(pick(d.ack || ['Right away, boss!']), 0);
    timer = setTimeout(() => mon.setMood('thinking'), 700);
    const r = await answer(v);
    clearTimeout(timer); busy = false;
    mon.setMood(r.mood); mon.say(r.text, 9000);
  };
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') send(); });
  wireTyping(input, mon, { busy: () => busy });
  const body = el('div', { class: 'bl bl-lenny' },
    el('div', { class: 'bl-head' }, el('span', {}, 'LENNY // ALPHA 0.3'), el('span', { class: 'bl-state' }, 'UNFINISHED')),
    el('div', { class: 'bl-box' }, input, el('button', { class: 'bl-btn', type: 'button', title: 'Send', onclick: send }, '➤')),
    mon.root, note);
  openModal('💻 LENNY', body, { buttons: [{ label: 'Close' }], onClose: () => { clearTimeout(timer); mon.dispose(); } });
  mon.setMood('happy'); mon.say(d.greet || 'Hi boss!', 8000);
  setTimeout(() => input.focus({ preventScroll: true }), 80);
}
