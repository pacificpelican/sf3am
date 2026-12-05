# Mobile and Small-Screen Audit

**Audit date:** December 2, 2026

**Most recent commit at audit:** `2e20b78d373cd2440462694d539bc23c58a320f9` (`2e20b78`, `add print/PDF output button to Data Broker app in in-game phone`)

## Bottom line

SF3AM already has a real mobile UI rather than a desktop layout with touch controls added afterward. The on-screen D-pad, action buttons, in-game phone, landscape-specific controller size, and safe-area variables show deliberate small-screen support.

The first concrete defect is visible in the core HUD: at 390 px portrait width, the Pause button extends from approximately x=377 to x=409, outside the right edge of the 390 px viewport. The game has no document-level horizontal overflow, so this needs element-level viewport checks rather than a page-overflow test alone.

No phone, tablet, GPU, sensor, or browser-specific behavior can be established by desktop Chromium viewport emulation. This pass is a small-screen rendering and interaction-source audit, not a real-device benchmark.

## Method and limits

- Served the game locally with `python -m http.server 8765 --bind 127.0.0.1`.
- Used integrated Chromium at 390 x 844 portrait, 844 x 390 landscape, and 768 x 1024 tablet sizes.
- Started a fresh New Game and inspected the title, world HUD, on-screen controls, and phone home screen.
- The desktop browser did not report a coarse-pointer device, so `(pointer: coarse)` behavior was not exercised. The CSS and JavaScript touch paths were reviewed, but no real phone/tablet touch gestures, haptics, safe-area values, Web Share sheet, or mobile GPU were tested.
- The browser-played state reached Day 1. This pass did not complete driving, riding, racing, phone app workflows, or multi-touch camera control.
- Browser resize snapshots are useful for clipping and stacking, not for judging battery use, sustained frame rate, thermal throttling, Safari/Android text behavior, or pinch-zoom comfort.

## Verified at 390 x 844

### The title screen fits

The title panel measured approximately 359 x 283 px and remained within the portrait viewport. The title controls and instructions were readable, and the document reported no horizontal overflow.

The title screen should remain broadly usable in this size class, although 320 px and 360 px widths are still important follow-up cases.

### The Pause button is clipped

The game HUD itself reported no document overflow, but the Pause button is outside the viewport:

- Topbar: x=8 to 382 px
- Pause button: x=377 to 409 px
- Viewport: 0 to 390 px

This is consistent with the earlier observed Pause-button defect and is the clearest mobile layout bug in this pass.

The likely cause is the topbar's fixed right inset and the Pause button's width in combination with the 390 px layout. [The topbar and icon button styles](../css/style.css) need a clamp or smaller right inset at phone widths; the [Pause button markup](../index.html) should then be checked in the minimum-width and notched-device cases.

### The core controls fit, but they leave little scene area

At 390 px:

- D-pad: 150 x 150 px, at y=674 to 824.
- Action pad: 166 x 166 px, at y=658 to 824.
- Run button: 56 x 31 px, at y=789 to 820.
- Objective: 195 x 73 px near the top.
- Prompt: 146 x 60 px above the controls.

The D-pad and action pad remain fully on-screen and do not overlap each other in this snapshot. However, they occupy approximately 150 px of vertical scene height and 334 px of horizontal width at the bottom. Combined with the objective and prompt, they reduce the effective view while leaving useful overlap for different tasks.

The [on-screen controller](../js/input.js) has a strong implementation foundation: it captures pointer input, supports a 360-degree D-pad vector, exposes separate action states, and supports two-finger pinch plus drag orbit. The remaining UI work is prioritizing and shortening overlays, especially while walking and interacting.

### The phone fits and scrolls inside

The in-game phone measured approximately 375 x 720 px at 390 px width, with no document or phone-screen horizontal overflow. It opened in the normal bottom-docked mode and the home grid rendered as a 4-column app list.

This is a good fit for the phone screen. The 54 px app icons and 48 px phone navigation buttons are close to comfortable touch targets, while several text-only tabs and app-row controls need review for hit height and accidental taps.

The phone already handles scrolling through `phone-screen` and its tab rail separately. [The phone styles](../css/style.css) use `pan-y` and `pan-x` appropriately.

## Verified in 844 x 390 landscape

Landscape controls correctly shrink:

- D-pad: 120 x 120 px.
- Action pad: 133 x 133 px.
- Phone: approximately 380 x 336 px.

The landscape phone remained a 380 px-wide centered panel and did not horizontally overflow. The controller size rule in [style.css](../css/style.css) is visible and useful on short screens.

The action pad and D-pad both reach near y=370 px, but remain inside the 390 px viewport in this snapshot. Short landscape phones with browser chrome or safe-area insets can have less usable height, so 360 px and 320 px heights should be measured before considering this complete.

## Verified at 768 x 1024

At tablet portrait size:

- The phone used a 380 px-wide panel.
- The D-pad and action pad remained at their 150 px/166 px sizes.
- The topbar and Pause button fit.
- The document reported no horizontal or vertical overflow.

This is a sensible tablet fallback. The phone is proportionally smaller than the 768 px canvas, leaving a lot of space around it, while the game controls remain legible rather than scaling up with the canvas.

## Source-backed touch and mobile behavior

- [js/input.js](../js/input.js) merges keyboard and D-pad movement, supports held action buttons, one-finger camera orbit, and two-finger pinch zoom.
- [js/core.js](../js/core.js) detects coarse-pointer mode and is used to suppress some desktop-only text-field focus behavior.
- [css/style.css](../css/style.css) includes safe-area variables for top, bottom, left, and right insets.
- [js/main.js](../js/main.js) caps the rendering pixel ratio at 1.75 and resizes the Three.js canvas to the window.
- The Helper phone variant switches to a compact translucent overlay at small widths/coarse pointers.
- The comedy, DJ, Harbor, Map, and sales-desk interfaces include their own mobile layout or touch-action behavior.

These are positive foundations, but they do not establish real performance or gesture reliability.

## Highest-priority mobile issues

### 1. Fix the clipped Pause control

The 390 px portrait snapshot places Pause outside the viewport. Add a viewport-specific topbar width or control grouping rule and add width checks for at least 320, 360, 390, 430, 768, 844, and 1024 px. The right phone and landscape insets should also be tested with non-zero safe-area values.

### 2. Separate more HUD at the bottom and top

The objective, waypoint, prompt, notification, and controller areas can compete for the same scene. Keep the objective and waypoint compact while movement controls are active, and avoid displaying multiple equally prominent top or bottom overlays.

Recommended order:

1. Objective and waypoint.
2. Nearby interaction prompt.
3. Taxi or travel status.
4. Transient news/message toast.
5. Persistent phone/Bag/Run controls.

### 3. Test all touch targets and gesture edge cases

The D-pad and action pad are sized for touch, but this pass did not verify whether they feel precise or whether they steal camera gestures near the canvas boundary.

Follow-up real-device checks should cover:

- Holding and releasing each D-pad direction.
- Simultaneous D-pad plus action input.
- One-finger orbit and two-finger pinch.
- Losing pointer capture on phone/tab switching.
- Touching inputs in the phone while the world remains behind it.
- Closing overlays with both close buttons and backdrop taps.
- D-pad/controller overlap in portrait and short landscape.
- Run toggling and Stop/Exit behavior during movement.

### 4. Run on real iPhone and Android devices

The next test should include at least one modern iPhone Safari viewport and one modern Android Chromium viewport, with both portrait and landscape orientations. Record:

- Visible and layout viewport heights.
- Safe-area behavior.
- Browser chrome and address-bar resizing.
- Software/real-GPU frame stability.
- Battery/thermal behavior during a 10–15 minute run.
- Pinch, orbit, and scroll gestures.
- Virtual keyboard behavior in phone text fields.
- Web Share save and screenshot export.

### 5. Audit specialized phone apps individually

The home grid fits at 390 px, but individual apps use substantially different layouts. A follow-up pass should specifically exercise Map, DJ, comedy replies, Harbor, sales-desk text entry, Coder's Challenge, generated-app chat, and Data Broker/PDF export.

For each app, verify that primary actions remain visible, scrolling stays inside the intended panel, text fields do not trigger unwanted zoom or page movement, and closing an app reliably restores world controls.
