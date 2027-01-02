# SF3AM — an open-world game

<p align="center">
  <img src="art/sf3am-logo-readme.svg" alt="SF3AM logo with San Francisco scenery and code devices" width="520">
</p>

**SF3AM** is a moody, low-poly, open-world browser game set in a simplified San Francisco: Pacific Heights, Fillmore, Japantown, Hayes Valley, Alamo Square, the Inner Richmond, Golden Gate Park, the Presidio out to the Golden Gate Bridge, the Marina and Fisherman's Wharf, plus Lone Mountain's University of the City, Russian and Nob hills, and southern Market/SoMa warehouse streets. The geography is stylised, not a street-for-street recreation. It was built from [`prompt.md`](docs/spec/prompt.md), to the conventions in [`docs/spec/`](docs/spec/) (the Alta Redwood standards) and with the colour and mood of the artwork in [`art/`](art/).

A game by [Daniel McKeown](https://danieljmckeown.com). Created in 2026 in Washington state. Read the [announcement post](https://danieljmckeown.com/news/sf3am-announcement.html).

## Contents

- [Run it](#run-it)
  - [Configuration](#configuration)
  - [Local Ollama setup](#local-ollama-setup)
- [Controls](#controls)
  - [Exploring the expanded map](#exploring-the-expanded-map)
- [Goals, milestones and races](#goals-milestones-and-races)
  - [Story goals](#story-goals)
  - [Milestones and unlocks](#milestones-and-unlocks)
  - [Races](#races)
- [Project layout](#project-layout)
  - [Printable map](#printable-map)
- [Modding and contributing](#modding-and-contributing)
- [Automated tests](#automated-tests)
- [Playthroughs and Audits](#playthroughs-and-audits)
- [To-do / ideas not yet done](#to-do--ideas-not-yet-done)

## Run it

SF3AM is a static site (ES modules + vendored three.js) with an **optional** PHP backend.

```
php -S localhost:8000        # PHP available: accounts, server saves, AI proxy (SQLite or flat-file)
# or any static host/server – no PHP needed (python -m http.server, nginx, GitHub Pages…)
```

Open `http://localhost:8000/`. At startup the game probes `api/probe.php`; if PHP is absent it falls back to browser storage
(IndexedDB/localStorage) and local accounts. Settings → Debug shows the PHP status, storage driver, session storage and AI tier.

The splash panel's octopus links to the project on GitHub. Its 18+ Terms, Privacy Policy and Credits links open the same content as Settings in read-only pop-ups, even while the city is loading, without starting a game or opening the phone.

Startup checks for a saved game while building the city. After the feature modules load, **Preparing city view** compiles graphics shaders and renders the first city view before revealing the launch menu; **Checking saved game** covers any remaining save lookup. Audio requires a click/tap or a keyboard-activated launch button because browsers restrict autoplay.

If you are signed in to a server account with an existing server save, **New Game** asks before replacing it. Choose **Yes, replace my save** to start over, or **No, keep my save** to choose between loading the saved game and logging out to start a new guest game. Closing either prompt cancels without starting or saving. If the save check or logout fails, the game stays on the menu rather than risking the account save. Guest games and accounts without a server save start without this prompt.

**Logging in loads your account save automatically**, replacing the game currently on screen (the newest account browser/server copy wins). All saving, including autosave, sleep and exit saves, is blocked from the start of sign-in until the account save has been checked and loaded. If loading fails, Settings → Account shows **Retry loading account save**; saving stays paused until you retry successfully or log out. If the account has no saved game, your current game continues and future saves belong to that account. Registering follows the same save check.

The policies describe current game data flows and possible third-party hosting or analytics. Site operators must disclose the services they actually use and provide any legally required privacy choices or consent mechanisms; the shipped game does not include analytics or a tracking-consent system.

**Static mode (no PHP):** any static server works — `npx serve`, `python -m http.server`, or Vite (`npx vite dev`; [`vite.config.mjs`](vite.config.mjs) aliases `three` to the vendored copy because Vite ignores the page's import map). In static mode the Debug tab shows *PHP Unavailable (static host)* and *Browser (localStorage/IndexedDB)*, and the game can still reach a local Ollama directly from the browser if it allows the origin (set `OLLAMA_ORIGINS`).

### Configuration
- `config.php` holds defaults; put overrides in `config.local.php` (git-ignored; see `config.local.example.php`) — database (`sqlite` default, `mysql`/MariaDB supported, flat-file fallback when `pdo_sqlite` is missing) and the AI tiers.
- AI NPC engine tiers: local **Ollama** → cloud LLM (OpenAI-compatible) → deterministic fallback dialogue. With no AI configured everything still works.
- Server AI is limited to **400 guest requests/day**, **1,000 account requests/day**, and 120 requests/minute per IP by default. Typical active play uses an estimated 80-100 requests/hour, with AR, Harbor, radio and frequent agent chats raising that rate; see the [AI call-volume audit](docs/AI_Token_Usage_Audit_2026-12-15.md#december-28-call-volume-update) for scenarios.
- Data (map, NPCs, items, races, news) lives in modular JSON under [`data/`](data/). To add buildings, NPCs, items, races or comedians, or to change settings, see **[MODDING.md](MODDING.md)**.

### Local Ollama setup

[Ollama](https://ollama.com/) runs local language models and exposes an API at `http://localhost:11434`. Install it using the option for your platform:

- [Official downloads](https://ollama.com/download) — macOS and Windows desktop apps.
- [Homebrew](https://formulae.brew.sh/formula/ollama): `brew install ollama`
- [Chocolatey](https://community.chocolatey.org/packages/ollama): `choco install ollama`
- **Linux:** use Ollama's [official Linux installer](https://docs.ollama.com/linux): `curl -fsSL https://ollama.com/install.sh | sh`. Linux doesn't have one desktop package manager shared across distributions; the official installer is the simplest cross-distro option.

The macOS and Windows desktop apps start the local server when launched. For a Homebrew installation, start its background service with:

```
brew services start ollama
```

On Linux, start the server in a terminal (leave it running):

```
ollama serve
```

In another terminal, download a model and check that the API is responding:

```
ollama pull llama3.1:8b
curl http://localhost:11434/api/tags
```

In PowerShell, use `curl.exe http://localhost:11434/api/tags` for the same check. SF3AM's default Ollama model is `llama3.2`; to use the recommended `llama3.1:8b` model instead, set it in the git-ignored `config.local.php`:

```php
return [
    'ai' => [
        'ollama' => ['enabled' => true, 'model' => 'llama3.1:8b'],
    ],
];
```

In static (no-PHP) mode, the browser connects to Ollama directly; allow the game's local origin in Ollama's [`OLLAMA_ORIGINS` setting](https://docs.ollama.com/faq#how-do-i-configure-ollama-server) if the browser blocks that request. Model speed and memory use depend on your hardware; see Ollama's [GPU compatibility notes](https://docs.ollama.com/gpu).

## Controls
| Key or button | Action |
|---|---|
| WASD / arrows / D-pad | Move (camera-relative), drive, ride. The number pad is an 8-way pad (7 9 1 3 are diagonals). |
| Shift / RUN | Run |
| **/** or 💬 | Talk · start dialogue · 💡 headlights while driving (automatic by default; pressing flips the lamps, back to automatic each time you get in) |
| **.** or 👍 | Interact · enter · pick up · use or describe the held item · talk or honk while driving |
| **,** or ⛔ | Stop · brake · say no · exit vehicle · take off the AR headset |
| **;** or 💃 | Dance at clubs and parties · walk to stop |
| Space | Brake (hold) |
| **,** or ⛔ (holding an item) | Tap: put the item back in your bag · hold 0.6 s: drop it on the ground (outdoors, on foot only). Press **.** near it to pick it back up. |
| **'** or 🎒 | Bag: hold, use, put away or **Drop** items |
| Drag · Q · Shift+E | Orbit the camera |
| Wheel · pinch · + / − | Zoom (the on-screen controller never changes size) |
| **P** / Tab · **M** · **Esc** · **C** | Phone · mute · pause (screenshot, settings) · reset camera |

At clubs and parties, a small 💃 button appears in the empty top-left corner of the action pad, and the phone has a contextual Dance app.

While flying your own kite, Point and Shoot offers **Follow my kite** to keep it centred as it moves. Dragging or using Q / Shift+E returns to manual aiming; **Stop following kite** also releases tracking.

While skateboarding, **Up/.** paddles, **Down** brakes, **Left/Right** steer until speed-wobble speed (above 14.5 m/s they balance instead), **/** jumps (or jumps off a rail), **'** ollies on the ground or grabs in the air, and **,** gets off. The same table is in the game under Settings → Controls.

**Hillside driving:** Cars smoothly lean with side-to-side road slopes as well as uphill/downhill grades. The player's car and traffic within 55 metres sample cross-slopes; more distant traffic keeps its cheaper uphill/downhill alignment.

**Traffic:** Road traffic, including robotaxis on passenger trips, stops at the body of another vehicle rather than driving through it. AI cars yield outside occupied junctions. If a car gets stuck mid-turn, it can creep closer to traffic but still checks that there's room to pass.

**Jumps:** Two sand ramps launch fast cars. The Presidio Sand Jump is in the Presidio's southeast pocket. The bigger Broderick Hill Jump is on the steep grass slope south of Market St, between the Lower Market Strip's back fence and the black boundary wall: drive straight south down Broderick St, across Market and through the gap behind its buildings. The 16 m ramp levels out over the falling hillside, so a car at full speed flies about 70 m and lands well short of the south edge. Its deep sand scrubs boosted hot rods and race cars down to 25 m/s at the lip, and wheels can't add speed in the air, so even a full-boost racer lands about 25 m short of the boundary.

**Skateboarding / Wharf Downhill Dash:** toy, curio and hardware shops stock the Fog City Cruiser; it is kept as a bag item and becomes a helmeted vehicle when used. Downhills can accelerate it past normal cruising speed, after which left/right becomes a balance meter until the rider slows below 14.5 m/s. Falls have a short recovery animation, and the campus handrails can be grinded after a jump. Maya Tides hosts the short Fisherman's Wharf race: boards are supplied, checkpoints and rivals work like the other races, and the event scores finish position only rather than tricks.

**Messages app:** after a longer chat some locals offer to swap numbers; they then appear in Messages, where you can text them (newest message at the top, under the input), they sometimes text you first, and each contact can be muted, deleted or blocked. Messages written by the AI carry a tiny gray `AI` label.

**Life Coach goals:** the objective tip at the top of the screen has a ✕ to dismiss it (it stays dismissed, and is saved with the game). The Goals list in the Life Coach app shows every objective in order with a ✔ when done, can bring a dismissed tip back, and can set a waypoint for the current one.

**Life Coach app:** a compact progress view for story goals, completed milestones, race records, saved friendships, installed apps, and unlocked activities. Current goals can set their own waypoint from the app.

**Camera app:** **Take photo** and **Black & white** still capture the current game view. **Point and shoot** opens an eye-level first-person view with a viewfinder border and central bull's-eye. Drag (mouse or touch), **Q**, or **Shift+E** to aim; use **Zoom in / Zoom out** (1x-4x), wheel, pinch, or **+ / -** to zoom. **Shoot** opens the usual watermarked photo preview with Save / Share. Close the preview to keep shooting; **Exit camera** or **Esc** restores the normal view. Movement and world interactions are disabled while aiming.

**Bird Monitor app:** a wi-fi pet cam aimed at your conure's perch back at your flat. It shows a live feed (preening, fluttering, chirping, asleep at night with the camera switching to infrared), her joy, and the in-game time. When she is out with you (on your shoulder, flying, or heading home) the feed shows an empty perch. Code: [`js/apps/birdcam.js`](js/apps/birdcam.js) — the feed is a small separate scene with its own renderer that only runs while the app is open.

**Division Street (Scaffold):** a tribute to the big FM rock stations, named after the Chicago street. It plays fast (132–168 BPM), driving 80s/early-90s alt rock. Songs use verse–chorus–verse forms with a bridge, plus guitar or drum solos. Every three songs include one of each kind: a vocal song (lyrics are spoken by a device voice on their bars, not sung), a guitar-and-drum-solo showcase, and an instrumental with a guitar or keyboard line in the vocal spot. When AI is available it writes songs within this framework (form, progressions, lead, guitar tone, key, tempo, hook and lyrics), and every song or two the DJs Duke Kowalski and Raven Ortiz take a short break. They talk about trips to Seattle to see fictional bands and the guitar brands they swear by, critique the songs, and give a gritty, half-misinformed take on a city news item. Without AI the station just plays locally generated songs. All audio is synthesized; it respects mute, volume and pause, and yields to Foundation or studio sessions. **Next** skips the song. Code: [`js/music/division.js`](js/music/division.js).

**Classic Literature (Scaffold):** dramatic device-voice readings from *The Picture of Dorian Gray*, *Jane Eyre*, *The Inimitable Jeeves*, *Les Misérables* (Hapgood translation), and Shelley's *Complete Poetical Works*. Ten selected passages per book rotate through 50 episodes before repeating; only those excerpts are bundled, with readings approximately five minutes long (voice speeds vary). **Read** opens the original Project Gutenberg edition during the reading or discussion. When AI is available, Maya and Jules discuss the excerpt afterward, aiming for a minute or two, with museum/library tangents and clearly fictional in-game News context; no live real-world events feed is claimed. Then a 45-second interlude uses New Orleans Depot's existing jazz engine. Readings and jazz work without AI. Playback continues with the phone closed, respects mute/volume/pause and yields to Foundation or studio sessions. **Next** skips the episode/interlude or retries blocked speech. The saved episode restarts from its beginning on resume. These editions are public-domain in the USA; check local copyright rules elsewhere. Content: [`data/literature.json`](data/literature.json); playback: [`js/music/literature.js`](js/music/literature.js).

**The Pipeline (Scaffold):** local talk radio with Maya and Jules, reading today's News headlines, alerts and NextGossip posts, with AI-written quips, comebacks and off-topic host banter when available. Rumors and opinions stay labeled; fictional sponsor breaks feature cafes and bakeries that exist in your city and plug items actually on their shelves (with gushing AI host-reads when available), without invented deals, prices or hours. Without AI it reads the source updates without extra commentary. Audio uses browser/device speech synthesis, not an AI voice service; two distinct English voices are preferred, with different pitch and pace if only one is installed. The current line appears in Scaffold. It keeps playing with the phone closed, respects game mute, channel volume and pause, and yields to Foundation. **Next** skips to a fresh bulletin and retries blocked speech; browsers without speech support show an unavailable message. Switch to another station to stop it. Code: [`js/music/pipeline.js`](js/music/pipeline.js).

**Sharon Meadow (hidden):** at the east end of Golden Gate Park, past Spreckels Lake, a drum circle gathers on sunny afternoons (11 AM–9 PM, not in the rain): a few bongo/djembe players on log seats, a dancer on a round rug, a napper, two people chatting, and you can hear the drums from about 75 m away. It is not marked on the map; some locals drop hints in the "rumors" topic. Two regulars — **Dusty** (a joint, $20) and **Goldie** (a "special brownie", $20) — will sell you one when you pick *Got anything on you?* in their talk menu, up to 3 each per day. Joints and brownies are bag items you can hold and use (outside, or at home) for a random mix of effects: a wobbly camera, shifted colors, a breathing field of view, giggles, and not being able to find your phone for a while. Brownies take about an hour to kick in and last much longer. The effects are saved with the game. Code: [`js/herb.js`](js/herb.js) (effects, phone gate, dealer menu), [`js/meadow.js`](js/meadow.js) (drum ambience); the people are in [`data/npcs.json`](data/npcs.json) (`hold`, `lift`, `props`, `hours`, `special: "herb"`), the spot in `data/world.json` (`landmarks.sharon_meadow`, `groves`, a flattened terrain patch). Weed shops can later use the same `herb` item hooks and `special: "herb"` dealer menu.

**Giggles Comedy Club:** the blue-gray corrugated building across the street from the Golden Cafe on Van Ness (marked 🎤 on the map). Open 10 AM–2 AM. Inside it is a bar with a brick-walled stage, a mic stand, tables, a bartender (drinks work like the other bars) and a handful of seated patrons. Open-mic comics (Barry, Tasha, Gus, Mikki) perform from 10 AM to 5 PM; the pros (Marcy, Rico, Dr. Okafor, Vera) take over from 5 PM until close, with more people in the audience. The comics rotate (walk on, set, bow, walk off, a host intro) and what they say streams into a translucent chat overlay with a typewriter effect. Take a free seat (**.** on an *Open seat*) and the camera zooms in on the stage and a subtle reply box appears under the overlay. A comic may do crowd work on you, ignore you, or — if you keep being rude — call the cops: an officer walks over and you can apologize, argue (a $20 fine) or leave, and being escorted out bars you from the club for a few game hours. Stand up with the *Stand up* button (or **,** while the reply box is empty). With the AI engine available each set and each reaction is written by the model (lines carry the small `AI` tag); without it the written material in [`data/comedy.json`](data/comedy.json) is used. Code: [`js/comedy.js`](js/comedy.js) (show, overlay, heckling, cops), [`js/interiors/comedy.js`](js/interiors/comedy.js) (the room), the building is `giggles_comedy_club` in `data/world.json` (`specials`), the camera zoom is the `G.camFocus` hook in [`js/player.js`](js/player.js).

**Parties and the Plus One app:** a few evenings a week (about 2–3 on average, most Saturdays, Fridays fairly often and rarely early in the week) someone throws a party from 7 PM to 3 AM. Venues are the Sixpence Penny Arcade on the wharf, the Seattle Gallery, Giggles, the university School of Music, or one of two private homes: **Rosa's Railroad Flat** in Hayes Valley (Rosa Delgado, muralist) and **Theo's Victorian** in the Haight (Theo Marchetti, piano teacher). Kiki Tanaka, a promoter at the arcade, hosts the public ones. Each party has a light theme (game-watch hangout, karaoke rager, pop-up art opening, 2000s indie night, jazz salon…) and a size from a cozy handful to packed. With AI available, new themes are invented over time. You hear about parties if the host or a guest is in your contacts (an invite), from someone you've talked to (word of mouth on NextGossip), or sometimes from a flyer. The private homes only let you in if you know about the party. The 🎉 **Plus One** app lists the parties you know about tonight, who you know there and a waypoint, plus recent party stories. Inside you'll find a banner, string lights and balloons, guests chatting in circles or dancing, a bar ($6 a drink, free at house parties) and sometimes easels with art, with music from the Newark Path, Portland jazz or Detroit Fire engines. Press **;** or tap 💃 to dance anywhere inside; named guests and hosts can swap real numbers into your Messages contacts, while strangers politely decline. Parties are only built when you walk in. Every party is still resolved after it ends, so guests post what happened to NextGossip and big ones can make the News. Data: [`data/parties.json`](data/parties.json); code: [`js/parties.js`](js/parties.js), [`js/parties/`](js/parties/), [`js/interiors/residences.js`](js/interiors/residences.js), [`js/apps/plusone.js`](js/apps/plusone.js).

**SF3AM Store:** the phone's app store (🛍) lists every app with Download and Delete buttons. Deleting only hides an app until you download it again. Four Piece Chess, Tokyo Harbor, Sendro, Adverse Incentives (prediction markets on horse races, Lake Shasta, SlewCoin, the streetcar and the weather; code in [`js/apps/adverse.js`](js/apps/adverse.js)), the AR Headset and Coder's Challenge start not downloaded; apps you find in the world (Cracker, Bloopy) join the list as **SIDELOADED**. Every few game days an AI developer publishes a small generated app (a text adventure, an in-character chat or a one-tap generator; scripted seeds are used when the AI is offline). Data: [`data/appstore.json`](data/appstore.json); code: [`js/apps/appstore.js`](js/apps/appstore.js), [`js/apps/genapps.js`](js/apps/genapps.js).

**Four Piece Chess:** downloadable 4x4 chess with clay-styled cream and terracotta pieces, including a horse-like knight. Standard starts each side with rook, queen, king and bishop; Las Vegas draws three non-king pieces without replacement from each side's standard set; Pick 'em lets each local player choose three pieces within that supply (the computer chooses its own in solo play). Play as Cream against the computer or pass the phone for local two-player. When SF3AM's AI is available, it chooses the computer's move from the legal options; otherwise the local chess engine takes over. The line under the board says which one is playing (🤖 AI or Local engine), and the status line notes any move where the AI fell back to the local engine. Tap a piece and a marked square. Legal check/checkmate/stalemate rules apply, with promotion choices but no castling, double pawn moves or en passant. Threefold repetition, fifty moves without captures/pawn moves and bare kings draw. The current game is included in saves and resumes when reopened. Code: [`js/apps/fourchess.js`](js/apps/fourchess.js), [`js/apps/fourchess-rules.js`](js/apps/fourchess-rules.js).

**Comedy Decentralized app:** a phone app that streams comedy clubs on a stylised stage "camera" (🎭). The **Giggles** channel shows the live show from anywhere in the city: the show is a standalone simulation in [`js/comedy.js`](js/comedy.js) that runs whenever the club is open, so the comic on stage, what they say (typed out as subtitles and in the chat feed) and the room's reactions are the same ones you would see inside; the 3D room just renders that state. When Giggles is closed (2–10 AM) the channel plays **reruns**: sets from your own game that were recorded (the last six, saved with the game, AI-written lines included) and then "Giggles Classics". Other channels stream from abroad (Wellington, Berlin, Helsinki; [`data/comedy_channels.json`](data/comedy_channels.json)), shown with their local time and marked LIVE in their evening or RERUN otherwise. A button sets a waypoint to Giggles. Code: [`js/apps/comedy.js`](js/apps/comedy.js). AI-written material is only requested while someone is watching (inside the club or with the live stream open).

**Bloopy Labs (the startup):** a blue-fronted warehouse in South of Market, just east of Foundation Nightclub (🚀 on the map; open 8 AM–11 PM). The playable character consults here. Inside: **Daphne Rourke** (CEO) and **Gideon Platt** (the programmer geek who built the apps), plus an intern. The **sales desk** (right wall, **.**) is a texting tool: pick a business around the city (a different handful each day, drawn from the real shops, cafes, bars…), text them and pitch Bloopy; you get three messages per lead, and a good pitch (specific, friendly, about their business, not spammy) closes the deal for a cash commission, up to three deals a day (a bonus from Daphne after three). With the AI engine the owners reply in character and rate how convinced they are; without it the written replies in [`data/startup.json`](data/startup.json) are chosen by scoring the pitch. One lead is always **Glimmr**, the rival, where **Mikki Tran** (the Giggles open-mic comic) works. The **fridge** gives one free drink or snack of each kind per day. In the corner is a pen of **experimental robots** (Dennis, Pebble, Marge-9) who keep working up the courage to use a shovel or a hammer, fail in anxious ways, and can be talked to, reassured or handed a tool. The **LENNY computer** (the half-finished replacement for Karl, with a blue text box on top and a cute monster that blinks and changes faces) can be chatted with (**/**), and **. Connect phone** plugs your phone in: a secret **Developer** app appears with one box, *Install Bloopy app*. Bloopy then lives on your home screen as a second assistant: the same agent as Helper/Karl (knows your phone, works apps, the radio and texts, walks, rides, talks to people), but a blue text box, a monster that reacts while you type (eyes follow your caret; "please" makes it happy, "?" makes it curious) and a word bubble ("Right away, boss!"). The Developer app disconnects the moment you leave its screen, put the phone down or walk away (an install in progress is cancelled). Code: [`js/interiors/startup.js`](js/interiors/startup.js) (room, robots, people, fridge), [`js/apps/salesdesk.js`](js/apps/salesdesk.js), [`js/apps/developer.js`](js/apps/developer.js), [`js/apps/lenny.js`](js/apps/lenny.js), [`js/apps/bloopy.js`](js/apps/bloopy.js) (monster + app; the agent personalities are `PERSONAS` in [`js/agent/brain.js`](js/agent/brain.js)); the building is `bloopy_labs` in `data/world.json` (`specials`).

**Helper app (AI agent):** a green-on-black command console. Type a request and **Karl** acts as your assistant for the whole game. He sees your phone and life at a glance: home-screen apps and unread badges, SF3AM Store downloads, your Life Coach goal, contacts and unread texts, News and NextGossip headlines, Plus One parties, your bag and held item, the Scaffold station, the weekday, weather and opening hours. So he answers questions ("any new texts?", "what's on tonight?", "is the bakery open?") without moving you. He works the phone: reads threads and feeds, opens and downloads apps, tunes Scaffold (station, skip, volume), holds, puts away, uses or drops bag items (drop asks for confirmation), takes photos, and texts contacts (he asks you to confirm first; reply yes or no). He also plays in the world the way you would: walking (A* over the city), entering and leaving buildings, calling and riding the robotaxi, talking to people and picking dialogue options, and heading to your current goal ("take me to my next goal"). Requests outside the game ("drive me to Italy") are politely refused. On desktop the phone docks top-right; on mobile it turns translucent so you can watch the world while you type. Take over at any time by moving yourself, or hit ■ / type `stop`. With no AI engine configured the app shows an "unavailable" screen with a cat that pulled the cord. The agent needs a model that can follow a JSON schema: `llama3.1:8b` or better works well, the default `llama3.2` (3B) is hit-and-miss — set `ai.ollama.model` (or a cloud key) in `config.local.php`. Code: [`js/apps/helper.js`](js/apps/helper.js) (UI), [`js/agent/`](js/agent/) (`brain.js` prompt/loop/confirmations, `tools.js` world actions, `phone.js` phone insight and phone actions, `places.js` place lookup, `walker.js` pathfinding).

**Seattle Gallery:** a new three-story black building in the grass at Arguello and Fell, on Golden Gate Park's eastern edge (🖼 on the map, under Shops and Eats). A Space Needle drawing faces the street; an original hipster Sasquatch mural covers the opposite side. Inside are six sparsely hung works, coffee ($4), and prints ($18-24). Dan, the Seattle-born owner in the green hoodie and white cap, usually works 9 AM-9 PM, taking every seventh day off; the self-service counter stays open. Every 84 in-game hours (three and a half days) one work is replaced, alternating times of day for a mix of daytime and nighttime photographs captured from the game scene; every third new work is instead generative art (an SVG drawn by the configured AI, or a procedural painting when AI is unavailable), saved with your collection. Purchased prints stay in your bag and can be held/used to view the art. Code: [`js/gallery.js`](js/gallery.js), [`js/interiors/gallery.js`](js/interiors/gallery.js).

**Oregon Coffee:** a narrow, sparse four-story concrete building on McAllister in the Inner Richmond (☕ on the map), with an old-school satellite dish on the roof. Above the door is a 1930s-style travel-ad mural of a cat in a doorway: "Get out of the house!" / "Visit Portland, Oregon!" (the lettering uses a Futura-style geometric sans). Inside, a bare concrete counter runs along the left wall and the right side is crammed with boxes, crates, tables and tools. Ruth, the deadpan barista, sells drip ($3), americano ($4) and cold brew ($5), 7 AM-5 PM. On the back wall hangs a psychedelic poster of the same cat in a top hat and pince-nez. Code: [`js/interiors/oregon.js`](js/interiors/oregon.js); the facade and dish are the `oregon` style in [`js/world/buildings.js`](js/world/buildings.js).
**Southern edge / 111 Pinner:** Market's southern back streets now end in a jagged mix of high walls, steep rocky hills, fenced woods and granite rockfalls, with a seawall reaching into the ocean at the southwest corner. The southeast joins Polk's tower border with deep high-rises and closed construction corridors. An old-school SoMa warehouse pocket off Pinner Street contains **111 Pinner** (8 PM–4 AM): a dark, gritty club with a homebuilt bass-synced laser scanner, DJ Solder and seven dancing music geeks. Its crates mix Detroit Fire warehouse electronics with Newark Path sampler cuts; ask the DJ for either, or press **;** or tap 💃 to dance. Border data is in [`data/world.json`](data/world.json), the club in [`js/club/pinner.js`](js/club/pinner.js).

**Southspan Conference Center:** a two-block black steel-and-glass hall south of Market (🎪 on the map, under Sights; open 8 AM–11 PM), raised on columns between Gough and Van Ness so Franklin St runs straight underneath it. Its cantilevered space-frame roof, with black W-shaped trusses against pale panels and corners open to the sky, follows a photo of Chicago's McCormick Place ([`art/mccormick-place-chicago_6973087211_o.jpg`](art/mccormick-place-chicago_6973087211_o.jpg)). Climb the stairs beside Franklin to the terrace and go in to the expo, *Tomorrow, Probably*: **Bloopy Labs** with two retired first-generation robots (Norbert and Tilda-2, in black and white, pacing and worrying behind a rope), its rivals **Glimmr** (a mascot with legs and a hat that never blinks) and **Beforehand AI** (answers before you ask), **SF3AM** with a very large phone, **Alta Redwood** (its screen links to the [Alta Redwood Pictures](https://youtube.com/@pacificpelican) channel), the **Seattle Gallery** with two pictures and its curator Jess (prints for sale), **Second Fog Systems** (backup fog) and **NimbusLoaf** (a cloud toaster). Registration prints a free badge, **Overpass Coffee** sells drip ($4), espresso ($5) and cold brew ($6), and the rest of the hall is stored office furniture and a corner of boxes with a ladder. Content is in [`data/conference.json`](data/conference.json); code: [`js/world/conference.js`](js/world/conference.js) (exterior, `conferenceCenter` in [`data/world.json`](data/world.json)) and [`js/interiors/conference.js`](js/interiors/conference.js).

**Lower Market Strip:** The Baker Hillside dead end below Market (the "STEEP SLOPE - NO ACCESS" turnaround) is a run-down 2000s stretch: a dirt lot with rubble piles, Al's Auto Repair, and Honest Ed's used-car lot with pennant strings and cars for sale on the west side; shuttered Video Kingdom, Checks Cashed and Pager City storefronts on the east side; fruit stands and T-shirt stalls along both curbs; and a jagged, tall, mixed corrugated/plywood/chain-link fence about a block back on the east. The data is `derelictMarket` in [`data/world.json`](data/world.json), and it is drawn by [`js/world/derelict.js`](js/world/derelict.js).

**Loose items:** Every bag icon (the Fog City Mug, thermos, globe and the rest) now also shows in hand and on the ground. Items without their own art appear as a kraft parcel with a green tag in the bag, in hand and on the ground, and the same parcel stands in if an icon ever fails to draw. Dropped items are slightly larger, stay bright at night, and the pickup prompt names the item. Custom held tool models are unchanged.

**Tent camping:** The Two-Person Tent is sold at the city's camping stores. Every camping store keeps one in stock, for roughly $170–200, and pawn shops sometimes have one. Search the Map app for "camp" or "tent" to find camping stores. To pitch the tent, hold it and press **.** while facing an open patch of ground; it goes up about 3 m in front of you. It can't go inside, on water, roads, bridges or buildings. Only one tent can be pitched at a time, and it stays where you left it in your save. Walk up to it to **Sleep** or **Pack up**. Parks and grass are quiet. Sidewalks and plazas, especially next to a road, in busy districts (the Wharf, Market Street, Japantown, the Marina, Hayes Valley, the Haight) or at night, are more likely to bring a complaining neighbor or a police officer telling you to move along. Code: the tent section of [`js/items.js`](js/items.js).

### Exploring the expanded map
- **Fisherman's Wharf:** a rebuilt waterfront with a paved promenade, shops, the Magpie Museum, piers and sea-lion floats; Maya Tides hosts the Wharf Downhill Dash.
- **Lone Mountain:** the University of the City campus, Wolfy's bike race, Cervantes Library and Mission Hall connect exploration with photography and contact goals.
- **Golden Gate Park:** the Seattle Gallery on the eastern edge complements the park's riding, wildlife and hidden meadow activities. Across Laurel St from the gallery, at the foot of Fell, an old concrete park entrance has stone gateposts, a two-tier fountain ringed by benches, a small bowl fountain, globe lamps, a bronze howling wolf facing the gallery, and ribbons of weathered sidewalk curving toward Kennedy Dr, Sharon Meadow and Park Presidio South ([`js/world/parkgate.js`](js/world/parkgate.js), `parkGate` in [`data/world.json`](data/world.json)). On the park's north edge, just off Fulton St at Cherry and across the street from the Foghorn Bakery, a hedged **Rose Garden** has rows of rose beds, gravel cross walks under four rose arbors, and benches around a sundial; it is the finish of the Rose Garden Rush. South of the garden, a thick wood of cypress, oak, eucalyptus and pine wraps a little park house and runs west past the next one, and a lamplit concrete sidewalk with benches follows the wood's east edge from the garden's south arbor down to Kennedy Dr ([`js/world/rosegarden.js`](js/world/rosegarden.js), `roseGarden` in [`data/world.json`](data/world.json)). Windmill Road now has a garage turnaround for traffic.
- **Haight Street and Crissy Field:** Psychedelic Ice Cream serves six San Francisco-inspired classics and a new weekly psychedelic treat, with AI-generated names and art when available and a procedural fallback when offline. Across Haight Street, Sky Haight Kites sells diamond, dragon and octopus kites. Ask the clerk about the Kite Festival; it starts about an hour later and runs into the night at an open, signed Crissy Field beneath the Golden Gate Bridge. Kites can be flown anywhere outdoors and before or after the festival. Code: [`js/icecream.js`](js/icecream.js), [`js/kites.js`](js/kites.js), [`js/interiors/icecream.js`](js/interiors/icecream.js).
- **Eastern and southern borders:** towers, capped streets and Central Fwy frame the east; the jagged southern boundary opens additional SoMa pockets without regenerating the original city grid.
- **Street art:** building murals and posters use original artwork from [`art/`](art/), including bird, longhorn and chicken sketches. Map and border definitions live in [`data/world.json`](data/world.json); placement recipes are in [MODDING.md](MODDING.md).

## Goals, milestones and races
A plain-language guide to what the **Life Coach** app tracks and what each thing gives you. Numbers come from the data files, so a modded game may differ (the goal list is `STEPS` in [`js/story.js`](js/story.js); races are in [`data/races.json`](data/races.json); Bloopy Labs pay is in [`data/startup.json`](data/startup.json)).

### Story goals
These twenty goals appear one at a time at the top of the screen and in the Life Coach *Goals* list. Each completes automatically (checked twice a second) when you do the thing described, and they go in order. The Life Coach can set a waypoint for the current one.

| # | Goal | What completes it | What happens / what you get |
|---|---|---|---|
| 1 | Open your phone | Press **P** (or tap 📱). | Reads the welcome message and shows the apps. |
| 2 | Find a café | Walk to within ~14 m of any café or enter one (Map app → search "Eats" to set a waypoint). | Teaches the Map app and waypoints. |
| 3 | Say hello | Stand next to a person outside and press **/**. | Counts toward *People met*; people may later offer to swap numbers (Messages). |
| 4 | Visit Fillmore Circuits | Walk up to the shop door (~10 m) or go in. Buying anything is *not* required. | Meet **Vic Tran** at the counter (or his brother **Vinh Tran** on the sidewalk outside); either sells the **Cracker** app for $120 cash: floating hex codes over people's heads, profiles and their text threads. Cracker then shows under *Cracker installed*, and in the SF3AM Store as SIDELOADED. |
| 5 | Meet the CEO of Bloopy Labs | Go into Bloopy Labs (South of Market, open 8 AM–11 PM) and talk to **Daphne Rourke**. | You're hired. Your first conversation starts the pay clock: **$500 a week**, first check **seven game days later** (it arrives on the new day, plus a toast and a log entry; if you were away for more than a week, you get every missed check). You also earn **$50 per sales text** and a **$18–45 commission per closed deal** at the sales desk (up to three deals a day), plus a one-time **$100 bonus** from Daphne after your third deal. Plug your phone into the LENNY computer to install **Bloopy**. |
| 6 | Accept Dex's race challenge | Start **Dex Okafor**'s **Marina Sprint** at the Marina. | Unlocks **Hot Rod rental** immediately. You don't have to finish; race prizes still require a win. |
| 7 | Ride the Polo Derby | Talk to **Marguerite Delacroix** at the Polo Field in Golden Gate Park and finish the Derby. | Unlocks **Horse rental** and the **Park Steeplechase**. |
| 8 | Take a point-and-shoot picture | Phone → Camera → **Point and shoot**, then **Shoot**. | Teaches the camera (saved shots keep the in-game credit bar). |
| 9 | Find Wolfy | Go to the University of the City on Lone Mountain and finish Wolfy's **Lone Mountain Crit** bike race. | Your first bike race; Wolfy also hands out (questionable) Adverse Incentives tips. |
| 10 | Talk to Theo | Ask **Theo Park** at the Cervantes Library about the photo archives. | Starts the coyote photo bounty ($500 per coyote). |
| 11 | Get Padre Whidbey's number | Visit his office in Mission Hall and take his new number. | He joins your Messages contacts. |
| 12 | Take in some art | Enter the **Seattle Gallery** or the **Magpie Museum** (Fisherman's Wharf, 10 AM–5 PM). | Public-domain paintings (El Greco, Van Gogh, Monet and lesser-known masters) and a student grid portrait after Chuck Close. |
| 13 | Photograph an animal | Get any wild animal in an in-game photo: pigeons, gulls, sea lions, squirrels and so on. | A coyote also earns Theo's $500 archive bounty (Golden Gate Park or the Presidio around dusk). |
| 14 | Hit the nightlife | Go into a nightclub (Foundation Nightclub, 8 PM–4 AM, or 111 Pinner), start a DJ set, or attend a party. | The **Plus One** app lists tonight's parties. |
| 15 | Shelter or library | Stop by the dog shelter in Hayes Green or visit the Golden Sun Public Library. | Visits made before this goal is current don't count. |
| 16 | Get a new app | Download an app from the **SF3AM Store** app on your phone. | Apps marked "available" in the store aren't installed by default. |
| 17 | Bloopy Labs stakeout | Accept **Daphne Rourke**'s nighttime taggers mission inside Bloopy Labs, wait in a car across the street from 7:00 PM (taggers arrive 7:30–10:00 PM), tail their SUV to the tall eastern-edge tower on Polk St, and take a **Point and shoot** photo of their parked SUV. | Earns a **$1,000 bonus** and **100 pts**; extra points for photographing the taggers (**+100 pts**) and connecting to a tagger's phone with **Cracker** to acquire their name (**+100 pts**). |
| 18 | Run the open road | Finish the **Open Road Run** from Marigold Market to Quill Roasters. | Talk to the Customer inside Marigold Market (shop hours 8 AM–10 PM) to unlock it, then find Cass Moreno out front. |
| 19 | Bring Pip home | Talk to **Daphne Rourke** at Bloopy Labs, collect her border collie **Pip** at the **Dog Circus**, then escort Pip to Daphne's house on foot or in a car. | Daphne sends **$200** when Pip goes through his dog door. |
| 20 | Fly at the Kite Festival | Ask the clerk at **Sky Haight Kites** on Haight Street about events, accept the invitation, get a kite and fly it at **Crissy Field** while the festival is active. | Kites can also be bought at other toy/curio shops and flown anywhere outdoors. |

### Milestones and unlocks
The *Completed events*, *Apps and unlocks* and *Friendships* sections of Life Coach light up for:
- **First race / Polo Derby:** finish any race (win or lose); the Polo Derby unlocks horses.
- **Cracker installed / Bloopy installed:** see goals 4 and 5.
- **Closed a Bloopy Labs deal:** win over a business at the sales desk.
- **Foundation friend:** play a DJ set with a crowd peak of 60% or more. DJ Halogen and DJ Marigold put you on the guest list, so no more $15 cover. During a set the crowd tips you at 60% / 80% / 95% energy ($10 / $20 / $35 and 5 / 10 / 20 points), and a set of a minute or more pays a bonus of 30% of your peak in dollars. A peak of 85%+ makes the news.
- **Read White Fang:** the lectern at the Golden Sun Public Library (+5 points, once).
- **Dog walks:** take a shelter dog out from Hayes Green with Priya (at the counter inside; volunteer Gabe greets people out front) and bring it back: about $20–38 and 10 points per walk.
- **Personal bests:** each race's best time, wins and finished runs, plus your best Foundation crowd and distance travelled.

### Races
There are ten authored races: five motor races, two horse races, two bicycle races and one skateboard race. Each has a host you talk to (the 🏁 option in their menu; they also show on the Map app). You borrow the vehicle for the race, race one rival plus one extra racer along light-blue flares and checkpoints, and can hold the **Stop** key for about two seconds (or tap the race HUD's **Quit** button twice) to abandon. There is no entry fee. Finishing first pays **cash and points**; finishing at all counts as a completed run. **Replaying a race you already won pays 40%** of the prize, and the host offers a rematch after every run. Abandonment does not earn a finish record or prize.

| Race | Host (where) | Vehicle · course | Win prize | Notes |
|---|---|---|---|---|
| **Marina Sprint** | Dex Okafor (Marina) | Race car · one lap, Marina Blvd to Steiner and back along Chestnut | $300 · 50 pts | Goal 6. Dex is skill 0.82. |
| **Presidio Hill Climb** | Rae Castellanos (The Presidio) | Race car · point to point, from the Presidio Blvd gate (Spruce & California) up past the Parade Ground to the western ridge | $350 · 60 pts | Brake before the bends. Rae is 0.86. |
| **Japantown Drift** | Tomo Hayashi (Japantown) | Hot rod · two laps of the pagoda block (Divisadero, Geary, Scott and Turk), tight corners | $400 · 70 pts | Closed loop. Tomo is 0.84. |
| **Twin Peaks Dash** | Juno Park (Twin Peaks) | Race car · point to point, from Market Street up Lyon and the Twin Peaks switchbacks to the tower road (about 50 m of climb) | $450 · 80 pts | The toughest road race: Juno is 0.88. |
| **Polo Derby** | Marguerite Delacroix (Golden Gate Park Polo Field) | Horse (lent to you) · two laps of the polo field oval | $400 · 70 pts | Goal 7. Marguerite is 0.84. **Finishing unlocks Horse rental and the Steeplechase.** |
| **Park Steeplechase** | Sal Brunetti (Golden Gate Park) | Horse · eight hurdles from the windmills round the buffalo paddock and back | $550 · 90 pts | **Locked until you finish the Polo Derby.** The best prize. Sal is 0.87. |
| **Lone Mountain Crit** | Wolfy (University of the City) | Bicycle · one route around the Lone Mountain hills (Presidio Ave, Laurel, Pine, California and Baker), finishing through the campus by the library | $300 · 60 pts | Goal 9. Event bike supplied; Wolfy is 0.74. |
| **Wharf Downhill Dash** | Maya Tides (Fisherman's Wharf) | Skateboard · one loop from the seawall: east on Marina Blvd, up the Octavia hill, across Chestnut and downhill on Webster | $320 · 65 pts | Board and helmet supplied; finish position only, no trick scoring. Maya is 0.80. |
| **Open Road Run** | Cass Moreno (outside Marigold Market, Civic Center) | Race car · point to point from Waller St up Van Ness Ave and along Marina Blvd to Quill Roasters by the Wharf | $500 · 85 pts | **Locked until the Customer inside Marigold Market tips you off** (ask "Heard about any races?"). Goal 18. Cass is 0.86. |
| **Rose Garden Rush** | Flora Bautista (bottom of the Presidio, Lincoln Blvd at Park Presidio Blvd) | Bicycle · point to point, mostly downhill, south on Park Presidio Blvd, left on Fulton past Funston and Arguello, finishing under the arbor of the Golden Gate Park Rose Garden at Cherry, across Fulton from the Foghorn Bakery | $340 · 65 pts | Side race, not a goal. Bike supplied; Flora is 0.78. |

Besides the prize, every finished race adds a News headline (a different one for a win or a loss), a log entry and your best time to Life Coach. Accepting Dex's challenge unlocks the **Hot Rod** rental; older saves keep any rental they already earned. Race rewards stack with the weekly Bloopy paycheck, DJ tips and dog walks as the way to earn money.

## Project layout
- `index.html`, `css/` — shell, HUD, controller, phone UI
- `js/` — `main.js` (loop/state), `world.js` + `world/` (map), `models.js` + `models/` (characters, animals, vehicles), feature modules (`npcs`, `traffic`, `animals`, `items`, `interiors`, `apps`, `races`, `club`, `dogs`, `story`, `herb`, `meadow`, `comedy`, `headlights`, `gallery`, `parties`, `noodle`, `icecream`, `kites`), `agent/` (the Helper and Bloopy apps' AI agent), `settings.js` (phone settings, screenshots, PDF export), `storage.js`, `ai.js`, `audio.js`
- `api/` — optional PHP backend (auth, save/load, AI proxy)
- `lib/` — vendored three.js (MIT license)
- [`tests/`](tests/) — Node helper/smoke tests, PHP storage checks and Playwright browser regressions
- [`art/`](art/), [`docs/spec/prompt.md`](docs/spec/prompt.md) — art direction and the original brief
- [`docs/`](docs/) — audit review, historical playthroughs/audits, test ideas and archived `_c_...jpg` reference screenshots; [`docs/spec/`](docs/spec/) holds the design standards
- [`API_INFO.md`](API_INFO.md) — PHP endpoint contracts, storage, AI tiers, configuration, and test details
- [`scripts/`](scripts/) — build tools, including the printable map generator below

### Printable map
`npm run build:print-map` runs [`scripts/build-printable-map.mjs`](scripts/build-printable-map.mjs) and writes [`art/sf3am-printable-map.svg`](art/sf3am-printable-map.svg), a print-ready US Letter (8.5 × 11 in) visitor's map. The script reads [`data/world.json`](data/world.json) directly, so no browser is needed. It draws the coastline, big parks, lakes, the street grid, special roads, street labels, a few landmark pins, and numbered markers with a directory of featured businesses. Re-run it after changing the map and commit the new SVG. The featured businesses come from `featuredKeys` in the script and must match a `key` in `specials`, `wharf.buildings`, `southEdge.buildings` or `conferenceCenter`; the build fails if a key is missing. Street labels and landmark pins are hard-coded in the script (`streetLabels`, `mapLandmarks`).

## Modding and contributing
- [Modding guide](MODDING.md) — where every kind of game data lives and step-by-step recipes for adding buildings, named NPCs, items, races, comedians, news, phone apps, interiors and feature modules.
- [AI content guide](AI_CONTENT.md) — how AI-written text is prompted, the case study of tuning the Store's AI-built apps, and the levers for loosening or tightening tone (for example for an 18+ audience).

## Automated tests

The suite has three layers. As checked on December 4, 2026: **45 Node tests in 11 files**, **18 PHP checks** on this machine (plus two SQLite checks when `pdo_sqlite` is available), and **10 Playwright tests in 8 files**. These are test/check counts, not a coverage percentage or proof of complete playability.

```
npm test                 # front-end unit/smoke checks plus PHP tests
npm run test:frontend    # JavaScript helpers, routes, saves, and smoke checks
npm run test:php         # credential and storage unit tests
```

`npm test` runs the Node and PHP suites, **not Playwright**. These fast checks require Node 18+ and PHP 8.1+. The PHP suite uses temporary storage and does not change the configured game database; its SQLite branch is conditional on the installed PDO driver.

| Layer | Current coverage | Important boundary |
|---|---|---|
| [Node tests](tests/js/) | Core helpers/events; route sampling and braking profiles; rental unlock reconciliation and rewards; skateboard slope/balance; save selection, snapshots and truncated Unicode; weekly salary; generated-app rotation; gallery rotation/purchases; Newark/Detroit music and Pipeline feed/speech lifecycle; module graph, shell and JSON smoke checks | No real browser, WebGL, listening test or human handling assessment |
| [PHP checks](tests/php/run.php) | Credential limits; flat-file user/save replacement, isolation and deletion; optional in-memory SQLite/PDO saves and lookup | Not an HTTP endpoint, MySQL, session-fallback or production deployment test |
| [Playwright tests](tests/e2e/) | Robotaxi pickup/ride/fare/drop-off and vehicle contact; Presidio and Broderick Hill jumps; Scaffold Newark/Detroit/Pipeline/Division Street/Classic Literature with mocked AI/voices; gallery art, purchases and persistence; point-and-shoot camera lifecycle; mural fit; bicycle rider pose; southern border/111 Pinner access; windmill garage traffic; held items (use, bag hold/put away/drop, `,` tap/long-press, pickups); Helper/Bloopy phone actions and confirmations; Golden Gate Park entrance walks; Rose Garden walks, woods sidewalk and the Rose Garden Rush route/start/Life Coach listing; ice cream weekly treats, kite flight and festival goal; gym bench press and mat stretching | Desktop Chromium with software WebGL support, not real-device performance or a complete race playthrough |

Run browser regressions separately with Node 20+:

```
npm ci
npx playwright install chromium
npm run test:e2e
```

On resource-constrained systems, use `npm run test:e2e-slow` to run tests one at a time with a single Playwright worker. The default `npm run test:e2e` keeps its normal parallelism. To list tests without launching a browser, or run a focused case:

```
npx playwright test --list
npm run test:e2e-slow -- camera.spec.mjs
node --test tests/js/storage.test.mjs
```

Browser tests use fresh contexts and route only checked-in game assets; external requests are blocked, so no running server, PHP account or AI provider is needed. Failure traces are retained by [`playwright.config.mjs`](playwright.config.mjs); local output goes in the git-ignored `test-results/`. On Linux, use `npx playwright install --with-deps chromium` if browser system dependencies are missing.

The next gaps are completion regressions (race abandonment and interior conversation progress, plus full Coder rounds), real touch in Tokyo Harbor/AR and specialist apps, human race balance, and normal-clock endurance. See the [consolidated audit](docs/Audit_Review_2026-12-04.md) for priorities and the limits of earlier accelerated playthroughs.

## Playthroughs and Audits
- [PHP utility security review](docs/SECURITY-REVIEW.md) — unauthenticated PHP utility findings and follow-up notes.
- **[Audit review and consolidated priorities](docs/Audit_Review_2026-12-04.md)** — start here for what is implemented, partially addressed, still open, unverified or better deferred.
- [Accessibility Audit](docs/Accessibility_Audit_2026-12-11.md) — keyboard, focus, zoom/reflow, screen-reader, motion, contrast, timing and input-access findings with an implementation plan.
- [Observed Limitations and Test Gaps](docs/observed_limitations.md) — dated observations and tradeoffs, not a current bug list.
- [Mobile and Small-Screen Audit](docs/Mobile_Audit.md) — historical portrait, landscape and tablet browser checks.
- [December 2026 Playthrough and Replayability Audit](docs/Playthrough_2026-12-01.md) — historical presentation/gameplay findings, accelerated calendar testing and longer-term proposals.
- [Waypoint and Playability Audit](docs/Waypoint_Audit.md) — historical navigation, race, taxi and progression findings.
- [Cultural Sensitivity and Tone Audit](docs/Cultural_Sensitivity_Audit.md) — checks characters, dialogue, satire targets and AI tone guardrails for content that punches down.
- [AI Token Usage Audit and Throttling Plan](docs/AI_Token_Usage_Audit_2026-12-15.md) — every AI call site, Gemini cloud cost drivers (thinking tokens, failover, timeouts), lazy venue generation and budget tiers for when tokens get tight.
- [Test ideas](docs/TestIdeas.md) — the short touch-testing note.

Historical reports retain their original findings and build references; only relative links changed when they moved. Current statuses live in the audit review.

## To-do / ideas not yet done
- Human playtest and tuning pass: race difficulty, economy (prices, tips, rewards), NPC density per district, night-time spookiness, shop stock rotation.
- Mobile/touch testing on real devices (D-pad feel, DJ panel layout, pinch zoom, Web Share save flow for screenshots).
- Continuity rather than just more content: optional recurring events, venue/volunteer relationships and persistent keepsakes built on the existing apps and activities.
- Audio: evaluate the existing Scaffold stations and positional ambience by listening; consider streetcar/shop sound polish rather than treating radio as missing.
- Accessibility: keyboard-only menu navigation audit, reduced-motion option, colour-contrast review.
- Optional AI polish: richer NPC memory across sessions and source-grounded news; evaluate caching beyond the existing IP rate limit in [`api/ai.php`](api/ai.php).
- Visual polish: more Victorian facade variety and trim detail, rain splashes and puddle reflections, hand-painted textures echoing the art in `art/`.

These are candidate directions, not commitments; the [audit review](docs/Audit_Review_2026-12-04.md) separates likely fixes from optional expansion.
