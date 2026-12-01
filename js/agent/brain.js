// The Helper agent: turns a typed request into a few game actions using the tiered AI client (ai.js), then keeps going
// (observe -> act -> observe) until the request is done, refused, or something goes wrong.
import { bus } from '../core.js';
import { ai } from '../ai.js';
import { storage } from '../storage.js';
import { runAction, observe, tick as tickJobs, halt, isAction } from './tools.js';
import { knownPlaces, resolvePlace } from './places.js';

export const AGENT_NAME = 'Karl';
const MAX_STEPS = 6, MAX_ACTIONS = 4;

/** Who is answering: the Helper app (Karl) or the Bloopy app from Bloopy Labs. They share the same actions and loop. */
export const PERSONAS = {
  karl: { name: AGENT_NAME, app: 'Helper', extra: '' },
  bloopy: {
    name: 'Bloopy', app: 'Bloopy',
    extra: `\nYou are a cheerful, adorable little monster mascot who calls the player "boss". Keep "say" chirpy and short ("Right away, boss!"). Also add "mood": one of happy, thinking, worried, sad, proud (how you feel about the result).`,
  },
};

const systemFor = p => `You are ${p.name}, the ${p.app} app on the player's phone in SF3AM, a game set in a simplified western San Francisco. The player types requests and you carry them out by controlling the player's character with actions.
Reply with ONE JSON object only: {"say":"short friendly reply, max 140 chars","actions":[...],"done":true}
- "done":true means nothing more is needed after these actions. Use "done":false if you must see how things turned out first.
- If the request is impossible or outside the game (leaving San Francisco, other cities or countries, flying, real-world tasks, cheating, hurting people, anything the actions cannot do) set "refuse":true, politely say so in "say" (e.g. "That is out of the scope of what I can do for you."), and give no actions.
- If the request is vague, make a sensible choice. Only ask a question in "say" (no actions) when you truly cannot proceed.
Actions ({"do":name, ...args}):
- taxi_to {place}: call a robotaxi, get in and ride to the place. Use it for anything farther than ~250 m.
- walk_to {place}: walk to a place, a nearby person or object.
- enter {place?}: walk to a building and go inside. Only use it when the player asked to go inside or to get something from a shop; omit place only for the nearest door.
- leave: exit the current building, or get out of a vehicle.
- talk {target?}: walk up to a nearby person (by name) and start a conversation.
- say {text}: type a line to the person in the open conversation.
- choose {option}: pick a dialogue option by its number (1-based) or its text.
- end_dialogue: close the conversation.
- use {target?}: walk up to a nearby object, door or person and press the interact button on it.
- press {button}: talk, act, stop or bag, like the on-screen buttons.
- waypoint {place}: put a waypoint beacon on the map.
- wait {seconds}: wait up to 20 s.
"place" is the name the player used, such as "Golden Gate Park", "Painted Ladies", "Haight Street Flat" or "home"; a kind word such as cafe, bar, bakery, park, hotel, gym, library or museum picks the nearest one, optionally with a district ("cafe in Japantown").
Use 1-4 actions per turn and only the actions listed. After your actions run you get their results and the new game state; continue if needed. If you talked to someone, include what they said in "say" when you finish.
Examples:
Player request: take a robo taxi to Golden Gate Park
{"say":"ok, calling a robotaxi","actions":[{"do":"taxi_to","place":"Golden Gate Park"}],"done":true}
Player request: get me a coffee
{"say":"Heading to the closest cafe.","actions":[{"do":"walk_to","place":"cafe"},{"do":"enter"}],"done":true}
Player request: drive me to Italy
{"say":"That is out of the scope of what I can do for you.","refuse":true,"actions":[]}${p.extra}`;
for (const p of Object.values(PERSONAS)) if (systemFor(p).length > 3900) console.warn('[agent] system prompt exceeds the PHP proxy limit', p.name, systemFor(p).length);

let current = null;
const memory = [];   // one-line summaries of earlier requests so "and then go home" works

/** Whether an AI engine is reachable at all (Ollama or a cloud key). */
export const online = () => storage.aiTier !== 'Fallback Mode';
export const running = () => !!current;
export function cancel() { if (current) current.cancelled = true; halt(); }
export const tick = dt => tickJobs(dt);

bus.on('state:loaded', cancel);
bus.on('game:start', cancel);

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
      if (k === 'say' || !isAction(k)) continue;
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

/**
 * run(prompt, ui, who = 'karl') with ui = {say(text), status(text), note(result), end(outcome), mood?(name)} and who a key of PERSONAS.
 * outcome: 'done' | 'refused' | 'offline' | 'cancelled' | 'limit'.
 */
export async function run(prompt, ui, who = 'karl') {
  if (current) cancel();
  const ctx = { cancelled: false, status: t => ui.status(t) };
  const system = systemFor(PERSONAS[who] || PERSONAS.karl);
  current = ctx;
  let outcome = 'done', spoken = '';
  try {
    const hit = resolvePlace(prompt);
    const hint = hit ? `Best match for the request in this game: "${hit.name}" (${hit.kind})\n` : '';
    const earlier = memory.length ? `Earlier this session: ${memory.join(' | ')}\n` : '';
    let msgs = [{ role: 'user', content: `${earlier}Player request: ${prompt}\n${hint}Known places: ${knownPlaces(900)}\nGame state: ${JSON.stringify(observe())}` }];
    for (let step = 0; ; step++) {
      if (ctx.cancelled) { outcome = 'cancelled'; break; }
      if (step >= MAX_STEPS) { outcome = 'limit'; break; }
      ui.status('thinking…');
      const plan = await ask(msgs, system);
      if (ctx.cancelled) { outcome = 'cancelled'; break; }
      if (!plan) { outcome = 'offline'; break; }
      msgs = [...msgs, { role: 'assistant', content: JSON.stringify(plan).slice(0, 1500) }];
      if (ui.mood && plan.mood) ui.mood(String(plan.mood).toLowerCase());
      if (plan.say) { spoken = String(plan.say).slice(0, 220); ui.say(spoken); }
      const acts = Array.isArray(plan.actions) ? plan.actions.slice(0, MAX_ACTIONS) : [];
      if (plan.refuse) { outcome = 'refused'; break; }
      if (!acts.length) break;
      const results = [];
      for (const a of acts) {
        if (ctx.cancelled) break;
        const r = await runAction(a, ctx);
        results.push(r); ui.note(r);
        if (!r.ok) break;
      }
      if (ctx.cancelled) { outcome = 'cancelled'; break; }
      if (plan.done !== false && results.every(r => r.ok)) break;
      msgs = [...msgs, { role: 'user', content: `Results: ${JSON.stringify(results)}\nGame state: ${JSON.stringify(observe())}\nFinish with "done":true, or continue. If something failed, say so briefly or try another way.` }];
    }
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
