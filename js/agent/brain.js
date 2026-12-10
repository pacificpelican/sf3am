// The Helper agent: turns a typed request into a few game actions using the tiered AI client (ai.js), then keeps going
// (observe -> act -> observe) until the request is done, refused, or something goes wrong.
import { bus } from '../core.js';
import { ai } from '../ai.js';
import { storage } from '../storage.js';
import { runAction, observe, tick as tickJobs, halt, isAction } from './tools.js';
import { knownPlaces, resolvePlace } from './places.js';
import { insight, placeLine } from './phone.js';

export const AGENT_NAME = 'Karl';
const MAX_STEPS = 6, MAX_ACTIONS = 4, MAX_MSG = 3900;

/** Who is answering: the Helper app (Karl) or the Bloopy app from Bloopy Labs. They share the same actions and loop. */
export const PERSONAS = {
  karl: { name: AGENT_NAME, app: 'Helper', extra: '' },
  bloopy: {
    name: 'Bloopy', app: 'Bloopy',
    extra: `\nYou are a cheerful, adorable little monster mascot who calls the player "boss". Keep "say" chirpy and short ("Right away, boss!"). Also add "mood": one of happy, thinking, worried, sad, proud (how you feel about the result).`,
  },
};

const systemFor = p => `You are ${p.name}, the ${p.app} app on the player's phone in SF3AM, a game set in a simplified western San Francisco. You are the player's assistant for the whole game: answer questions about their phone, life and the city, operate the phone, and move their character.
Reply with ONE JSON object only: {"say":"short friendly reply, max 160 chars","actions":[...],"done":true}
- Work out what the request is about. Answer questions ("any texts?", "what's on tonight?", "is the bakery open?") in "say" from the Phone and Game state, with no actions. Use phone actions for phone things. Only travel when the player wants to go somewhere.
- "done":false means you must see results first (e.g. after check or info), then answer.
- If the request is outside the game or the actions (leaving San Francisco, real-world tasks, cheating, hurting people) set "refuse":true, say so politely, no actions.
- If vague, make a sensible choice. Ask a question (no actions) only when you truly cannot proceed.
Phone actions ({"do":name,...args}):
- check {what, from?}: read more: texts (from a contact), news, gossip, parties, goals, bag, apps, radio.
- info {place}: opening hours, open now, district and distance of a place.
- open_app {app}: open an installed phone app. install_app {app}: download an app from the SF3AM Store.
- send_text {to, message}: text a contact; the player confirms first.
- radio {station?, skip?, volume?}: Scaffold radio: station name or genre, skip:true for the next track, volume 0-100.
- hold {item}: take a bag item in hand ("nothing" puts it away). drop_item {item?}: drop it outdoors (asks first; it can be picked up again). use_item {item?}: use an item (eat, drink, flashlight...).
- photo {mode?}: photo of the scene now ("bw" = black and white), or mode "point" to open the camera for the player to aim.
World actions:
- taxi_to {place}: ride a robotaxi; for anything farther than ~250 m. walk_to {place}: walk to a place, nearby person or object.
- enter {place?}: go inside (only when asked to, or to get something from a shop). leave: exit the building or vehicle.
- talk {target?}, say {text}, choose {option}, end_dialogue: converse with a nearby person; choose by number or text.
- use {target?}: interact with a nearby object, door or person. press {button}: talk, act, stop or bag.
- waypoint {place}: map beacon. wait {seconds}: up to 20 s.
"place": a name ("Golden Gate Park", "home"), "goal" for the current Life Coach goal, or a kind (cafe, bar, park, gym...) optionally with a district ("cafe in Japantown").
Use 1-4 actions per turn. If you talked to someone or read something, include what it said in "say".
Examples:
take a robo taxi to Golden Gate Park -> {"say":"Calling a robotaxi.","actions":[{"do":"taxi_to","place":"Golden Gate Park"}],"done":true}
play some rock -> {"say":"Turning it up!","actions":[{"do":"radio","station":"rock"}],"done":true}
what should I do next? -> {"say":"Your goal: visit Bloopy Labs. Want a ride?","actions":[],"done":true}
drive me to Italy -> {"say":"That is out of the scope of what I can do for you.","refuse":true,"actions":[]}${p.extra}`;
for (const p of Object.values(PERSONAS)) if (systemFor(p).length > 3900) console.warn('[agent] system prompt exceeds the PHP proxy limit', p.name, systemFor(p).length);

let current = null;
let pending = null;  // a risky action (send_text) waiting for the player's "yes"
const memory = [];   // one-line summaries of earlier requests so "and then go home" works
const YES = /^\s*(y|yes|yeah|yep|yup|sure|ok|okay|confirm(ed)?|do it|send( it)?|go ahead|please do)\b/i;
const NO = /^\s*(n|no|nope|nah|cancel|don'?t|never ?mind|stop)\b/i;

/** Whether an AI engine is reachable at all (Ollama or a cloud key). */
export const online = () => storage.aiTier !== 'Fallback Mode';
export const running = () => !!current;
export const awaitingConfirm = () => (pending ? pending.question : null);
export function cancel() { if (current) current.cancelled = true; halt(); }
export const tick = dt => tickJobs(dt);

const reset = () => { cancel(); pending = null; };
bus.on('state:loaded', reset);
bus.on('game:start', reset);

const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '?' : String(s));
const bytes = s => new TextEncoder().encode(s).length;
/** First prompt: request, phone/life snapshot and body state, with as many well-known places as fit the proxy limit. */
function firstMessage(prompt) {
  const hit = resolvePlace(prompt);
  const hint = hit ? `Best match for the request in this game: ${placeLine(hit)}\n` : '';
  const earlier = memory.length ? `Earlier this session: ${memory.join(' | ')}\n` : '';
  const head = `${earlier}Player request: ${prompt}\n${hint}`;
  const tail = `\nPhone: ${JSON.stringify(insight())}\nGame state: ${JSON.stringify(observe())}`;
  const room = Math.min(900, MAX_MSG - bytes(head) - bytes(tail) - 16);
  return `${head}${room > 40 ? `Known places: ${knownPlaces(room)}` : ''}${tail}`;
}

const NOT_ACTIONS = new Set(['say', 'text', 'message', 'reply', 'mood', 'done', 'refuse']);  // reply keys a model may misuse
const READS = new Set(['check', 'info']);  // results the model should see before it answers

/** Small models drift from the schema; accept {"walk_to":"X"}, {"actions":["walk_to X"]} and {"action":"taxi_to","place":"X"}. */
function normalize(plan) {
  if (!plan || typeof plan !== 'object') return plan;
  let acts = Array.isArray(plan.actions) ? plan.actions : [];
  acts = acts.map(a => {
    if (typeof a === 'string') { const m = a.trim().match(/^([a-z_]+)[\s:(]+(.*?)\)?$/i); return m ? { do: m[1], place: m[2] } : { do: a.trim() }; }
    if (a && !a.do && a.action) return { ...a, do: a.action };
    return a;
  }).filter(a => a && typeof a === 'object');
  if (!acts.length) {
    for (const k of Object.keys(plan)) {
      if (NOT_ACTIONS.has(k) || !isAction(k)) continue;
      const v = plan[k];
      acts.push(v && typeof v === 'object' ? { do: k, ...v } : { do: k, place: v, target: v, text: v, option: v, seconds: v, button: v });
    }
    if (!acts.length && isAction(plan.do ?? plan.action)) acts.push({ ...plan, do: plan.do ?? plan.action });
  }
  return { ...plan, actions: acts };
}

async function ask(msgs, system) {
  for (let i = 0; i < 2; i++) {
    const res = await ai.chat({ system, messages: msgs, json: true, max_tokens: 500, timeout: 40000 });
    if (!res) return null;
    const plan = normalize(ai.parseJSON(res.text));
    if (plan && typeof plan === 'object') return plan;
    msgs = [...msgs, { role: 'assistant', content: res.text.slice(0, 500) }, { role: 'user', content: 'That was not valid JSON. Reply with one JSON object only, as specified.' }];
  }
  return { say: 'My wires got crossed. Could you rephrase that?', actions: [], done: true };
}

/** The observe -> act loop for one request; returns {outcome, spoken}. */
async function think(prompt, ui, ctx, system) {
  let msgs = [{ role: 'user', content: firstMessage(prompt) }], spoken = '';
  for (let step = 0; ; step++) {
    if (ctx.cancelled) return { outcome: 'cancelled', spoken };
    if (step >= MAX_STEPS) return { outcome: 'limit', spoken };
    ui.status('thinking?');
    const plan = await ask(msgs, system);
    if (ctx.cancelled) return { outcome: 'cancelled', spoken };
    if (!plan) return { outcome: 'offline', spoken };
    msgs = [...msgs, { role: 'assistant', content: JSON.stringify(plan).slice(0, 1500) }];
    if (ui.mood && plan.mood) ui.mood(String(plan.mood).toLowerCase());
    if (plan.say) { spoken = String(plan.say).slice(0, 220); ui.say(spoken); }
    const acts = Array.isArray(plan.actions) ? plan.actions.slice(0, MAX_ACTIONS) : [];
    if (plan.refuse) return { outcome: 'refused', spoken };
    if (!acts.length) return { outcome: 'done', spoken };
    const results = [];
    for (const a of acts) {
      if (ctx.cancelled) break;
      const { confirm, pending: action, ...r } = await runAction(a, ctx);
      results.push(r); ui.note(r);
      if (confirm) {
        pending = { action, question: confirm };
        spoken = `${confirm} (yes / no)`; ui.say(spoken);
        if (ui.mood) ui.mood('thinking');
        return { outcome: 'confirm', spoken };
      }
      if (!r.ok) break;
    }
    if (ctx.cancelled) return { outcome: 'cancelled', spoken };
    if (plan.done !== false && results.every(r => r.ok) && !results.some(r => READS.has(r.do))) return { outcome: 'done', spoken };
    msgs = [...msgs, { role: 'user', content: `Results: ${JSON.stringify(results)}\nGame state: ${JSON.stringify(observe())}\nFinish with "done":true (answer the player in "say"), or continue. If something failed, say so briefly or try another way.` }];
  }
}

/** Runs the action the player was asked to confirm ("yes"), or drops it ("no"). */
async function settle(asked, prompt, ui, ctx) {
  if (NO.test(prompt)) return 'Okay, I won\'t.';
  const r = await runAction(asked.action, { ...ctx, confirmed: true });
  ui.note(r);
  if (ui.mood) ui.mood(r.ok ? 'happy' : 'sad');
  return r.ok ? clip(r.note, 200) : `That did not work: ${clip(r.note, 180)}`;
}

/**
 * run(prompt, ui, who = 'karl') with ui = {say(text), status(text), note(result), end(outcome), mood?(name)} and who a key of PERSONAS.
 * outcome: 'done' | 'refused' | 'offline' | 'cancelled' | 'limit' | 'confirm' (a risky action waits for the player's yes/no).
 */
export async function run(prompt, ui, who = 'karl') {
  if (current) cancel();
  const ctx = { cancelled: false, status: t => ui.status(t) };
  const system = systemFor(PERSONAS[who] || PERSONAS.karl);
  current = ctx;
  let outcome = 'done', spoken = '';
  const asked = pending; pending = null;
  try {
    if (asked && (YES.test(prompt) || NO.test(prompt))) { spoken = await settle(asked, prompt, ui, ctx); ui.say(spoken); }
    else ({ outcome, spoken } = await think(prompt, ui, ctx, system));
  } catch (e) {
    console.error('[agent]', e); outcome = 'offline';
  } finally {
    halt();
    if (current === ctx) current = null;
  }
  memory.push(`"${prompt}" -> ${outcome}${spoken ? ': ' + spoken : ''}`.slice(0, 220));
  if (memory.length > 4) memory.shift();
  ui.end(outcome);
  return outcome;
}
