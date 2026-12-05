# SF3AM: audit review and consolidated priorities

**Review date:** December 4, 2026  
**Game baseline:** `aa3fd86` (chicken sketch mural; before this documentation reorganisation)  
**Method:** historical-report synthesis, current source/test inspection, `npm test`, and Playwright test discovery. No new browser playthrough, real-device test, audio evaluation or normal-speed endurance run was performed.

## Bottom line

The old critiques still identify useful priorities, but they are no longer a reliable unchecked backlog. Navigation and taxi guidance have improved; Life Coach exists; the city, activities, music and test suite have expanded substantially. Cycling and photography are now playable systems, not merely proposals.

The strongest remaining theme is **completion consistency, small-screen readability and continuity between activities**, not a shortage of content. Two December playthrough defects still have the same source-level cause: abandoning a race can satisfy the story's finish goal, and generic interior conversations do not share exterior meeting/progress semantics. The Coder missing-import crash has been addressed in source, but its completion path still lacks focused coverage.

Do the small correctness and usability work first. Then try one optional recurring activity/relationship arc using existing systems, rather than treating every proposed race, currency, reputation system or six-week career as a commitment.

## Sources and how to read statuses

| Key | Accumulated source | What it establishes |
|---|---|---|
| W | [Waypoint and Playability Audit](Waypoint_Audit.md), November 18 | Navigation/scanner failures, race and taxi friction, successful DJ/save flows, Day 14 accelerated observations, progression proposals |
| P | [December 1 Playthrough](Playthrough_2026-12-01.md) | Completion bugs, interior talk mismatch, HUD/portrait issues, improvements over W, Day 43 calendar/save checks, cycling and multiweek proposals |
| M | [Mobile Audit](Mobile_Audit.md), December 2 | Measured portrait Pause clipping; title/controller/phone fits at selected sizes; explicit real-device limitations |
| L | [Observed Limitations](observed_limitations.md), November snapshot updated December 2 | Original test gaps, save-age report, environmental limitations and intentional tradeoffs |
| T | [Test ideas](TestIdeas.md) | Tokyo Harbor and AR touch follow-up |
| R | [README](../README.md) to-do list at this review | Human tuning, mobile, variety, audio, accessibility, AI and visual-polish directions |

The [design standards](spec/alta-redwood-standards-for-game-design-v2.md) and [original brief](spec/prompt.md) supply context, not additional witnessed defects. The five `_c_...jpg` files in this folder are preserved reference images without reliable build/platform provenance; they are not new test results.

- **Implemented:** current source contains the requested mechanism; this does not imply exhaustive verification.
- **Partly addressed:** some requested behavior exists, but remaining UX or coverage is substantial.
- **Open, source-backed:** the historical failure's cause is still present in the inspected code.
- **Needs replay:** an old observation/report has not been established on this baseline.
- **Deferred / tradeoff:** an optional idea or deliberate limitation, not an accepted bug fix.

Original reports are historical snapshots. Their dates, measurements, race counts and recommendations remain intact; only relative links were adjusted after moving them. This document is the current interpretation, not a retrospective rewrite of what testers saw.

## Implemented or substantially addressed

| Accumulated critique/request | Current evidence and assessment | Remaining boundary |
|---|---|---|
| Race objectives lead to route starts instead of hosts (W) | **Implemented.** [Race listing](../js/races.js#L120) resolves host posts and exposes separate route-start coordinates; [story waypoints](../js/story.js#L14) use that listing. P already observed correct Dex/Marguerite targets. | No dedicated host-relocation regression in the current suite. |
| Cracker null-parent failures across transitions (W) | **Implemented.** [Scanner](../js/apps/cracker.js#L19) clears labels/candidates at interior/load/start events, guards objects again during projection, and hides labels inside/paused. P did not reproduce the earlier failure. | No focused scanner transition test; do not claim all app-update failures are eliminated. |
| Taxi arrival and boarding are unclear (W) | **Substantially addressed.** [Pickup guide](../js/traffic.js#L1018) gives direction, distance, ETA/waiting state and boarding instruction; [browser regression](../tests/e2e/robotaxi.spec.mjs) covers a ride through fare/drop-off. | Apartment occlusion and park-lawn pickups still warrant ordinary play. Guidance does not make every pickup point nearby. |
| Need a goals page with milestones, records, friendships and unlocks (W) | **Implemented.** [Life Coach](../js/apps/lifecoach.js) consolidates these; [story](../js/story.js) now has fifteen goals and saved dismissal/restore behavior. | A richer onboarding chain is not a recurring weekly progression system. |
| First car corner and horse steering need assistance (W, P) | **Partly addressed.** [Race assistance](../js/races.js#L418) provides horse heading correction and low-speed vehicle recovery; nearby traffic corridor clearing runs during races. Marina has rounded route corners in [race data](../data/races.json). | Human novice balance, untimed practice, advance corner warnings and an explicit penalized reset remain unproven or absent. Do not re-add assistance as if none existed. |
| Coder results throw `bus is not defined` (P) | **Addressed in source.** [Coder module](../js/apps/coder.js#L3) now imports `bus`; summary has a one-time round/log guard. | No full-round Coder test or fresh results-screen replay in this review; see the new scoring observation below. |
| Loaded save may be older than the latest save (L) | **Mitigated; original report not reproduced.** [Storage tests](../tests/js/storage.test.mjs) verify newest-source selection, tie behavior, snapshots, account/guest slots and truncated Unicode. W and P restored their tested saves successfully. | These are not proof about the original report, all HTTP/storage failure timings or every driver. |
| Add a cycling vertical slice (P) | **Core request implemented, proposal only partly fulfilled.** [Lone Mountain Crit](../data/races.json) supplies a bike, rivals and a campus finish; bikes have race tuning/stamina. [Bike browser test](../tests/e2e/bike.spec.mjs) checks rider pose. | Not the proposed waterfront medal time trial; no automated complete bike-race run, medal ladder, ghosts, split records or real-touch balance evidence. |
| Add photo/wildlife exploration (P) | **Partly implemented.** [Point-and-shoot camera](../tests/e2e/camera.spec.mjs) has lifecycle coverage; [story](../js/story.js) includes camera, gallery and animal goals; [campus archive](../js/interiors/campus.js#L84) pays Theo's coyote photo bounty. | A curated multi-stop photo walk with postcards/relationship consequences is still an optional extension. |
| More places, interiors, named people and movement variety (W, P, R) | **Substantially advanced.** [World data](../data/world.json) now includes the rebuilt Wharf, campus, gallery, east/south borders and 111 Pinner; [race data](../data/races.json) has eight races across cars, horses, bike and skateboard. | More locations do not by themselves resolve activity continuity or human balance. |
| Music outside Foundation is missing (R) | **Outdated as a blanket claim.** [Scaffold](../js/music/scaffold.js) supplies multiple stations, including Newark Path, Detroit Fire and Pipeline; [tests](../tests/e2e/scaffold.spec.mjs) cover selected playback lifecycles. | Station presence and mocked speech tests do not judge listening quality. Streetcar/shop sound polish remains a separate idea. |
| Add server-side AI rate limiting (R) | **Already implemented.** [AI endpoint](../api/ai.php#L48) has an IP-based 60-request rate-limit check. | Caching, deployed behavior and optional richer NPC memory are separate work; this is not a security assessment. |

## Highest-value remaining work

These priorities combine repeated observations, current causes and missing acceptance checks. They are recommendations, not gameplay changes made by this review.

### 1. Make activity completion and conversations consistent

**Open, source-backed (P): race abandonment advances story completion.** [Story](../js/story.js#L105) sets `raceDone` for every `race:end`, while [races](../js/races.js#L570) explicitly emit a result with `completed: false` on abandonment. Rental-record reconciliation does not fix this separate story flag.

Acceptance: a quit/DNF does not tick the finish goal, earn a completed record or unlock a rental; a completed loss does; retry remains discoverable. Test event-to-story behavior as well as reward helpers.

**Open, source-backed (P): interior talk does not satisfy the shared meeting flow.** [Generic interior conversation](../js/interiors/people.js#L53) opens dialogue without the `npc:talk` event or exterior meeting statistics that [story](../js/story.js#L30) uses. Staff/counter targeting also needs a UX check, not just a statistics fix.

Acceptance: genuine staff/patron conversations satisfy "Say hello" once, with consistent meeting semantics; browsing wares alone does not. `/` and `.` should distinguish talking from shopping clearly.

**New source observation:** [Coder summary](../js/apps/coder.js#L148) records the round's best/log score before adding the perfect-round bonus. A flawless displayed total can therefore differ from the stored best/journal total. Verify intended semantics alongside mixed-answer, all-correct, reopen and exactly-once completion cases. This review did not replay the UI or change scoring.

### 2. Re-measure compact HUD and specialist apps

**Needs replay; high-priority historical defect (P, M):** Pause was outside the 390 px viewport. The current [topbar styles](../css/style.css#L30) still use the same flex/no-wrap structure without a dedicated compact topbar rule; this review does not assert a new pixel measurement.

Acceptance: every top-level control fits at widths 320, 360, 390, 430, 768, 844 and 1024, including long district names, large cash/day values, short landscape heights and non-zero safe-area insets. Check individual element rectangles, not only document overflow.

**Partly addressed (W, P, M):** objectives can be dismissed/restored, race HUD opacity is lower, and taxi guidance has its own panel. Crowding is not thereby closed. Check objective/waypoint/prompt/toast priority, race road visibility, initial-flat camera obstruction and seated comedy portrait framing.

Preserve the established controller. Prioritise the information around it, and group onboarding-critical phone apps rather than deleting specialist apps to reduce clutter.

### 3. Play every race as a person, including recovery

**Needs human validation (W, P, L):** complete all eight current races with ordinary keyboard and touch input. Record first-try finish rate, confusing corners, curb/parked-car collisions, off-route recovery, brake/boost understanding and rematch clarity. The original scripted successes do not settle novice handling.

Prefer a small practice/recovery/readability pass before another large race catalogue. The skateboard's balance lock, falls and rail handling also need real-input play; the helper tests only establish slope, steering threshold and balance calculations.

### 4. Test real mobile workflows, not just resized Chromium

**Still open (M, T, R):** iPhone Safari and Android Chromium, portrait/landscape, D-pad plus action simultaneously, orbit/pinch, lost pointer capture, app scrolling, virtual keyboards and screenshot Web Share/cancellation.

Start with **Tokyo Harbor and the AR headset**, as T requested. Then Map, DJ, comedy replies, sales desk, Coder, generated chat and Data Broker/PDF. Check close/back/overlay transitions restore world controls.

Record viewport/browser chrome, safe areas, sustained frame times and thermal/battery behavior during a 10-15 minute session. Desktop emulation cannot close these items.

### 5. Exercise normal-clock endurance and the economy

**Still open (W, P, L, R):** at least one full normal-clock virtual week, repeated venue/app transitions, income/spending uses, NPC/message variety, stock turnover, weather, and save/reload. Profile frame-time and memory trends, not one FPS snapshot.

P's Day 43 run added about 102 simulation seconds with a 240x calendar speedup. It established sequential daily turnover, bounded sampled histories and one browser-save restoration, **not seven hours of endurance**, a memory-leak result, weather variety or a balanced multiweek economy. W's FPS and L's software-rendering FPS are also environment-specific observations.

### 6. Add one small continuity experiment

**Partly addressed, still worth considering (W, P):** fifteen goals, salary, race records, photography and new venues provide more structure, but [story](../js/story.js) still ends in exploration rather than an authored weekly championship or multiweek arc.

Extend Life Coach with one optional recurring invitation and one lasting consequence: a shelter-volunteer keepsake, a venue-regular relationship, or a small cycling series. Validate that it creates a meaningful second visit before adding a citywide reputation economy. Missed events should recur; calm wandering should remain valid.

## Other test gaps to retain, not label as current bugs

| Item from the accumulated notes | Current disposition / useful next check |
|---|---|
| Tent/Karen encounter (L) | Owner-reported as encountered, but not independently instrumented. Capture build, sleep conditions and outcome; do not continue listing it as never seen by anyone. |
| Coyotes never observed in the original pass (L) | Original observation gap, not proof they fail to spawn. Wildlife photo/bounty content now makes an ordinary-progression encounter and payout check useful. |
| Streetcar boarding and roof/camera occlusion (L) | Needs current ordinary play at stops and while moving; no dedicated regression. |
| Conure refuses rain/night walks; Bag key ignored in a modal (L) | Behavior constraints, not automatically bugs. Verify guidance and modal/input safety before deciding whether to change them. |
| MySQL and PHP fallback/session behavior (L) | PHP checks use temporary FileStore and optional in-memory SQLite, not MySQL or deployed HTTP/session flows. Keep a deployment checklist separate from browser tests. |
| Accessibility (R) | Keyboard-only menus, focus/return paths, contrast and reduced-motion support still warrant a dedicated pass. No current accessibility coverage claim is justified. |
| Foundation DJ, shelter walks, relationships, shopping/resale (P, R) | Earlier successes and current implementations do not establish repeat-event, economic or long-run balance. Include them in the normal-clock pass. |

## Deferred, no longer relevant, or reasonable tradeoffs

These are proposed dispositions, **not owner-approved permanent won't-fix decisions**.

- **Remove obsolete "missing feature" wording:** Life Coach, host waypoints, basic taxi guidance, outside-club radio, cycling support and AI rate limiting exist. Keep their remaining UX/test work, not the original implementation request.
- **Do not build a second goals dashboard:** P explicitly recommends extending Life Coach. Likewise, do not prescribe a repeat-win payout reduction; 40% repeat rewards already exist and are tested.
- **Treat the exact six-week roadmap as a menu, not a backlog:** waterfront time trial, Presidio climb, Japantown cycling criterium, park skills/cyclocross loop, courier circuit and city relay are distinct ideas. Lone Mountain cycling fulfils the broad family, not every route or medal proposal. Courier jobs, mixed-mode transitions and cyclocross remain larger new systems; defer until one existing event is human-validated.
- **Defer broad careers and ownership systems:** Foundation residency, Giggles hosting, neighborhood reputation/change, investigations from Cracker secrets, vehicle modifications, apartment upgrades and a city cup may be valuable, but none is necessary to repair current completion or usability. Try one connected arc first.
- **Keep deliberate low-poly simplicity:** L labels basic models/shared baked outfit colours as intentional. More facade/decor detail is optional; wholesale model/texture replacement is not an audit obligation. Prioritise readability, placement and camera obstruction over expensive puddle/reflection polish until performance is measured.
- **Keep static/local-first and optional AI:** browser-local accounts and deterministic dialogue are scope choices, not failures to provide cross-device server identity or mandatory cloud services. Test and describe the boundaries honestly.
- **Keep environmental constraints separate:** hidden-tab `requestAnimationFrame`, software-WebGL FPS and absent `pdo_sqlite` are test/platform conditions, not proof that visible gameplay is broken.
- **Accept nearest-road taxi pickup provisionally:** walking out of a park to a reachable road is a reasonable transport constraint if distance and boarding instructions are clear. Revisit only after a current pickup test shows unreasonable friction.

## Test suite: growth, evidence and next additions

On this baseline, `npm test` passed **45 Node tests in 11 files** and **18 PHP checks**. SQLite was not exercised on this machine; its conditional branch adds two checks when the driver is present. `npx playwright test --list` discovered **10 browser tests in 8 files**; those browser tests were **not executed in this review**.

The [README test guide](../README.md#automated-tests) now documents all three layers, focused commands and `test:e2e-slow`. Coverage includes storage/reward/route helpers, salary, app/gallery rotation, music/speech, and browser regressions for taxi, selected stations, gallery, camera, murals, bike pose, the southern border and windmill traffic.

The highest-value additions are a few acceptance-driven regressions, not a raw count target:

1. Abandon/DNF versus completed-loss story progression and rental/record consistency.
2. Interior conversation progress versus browsing.
3. Full Coder rounds, displayed/stored scores, completion log and reopening.
4. Element-level compact HUD bounds and representative specialist-app transitions.
5. Scanner transitions and complete new race flows, after human play establishes the intended experience.

Automated mocked AI/voices do not assess model quality or audio; browser regressions do not replace real touch, race balance or endurance. Future findings should record date, exact build, platform, normal versus accelerated timing, reproducible steps and result. Keep new statuses here rather than silently checking off historical reports.
