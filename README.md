# SF3AM — an open-world game

<p align="center">
  <img src="art/sf3am-logo.svg" alt="SF3AM logo" width="520">
</p>

**SF3AM** is a moody, low-poly, open-world browser game set in a simplified western San Francisco — Van Ness to Park Presidio, from Haight north: Pacific Heights, Fillmore, Japantown, Hayes Valley, Alamo Square, the Inner Richmond, the Presidio out to the Golden Gate Bridge, the Marina and the Wharf. It was built from [`prompt.md`](prompt.md), to the conventions in [`spec/`](spec/) (the Alta Redwood standards) and with the colour and mood of the artwork in [`art/`](art/).

A game by [Daniel McKeown](https://danmckeown.info).

## Run it

SF3AM is a static site (ES modules + vendored three.js) with an **optional** PHP backend.

```
php -S localhost:8000        # PHP available: accounts, server saves, AI proxy (SQLite or flat-file)
# or any static host/server – no PHP needed (python -m http.server, nginx, GitHub Pages…)
```

Open `http://localhost:8000/`. At startup the game probes `api/probe.php`; if PHP is absent it falls back to browser storage
(IndexedDB/localStorage) and local accounts. Settings → Debug shows the PHP status, storage driver, session storage and AI tier.

### Configuration
- `config.php` holds defaults; put overrides in `config.local.php` (git-ignored; see `config.local.example.php`) — database (`sqlite` default, `mysql`/MariaDB supported, flat-file fallback when `pdo_sqlite` is missing) and the AI tiers.
- AI NPC engine tiers: local **Ollama** → cloud LLM (OpenAI-compatible) → deterministic fallback dialogue. With no AI configured everything still works.
- Data (map, NPCs, items, races, news) lives in modular JSON under [`data/`](data/).

## Controls
WASD/arrows or the on-screen D-pad move; **/** talk · **.** interact/use · **,** stop/exit · **'** bag; drag/Q/Shift+E orbit the camera, wheel/pinch zoom (the on-screen controller never changes size); **P** phone; **M** mute; **Esc** pause (screenshot, settings).

## Project layout
- `index.html`, `css/` — shell, HUD, controller, phone UI
- `js/` — `main.js` (loop/state), `world.js` + `world/` (map), `models.js` + `models/` (characters, animals, vehicles), feature modules (`npcs`, `traffic`, `animals`, `items`, `interiors`, `apps`, `races`, `club`, `dogs`, `story`), `settings.js` (phone settings, screenshots, PDF export), `storage.js`, `ai.js`, `audio.js`
- `api/` — optional PHP backend (auth, save/load, AI proxy)
- `lib/` — vendored three.js (MIT)
- `art/`, `spec/`, `prompt.md` — art direction, design standards and the original brief
