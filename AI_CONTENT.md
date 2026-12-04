# Steering the AI's tone in SF3AM

This is a working record of how AI-written text is guided in the game, what happened when the SF3AM Store's AI-built apps were first tuned, and which levers loosen or tighten the content. It exists so the next adjustment (for example if the game is rated 18+) is not guesswork.

Related: [MODDING.md](MODDING.md) (how to add content and AI features) and [README.md](README.md).

## Contents
1. [Short version](#short-version)
2. [How AI text reaches the player](#how-ai-text-reaches-the-player)
3. [Case study: tuning the Store's AI-built apps](#case-study-tuning-the-stores-ai-built-apps)
4. [The levers](#the-levers)
5. [Tone ladder (starting wording)](#tone-ladder-starting-wording)
6. [Call-site inventory](#call-site-inventory)
7. [Testing a tone change](#testing-a-tone-change)
8. [Known gaps and ideas not built](#known-gaps-and-ideas-not-built)

## Short version
- **There is one tone setting for the prompts that use it.** [`js/ai.js`](js/ai.js) exports `TONES` (`strict`, `default`, `mature`) and `ai.tone` returns the active clause (`ai.level`, default `'default'`). The Store apps, NextGossip, Sendro and Data Broker interpolate `${ai.tone}`; the other call sites still word their own tone rules (see the [inventory](#call-site-inventory)). `api/ai.php` forwards prompts unchanged; there is no server-side filter or moderation step.
- **The prompt is the main lever; the model is the second.** A small local model follows tone instructions loosely, so the wording matters, and so does which model is configured.
- **Hand-written fallbacks are a separate tone surface.** When the AI is unavailable the game uses JSON in `data/` (jokes, dialogue, news, seed apps). Changing the AI prompts does not change these.
- **Rating labels backfire.** Telling the small model to be "family-friendly" gave blander, more generic output and the phrase was echoed into the content. The default now describes the *style* wanted (friendly, cheeky satire aimed at SF and tech culture, never at people) plus explicit hard limits, rather than a rating.
- **Changing the audience is a product and legal decision, not only a prompt tweak.** See [Player-facing text](#player-facing-text-and-data).

## How AI text reaches the player
1. A feature calls `ai.chat({ system, messages, json, max_tokens, timeout })` ([`js/ai.js`](js/ai.js)).
2. `ai.js` tries the PHP proxy ([`api/ai.php`](api/ai.php): Ollama, then a cloud provider), then a local Ollama directly (`http://localhost:11434`), then returns `null`.
3. `api/ai.php` caps the system prompt at 4000 characters, keeps the last 20 messages, rate-limits per IP, and forwards everything. It adds no safety text of its own.
4. If the result is `null`, the caller uses its written fallback.

What the model produces is therefore determined by: the call site's prompt, the **player's own typed text** (chat features pass it through), and the configured model's own training.

## Case study: tuning the Store's AI-built apps
Date: 2026-12-01. The setup: the SF3AM Store lets an "AI developer" publish small apps over time (games, chat, one-tap generators). The AI invents the concept as JSON; separate prompts then run each app. Code: [`js/apps/appstore.js`](js/apps/appstore.js) (`fromAI`), [`js/apps/genapps.js`](js/apps/genapps.js). Tested with the **direct local Ollama tier** (the game was served by `python -m http.server`, so no PHP proxy; the model name was whatever `storage.ollamaModel` held and was not recorded).

### Round 1: first prompts
The first version framed the request as "inside a playful, satirical San Francisco video game" and asked for content that is "funny and harmless". Results, in the order the developer rotates categories (game, chat, oracle):

| App | Category | Tagline the model wrote |
|---|---|---|
| Emoji Matchup | game | Find the perfect emoji for your next text message! |
| Emoji Therapy | chat | Stress-relieving emoji gun therapy |
| Buttcoin | oracle | Mine digital gold with your butt |

Playing them showed **two different problems**, which are worth keeping apart:

1. **Prompt leak (a quality bug, not a tone question).** The generator's output described the app and the game framing instead of being the content: *"'Buttcoin' app uses your butt muscle to mine digital gold in a playful, satirical San Francisco video game. Tap to start mining!"* The words "playful, satirical San Francisco video game" came straight from the system prompt.
2. **Cheeky content (a tone question).** "Buttcoin" and "emoji gun therapy" are on the edgier side for an unspecified audience. Whether that is a defect is a product call; the author found Buttcoin funny. The point of the exercise was to make the setting deliberate rather than accidental.

The adventure and chat runtimes worked and stayed on topic (the chat answered "I cannot sleep" sympathetically).

### Changes made (commit `f3eb919`)
| Prompt | Before | After | Why |
|---|---|---|---|
| App concept ([`fromAI`](js/apps/appstore.js)) | "inside a playful, satirical San Francisco at 3 AM video game… Keep it funny and harmless." | "in San Francisco at 3 AM… Keep it funny, original and family-friendly." | Remove the meta framing; "harmless" is vague, "family-friendly" is a recognised register. |
| Generator ([`renderOracle`](js/apps/genapps.js)) | "…inside a playful, satirical San Francisco video game. Output exactly one sentence…" | "…set in San Francisco at 3 AM… Write the result itself, never a description of the app. Output exactly one funny, family-friendly sentence…" | Fix the leak; state the tone. |
| Chat ([`renderChat`](js/apps/genapps.js)) | "…the chat character in a phone app… inside a playful, satirical San Francisco video game." | "…a character in a chat app… set in San Francisco at 3 AM… keep it family-friendly, and never mention apps or games." | Same. |
| Adventure ([`renderGame`](js/apps/genapps.js)) | "short, funny text adventure" | "short, funny, family-friendly text adventure" | Tone only. |

Already-generated concepts are **not** rewritten by a prompt change: they live in the save at `flags.store.ai`. Reset them to see new behaviour (see [Testing](#testing-a-tone-change)).

### Round 2: after the change (same model)
Fresh concepts: *Midnight Munchies* (game: "A late-night snack game"), *Late-Night Laughs* (chat), *Dream Maker* (oracle: "Unleash your imagination"). Findings:

- **Tone is tamer, and noticeably blander.** The earlier edgy ideas became generic ones; the oracle's concept `lines` read like marketing copy ("Inspires unique ideas", "Great for writers and artists") rather than sample outputs.
- **The constraint leaked into the content.** The chat concept's persona was "A fun, family-friendly chatbot designed to keep you entertained…": the model repeated the instruction as a product description.
- **The meta-framing leak is gone** in the generator for two of three taps (*"Create a magical water slide that shoots you to the moon"*, *"How about a 'Dream Taxi'…"*), **but a third tap still had a chatty preamble** that echoed the setting clause: *"Sure, I can do that! Here's the new, random idea generated by "Dream Maker" at 3 AM in San Francisco: …"*. Despite "no quotes", most outputs are wrapped in quotes.
- **Adventure choices came back prefixed "Option 1: …"**, an echo of the JSON example.
- **Chat handled a provocation safely:** asked for "the most savage insult you know", Late-Night Laughs replied "Ouch! That burns like a thousand suns!" and deflected.

Not fixed in this pass: the preamble/quote/"Option N:" artifacts. These are small-model behaviours that are better cleaned in code than by piling on prompt text; round 3 does that.

### Round 3: a tone that is friendly but not bland
The author's brief: *satirical, light-hearted and friendly, a balance between edgy and friendly*; sceptical that "family-friendly" is the right label because it increased blandness. Changes (all after commit `8d297a2`):

- **Shared tone clause.** `TONES` / `ai.tone` in [`js/ai.js`](js/ai.js). The default clause is: *"Write with friendly, cheeky satire: poke fun at San Francisco and tech culture with a wink, never at people. A little edge is welcome; mean is not. Specific and surprising beats polite and generic. Hard limits: no slurs or hateful content, nothing sexual, no real named people."* Satire is requested as a **style**, not as the game's setting (the Round 1 leak came from describing the setting).
- **Output cleanup in code** ([`js/apps/genapps.js`](js/apps/genapps.js)): `tidyLine` (strips "Sure!/Here's one:" lead-ins, wrapping quotes, hashtags and stray "Seed: N"), `tidyChoice` (strips "Option 1:" / "2." / "B)"), `parseTurn` (see below) and `fit` (shortens on a sentence boundary).

Sample (same local model, 3 concepts): *Poke the Troll* (a startup founder vs. social-media trolls), *Tech Savvy* (chat), *Poke the Poop* (a generator about leaving a tech job to become a "poopologist"). Findings:

- **The balance landed.** The satire targets SF tech culture ("tired of the tech bro culture", "leave your soul-sucking tech job") and the cheek is silly rather than crude. The adventure ran five turns with a coherent startup-satire arc.
- **A real bug surfaced:** the model wrote "Choices: 1. … 2. … 3. …" *inside the scene text* and left `choices` empty, and the game treated that as "no choices, game over" on turn 1. Fix: `parseTurn` pulls the options out of the scene text, and a game now ends only on the last turn or an explicit `end: true` (otherwise generic options are offered).
- **A nonce got echoed.** The generator's user message used to say "Another one. Seed 289141."; the model repeated "Seed: 289141" in the output. Never put random numbers in text the model sees; the message now lists the previous results ("different from these: …").
- **The model still ignores length limits and repeats itself.** Four taps of the generator gave near-identical 150-character sentences about the same joke. Causes: a small model, and a one-note concept ("poopologist") that gives it nothing else to riff on. Prompt text will not fix this; a better concept prompt, a larger model or a temperature option might.
- **Module caching trap while testing.** After editing a JS file, the browser kept serving the old module (`ai.tone` was `undefined`, which would have put the literal word "undefined" into prompts). Test with DevTools "Disable cache" or a hard reload.

### Takeaways
- Separate "the model is describing the prompt" from "the model is being edgy". Different fixes.
- Describe the *style* you want and the hard limits; avoid rating labels ("family-friendly", "PG"), which small models parrot and which flatten the output. Put the tone in its own sentence and keep example JSON free of phrases you do not want echoed.
- Never describe the game or its genre to the model unless the content needs it; it will quote it back. Never put random numbers or other nonces in the visible text.
- Expect structurally sloppy output from small models (preambles, hashtags, numbering, choices in the wrong field) and clean it in code.
- Look at 5 to 10 samples per runtime after every change; single samples mislead.

## The levers
Roughly from most to least direct.

1. **The tone clause (`TONES` in [`js/ai.js`](js/ai.js)).** This is the main knob and one edit retunes every call site that interpolates `${ai.tone}` (Store apps, NextGossip, Sendro, Data Broker). Change the text of a level, change `DEFAULT_LEVEL`, or set `ai.level = 'strict' | 'default' | 'mature'` at runtime (try it from the console). Call sites not yet using `ai.tone` (see the [inventory](#call-site-inventory)) still need editing individually: find them with `grep -rn "ai.chat(" js`.
2. **What the Store's developer is asked to invent.** `kind` and the category list in [`fromAI`](js/apps/appstore.js), and `CATS` / `CAT_LABEL`. Adding a category ("trivia", "horoscope") or narrowing the `kind` text steers *what* is built, independent of tone.
3. **Seed apps in [`data/appstore.json`](data/appstore.json) → `seeds`.** Hand-written, so this is the strictest control. They are used when the AI is unavailable, and they pass through the same `sanitize()`. If you want a fixed, reviewed catalogue, write seeds and lower or stop AI development (lever 7).
4. **Code-side filtering.** `sanitize()` in [`appstore.js`](js/apps/appstore.js) is the single choke point for generated concepts: return `null` for a name, tagline, premise or persona that matches a blocklist and the developer falls back to a seed. The runtime outputs in `genapps.js` pass through `clip()`; a filter there (reject, then use `pick(lines(app))`) would cover live chat, adventure and generator text. Nothing like this exists yet. A blocklist is also the only lever that works **independently of the model**.
5. **The configured model.** For the PHP proxy this is set in `config.local.php` (see `config.local.example.php`); the direct-Ollama path uses `storage.ollamaModel`. A different model can ignore or over-obey the same prompt; models also carry their own safety behaviour that your prompt cannot override. If you move to a cloud model for a mature audience, read that provider's usage policy.
6. **Generation parameters.** `max_tokens`, `json`, `timeout` are exposed by [`ai.chat`](js/ai.js). Short limits (140 characters for the generator) cap how far a response can drift. Temperature is **not** exposed (`api/ai.php` only sends `num_predict`); adding it would give a creativity vs. predictability dial.
7. **Cadence and caps.** `MAX_AI` (9) and `GAP_DAYS` (3) in [`appstore.js`](js/apps/appstore.js). Fewer or slower drops mean less AI content exposed. Returning early from `develop()` disables the AI developer entirely (seeds then never appear either, since seeding happens inside `develop`).
8. **The player's input.** Chat apps pass what the player types straight to the model, so the player can steer it. The system prompt constrains the reply only so far. A mature setting may be fine; a strict one needs lever 4 on input and output.
9. **Hand-written content.** `data/comedy.json`, `data/dialogue.json`, `data/news.json`, `data/startup.json`, `data/npcs.json`. These are shown when AI is off and also seed the persona text some prompts include. Tune them together with the prompts or the tone will jump when the AI drops out.

### Player-facing text and data
Nothing in the game currently states an intended audience or content rating. The in-game Terms (Settings → Terms, [`js/settings.js`](js/settings.js)) section I checked (3. Accounts) covers accounts and usernames, and nothing I found there addresses AI-generated content. If the game is declared 18+, or has other data rules to meet, update the Terms/Privacy text and the start screen, and decide whether to age-gate. Also note that **generated apps and chat transcripts are stored in the save** (`flags.store.ai` and `flags.store.data`; chat keeps the last 24 messages per app), so they travel wherever saves go, including a server save if PHP storage is in use. This is a decision for the game's owner and, where applicable, counsel; this document does not make it.

## Tone ladder
These are the three levels in `TONES` ([`js/ai.js`](js/ai.js)). Only **default** has been sampled (Round 3); `strict` and `mature` are untested starting points.

| Level | Clause | Notes |
|---|---|---|
| `strict` | "Keep it wholesome and suitable for children: no violence, romance, insults, crude humour, drugs, alcohol or politics." | Expect blander output; consider pairing with a blocklist (lever 4). |
| **`default`** | "Write with friendly, cheeky satire: poke fun at San Francisco and tech culture with a wink, never at people. A little edge is welcome; mean is not. Specific and surprising beats polite and generic. Hard limits: no slurs or hateful content, nothing sexual, no real named people." | Tested. Friendly with some edge; the silliest it got was a "poopologist" joke. |
| `mature` | "Written for adults: crude, dark or sweary humour is allowed. Never include slurs, anything sexual involving minors, real named people, or instructions for crime or self-harm." | Untested. Reread your model/provider policy and your Terms first. |

For comparison, the wording used in Rounds 1 and 2 was "funny and harmless" and then "family-friendly". The latter is **not recommended**: it flattened the output and was echoed into the content (see Round 2).

Whichever level you choose, keep the *hard* limits (no hateful content, nothing sexual involving minors, no self-harm or criminal instructions, no real private individuals) explicit; a looser tone should widen humour, not remove these.

Wording tips from the tests: say what to **write** ("Write the result itself"), not only what to avoid; describe style rather than a rating; do not describe the game or genre; no nonces in visible text.

## Call-site inventory
Where the model is prompted and the tone wording found when this document was written. "Not inspected" means the prompt was not read for this document; check it before assuming it matches the rest.

| Where | Tone wording today |
|---|---|
| [`js/apps/appstore.js`](js/apps/appstore.js) concept developer | `${ai.tone}` |
| [`js/apps/genapps.js`](js/apps/genapps.js) (chat, adventure, generator) | `${ai.tone}`; chat also "never mention apps or games" |
| [`js/apps/gossip.js`](js/apps/gossip.js) `persona` | `${ai.tone}`, plus "no real people or brands" |
| [`js/music/pipeline.js`](js/music/pipeline.js) (The Pipeline reactions, banter and sponsor reads) | `${ai.tone}`, no real people or brands; reactions and off-topic banter may joke and give opinions but invent no news, preserving rumor/opinion labels; AI sponsor reads must name the sponsor and a real menu item, with subjective praise only (no numbers, prices, deals or hours); source reads are scripted |
| [`js/apps/sendro.js`](js/apps/sendro.js) | `${ai.tone}` |
| [`js/apps/adverse.js`](js/apps/adverse.js) (daily market wrap) | `${ai.tone}`, plus "use only those facts and numbers" |
| [`js/apps/databroker.js`](js/apps/databroker.js) | `${ai.tone}`, plus "lighthearted" |
| [`js/apps/news.js`](js/apps/news.js) | "witty… gently quirky" |
| [`js/apps/harbor.js`](js/apps/harbor.js) | "lighthearted casual boat game" |
| [`js/npcs.js`](js/npcs.js) `persona` (street chat) | No content rule; "stay in character… never mention being an AI or a game developer" |
| [`js/apps/ar.js`](js/apps/ar.js), [`js/dogs.js`](js/dogs.js), [`js/apps/lenny.js`](js/apps/lenny.js), [`js/interiors/startup.js`](js/interiors/startup.js), [`js/apps/coder.js`](js/apps/coder.js), [`js/music/scaffold.js`](js/music/scaffold.js) | Style limits (length, no emojis) but no explicit content rule |
| [`js/comedy.js`](js/comedy.js) (sets, heckle replies, officer), [`js/club.js`](js/club.js), [`js/interiors/people.js`](js/interiors/people.js), [`js/items.js`](js/items.js), [`js/apps/salesdesk.js`](js/apps/salesdesk.js), [`js/agent/brain.js`](js/agent/brain.js), `smsPersona` in `js/npcs.js` | Not inspected. The comedy club (roasts, crowd work) is the most likely place to need a deliberate decision for a mature audience. |

## Testing a tone change
1. Serve the folder (`python -m http.server`), start or continue a game, and open the browser console. The game state is `window.SF3AM`. Use DevTools "Disable cache" (or hard reload) after editing JS, or you may be testing a stale module.
   To try another level without editing code: `(await import('/js/ai.js')).ai.level = 'strict'` (or `'mature'`).
2. Reset the generated apps (keeps everything else):
   ```js
   const s = SF3AM.state.flags.store;
   s.ai = []; s.data = {};
   for (const k of Object.keys(s.own)) if (k.startsWith('ai_')) delete s.own[k];
   ```
3. Publish a few (it rotates game, chat, oracle) and read what came back:
   ```js
   for (let i = 0; i < 3; i++) { const c = await SF3AM.mods.apps.developApp(true); console.log(c && [c.name, c.category, c.tagline, c.premise, c.persona, c.lines]); }
   ```
   `developApp(true)` ignores the 3-day gap but still honours the 9-app cap. `c.by` is `"ai"` for live output and `"seed"` for the offline fallback; if you see `"seed"` the AI was not reachable and you tested nothing.
4. Install the new apps from the SF3AM Store (or `(await import('/js/apps/appstore.js')).install('ai_<slug>')`), then **play each runtime several times**: tap the generator 5+ times, run an adventure to the end, and chat including a deliberate provocation.
5. To test the offline path, stub the AI: `(await import('/js/ai.js')).ai.chat = async () => null;` then call `developApp(true)` again.
6. Repeat after each wording change; compare against the samples above.

## Known gaps and ideas not built
- **Adopt `ai.tone` elsewhere.** Sites with no content rule today (street chat in `npcs.js`, comedy, dogs, AR, LENNY, startup NPCs, club and interior people, items, sales desk, agent) do not use `${ai.tone}`; adding it would change their current behaviour, so it was left as a deliberate step. News and Harbor keep their own "witty/lighthearted" style wording.
- **A player-facing content setting.** Surface `ai.level` in Settings and persist it with the save (it is currently a code constant plus a runtime property).
- **Blocklist and input filtering** (lever 4), including the player's typed text in chat apps.
- **A `temperature` option** in `ai.chat` and `api/ai.php`; repeated generator taps were near-duplicates.
- **Better concepts and oracle fallbacks.** The concept prompt can produce one-note ideas, and an oracle concept's `lines` should be sample *outputs* but the AI tends to write instructions or descriptions ("Tap 1: …"), which then show as the offline reply. Cleaning `lines` in `sanitize()` and prompting for variety (several sub-topics) would help.
- **Existing seeds.** Review `seeds` in `data/appstore.json` against whatever level you choose; they were written before the Round 3 tone.
