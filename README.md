# SF3AM — an open-world game

<p align="center">
  <img src="art/sf3am-logo.svg" alt="SF3AM logo" width="520">
</p>

**SF3AM** is a moody, low-poly, open-world browser game set in a simplified western San Francisco — Van Ness to Park Presidio, from Haight north: Pacific Heights, Fillmore, Japantown, Hayes Valley, Alamo Square, the Inner Richmond, the Presidio out to the Golden Gate Bridge, the Marina and the Wharf. It was built from [`prompt.md`](prompt.md), to the conventions in [`spec/`](spec/) (the Alta Redwood standards) and with the colour and mood of the artwork in [`art/`](art/).

A game by [Daniel McKeown](https://danieljmckeown.com). Created in 2026 in Washington state.

## Run it

SF3AM is a static site (ES modules + vendored three.js) with an **optional** PHP backend.

```
php -S localhost:8000        # PHP available: accounts, server saves, AI proxy (SQLite or flat-file)
# or any static host/server – no PHP needed (python -m http.server, nginx, GitHub Pages…)
```

Open `http://localhost:8000/`. At startup the game probes `api/probe.php`; if PHP is absent it falls back to browser storage
(IndexedDB/localStorage) and local accounts. Settings → Debug shows the PHP status, storage driver, session storage and AI tier.

**Static mode (no PHP):** any static server works — `npx serve`, `python -m http.server`, or Vite (`npx vite dev`; [`vite.config.mjs`](vite.config.mjs) aliases `three` to the vendored copy because Vite ignores the page's import map). In static mode the Debug tab shows *PHP Unavailable (static host)* and *Browser (localStorage/IndexedDB)*, and the game can still reach a local Ollama directly from the browser if it allows the origin (set `OLLAMA_ORIGINS`).

### Configuration
- `config.php` holds defaults; put overrides in `config.local.php` (git-ignored; see `config.local.example.php`) — database (`sqlite` default, `mysql`/MariaDB supported, flat-file fallback when `pdo_sqlite` is missing) and the AI tiers.
- AI NPC engine tiers: local **Ollama** → cloud LLM (OpenAI-compatible) → deterministic fallback dialogue. With no AI configured everything still works.
- Data (map, NPCs, items, races, news) lives in modular JSON under [`data/`](data/). To add buildings, NPCs, items, races or comedians, or to change settings, see **[MODDING.md](MODDING.md)**.

## Controls
WASD/arrows or the on-screen D-pad move; **/** talk · **.** interact/use · **,** stop/exit (dance on Foundation's dance floor; take off the AR headset) · **'** bag; drag/Q/Shift+E orbit the camera, wheel/pinch zoom (the on-screen controller never changes size); **P** phone; **M** mute; **Esc** pause (screenshot, settings).

**Messages app:** after a longer chat some locals offer to swap numbers; they then appear in Messages, where you can text them (newest message at the top, under the input), they sometimes text you first, and each contact can be muted, deleted or blocked. Messages written by the AI carry a tiny gray `AI` label.

**Life Coach goals:** the objective tip at the top of the screen has a ✕ to dismiss it (it stays dismissed, and is saved with the game). The Goals list in the Life Coach app shows every objective in order with a ✔ when done, can bring a dismissed tip back, and can set a waypoint for the current one.

**Life Coach app:** a compact progress view for story goals, completed milestones, race records, saved friendships, installed apps, and unlocked activities. Current goals can set their own waypoint from the app.

**Bird Monitor app:** a wi-fi pet cam aimed at your conure's perch back at your flat. It shows a live feed (preening, fluttering, chirping, asleep at night with the camera switching to infrared), her joy, and the in-game time. When she is out with you (on your shoulder, flying, or heading home) the feed shows an empty perch. Code: [`js/apps/birdcam.js`](js/apps/birdcam.js) — the feed is a small separate scene with its own renderer that only runs while the app is open.

**Sharon Meadow (hidden):** at the east end of Golden Gate Park, past Spreckels Lake, a drum circle gathers on sunny afternoons (11 AM–9 PM, not in the rain): a few bongo/djembe players on log seats, a dancer on a round rug, a napper, two people chatting, and you can hear the drums from about 75 m away. It is not marked on the map; some locals drop hints in the "rumors" topic. Two regulars — **Dusty** (a joint, $20) and **Goldie** (a "special brownie", $20) — will sell you one when you pick *Got anything on you?* in their talk menu, up to 3 each per day. Joints and brownies are bag items you can hold and use (outside, or at home) for a random mix of effects: a wobbly camera, shifted colors, a breathing field of view, giggles, and not being able to find your phone for a while. Brownies take about an hour to kick in and last much longer. The effects are saved with the game. Code: [`js/herb.js`](js/herb.js) (effects, phone gate, dealer menu), [`js/meadow.js`](js/meadow.js) (drum ambience); the people are in [`data/npcs.json`](data/npcs.json) (`hold`, `lift`, `props`, `hours`, `special: "herb"`), the spot in `data/world.json` (`landmarks.sharon_meadow`, `groves`, a flattened terrain patch). Weed shops can later use the same `herb` item hooks and `special: "herb"` dealer menu.

**Giggles Comedy Club:** the blue-gray corrugated building across the street from the Golden Cafe on Van Ness (marked 🎤 on the map). Open 10 AM–2 AM. Inside it is a bar with a brick-walled stage, a mic stand, tables, a bartender (drinks work like the other bars) and a handful of seated patrons. Open-mic comics (Barry, Tasha, Gus, Mikki) perform from 10 AM to 5 PM; the pros (Marcy, Rico, Dr. Okafor, Vera) take over from 5 PM until close, with more people in the audience. The comics rotate (walk on, set, bow, walk off, a host intro) and what they say streams into a translucent chat overlay with a typewriter effect. Take a free seat (**.** on an *Open seat*) and the camera zooms in on the stage and a subtle reply box appears under the overlay. A comic may do crowd work on you, ignore you, or — if you keep being rude — call the cops: an officer walks over and you can apologize, argue (a $20 fine) or leave, and being escorted out bars you from the club for a few game hours. Stand up with the *Stand up* button (or **,** while the reply box is empty). With the AI engine available each set and each reaction is written by the model (lines carry the small `AI` tag); without it the written material in [`data/comedy.json`](data/comedy.json) is used. Code: [`js/comedy.js`](js/comedy.js) (show, overlay, heckling, cops), [`js/interiors/comedy.js`](js/interiors/comedy.js) (the room), the building is `giggles_comedy_club` in `data/world.json` (`specials`), the camera zoom is the `G.camFocus` hook in [`js/player.js`](js/player.js).

**SF3AM Store:** the phone's app store (🛍) lists every app with Download and Delete buttons. Deleting only hides an app until you download it again. Tokyo Harbor, Sendro, Adverse Incentives (prediction markets on horse races, Lake Shasta, HorseCoin, the streetcar and the weather; code in [`js/apps/adverse.js`](js/apps/adverse.js)), the AR Headset and Coder's Challenge start not downloaded; apps you find in the world (Cracker, Bloopy) join the list as **SIDELOADED**. Every few game days an AI developer publishes a small generated app (a text adventure, an in-character chat or a one-tap generator; scripted seeds are used when the AI is offline). Data: [`data/appstore.json`](data/appstore.json); code: [`js/apps/appstore.js`](js/apps/appstore.js), [`js/apps/genapps.js`](js/apps/genapps.js).

**Comedy Decentralized app:** a phone app that streams comedy clubs on a stylised stage "camera" (🎭). The **Giggles** channel shows the live show from anywhere in the city: the show is a standalone simulation in [`js/comedy.js`](js/comedy.js) that runs whenever the club is open, so the comic on stage, what they say (typed out as subtitles and in the chat feed) and the room's reactions are the same ones you would see inside; the 3D room just renders that state. When Giggles is closed (2–10 AM) the channel plays **reruns**: sets from your own game that were recorded (the last six, saved with the game, AI-written lines included) and then "Giggles Classics". Other channels stream from abroad (Wellington, Berlin, Helsinki; [`data/comedy_channels.json`](data/comedy_channels.json)), shown with their local time and marked LIVE in their evening or RERUN otherwise. A button sets a waypoint to Giggles. Code: [`js/apps/comedy.js`](js/apps/comedy.js). AI-written material is only requested while someone is watching (inside the club or with the live stream open).

**Bloopy Labs (the startup):** a blue-fronted warehouse in South of Market, just east of Foundation Nightclub (🚀 on the map; open 8 AM–11 PM). The playable character consults here. Inside: **Daphne Rourke** (CEO) and **Gideon Platt** (the programmer geek who built the apps), plus an intern. The **sales desk** (right wall, **.**) is a texting tool: pick a business around the city (a different handful each day, drawn from the real shops, cafes, bars…), text them and pitch Bloopy; you get three messages per lead, and a good pitch (specific, friendly, about their business, not spammy) closes the deal for a cash commission, up to three deals a day (a bonus from Daphne after three). With the AI engine the owners reply in character and rate how convinced they are; without it the written replies in [`data/startup.json`](data/startup.json) are chosen by scoring the pitch. One lead is always **Glimmr**, the rival, where **Mikki Tran** (the Giggles open-mic comic) works. The **fridge** gives one free drink or snack of each kind per day. In the corner is a pen of **experimental robots** (Dennis, Pebble, Marge-9) who keep working up the courage to use a shovel or a hammer, fail in anxious ways, and can be talked to, reassured or handed a tool. The **LENNY computer** (the half-finished replacement for Karl, with a blue text box on top and a cute monster that blinks and changes faces) can be chatted with (**/**), and **. Connect phone** plugs your phone in: a secret **Developer** app appears with one box, *Install Bloopy app*. Bloopy then lives on your home screen as a second assistant: the same agent as Helper/Karl (walks, rides, talks to people), but a blue text box, a monster that reacts while you type (eyes follow your caret; "please" makes it happy, "?" makes it curious) and a word bubble ("Right away, boss!"). The Developer app disconnects the moment you leave its screen, put the phone down or walk away (an install in progress is cancelled). Code: [`js/interiors/startup.js`](js/interiors/startup.js) (room, robots, people, fridge), [`js/apps/salesdesk.js`](js/apps/salesdesk.js), [`js/apps/developer.js`](js/apps/developer.js), [`js/apps/lenny.js`](js/apps/lenny.js), [`js/apps/bloopy.js`](js/apps/bloopy.js) (monster + app; the agent personalities are `PERSONAS` in [`js/agent/brain.js`](js/agent/brain.js)); the building is `bloopy_labs` in `data/world.json` (`specials`).

**Helper app (AI agent):** a green-on-black command console. Type a request ("take a robotaxi to Golden Gate Park", "walk to the Bluebird Cafe", "go home") and **Karl** plays for you: he plans with the AI engine, then drives the game the way you would — walking (A* over the city), entering and leaving buildings, calling and riding the robotaxi, talking to people and picking dialogue options. Requests outside the game ("drive me to Italy") are politely refused. On desktop the phone docks top-right; on mobile it turns translucent so you can watch the world while you type. Take over at any time by moving yourself, or hit ■ / type `stop`. With no AI engine configured the app shows an "unavailable" screen with a cat that pulled the cord. The agent needs a model that can follow a JSON schema: `llama3.1:8b` or better works well, the default `llama3.2` (3B) is hit-and-miss — set `ai.ollama.model` (or a cloud key) in `config.local.php`. Code: [`js/apps/helper.js`](js/apps/helper.js) (UI), [`js/agent/`](js/agent/) (`brain.js` prompt/loop, `tools.js` actions, `places.js` place lookup, `walker.js` pathfinding).

## Project layout
- `index.html`, `css/` — shell, HUD, controller, phone UI
- `js/` — `main.js` (loop/state), `world.js` + `world/` (map), `models.js` + `models/` (characters, animals, vehicles), feature modules (`npcs`, `traffic`, `animals`, `items`, `interiors`, `apps`, `races`, `club`, `dogs`, `story`, `herb`, `meadow`, `comedy`), `agent/` (the Helper and Bloopy apps' AI agent), `settings.js` (phone settings, screenshots, PDF export), `storage.js`, `ai.js`, `audio.js`
- `api/` — optional PHP backend (auth, save/load, AI proxy)
- `lib/` — vendored three.js (MIT license)
- `art/`, `spec/`, `prompt.md` — art direction, design standards and the original brief

## Known limitations
- **Karen encounter:** camping with the tent summons a cop or a Karen at random. The cop path was tested; the Karen path has not been seen in testing.
- **Coyotes** only appear in the big parks at night or on random days and were not observed in testing.
- **Streetcar:** hard to catch while it is moving (wait for it at a stop); the camera sits behind the roof so the rider is hidden.
- **Robotaxi** stops at the nearest road, so from a park lawn you may walk ~60 m to it.
- **Races:** `marina_sprint` was driven to the finish, and the two horse races were won, only by a scripted bot. `presidio_hill_climb`, `japantown_drift` and `twin_peaks_dash` were started and driven but not completed, so their balance and difficulty are untested by a human. Parked curb cars (instanced in `traffic.js`) can block the outer 2–3 m of a road; going more than 45 m off a route stops route tracking until you return.
- **DJ panel** covers about 60% of a small viewport; the club closes at 4 AM game time, which comes quickly because the clock runs about 25 s per game hour.
- **Conure** will not walk in rain or at night.
- **Performance:** about 37 fps in busy Japantown under headless software rendering (60 fps elsewhere); NPC density scales down automatically (`G.npcScale`) and render resolution adapts. Real-GPU and mobile-device profiling is still outstanding.
- **Models:** some pieces (horses, a few props) are intentionally simple; `makePerson().setColor` is a no-op because outfit colours are baked into shared geometry.
- **Saves:** one report of a loaded save being older than the last save (possible storage/load timing issue) was not reproduced or investigated.
- **Bag key** (`'`) is ignored while a dialogue or modal is open.
- **PHP backend:** with no `pdo_sqlite` extension it uses a flat-file store (`data_store/`); the MySQL/MariaDB driver is untested. Without PHP, accounts are local to the browser (salted SHA-256 hashes) — fine for a game, not for real security.
- **Embedded/hidden browser tabs** do not fire `requestAnimationFrame`, so automated browser tests must override it (e.g. `window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16)` via an init script); normal browsers are unaffected.

## Modding and contributing
- [Modding guide](MODDING.md) — where every kind of game data lives and step-by-step recipes for adding buildings, named NPCs, items, races, comedians, news, phone apps, interiors and feature modules.
- [AI content guide](AI_CONTENT.md) — how AI-written text is prompted, the case study of tuning the Store's AI-built apps, and the levers for loosening or tightening tone (for example for an 18+ audience).

## Playthroughs and Audits
- [Mobile and Small-Screen Audit](Mobile_Audit.md) — portrait, landscape, and tablet browser checks covering the title screen, HUD, on-screen controller, and in-game phone.
- [December 2026 Playthrough and Replayability Audit](Playthrough_2026-12-01.md) — presentation and gameplay findings, accelerated virtual-week testing, and cycling events and longer-term challenge proposals.
- [Waypoint and Playability Audit](Waypoint_Audit.md) — fresh-playthrough findings, accelerated long-run observations, and prioritized improvements.

## To-do / ideas not yet done
- Human playtest and tuning pass: race difficulty, economy (prices, tips, rewards), NPC density per district, night-time spookiness, shop stock rotation.
- Mobile/touch testing on real devices (D-pad feel, DJ panel layout, pinch zoom, Web Share save flow for screenshots).
- Automated tests (unit tests for the PHP API and smoke tests for the front end); none are in the repo yet.
- More variety: additional interior types and decor, more named NPC story arcs and quests, more races/horse tracks, more NPC–NPC text threads for the Cracker app.
- Audio: music beyond the club (ambient radio, streetcar and shop sounds) and positional audio.
- Accessibility: keyboard-only menu navigation audit, reduced-motion option, colour-contrast review.
- Optional AI polish: richer NPC memory across sessions, AI-written news, and server-side rate limiting/caching for `api/ai.php`.
- Visual polish: more Victorian facade variety and trim detail, rain splashes and puddle reflections, hand-painted textures echoing the art in `art/`.
