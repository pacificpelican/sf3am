# SF3AM Observed Limitations and Test Gaps

**Original snapshot:** November 12, 2026, 13:28:58 PST  
**Original snapshot commit:** `c4efb323efa0ab16f4d3765053c30230fd5ab7ec` (`c4efb323`, `Finish SF3AM: polish modules, camera tweaks, README known limitations and to-dos`)  
**Archive updated:** December 2, 2026  
**Repository baseline at update:** `4332cd81698d7ed7b58f3aec408970345e7a76db` (`4332cd8`, `add new Portland Jazz station with new generative music engine to Scaffold app in in-game phone`)

This document preserves the "Known limitations" list moved from the README and adds provenance and status. The original list was recorded at once, so its timestamp is the date it was documented rather than proof that every behavior was first introduced by that commit. A "test gap" is not necessarily a bug, and an old observation may no longer describe the current build.

## Status vocabulary

- **Observed:** seen during playtesting, automation, or in a credible player report.
- **Not observed:** implemented or expected, but not encountered by the original test pass.
- **Current limitation:** a known behavior or constraint as of the noted snapshot.
- **Intentional tradeoff:** understood as deliberate or acceptable for the current scope.

## Gameplay and simulation

- **Karen encounter — observed:** pitching a tent and sleeping can summon either a cop or a Karen. The original November 12 snapshot recorded only the cop path as tested. On December 2, 2026, the project owner reported encountering the Karen while sleeping in a tent; that report has not yet been independently replayed in an instrumented test, and no build hash was captured at the time of the encounter.
- **Coyotes — original test gap:** only appear in the big parks at night or on random days and were not observed in the original November 12 testing.
- **Streetcar — current limitation:** it is hard to catch while moving, so waiting at a stop is more reliable. The camera sits behind the roof, which hides the rider.
- **Robotaxi — current limitation:** it stops at the nearest road; pickup from a park lawn may require walking about 60 m.
- **Races — original test gap:** `marina_sprint` was driven to the finish, and the two horse races were won, only by a scripted bot. `presidio_hill_climb`, `japantown_drift`, and `twin_peaks_dash` were started and driven but not completed, leaving human balance and difficulty untested. Parked curb cars, instanced in `traffic.js`, can block the outer 2–3 m of a road. Moving more than 45 m off a route stops route tracking until the player returns.
- **DJ panel — current limitation:** it covers about 60% of a small viewport. The club closes at 4 AM game time, which arrives quickly because the clock runs about 25 seconds per game hour.
- **Conure — current limitation:** the bird will not walk in rain or at night.

## Rendering and performance

- **Performance — environment-specific observation:** the original test measured about 37 fps in busy Japantown under headless software rendering and 60 fps elsewhere. NPC density scales down through `G.npcScale`, and render resolution adapts. Real-GPU and mobile-device profiling remained outstanding in the original snapshot.
- **Models — intentional tradeoff:** some pieces, including horses and a few props, are intentionally simple. `makePerson().setColor` is a no-op because outfit colours are baked into shared geometry.

## Saves, input, and browser environment

- **Saves — uninvestigated report:** one report described a loaded save as older than the last save, possibly from a storage/load timing issue. It was not reproduced or investigated in the original snapshot.
- **Bag key — current limitation:** the `'` key is ignored while a dialogue or modal is open.
- **Embedded or hidden browser tabs — automation constraint:** they do not fire `requestAnimationFrame`. Automated browser tests must override it, for example with `window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16)` in an init script. Normal visible browser tabs are unaffected.

## Backend and security

- **PHP storage — current limitation:** without the `pdo_sqlite` extension, the backend uses the flat-file `data_store/`. The MySQL/MariaDB driver was untested in the original snapshot.
- **Static mode — scope and security:** without PHP, accounts are local to the browser and use salted SHA-256 hashes. This is suitable for a game account, not a substitute for production authentication or real security.

## Follow-up

The next useful checks are to replay the tent/Karen and save-age reports with the exact build recorded, complete each race as a human-controlled playthrough, observe coyotes through ordinary progression, and repeat the performance audit on real desktop GPU and mobile hardware. New checks should add a date, tested commit, platform, reproduction steps, result, and whether the item remains reproducible.
