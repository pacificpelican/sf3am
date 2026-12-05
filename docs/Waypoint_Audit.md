# Waypoint and Playability Audit

**Audit date:** November 18, 2026

**Most recent commit at playthrough:** `bf6dcfbc971b055a1e418c6e04a61aa2accfaa35` (`bf6dcfb`, `add Waypoint_Audit.md with results of AI playthrough`)

## Playtest context

This audit is based on a fresh browser playthrough plus an accelerated long-run simulation of SF3AM.

The playtest covered:

- Starting a new game and following the onboarding flow.
- Visiting Bluebird Cafe and meeting nearby NPCs.
- Visiting Fillmore Circuits, buying Cracker, and enabling its scanner.
- Accepting and completing the Marina Sprint.
- Completing the Polo Derby and unlocking horse rental.
- Entering Foundation Nightclub, paying cover, performing a DJ set, earning a tip, and becoming a friend of the DJs.
- Fast-running the simulation through in-game Day 14.
- Saving, returning to the main menu, and continuing the game.

The testing methods combined ordinary keyboard/browser interaction with controlled teleports, time acceleration, and occasional checkpoint stepping. Controlled movement was used to inspect the far-future state and complete systems that were obstructed by steering or waypoint problems; it did not bypass the tested interactions, rewards, or state transitions.

During the accelerated run, the game remained stable at approximately 97 FPS with about 520,000 rendered triangles in the test environment.

## Summary

SF3AM has a strong atmosphere and a cohesive set of connected systems. The phone is an effective hub for objectives, navigation, transportation, contacts, news, and unlocks. Interiors retain the familiar controls, NPCs make the city feel inhabited, and the DJ sequence delivers a satisfying setup-build-drop progression.

The most urgent problems are:

1. Race objectives point to route starts rather than the NPCs the player must speak to.
2. The Cracker scanner can throw repeated errors when NPC objects become unavailable.
3. Car and horse steering are substantially less forgiving than the visual presentation suggests.
4. Robotaxi arrival is difficult to understand from some starting locations.

## Tested systems

### Onboarding

The initial phone, café, and social objectives are understandable. The automatic waypoint and top-of-screen objective provide a reasonable introduction to the phone and map.

The early game can become visually busy because the objective, waypoint, nearby interaction label, action prompt, and robotaxi notification occupy overlapping parts of the screen.

### Fillmore Circuits and Cracker

The Fillmore Circuits interaction worked end to end:

- The player met Vic Tran.
- The Cracker purchase option was discoverable.
- Buying the app deducted the correct money.
- The app appeared on the phone.
- The scanner could be enabled.

With the scanner enabled, repeated transitions produced the following recurring error:

```text
Cannot read properties of null (reading 'parent')
```

The stack points to `js/apps/cracker.js` in `updateCracker`. A candidate was retained after its NPC object had become null, and the update loop attempted to read `o.parent`.

This is the clearest stability defect found during testing.

### Marina Sprint

The race could be accepted, started, tracked through its checkpoints, finished, and resolved as a win or loss. Story progression, race statistics, and the completion dialogue worked.

The first major turn was overly punishing. A normal approach left the vehicle pinned against a curb, and recovery required a multi-point reverse maneuver.

The race HUD also covers a meaningful portion of the road and upcoming route.

The objective’s initial destination was the route start, not Dex Okafor’s actual position. During the test, the UI said the player had reached the objective even though Dex was approximately 490 m away.

### Polo Derby

The race could be started, tracked over two laps, won, and paid out correctly. Winning unlocked horse rental and advanced the main objective sequence.

The oval is visually readable, but horse steering is very twitchy. A continuous three-second turn moved the horse well outside the racing line. Correcting a heading requires more space and precision than the first race presentation implies.

Marguerite’s race waypoint was approximately 90 m from her actual interaction position.

### Foundation Nightclub

The nightclub flow worked well:

- The exterior interaction opened the door staff dialogue.
- Cover was charged.
- The player entered the club.
- The DJ offered control of the booth.
- Key, tempo, timbre, and style controls were available.
- Build and drop changed the crowd response.
- A successful set awarded a tip.
- The player became a friend of the DJs and earned free entry.

The DJ interface occupies much of the lower screen, but its controls and feedback are understandable. The crowd meter, prompts, music phase, and monetary reward form a satisfying loop.

### Long-run simulation

The simulation was accelerated through Day 14. During this period:

- News continued to generate.
- Weather and fog changed.
- Daily transitions remained functional.
- NPC and traffic systems remained active.
- Club and race rewards remained persistent.
- The main objective sequence completed without state corruption.

The test environment showed roughly 97 FPS at 520,000 triangles.

### Save and continue

Save/continue was verified from the main menu and through controlled load testing.

The restored state correctly preserved:

- Current day and in-game time.
- Player money.
- World location.
- Race wins and unlocks.
- Cracker ownership.
- Horse-rental unlock.
- Completed story progress.

No stale-save problem was reproduced.

## What works well

- The fog, lighting, low-poly characters, and architecture create a cohesive mood.
- The phone is a strong interface for an open-world game with many systems.
- Interiors are visually distinct while retaining familiar controls.
- NPC names, profiles, text messages, and dialogue make the city feel inhabited.
- The waypoint, district, objective, and nearby-interaction layers usually communicate different kinds of information clearly.
- The DJ mode has a clear action-feedback-reward loop.
- Race results, unlocks, money, and story progress persist correctly.
- News, weather, NPCs, and daily simulation continue to function during long runs.
- Save/continue restored the tested state correctly.

## Highest-priority issues

### 1. Race waypoints target route starts instead of race NPCs

This is the most important navigation issue.

The objective asks the player to find a named person, but its waypoint points to the race route. The player may arrive at an empty route marker and have no clear idea that the relevant NPC is elsewhere.

Affected examples:

- Dex Okafor was approximately 490 m from the displayed Marina Sprint objective destination.
- Marguerite Delacroix was approximately 90 m from the Polo Derby objective destination.

Recommended behavior:

- Waypoint the named NPC’s current post or visible world position.
- Update the waypoint when NPC positioning changes.
- Change the map entry title from “Marina Sprint start” to “Dex Okafor — Marina Sprint.”
- Show a route-start marker separately after the player has accepted the race.

### 2. Cracker scanner can disable app updates

Scanning retained stale NPC references after objects were despawned or moved. `updateCracker` then attempted to read `parent` from null.

Recommended fix:

- Revalidate `n.obj` during the projection loop rather than only when collecting candidates.
- Remove stale candidates immediately.
- Clear Cracker candidates during interior transitions, teleports, and scene rebuilds.
- Hide scanner labels while the game is paused or transitioning.
- Avoid disabling the whole apps module after repeated scanner errors if unrelated apps can continue safely.

### 3. First race corner is too punishing

The first 90-degree Marina turn often ends with the car stuck against a curb.

Recommended tuning:

- Widen the drivable racing corridor near sharp corners.
- Add limited low-speed steering assistance.
- Make reversing provide a clearer recovery angle.
- Add a race “reset to route” action when the player is stationary and off-heading.
- Give the player a checkpoint countdown and warning before tight corners.
- Reduce or relocate the race HUD so it does not cover the route.

### 4. Horse steering is too sensitive

The horse remains controllable in principle, but a short continuous turn can overshoot the oval badly.

Recommended tuning:

- Smooth steering input rather than applying turn rate immediately.
- Add progressive turn strength based on speed.
- Increase heading correction toward the route during beginner races.
- Add a gentle “soft wall” or verge slowdown instead of allowing an immediate wide departure.
- Consider a brief optional riding tutorial before the Polo Derby.

### 5. Robotaxi arrival is visually unclear

At the starting apartment, nearby buildings and the close camera can hide the approaching or parked taxi.

Recommended improvements:

- Add a clear vehicle icon above the taxi.
- Display taxi distance and direction.
- Draw a short guide path or floor beacon from the player to the pickup point.
- Make “board taxi” visually distinct from NPC conversation and nearby interaction prompts.
- Start the exterior camera slightly farther back and angled toward the street.

### 6. Early HUD and interaction prompts can compete spatially

During the first few minutes, multiple overlays may appear at once:

- Top objective.
- Waypoint direction.
- Nearby building or NPC label.
- Interaction prompt.
- Taxi arrival notice.
- News or message toast.
- On-screen action controls.

Recommended improvements:

- Prioritize the current tutorial task over incidental notices.
- Queue toasts instead of showing unrelated messages together.
- Keep the taxi prompt in a dedicated travel panel.
- Reduce objective width on small displays or allow it to collapse after the player has read it.

## Long-term gameplay outlook

After the main objective sequence, Day 14 still ran without major simulation failures, but progression became mostly lateral:

- Races become repeatable time-and-reward activities.
- News, messages, weather, and shops continue cycling.
- The nightclub remains a strong repeatable social/activity space.
- NPC relationships provide flavor but few larger consequences.
- Horse rental adds a new mode of movement but little new structure.

The far future currently looks stable but repetitive. There is no clear long-term objective after the onboarding chain to organize continued play.

## Recommended progression additions

### Near term

- Add a post-onboarding goal immediately after “The city is yours.”
- Introduce reputation, city milestones, or a simple player-level system.
- Present an in-game goals page with completed events, personal bests, friendships, apps, and unlocks.
- Unlock a more difficult race series through completed races.
- Give repeat visits to NPCs small persistent relationship consequences.

### Medium term

- Add weekly events or changing city conditions that reward returning players.
- Connect jobs, shopping, reselling, upgrades, and vehicle use into a more visible economy.
- Add race classes, vehicles, modifications, and personal-best records.
- Let successful DJ sets build a performance career or unlock higher-value venues.
- Turn Cracker discoveries, NPC secrets, and personal messages into optional story investigations.
- Add apartment upgrades or other persistent visual ownership.

### Long term

- Provide neighborhood-level goals that make the map change over time.
- Build a reputation system in which clubs, shops, racers, and residents respond differently.
- Introduce recurring narrative arcs with several NPCs rather than isolated contacts.
- Create a seasonal or weekly cycle so late-game players encounter changing events, stock, and challenges.

## Immediate recommended order of work

1. Fix race waypoints to follow their named NPCs.
2. Guard Cracker scanner candidates against null NPC objects.
3. Add race reset/recovery and beginner steering assistance.
4. Improve taxi arrival visibility and boarding feedback.
5. Soften horse steering and add a short riding tutorial.
6. Reduce HUD overlap during races and early onboarding.
7. Add a clear post-onboarding progression goal.

## Overall assessment

The game’s world simulation, save system, atmosphere, phone interface, and individual activities form a promising foundation. The most important work is not adding more systems immediately: it is making the existing race and waypoint flow reliably understandable, strengthening the transition between walking, taxis, NPC interaction, and riding, and giving the player a long-term reason to keep exploring.
