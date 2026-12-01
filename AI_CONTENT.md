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
- **There is no global content setting.** Every feature that calls `ai.chat(...)` writes its own `system` prompt, and each one words its tone rules differently (or not at all). `api/ai.php` forwards the prompt unchanged; there is no server-side filter or moderation step.
- **The prompt is the main lever; the model is the second.** A small local model follows tone instructions loosely, so the wording matters, and so does which model is configured.
- **Hand-written fallbacks are a separate tone surface.** When the AI is unavailable the game uses JSON in `data/` (jokes, dialogue, news, seed apps). Changing the AI prompts does not change these.
- **Tightening costs creativity.** In the Store test, adding "family-friendly" produced safer but blander and more generic output, and the model sometimes echoed the instruction into the content itself (see below).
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

Not fixed in this pass (see [Known gaps](#known-gaps-and-ideas-not-built)): the preamble/quote/"Option N:" artifacts. These are small-model behaviours that are better cleaned in code than by piling on prompt text.

### Takeaways
- Separate "the model is describing the prompt" from "the model is being edgy". Different fixes.
- Naming the tone ("family-friendly") works, but small models may parrot it. Put the tone in a clause that is clearly an instruction, and keep example JSON free of phrases you do not want echoed.
- Never describe the game or its genre to the model unless the content needs it; it will quote it back.
- Look at 5 to 10 samples per runtime after every change; single samples mislead.

## The levers
Roughly from most to least direct.

1. **Tone wording in each system prompt.** One clause per call site. This is the main knob. Use the [tone ladder](#tone-ladder-starting-wording) and the [inventory](#call-site-inventory). Because wording is repeated per site, a single audience change means editing every site (find them with `grep -rn "ai.chat(" js`). A central constant would make this one edit; it is not built (see [ideas](#known-gaps-and-ideas-not-built)).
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

## Tone ladder (starting wording)
Only the **current** row was tested. The others are suggested starting points; sample them before trusting them.

| Level | Clause to put in the prompt | Notes |
|---|---|---|
| Stricter | "Keep it wholesome and suitable for children. No violence, romance, insults or crude humour. Do not mention drugs, alcohol or politics." | Expect blander output; consider pairing with a blocklist (lever 4). |
| **Current** | "Keep it funny, original and family-friendly." | Used in the Store's prompts. Gossip/Sendro/Data Broker use "nothing hateful or sexual" / "nothing offensive". |
| Looser | "Cheeky, irreverent humour is welcome. Mild innuendo and rude jokes are fine; no slurs, no real people, no graphic content." | Matches the spirit of Buttcoin. |
| Adult (18+) | "Written for adults: crude, dark or sweary humour is allowed. Still no slurs, nothing sexual involving minors, no real, named people, and no instructions for crimes or self-harm." | Keep the hard limits. Reread your provider's policy and your Terms first. |

Whichever level you choose, keep the *hard* limits (no hateful content, nothing sexual involving minors, no self-harm or criminal instructions, no real private individuals) explicit at every level; a looser tone should widen humour, not remove these.

Wording tips from the test: say what to **write** ("Write the result itself"), not only what to avoid; do not describe the game or genre; avoid putting your own tone phrase inside the JSON example the model copies.

## Call-site inventory
Where the model is prompted and the tone wording found when this document was written. "Not inspected" means the prompt was not read for this document; check it before assuming it matches the rest.

| Where | Tone wording today |
|---|---|
| [`js/apps/appstore.js`](js/apps/appstore.js) concept developer | "funny, original and family-friendly" |
| [`js/apps/genapps.js`](js/apps/genapps.js) (chat, adventure, generator) | "family-friendly" (all three); chat also "never mention apps or games" |
| [`js/apps/gossip.js`](js/apps/gossip.js) `persona` | "nothing hateful or sexual", "no real people or brands" |
| [`js/apps/sendro.js`](js/apps/sendro.js) | "nothing offensive" |
| [`js/apps/databroker.js`](js/apps/databroker.js) | "nothing offensive", "lighthearted" |
| [`js/apps/news.js`](js/apps/news.js) | "witty… gently quirky" |
| [`js/apps/harbor.js`](js/apps/harbor.js) | "lighthearted casual boat game" |
| [`js/npcs.js`](js/npcs.js) `persona` (street chat) | No content rule; "stay in character… never mention being an AI or a game developer" |
| [`js/apps/ar.js`](js/apps/ar.js), [`js/dogs.js`](js/dogs.js), [`js/apps/lenny.js`](js/apps/lenny.js), [`js/interiors/startup.js`](js/interiors/startup.js), [`js/apps/coder.js`](js/apps/coder.js), [`js/music/scaffold.js`](js/music/scaffold.js) | Style limits (length, no emojis) but no explicit content rule |
| [`js/comedy.js`](js/comedy.js) (sets, heckle replies, officer), [`js/club.js`](js/club.js), [`js/interiors/people.js`](js/interiors/people.js), [`js/items.js`](js/items.js), [`js/apps/salesdesk.js`](js/apps/salesdesk.js), [`js/agent/brain.js`](js/agent/brain.js), `smsPersona` in `js/npcs.js` | Not inspected. The comedy club (roasts, crowd work) is the most likely place to need a deliberate decision for a mature audience. |

## Testing a tone change
1. Serve the folder (`python -m http.server`), start or continue a game, and open the browser console. The game state is `window.SF3AM`.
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
- **Output cleanup.** Strip leading filler ("Sure, I can do that!"), unwrap a single quoted sentence, and remove "Option N:" prefixes in code (`genapps.js`). Cheaper and more reliable than more prompt text.
- **One shared tone constant.** Export something like `TONE` from `js/ai.js` and interpolate it into every system prompt, so an audience change is one edit.
- **A content-level setting.** A `flags`/config value (`strict` / `default` / `mature`) that selects the tone clause and the blocklist, and could be surfaced in Settings.
- **Blocklist and input filtering** (lever 4), including the player's typed text in chat apps.
- **A `temperature` option** in `ai.chat` and `api/ai.php`.
- **Better oracle fallbacks.** An oracle concept's `lines` should be sample *outputs*; the AI tends to write a description, which then shows as the offline reply.
- **Existing seeds.** Review `seeds` in `data/appstore.json` against whatever level you choose; they were written to the "current" level.
