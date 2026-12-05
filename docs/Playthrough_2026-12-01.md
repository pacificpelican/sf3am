# SF3AM Playthrough: Presentation, Virtual Weeks, and Replayability

**Date:** December 1, 2026  
**Build:** `5dbcd633b73ef2039b9e6ee7d4084c402d3bb149`  
**Scope:** Browser playthrough, visual inspection, accelerated calendar testing, and recommendations. This report does not implement gameplay changes.

## Bottom line

SF3AM is already an appealing place to spend an evening: the warm interiors, purple-and-orange interface, foggy streets, phone apps, and locals reacting to your activities give it a recognizable identity. Giggles is especially effective at turning a location into an experience rather than just another enterable building.

Its longer-term problem is not a shortage of features. It is the shortage of **reasons for those features to matter differently next week**. More vehicle types alone will not solve that. A small cycling series, persistent neighborhood relationships, and a visible weekly calendar would do more than another collection of disconnected apps.

First, repair activity completion and small-screen usability. In this playthrough, Coder's Challenge crashed at its results screen, and abandoning the first car race advanced the story without granting the corresponding rental unlock.

## Method and limits

- Used a fresh guest session at `http://127.0.0.1:8765/index.html`, served by a temporary static Python server. This origin had no localStorage entries before starting; no existing save was deliberately replaced.
- Used the integrated Chromium browser on Windows. Inspected a 1280 x 800 desktop viewport and a 390 x 844 portrait viewport. Portrait resizing is **not** a real-device touch, keyboard, GPU, or safe-area test.
- Installed the documented timer-based `requestAnimationFrame` workaround because the shared browser page was not visible. The simulation still used the game's normal delta-time clamp.
- Combined UI clicks and keyboard movement with explicitly controlled teleports between destinations and to interaction positions. Travel times, route discovery, and the complete city-on-foot experience were therefore not evaluated.
- Drove part of Marina Sprint with timed keyboard input, then abandoned it. Did not complete or win that car race.
- Started Polo Derby normally. After a short manual-input segment, a scripted controller read the route and issued W/A/D keyboard inputs approximately every 100 ms. It did not teleport through checkpoints or edit race outcomes. This validates completion plumbing, **not human race balance**.
- Initially observed local Ollama requests being aborted. Switched the in-memory AI tier to fallback before the comedy visit and calendar test for repeatability. AI quality and backend accounts were not evaluated.
- Separated direct observations below from source-backed analysis and proposed features. Did not judge audio quality: browser interaction and screenshots are insufficient evidence of the listening experience.
- The accelerated calendar method and its limitations are described separately below. It is not a claim of having played six weeks at normal speed.

This is a new pass, not a restatement of the [November waypoint audit](Waypoint_Audit.md).

## What I actually played

| Activity | Result and boundary |
| --- | --- |
| Fresh start and phone | Started with $250; opened the phone and Map; the Bluebird Cafe objective and waypoint appeared. |
| Walking and cafe | Verified ordinary movement; teleported to the cafe exterior, entered with `.`, and walked to the counter. The room was readable and attractive. |
| Conversation | Talked to the cafe Regular and later Vic Tran, but the tutorial's talk step remained active. Talking to exterior Dex finally advanced it. |
| Fillmore Circuits | Browsed the gadget counter, then spoke to Vic separately and bought Cracker for $120. Cash became $130. |
| Marina Sprint | Accepted Dex's offer; countdown, opponents, flares, checkpoint HUD, and driving worked. Reached eight passed checkpoints out of seventeen before quitting. Did not verify a car-race finish. |
| Bicycle rental | Rented through the phone for $8, reducing cash to $122. The rental appeared 5 m away; boarded with `.`, rode forward, and steered. This was a short test, not a course or hill-climbing benchmark. |
| Giggles | Entered, found a free seat, sat with `.`, watched the close stage camera, and submitted "Great set!" The comic later replied. Stood up and exited. |
| Cracker scanner | Enabled it through its UI, then retained it during later location changes and calendar testing. |
| Polo Derby | Completed both laps, all twelve checkpoints, second of three, with a saved best of **1:20.4**. Scripted steering was used. No win money was awarded; both horse and first-race rental flags unlocked. |
| Coder's Challenge | Submitted one correct answer and four deliberately incorrect answers. Correct-answer points and wrong-answer feedback worked; **See results** raised `ReferenceError: bus is not defined`. |
| Bird Monitor | Opened it near midnight; it reported Kiwi asleep, joy 30%, with a live in-game timestamp. |

Foundation DJ performance, shelter-dog completion, all other race finishes, shopping/resale profitability, robotaxi boarding, and extended relationship conversations were not re-tested end to end in this pass.

## How it looks

### Strongest presentation

**The cafe sells the fantasy immediately.** Wood flooring, green wall panels, orange counter trim, plants, windows, and string lights make a pleasant contrast to the street. The simple characters fit the room rather than looking like an unrelated art style.

**Giggles has a convincing sense of occasion.** Brickwork, the illuminated sign, the microphone, warm stage lighting, audience heads, and the closer seated camera create a distinct venue. The typed captions and eventual response to a cheer make the show feel present. Preserve this place-specific presentation when adding activities.

**The street palette holds together.** The rainy Marina race view had legible road markings, Victorian facades, trees, parked cars, and restrained distance haze. The waterfront offered a much more open silhouette with boats and piers. These contrasting spaces are a useful foundation for varied events.

### Presentation friction

- **Too much permanently competes with the scene.** The story objective stayed visible over both racing and the comedy show. During racing, the objective plus central race panel occupied the area where the player needs to read the road ahead.
- **The phone has breadth but little editorial hierarchy.** A new player is immediately offered many apps. Life Coach, Map, Messages, and transport deserve a clearer "start here" grouping; entertainment and specialist apps can remain available without equal onboarding emphasis.
- **Near-building camera obstruction needs attention.** At the initial flat, the compact view included nearby building geometry cutting horizontally across the scene. Add a doorway/camera obstruction check before polishing more distant scenery.
- **Portrait framing is not equivalent to a desktop crop.** The seated comedy view cut off much of the stage composition, while controls, captions, and the player badge occupied substantial lower-screen space.
- **There is a measurable small-screen defect.** At 390 px width, the Pause button extended from approximately x=376.56 to x=408.16, beyond the right edge. The document reported no horizontal overflow, so a page-overflow check alone would miss this clipped control.

Keep the game's recognizable on-screen controller; improve layout around it rather than solving crowding by removing the established controls.

## How it plays

### Navigation is better than the older audit suggests

Map categories, named destinations, arrival notifications, and the objective waypoint make useful short loops. Dex and Marguerite were correctly targeted at their host positions in this pass. The current [race listing](../js/races.js) resolves hosts rather than merely returning the route start.

The scanner also survived the tested exterior jumps and interior transitions without reproducing the old null-parent failure. Its [current implementation](../js/apps/cracker.js) clears candidates at transitions and guards projected NPC objects. These observations are encouraging, not exhaustive regression coverage.

### Conversation needs the same consistency as shopping

At Bluebird, approaching the obvious counter selected **Browse wares** rather than a conversation with Bea. Pressing `/` there did not produce the expected social interaction. Speaking to the nearby Regular did open dialogue, but did not satisfy "Say hello to someone."

This is more than ambiguous wording: [interior people](../js/interiors/people.js) use a separate conversation path that does not report the same meeting event/statistics as [exterior NPC talk](../js/npcs.js). Vic's interior conversation also left the tutorial waiting; Dex's exterior conversation completed it.

**Recommendation:** give genuine interior conversations the same meeting/progress semantics, and let the targeting UI distinguish "talk to staff" from "browse counter." A player should not need to discover an implementation distinction between two kinds of people.

### Racing has a good event shell, but still needs a learning layer

The offer, countdown, opponents, checkpoint display, and results make racing feel integrated into the city. Polo Derby's second-place finish unlocked rentals without requiring a win, which is a good accessibility decision.

The car's first major turn still required deliberate braking and steering in this test. I got through the initial straight, but did not complete the race; that is evidence of onboarding friction, not proof that the course is impossible. The horse completed the oval using route-aware scripted steering, so this pass cannot establish whether a novice finds it comfortable.

Add a short untimed practice option, an explicit brake/boost explanation, advance corner warnings, and a recover-to-route action with a time penalty. Keep a finish medal available independently of winning.

### Two concrete completion defects

**1. Coder's Challenge results crash**

Reproduction:

1. Open Coder's Challenge.
2. Submit answers for all five puzzles, using Next puzzle between them.
3. Select **See results**.

Observed: a blank phone content area and `ReferenceError: bus is not defined`, with the stack at [the summary function](../js/apps/coder.js#L150). The module uses `bus.emit` there without importing `bus`. The phone Home button still recovered navigation; this did not freeze the whole city.

Fix the missing dependency and test a mixed-answer round, an all-correct round, summary rendering, journal recording, and reopening the app. A successful answer is not sufficient coverage of an activity's completion path.

**2. Abandoning a race is treated as finishing by the story**

After quitting Marina Sprint through the two-click confirmation:

- Story advanced to the Polo Derby objective.
- No completed car run or personal best was recorded.
- Hot Rod rental remained locked.

The [story event handler](../js/story.js) treats any `race:end` as `raceDone`; the [race result](../js/races.js) explicitly distinguishes `completed: false`.

Only mark the finish objective complete for a completed run. Abandonment should leave a clear retry objective, without requiring the player to win. In this run, later completing Polo Derby set the shared first-race flag and unlocked both rentals, but that does not resolve the confusing earlier state.

## Virtual weeks: what the test means

The normal clock is **600 simulation seconds per day**: ten unpaused minutes, about 25 seconds per game hour. One virtual week is approximately 70 unpaused minutes; six weeks are seven hours, before sleep/time skips and differences caused by UI or background scheduling.

For the calendar test, changed only the in-memory clock's `secPerDay` from 600 to **2.5**, a 240x calendar speedup. Started early on Day 2, kept the ordinary frame loop running, and arranged automatic pause/restoration of the normal clock at Day 43. Sampled Days 7, 14, 28, and 42, with controlled exterior relocations between the apartment, Fillmore Circuits, and Giggles. Cracker stayed enabled.

Instrumented feature-module updates to count calls and record thrown errors while preserving their update functions. No race, DJ set, dog walk, or phone minigame was active during this accelerated phase.

**Important limitation:** this accelerates calendar-dependent behavior, not all simulation equally. NPC movement, message cadence, show duration, and several social/payment timers run on elapsed simulation seconds or wall time. Weather also needs time to evolve. Compressing a day into 2.5 seconds gives those systems far less activity per calendar day than ordinary play. Daily turnover may be exercised frequently while real-time timers are barely exercised.

Consequently, this is a **calendar-turnover and save-continuity test**, not a seven-hour endurance, memory-leak, economy-balance, or narrative-variety test. Performance figures from the timer-driven browser must not be presented as real-device benchmarks.

### Calendar and persistence results

The run reached **Day 43, approximately 12:04 AM**, traversing all of Days 3-42 and the remainder of Day 2. All **41 new-day events**, Days 3 through 43 inclusive, were recorded in sequence. It added approximately **102.47 simulation seconds**, not seven hours of gameplay.

| Sample | Daily news | Retained alerts | Generated products | Cash | Story goals |
| --- | --- | --- | --- | --- | --- |
| Day 7 | Five headlines for Day 7 | 31 | 11 | $122 | 8/8 |
| Day 14 | Five headlines for Day 14 | 64 | 21 | $122 | 8/8 |
| Day 28 | Five headlines for Day 28 | 90 | 30 | $122 | 8/8 |
| Day 42 | Five headlines for Day 42 | 90 | 30 | $122 | 8/8 |

- Each of the thirteen instrumented feature modules received **6,103 updates**. No feature-update exceptions or browser error events were captured **during this phase**. This does not erase the separately reproduced Coder results error.
- The scanner remained enabled; Polo Derby remained one completed run, zero wins, best 80.4 seconds. Cash remained $122 without passive gains or losses during the soak.
- News and products reached their implemented retention bounds rather than growing without limit in these samples. NextGossip increased only from 21 to 22 posts between the first and last checkpoints, illustrating why fast calendar progression is not equivalent to extended social play.
- The comedy archive contained six recordings at the end. Fast days do not establish that full-length shows, AI responses, or varied audience interactions remain entertaining over actual weeks of play.
- Rain was zero at all four sampled checkpoints. Weather turnover was **not established** by this test; the compressed days and sparse samples cannot support that claim.
- Debug readouts were around 60 FPS at the checkpoints, with roughly 216,000-476,000 rendered triangles. Location and immediate post-teleport population differed. These are diagnostic snapshots, not a performance comparison, sustained GPU benchmark, or memory-leak result.
- Onboarding had completed by Day 7 and was still 8/8 on Day 42. The final exploration step had expired by elapsed days; this was not evidence that every suggested venue had been played.

Restored original module references and the 600-second clock, saved while paused at Day 43, reloaded the page, and selected **Continue** from the title UI. The before/after checks matched:

- Day and saved hour.
- $122 cash, 15 points, and the same inventory item.
- Cracker ownership and scanner setting.
- Both rental unlocks.
- Polo Derby's completion count, zero wins, and 80.4-second best.
- Story step 8, ninety news alerts, and thirty generated products.
- Coder's saved one solved/four missed answers and round count, despite its broken results display.

The localStorage JSON snapshot was **49,192 bytes** and the pre-save state scan found no non-finite numeric values. Reload exercised the normal browser save/load path; it did not independently test each storage fallback or any PHP/server driver.

After resuming at normal speed, Life Coach rendered Day 43, 8/8 goals, the retained race record, and unlocked rentals. It still showed Marina Sprint as zero completed runs, correctly distinguishing the abandoned car attempt from the completed horse race.

**Conclusion:** daily turnover and the tested browser-save continuity held up through this six-week calendar horizon. Normal-speed endurance, long-run economic balance, relationship depth, weather variety, and sustained novelty remain open questions.

## What will bring a player back in weeks two through six?

### Existing strengths to build on

The current [Life Coach](../js/apps/lifecoach.js) already consolidates goals, milestones, personal bests, friendships, and unlocks. Extend it; do not build a competing progression dashboard.

There are already **six authored races: four motor races and two horse races**, with Park Steeplechase gated behind Polo Derby. [Race data](../data/races.json) supports road, freeform, and elliptical routes. Recorded wins, completed runs, and best times provide a useful starting point.

There is already daily shop turnover and generated merchandise, news, reactive gossip, comedy recordings, and social messaging. The [shop system](../js/items.js) retains at most thirty generated products and uses age limits for stock; [News](../js/apps/news.js) retains ninety alerts; [Data Broker](../js/apps/databroker.js) retains four hundred journal entries. These are sensible bounds, but **bounded history is not the same thing as lasting progression**.

Repeated race wins already drop to 40% of the first-win payout in [race rewards](../js/races.js). Do not prescribe a repeat-reward reduction as if none existed. What remains unproven is whether repeated earnings have satisfying uses.

### The missing long arc

The [story](../js/story.js) has eight onboarding steps. Its final exploration step can complete once three days have passed from the start, or after the appropriate exploration event. There is no authored weekly championship or multiweek objective chain in that sequence.

**Forecast, not a fully played career:** after discovering the venues and unlocking transport, the player increasingly supplies their own goals. Changing headlines and products can refresh the city, but they do not automatically create a new decision or achievement. By week four, another random item matters less than a familiar person remembering last week's choice or a new competitive objective using a place the player now knows.

Add three layers, keeping casual wandering valid:

1. **This outing:** one clear optional activity with a finish, receipt, and small reward.
2. **This week:** a visible, repeatable event rotation with a few new route/condition combinations.
3. **This save:** permanent medals, venue relationships, neighborhood contributions, and visible apartment souvenirs.

Avoid daily attendance penalties, mandatory chores, and an endless grind to keep an existing privilege. Missed events should recur.

## Cycling: the highest-value new race family

Bicycles already have a model, rental UI, boarding, and movement. The $8 rental is a much friendlier entry point than another fast car. Cycling would let players read the city at a more human scale while retaining a skill ceiling.

However, it is **not just adding `"vehicle": "bike"` to a race definition**. The race vehicle tuning table currently covers cars and horses; boost/stamina, rival speed profiles, rider poses, collision behavior, and UI wording need an explicit cycling pass. Horse jumping is specifically horse-only. Do not promise working cyclocross hurdles without implementing bicycle handling for them.

### Suggested events, in order

The durations below are design targets, not measured current courses.

| Proposal | Target experience | Why it adds replayability | Scope |
| --- | --- | --- | --- |
| **Marina Waterfront Time Trial** | 60-120 seconds; generous turns, clear start/finish, bronze/silver/gold targets | Low-pressure introduction, personal-best chasing, scenic waterfront rather than another high-speed car sprint | First prototype: bicycle race tuning plus one carefully validated route; no pack AI required |
| **Presidio Climbing Challenge** | 90-150 seconds; steady pacing uphill, safe finish beyond the crest | Makes hills meaningful; rewards learning pacing rather than simply holding boost | Requires explicit cycling effort/recovery and slope-response tuning; start with a time trial |
| **Japantown Criterium** | Two or three short laps, roughly 2-3 minutes | Repeatable corner mastery, rival identities, readable lap-to-lap improvement | Later: validate bike rivals and provide an event-local traffic-safe corridor; do not assume normal street traffic is fair competition |
| **Golden Gate Park Skills Loop** | About two minutes of wide gates, bends, and optional precision lines | Introduces accuracy and route choice, not just speed | Begin without jumps; add cyclocross obstacles only after collision and dismount/remount behavior are proven |
| **Neighborhood Courier Circuit** | A short set of deliveries with a relaxed activity timer | Connects cycling to cafes, shops, local relationships, and player route knowledge | New delivery state and completion receipts; not merely another race route |

For the first prototype, lend a standardized event bicycle so entry is free and repeated rentals do not become an accidental progression gate. Keep normal $8 rentals for free roaming. Reward finishing, not just winning.

Use an activity timer rather than ambiguous in-world-hour deadlines: at the current clock speed, an hour is only about 25 seconds. Let players inspect the route before starting.

### Rules that make repeated attempts worthwhile

- Medals and a persistent personal best; optional ghost/split comparison later.
- Practice and event modes using the same handling.
- Explicit recovery that returns the rider safely to the last valid route position and adds a visible penalty.
- Separate records when route direction, weather rules, assistance, or bicycle class changes.
- Unlock harder events through participation plus attainable medals, not a perfect opening performance.
- Award meaningful first medals and modest repeat income. Prefer pennants, bike colors, and apartment trophies over mandatory stat purchases.
- No rewards for dangerous near-misses with pedestrians. Precision, clean riding, and navigation fit this game's tone better.

## Other challenges worth adding

**Neighborhood photo walks:** compose a few landmark or wildlife shots, then earn a postcard/contact response. Require subject visibility/framing, not merely standing at a coordinate. This uses the city's visual strengths and gives slow exploration a purpose.

**Shelter walking routes:** offer a small selection of park loops and dog-specific preferences, with permanent volunteer milestones. Extend the existing dog-walking system rather than adding a second pet job framework. Keep welfare and a pleasant walk more important than a stopwatch.

**Foundation residency:** connect successful sets into a short weekly venue arc, with new crowd preferences and an eventual guest slot. This is a source-backed design proposal; DJ performance was not replayed in this pass.

**Giggles regulars:** remember attendance and a few conversation choices, introduce recurring audience acquaintances, and offer an optional hosting/open-mic arc. Ordinary cheering should build flavor, not become an unlimited cash or point dispenser.

**Horse precision and trail events:** after novice handling is validated, add clean-gate riding and scenic trail checkpoints before another faster oval. Make these feel different from the existing Derby and Steeplechase.

**A city relay, later:** walking plus cycling could connect neighborhoods and transport choices, but activity transitions and save/resume make this substantially larger than a new route. Do not make it the first cycling deliverable.

Phone games can remain pleasant diversions, especially once the Coder completion defect is fixed. Prioritize challenges that bring the player **back into the city**, rather than making the phone a replacement for it.

## A possible six-week structure

This is a proposal, not current implemented content. A "week" means seven game days; show the current week/day in Life Coach.

| Virtual week | New reason to play | Persistent consequence |
| --- | --- | --- |
| 1 | Existing onboarding, untimed race practice, introductory waterfront cycling | First finish medal, transport confidence, a few meaningful contacts |
| 2 | Cycling time trial plus a neighborhood photo walk | Best time, postcards, a cafe acquaintance |
| 3 | Presidio climb and a short shelter volunteering chain | A cycling milestone and a visible volunteer keepsake |
| 4 | Criterium and a Foundation or Giggles regulars invitation | A named rival remembers a result; venue relationship advances |
| 5 | Courier routes and an optional precision-riding challenge | Access to a route variant or cosmetic souvenir, not a required speed advantage |
| 6 | A small city cup combining already-learned disciplines | A trophy, closing news story, and a clear next optional goal |

Do not require six weeks of waiting to reach the good activities. Allow free practice, make invitations recur, and let players opt into the event calendar. Retain the calm sandbox outside competition.

## Recommended implementation order and acceptance checks

1. **Repair completion and tutorial semantics.** Coder results must render and journal exactly once; conversations with cafe patrons/staff must count; an abandoned race must remain retryable without falsely checking "finish."
2. **Make the compact HUD reliable.** At 390 x 844, every top-level button must fit fully on screen. Check long location names, larger cash values, and later day numbers as well as Day 1. Verify comedy captions and input with a real mobile keyboard.
3. **Improve beginner race readability.** An untimed practice run, earlier corner cues, smaller/relocated race HUD, and penalized recovery should precede a larger race catalogue.
4. **Build one cycling vertical slice.** Free event bicycle, waterfront route, finish/medals, best time, retry, and save/reload. Validate it with ordinary keyboard and real touch play before introducing packs or hill-effort mechanics.
5. **Add calendar structure to Life Coach.** Show current invitations, this week's events, past medals, next attainable goal, and waypoint/retry actions. Clearly separate expired invitations from permanent achievements.
6. **Connect two existing non-race systems.** A short volunteer or venue relationship arc and one visible souvenir are a better test of retention than launching several new currencies or reputation systems.
7. **Run a normal-clock endurance pass.** Play at least one full virtual week without clock acceleration, cover the main income/spending loops and repeat events, then save/reload. Profile memory and frame times over repeated venue/phone transitions; do not substitute a calendar jump for this.

The main design objective is **more continuity per activity**, not more icons: give the player something enjoyable to do now, a reason to return next week, and something lasting that proves the time mattered.
