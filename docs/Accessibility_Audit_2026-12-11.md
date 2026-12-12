# SF3AM accessibility audit

- **Review date:** December 11, 2026
- **Game baseline:** `bae10ba`
- **Scope:** title screen, pause menu, phone/settings shell, in-game HUD and controls, modal/dialogue behavior, spoken radio, camera, races and representative DOM-based games
- **Method:** source inspection plus Chromium keyboard and DOM checks at 852 x 498 and 320 x 640. This was not a screen-reader, assistive-technology, real-device, colourimeter or full WCAG conformance test.

## Bottom line

SF3AM has useful accessibility building blocks: labelled controls, keyboard alternatives for movement and most actions, textual interaction prompts, a mute control, a pause function, image descriptions in several apps, and synchronized text for Scaffold talk stations. The game is **not currently keyboard-accessible through its menus or overlays**, however, and its principal 3D play surface has no non-visual equivalent.

The first accessibility milestone should be an operable, readable shell:

1. restore normal keyboard navigation and visible focus;
2. make pause, phone, modal and dialogue surfaces proper modal or non-modal regions with focus management;
3. allow browser zoom and keep essential controls inside narrow viewports;
4. expose gameplay-critical state as text/live announcements;
5. add reduced-motion, flash, contrast, remapping and timing options.

After that work, run assisted playtests with keyboard users and screen-reader, low-vision, motor and vestibular participants. The browser checks below establish defects, not broad conformance.

## Confirmed findings

### Critical: Tab cannot navigate the interface

[`input.js`](../js/input.js) handles Tab at the global level, calls `preventDefault()`, and uses it as a second Phone shortcut. In Chromium, ten presses of Tab on the title menu and eight presses inside Settings all left focus on the original element (the body or title trigger). The same behavior occurred in the pause menu.

This blocks keyboard users from reaching:

- the player-name field and title buttons;
- links and settings tabs;
- phone/app controls;
- pause, modal and dialogue choices.

Related requirement: **WCAG 2.1.1 Keyboard** (and, in combination with the missing focus state, 2.4.3 and 2.4.7).

**Recommendation:** reserve Tab for focus navigation. Keep P as the Phone shortcut and, if game input needs Tab, make it configurable and active only when the game canvas owns focus. Add a browser regression that reaches every title, pause, modal and phone control in a predictable order.

### Critical: overlays do not own, contain or announce focus

[`ui.js`](../js/ui.js) and [`phoneshell.js`](../js/phoneshell.js) show/hide overlays but do not provide a shared focus lifecycle. The generic modal, phone, pause screen and dialogue lack `role="dialog"`, an accessible name, modal state and a complete focus trap/restore path.

Observed in Chromium:

- opening Settings left focus on the title-page Settings button behind the phone;
- opening Pause left focus on the HUD Pause button behind the pause panel;
- the modal and pause roots expose no dialog semantics;
- Tab could not enter either visible overlay.

The lightbox is a positive exception: it uses `role="dialog"` and an image label, although it still needs focus placement, containment and return focus.

Related requirements: **WCAG 2.4.3 Focus Order, 2.4.7 Focus Visible, 4.1.2 Name, Role, Value** and **1.3.1 Info and Relationships**.

**Recommendation:** centralize overlay behavior:

- mark truly modal surfaces `role="dialog"` / `aria-modal="true"` and label them from their heading;
- move focus to a sensible heading or first control;
- trap Tab and Shift+Tab inside the topmost modal;
- make the background inert while a modal is active;
- restore focus to the exact trigger after close;
- support Escape once without also sending the key to the underlying game.

Overlay phone apps should be modelled carefully: full-screen phone views are modal, while docked Helper/Bloopy views may be non-modal if the world remains intentionally playable. That distinction needs an explicit accessible design rather than only CSS classes.

### Critical: browser text zoom is disabled

The viewport declaration in [`index.html`](../index.html) has `maximum-scale=1, user-scalable=no`. Users cannot freely use browser pinch/page zoom. The body also disables document overflow and a `hidden` rule suppresses overflow rather than allowing reflow.

At a 320 x 640 Chromium viewport, the HUD still rendered:

- Phone from x=289, ending at x=327;
- Mute from x=333 to x=371;
- Pause from x=377 to x=409.

The document reported a 320 px width because `overflow:hidden` clipped the controls; the missing controls did not create visible page overflow. This matches the compact-HUD risk noted in the earlier mobile audit.

Related requirements: **WCAG 1.4.4 Resize Text** and **1.4.10 Reflow**.

**Recommendation:** remove the zoom restrictions, provide a compact/wrapping HUD, and preserve access at 320 CSS pixels and 200% zoom. The 3D canvas may retain camera gestures, but page zoom must not be captured by the game.

### High: the main play surface has no non-visual representation

The only application-wide 3D surface is a focusable canvas with no accessible name, fallback description or semantic representation. Players must inspect moving geometry to locate buildings, NPCs, roads, hazards, race paths, animals and vehicles. This affects blind and significantly low-vision users, and makes all-canvas activities fundamentally different from accessible DOM UI.

The nearby prompts and waypoint readouts help, but they are not complete state: examples include direction and distance, not a navigable inventory of obstacles and interactables. [`index.html`](../index.html), [`world.js`](../js/world.js) and [`player.js`](../js/player.js) currently provide no screen-reader gameplay tree or equivalent route/action model.

Related requirements: **WCAG 1.1.1 Non-text Content** and **1.3.1 Info and Relationships**. Screen-reader access to a real-time 3D game is beyond a simple label; the complete game may still rely on visual play unless an alternate interface is supplied.

**Recommendation:** first expose a textual "What's nearby" view driven from the same game data: ordered landmarks, NPCs, doors, items, vehicles, hazards, current facing/district, active route, checkpoint and the next legal actions. Add optional auto-direction/route-following where that already exists in Helper and Waypoint systems. Announce only meaningful state changes, not every frame.

### High: automatic status and dialogue are not generally announced

Toasts, prompts, dialogue, objectives and race status are plain visual elements. Toasts are removed after four seconds; the source has no live region for these general channels. Dialogue is logged, but opening or updating it does not notify assistive technology unless a control happens to receive focus. A screen-reader user can also not discover an updated waypoint or error reliably.

The project already demonstrates a working pattern in Four Chess (`role="status"` / `aria-live="polite"`) and Scaffold (`role="status"`). Those should become the shared convention where updates matter.

Related requirements: **WCAG 4.1.3 Status Messages, 2.2.1 Timing Adjustable** and **2.2.2 Pause, Stop, Hide**.

**Recommendation:**

- use polite live regions for non-urgent messages, dialogue lines, waypoints and completed actions;
- use `role="alert"` sparingly for blocking errors;
- keep a persistent activity/history view so essential messages do not disappear;
- allow message duration/persistence to be configured.

### High: no reduced-motion or reduced-flash mode

No `prefers-reduced-motion`, `prefers-contrast` or `forced-colors` rules exist in the stylesheet. Motion includes phone slide-up, toast translation, repeated blinking, character bobbing/blinking/shaking, phone shutter brightness, race count-down animation and club lighting/beat effects. Foundation additionally drives strong light changes and flashes.

Browser pause freezes simulation but does not provide a reduced-effects mode for users with vestibular, migraine or photosensitive needs. The shutter and club behavior should be reviewed for WCAG 2.3 limits with real visual timing; source inspection alone cannot establish the flash rate or threshold.

Related requirements: **WCAG 2.2.2 Pause, Stop, Hide, 2.3.1 Three Flashes or Below Threshold** and **2.3.3 Animation from Interactions**.

**Recommendation:** honor `prefers-reduced-motion`, and offer a visible setting that:

- disables non-essential CSS/3D animation;
- removes screen flashes and bright shutter effects;
- replaces blinking/repeating status animation with static text and shape;
- reduces or disables club/race light pulses;
- keeps gameplay-essential motion unambiguous through non-animated cues.

### High: focus indicators are mostly absent or explicitly removed

[`style.css`](../css/style.css) removes the canvas outline and several custom inputs use `outline:0`. There is no general button, link, input or select `:focus-visible` rule; only title-page informational links define one. Browser focus is also impossible through the Tab interception, so visible focus must be implemented together with keyboard navigation.

Related requirement: **WCAG 2.4.7 Focus Visible**; stronger, consistent focus appearance is also advisable for 2.4.13 Focus Appearance.

**Recommendation:** define a high-contrast, offset `:focus-visible` style for every interactive element, including the canvas and custom range/select controls. Do not rely on hover, colour-only selection or the phone's visual outline.

### Medium: colour contrast and small secondary text need measurement

The UI depends on translucent dark panels, semi-transparent text, 10–13 px secondary text, small muted labels, gradients and image-heavy 3D backgrounds. Examples include `.fine` at 65% opacity, timestamps at 50%, hints at 55–72%, and grey/green terminal text.

There is currently no high-contrast preference path, forced-colour treatment or measured palette. Some text likely falls below 4.5:1, but because the actual backgrounds are often transparent and animated, a static source calculation would give misleading certainty. This is an **open verification item**, not a claim that every affected colour fails.

Related requirements: **WCAG 1.4.3 Contrast (Minimum), 1.4.11 Non-text Contrast** and **1.4.6/AAA contrast as a target**.

**Recommendation:** test rendered foreground/background combinations in representative sun, night, rain, phone and Foundation states. Replace low-opacity informational text with explicit high-contrast palette values, provide a high-contrast mode, and preserve status meaning in text/shape as well as colour.

### Medium: some controls have small hit targets

Core action buttons are large, but utility targets are not consistently so:

- objective dismiss is 22 x 22 px;
- the modal close button is 32 x 32 px;
- top utility controls can shrink at 320 px;
- phone and app subcontrols have several 10–13 px labels and compact icon actions.

These can be difficult with motor impairment, tremor, or imprecise touch. Native pointer-only D-pad children have `pointer-events:none`; the parent captures gestures, which is useful for simultaneous analogue movement but still needs switch/keyboard equivalents.

Related requirement: **WCAG 2.5.8 Target Size (Minimum)**; the 44 x 44 guideline is useful as a stronger product target.

**Recommendation:** keep a 24 CSS px minimum for every target, aim for 44 x 44 px for primary phone/HUD actions, and provide visible click/keyboard equivalents for long-press and directional-gesture behavior.

### Medium: several actions depend on timing or simultaneous precision

Examples include:

- holding the stop key for 1.7 seconds to abandon a race;
- holding comma for 0.6 seconds to drop an item;
- holding the phone Home button for 0.65 seconds for a screenshot;
- race countdowns and real-time steering, balance and braking;
- a second tap required on Quit, valid for 2.6 seconds.

Core races and movement are timing-based by design, but the surrounding UI should not add avoidable deadlines. Holding a key or tapping twice is also a motor-access barrier even where it is not essential gameplay.

Related requirements: **WCAG 2.2.1 Timing Adjustable**, **2.5.7 Dragging Movements** where an alternative is required, and **2.5.8 Target Size**.

**Recommendation:** add untimed text choices for destructive actions, show "Quit race" directly, make hold behavior optional, support speed/difficulty/assist settings for races and platform activities, and expose every pointer-only gesture through buttons or keyboard input.

### Medium: controls are not remappable and rely on punctuation

Movement uses WASD/arrows/numpad, but key actions use `/`, `.`, `,`, apostrophe, Space and shifted E. These mappings may be difficult with non-QWERTY layouts, switch devices, one-handed use or screen magnification. Tab also conflicts as described above. The Controls screen documents mappings but does not edit them.

Related requirements: **WCAG 2.1.4 Character Key Shortcuts** and **2.1.1 Keyboard**.

**Recommendation:** provide a remapping screen with conflict detection, a one-handed preset, and defaults that remain available without character-key or chord requirements. Character shortcuts should be disableable/remappable.

### Medium: game content often needs visual/spatial recognition

NPC names, route arrows, checkpoints, camera aiming, wildlife tagging, skateboarding balance, racing corners and Four Chess state are partly text-backed but still visually identified. Some semantic work is strong—for example, Four Chess gives every board square an accessible stateful name—while most 3D and canvas-like systems have no comparable textual state.

The audit does not assume every 3D action can be made equivalent without changing the experience. It does, however, treat menus, status, goals, inventory, commerce, dialogue and text-based games as reasonable accessibility priorities.

## Positive findings and partial strengths

- The HTML language is declared as English.
- Core HUD controls have useful names, and on-screen actions have `aria-label` text beyond emoji.
- Dialogue choices are native buttons, and many form fields have visible wrapping labels or explicit names.
- The point-and-shoot camera provides Zoom out, Zoom in, Shoot and Exit controls in addition to drag/camera shortcuts.
- Four Chess exposes a named board and named squares, including occupied/empty/legal-move state and a polite status region.
- Scaffold talk stations show the current spoken line in a `role="status"` area; Classic Literature also offers a Read link to the source.
- Comedy content has a caption-like current line in its app view.
- The mute control and a fully pausing menu exist, and the pause description states what simulation elements are frozen.
- The game supports keyboard movement in addition to touch.

These strengths are not yet fully usable until keyboard focus and overlay issues are fixed.

## Prioritized implementation order

### P0 — make the existing UI operable

1. Stop intercepting Tab.
2. Add focus visibility and a consistent focus-return policy.
3. Add dialog names/roles and focus trapping to phone, pause, modal and lightbox surfaces.
4. Make zoom legal and reflow the 320 px HUD.
5. Add live announcements for dialogue, errors, completion and essential changing status.

Acceptance:

- complete the title, start-game, pause, settings, modal and phone flows with keyboard only;
- Shift+Tab reverses order, Escape closes the topmost layer, and focus returns to its trigger;
- all controls remain visible and operable at 320 CSS px and 200% zoom;
- the visible focused control always has a high-contrast indicator.

### P1 — provide meaningful accessibility settings

1. Reduced motion/flash/lighting.
2. High contrast and optional larger UI text.
3. Remappable controls and character-shortcut disable.
4. Persistent/adjustable notification duration.
5. Race and action assistance, with untimed UI choices replacing holds and double-taps where possible.

Acceptance:

- each setting persists in save/local settings;
- reduced motion removes all non-essential CSS and 3D effects;
- notifications remain available after their visual toast is gone;
- primary controls can be reached with one hand and without character-key shortcuts.

### P2 — build non-visual gameplay support

1. Add a textual nearby/interaction panel.
2. Expose route, checkpoint, place, facing, obstacles and next actions.
3. Add a navigable inventory/contacts/places view for all gameplay-critical choices.
4. Evaluate audio descriptions or optional semantic cues for important world events.

Acceptance:

- a keyboard/screen-reader playtest can begin a game, identify the nearby objective, travel to it, enter, complete a non-timed interaction and save;
- this mode never announces frame-by-frame noise;
- visual and text state come from the same game events to avoid drift.

## Validation plan

No automated accessibility scan or game test currently checks these requirements. Add focused coverage rather than relying only on a one-time report:

- Playwright keyboard tab-order and focus-return tests for all top-level overlays;
- assertions that visible modal controls fit at 320, 360, 390 and 768 CSS px;
- 200%/400% zoom and text-resize checks;
- reduced-motion emulation checks for CSS animation and club/phone flash behavior;
- axe or equivalent DOM scan as a baseline, with manual review of every canvas and custom visual component;
- contrast measurement from rendered light/dark/rain/night states;
- screen-reader smoke tests on title, settings, dialogue, Scaffold, Four Chess and save/load;
- real-device touch, switch and one-handed tests, including simultaneous movement/action;
- race, balance, camera and dog-walking tests with motor assistance and timing changes;
- photosensitive-content review of Foundation, camera shutter, AR boot and alert effects.

## Limits of this audit

This report did not test VoiceOver, NVDA, JAWS, TalkBack, switch access, voice control, macOS/iOS Safari, Android Chromium, real high zoom, forced-colour mode, colour-vision simulations, or a complete activity playthrough. It did not establish whether Foundation flashes exceed the WCAG threshold, measure every rendered contrast pair, or verify spatial audio/navigation. Those remain acceptance-test tasks rather than resolved findings.

This is a source-and-browser accessibility audit, not a certification or legal conformance statement.
