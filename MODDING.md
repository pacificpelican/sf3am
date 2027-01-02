# Modding and extending SF3AM

SF3AM is a static site: ES modules, vendored three.js, **no build step**. Most content (the map, people, items, races, news, comedy) is plain JSON in [`data/`](data/). You can change a lot by editing JSON and reloading the page. Where a feature needs code, this guide says so and points to the file.

This is for anyone forking the project, adding content, or working on the game later. For running the game, see the [README](README.md).

## Contents
1. [Quick start](#quick-start)
2. [Where things live](#where-things-live)
3. [Recipes](#recipes)
   - [Add a building (shop, bar, museum, club…)](#add-a-building)
   - [Add a named NPC](#add-a-named-npc)
   - [Tune the background crowd](#tune-the-background-crowd-ambient-npcs)
   - [Add or change dialogue and rumours](#add-or-change-dialogue)
   - [Add an item](#add-an-item)
   - [Add a race](#add-a-race)
   - [Add or change a music station](#add-or-change-a-music-station)
   - [Add a comedian or a comedy channel](#add-a-comedian-or-channel)
   - [Add a party venue or theme](#add-a-party-venue-or-theme)
   - [Change Bloopy Labs (the startup)](#change-bloopy-labs-the-startup)
   - [Add news](#add-news)
   - [Add a landmark, park or point of interest](#add-a-landmark-park-or-map-point)
   - [Change the story objectives](#change-the-story-objectives)
   - [Add a phone app](#add-a-phone-app)
   - [Add an interior type](#add-an-interior-type)
   - [Add a whole feature module](#add-a-feature-module)
4. [Settings and constants](#settings-and-constants)
5. [Saves and compatibility](#saves-and-compatibility)
6. [Checking your changes](#checking-your-changes)

## Quick start
1. Serve the folder with anything static (`python -m http.server`, `npx serve`, `php -S localhost:8000`). Opening `index.html` from `file://` will not work because ES modules and `fetch` need http.
2. Edit a file in `data/`, then hard-reload (Ctrl+Shift+R). JSON is fetched at boot, so there is nothing to compile.
3. Open the browser console. A bad JSON file or a missing reference usually shows up as a `[world]`/`[sf3am]` warning. `JSON.parse` errors on a data file silently give the game an empty object for that file, so always validate (see [Checking your changes](#checking-your-changes)).
4. Start a **New Game** for most world changes. See [Saves and compatibility](#saves-and-compatibility).

Data loading: [`js/main.js`](js/main.js) reads `world`, `npcs`, `items`, `dialogue`, `news`, `comedy`, `comedy_channels`, `startup`, `appstore` and `parties` into `G.data.<name>` at boot (the `DATA` list). [`data/races.json`](data/races.json) is read by [`js/races.js`](js/races.js) itself. A new JSON file needs its name added to `DATA` before the game will load it.

## Where things live

| You want to change… | Edit | Notes |
|---|---|---|
| Map size, terrain, hills, lakes, streets, avenues, districts, parks, building styles, traffic, signals | [`data/world.json`](data/world.json) | Read by [`js/world.js`](js/world.js) and [`js/world/`](js/world/). The city is **generated from `seed`** plus these tables. |
| Named buildings you can enter | `data/world.json` → `specials` | See [Add a building](#add-a-building). |
| Landmarks, groves, special roads | `data/world.json` → `landmarks`, `groves`, `specialRoads` | Landmark *models* are code in [`js/world/landmarks.js`](js/world/landmarks.js). `landmarks.crissy_field` also reserves its ellipse as open lawn and adds a named map POI. |
| Jagged southern border and the Pinner warehouse pocket | `data/world.json` → `southEdge` | Layout and obstruction meshes in [`js/world/south.js`](js/world/south.js); approach roads in `specialRoads`. |
| Derelict Lower Market Strip (Baker Hillside dead end) | `data/world.json` → `derelictMarket` | Lots, stalls, fence and car-lot slots in [`js/world/derelict.js`](js/world/derelict.js). |
| Southspan Conference Center (raised hall over Franklin St) | `data/world.json` → `conferenceCenter` | Columns, hall, roof trusses, stairs and terrace in [`js/world/conference.js`](js/world/conference.js). |
| Golden Gate Park east entrance (across Laurel St from the Seattle Gallery) | `data/world.json` → `parkGate` | Apron, hub fountain, concrete ribbons, wolf statue and trees in [`js/world/parkgate.js`](js/world/parkgate.js). |
| Golden Gate Park Rose Garden (Fulton St at Cherry, across from Foghorn Bakery) | `data/world.json` → `roseGarden` | Hedges, rose beds, arbors, sundial and benches in [`js/world/rosegarden.js`](js/world/rosegarden.js); `roseGarden.woods` adds the thick wood and sidewalk down to Kennedy Dr. |
| Named people, and the pool for random people | [`data/npcs.json`](data/npcs.json) | `named` = hand-written characters; the rest are name/job/trait pools for ambient NPCs. |
| What NPCs say | [`data/dialogue.json`](data/dialogue.json) | Greetings, topics, job lines, text-message threads. |
| Items, prices, shops' stock, drinks, fortunes | [`data/items.json`](data/items.json) | Item *effects* (`fn`) and *icons* (`shape`) are code; `alwaysStocked` bypasses daily shop rotation. `fn: "kite"` is handled by [`js/kites.js`](js/kites.js). |
| Races (cars, horses, bikes and skateboards), rivals, rewards | [`data/races.json`](data/races.json) | Each race needs an NPC with a matching `raceId`. |
| Comedy club: comedians, hosts, reactions, cop | [`data/comedy.json`](data/comedy.json) | |
| Evening parties: odds per weekday, venues, hosts, themes, gossip incidents | [`data/parties.json`](data/parties.json) | See [Add a party venue or theme](#add-a-party-venue-or-theme). |
| Comedy Decentralized's other channels | [`data/comedy_channels.json`](data/comedy_channels.json) | |
| Bloopy Labs: its people, robots, sales desk, Bloopy/LENNY lines | [`data/startup.json`](data/startup.json) | See [Change Bloopy Labs](#change-bloopy-labs-the-startup). |
| Conference center expo: booth staff, old robots, coffee, links | [`data/conference.json`](data/conference.json) | See [Change the conference center](#change-the-conference-center). |
| News headlines and daily events | [`data/news.json`](data/news.json) | |
| SF3AM Store: which apps are listed, built-in, or not downloaded at the start; offline "AI-built" app seeds | [`data/appstore.json`](data/appstore.json) | See [Add a phone app](#add-a-phone-app). |
| Story objectives (the tip at the top of the screen) | [`js/story.js`](js/story.js) `STEPS` | Code, not data. |
| Weekly psychedelic ice-cream menu | [`js/icecream.js`](js/icecream.js), [`js/interiors/icecream.js`](js/interiors/icecream.js) | AI-generated treat and SVG art have procedural fallbacks; weekly rotations reuse the noodle-house helper. |
| Kite items and Crissy Field festival | [`js/kites.js`](js/kites.js), `data/items.json` → `items`, `data/world.json` → `landmarks.crissy_field` | Kite `fn`, flying pose, festival NPCs and goal completion are implemented in code. |
| Phone apps | [`js/apps.js`](js/apps.js), [`js/apps/`](js/apps/) | `registerApp(...)`. |
| Scaffold radio stations and generated track metadata | [`js/music/scaffold.js`](js/music/scaffold.js) | The app UI reads `CHANNELS`; synthesis lives in the music engines. |
| Foundation Nightclub DJ music, crowd reactions and DJ mode | [`js/club.js`](js/club.js), [`js/club/engine.js`](js/club/engine.js) | The shared `DJEngine` is also used by Scaffold's electronic and rock stations. |
| 111 Pinner's gritty room, laser scanner and resident crates | [`js/club/pinner.js`](js/club/pinner.js) | Reuses the Detroit Fire and Newark Path engines; registered as interior `pinner` by `club.js`. |
| Building interiors | [`js/interiors/`](js/interiors/), [`js/interiors.js`](js/interiors.js) | `registerType(...)`; opening hours in `HOURS`. |
| Character looks (outfits, hair, hats) | [`js/models/people.js`](js/models/people.js) | `OUT` outfit presets, `SKINS`, `HAIRS`. |
| Furniture and props used in rooms | [`js/models/props.js`](js/models/props.js) | `makeFurniture(kind)`. |
| Game start (money, time, spawn), module list | [`js/main.js`](js/main.js) | `defaultState()`, `MODULES`, `DATA`. |
| Your vehicle's headlight beam (brightness, reach, bike/scooter dimming) | [`js/headlights.js`](js/headlights.js) | See [Settings and constants](#settings-and-constants). |
| Backend, AI engine, database | [`config.php`](config.php) + `config.local.php` | See [Settings and constants](#settings-and-constants). |
| Colours, HUD, phone styling | [`css/style.css`](css/style.css) | |
| Original brief and design standards | [`docs/spec/prompt.md`](docs/spec/prompt.md), [`docs/spec/`](docs/spec/) | |

World units are metres. `x` is east–west, `z` is north–south, and a heading of `h` radians faces `(sin h, cos h)`. `world.json` → `bounds` sizes the generated grid; `eastEdge.limitX` and `southEdge.limitZ` extend the movement limits without regenerating that grid. The phone map includes the southern extension.

**Sand hills and jumps:** `terrain.sandPiles` defines sand-coloured terrain wedges `{name, x0, x1, z0, z1, crestX, height, sideFeather}`. The height is added to the natural ground, rising linearly from `x0` to `crestX` and falling to `x1`; the north/south sides taper over `sideFeather` metres. Optional `"axis": "z"` uses `crestZ` instead, with a north-to-south approach and tapered east/west sides. Optional `"profile": "smooth"` eases the ascent and descent and keeps vehicles ground-following. The original southeast Presidio hill is now 8 m tall, with rounded slopes and its eastern edge pulled back from Presidio Blvd. The separate 6 m jump in the southeast pocket has a 37.5 m north-to-south approach, a one-grid-step southern cliff and a 37.5 m clear landing run before the road. The Broderick Hill Jump (16 m, `sideFeather` 6.25) sits on the steep natural slope south of Market St, on the straight line of Broderick St. Its linear approach is only slightly steeper than the hillside, so the crest still rises and launches cars over terrain that keeps falling away; a 24 m/s car flies about 70 m. Its east edge runs 1.25 m under the boundary wall so cars on the Broderick line stay on full ramp height. Its `launchSpeed: 25` caps the launch: on the ramp, sand drag pulls faster player vehicles toward that speed, the lip clamps speed and vertical launch velocity proportionally, and airborne vehicles cannot accelerate past their launch speed, so boosted racers land about 25 m short of the south edge hill (z 1360). Piles without `launchSpeed` (the Presidio jump) are uncapped. Keep its `landing` short of that hill and recheck `tests/e2e/vehicle-ground.spec.mjs` after changing height, crest, position or cap, because flight length grows with speed squared. Optional `landing: {x0, x1, z0, z1}` reserves unchanged natural ground. Buildings stay off both footprints and landing areas; trees stay 20 m away. Keep edges and crests on the 6.25 m terrain grid inside open ground. Driving quickly off a jump crest preserves uphill vertical velocity until landing; smooth hills and other terrain retain normal ground-following behavior.

**Southern edge:** `southEdge.sections` is a contiguous west-to-east list of `{from, to, z, kind, height}` spans. Larger `z` makes a deeper explorable pocket; each change in `z` gets a closed return at the shared `x`. Kinds are `seawall`, `woods` (dense trees and a back fence), `hill` (an irregular ridge with a steep 18-metre terrain rise, exposed rock and rockfall at its foot), `rock` (large faceted granite), `wall` (a high back wall that also seals each gap between the last row of buildings with a flush wall at their facades, e.g. beside Painted Pawn), or `tower` (wide north-facing high-rises with varied setbacks and deep footprints; optional `setbacks: [{from, to, front}]` fixes the front of the towers centred in that x range, which is how the conference center got its two blocks). `ends` entries `{at:[x,z], width, kind}` cap approach roads with rocks, steep slopes, concrete barriers (`jersey`) or construction fences; tower corridors have side walls and a building behind the closure. Keep road endpoints aligned with `ends` and keep the last section connected to the east-edge turn. `buildings` uses exact `placeFree` coordinates, sizes, rotation and optional interior/shop fields, and `paved` contains `[x0,z0,x1,z1]` forecourt rectangles. These placements are appended after the old city and campus so existing building IDs and businesses stay intact. Never change `bounds.maxZ` just to deepen a pocket.

**Lower Market Strip:** `derelictMarket` (built after the south edge by [`js/world/derelict.js`](js/world/derelict.js)) dresses the Baker Hillside dead end. `lots` are `[x0,z0,x1,z1,color]` ground rectangles, `rocks` are rubble piles `[x,z,radius]`, `buildings` are appended non-enterable `placeFree` placements (like `southEdge.buildings`), `stalls` are `{kind:"fruit"|"tees", at, rot}` curbside stands (`rot` faces the road), `cars` are `[x,z,heading]` used-car-lot slots that `js/traffic.js` adds to the parked cars, `bunting` lists pennant-string post polylines, `signs` are post-mounted `{text, at, rot, w, h, y, bg, fg}` boards, and `fence` is the jagged back-fence polyline, with each segment's height picked from `height: [min, max]`. Every prop gets a collider. Keep stalls at least 11 m from the road centreline (x = -260.2) so the street stays clear.

**Golden Gate Park entrance:** `parkGate` (built by [`js/world/parkgate.js`](js/world/parkgate.js)) is the old-concrete entrance across Laurel St from the Seattle Gallery, at the Fell St T-junction, and shows on the map as a landmark named `name`. `apron` is the `[x0,z0,x1,z1]` concrete plaza off the sidewalk. `hub` is the round concrete plaza `{at, r, fountain:{r, tiers}}`. `paths` are concrete ribbons `{w, pts}`, smoothed through `pts`; start each one at the hub's edge. `fountains` are extra basins `{at, r, tiers: 0|1|2}`. `benches` are `[x,z,rot]`, `posts` are stone gateposts `[x,z]`, `walls` are low stone walls `[x0,z0,x1,z1]`, `sign` is the name plate `{at, rot, text}` and `lamps` are `[x,z]`. `wolf` is the bronze howling wolf `{at, rot, plaque}`, where `rot` is the direction its snout faces. `trees` are hand-placed `[x,z,kind,scale]`, and `clear` is a `[x0,z0,x1,z1]` lawn kept free of random woods. Ribbons and the hub are low decals, not plaza raster, so feet stay on the grass level. Every prop gets a collider, and random woods and grove trees are kept off the hub and ribbons. Keep the props east of the Sharon Meadow grove (x > -745) and clear of Spreckels Lake; only the ribbons run further, out to Kennedy Dr and Park Presidio South. Verify with `tests/e2e/parkgate.spec.mjs`.

**Rose Garden:** `roseGarden` (built by [`js/world/rosegarden.js`](js/world/rosegarden.js)) is the hedged rose garden inside Golden Gate Park's north edge at Fulton St & Cherry (across the street from Foghorn Bakery), and shows on the map as a landmark named `name`. `rect` is the `[x0,z0,x1,z1]` hedge square. Two gravel walks `walk` m wide cross at a sundial circle (`center.r`) and leave through rose arbors at the four hedge gaps. Rose beds fill each quadrant automatically, `bedDepth` m deep with `bedGap` m of lawn between rows, and cycle through the `roses` hex colours (`arborRose` colours the climbers, `gravel` the walks). Four benches face the sundial; add more with `benches` `[x,z,rot]`. `lamps` are `[x,z]` and `sign` is `{at, rot, text}` (rot π faces north). Walks are decals, every prop gets a collider, and random woods are kept off the whole square. The square is the finish of the Rose Garden Rush, so keep the north arbor in line with the race's `tail`. `woods` fills the ground between the garden and Kennedy Dr: each `rects` `[x0,z0,x1,z1]` is planted on a jittered `grid` (m) with `density` 0–1 and weighted `kinds` `[[tree, weight]]` (planted in [`js/world/layout.js`](js/world/layout.js); keep the rects north of the GG Park Steeplechase lane). `woods.path` `{w, pts, concrete}` is a smoothed concrete sidewalk decal from the south arbor to the drive, and trees stay 2.5 m off it; `woods.benches` `[x,z,rot]` and `woods.lamps` `[x,z]` line it. Verify with `tests/e2e/rosegarden.spec.mjs`.

**111 Pinner:** `southEdge.buildings` → `pinner_club` is an industrial exterior with `interior: "pinner"` and map category `club`. It opens 8 PM–4 AM (the `HOURS` entry in `interiors.js`), with seven dancing music geeks, DJ Solder and three homebuilt laser lines. The default rotation is three Detroit Fire crates (tech house, electro or deep house) followed by Newark Path's dusty sampler cuts. The DJ's crate interaction can request either engine. Lasers and the DJ's nod follow the actual bass envelope; **;** or the contextual 💃 action-pad button toggles dancing on the floor. The same dance control works anywhere at a party. The room owns and stops its audio on exit and temporarily holds Scaffold playback via the existing `G.musicHold` mechanism.

**Southspan Conference Center:** `conferenceCenter` is a hall that spans a street. `roof` is the `[x0,z0,x1,z1]` outline of the space-frame roof, split into `bays: [nx, nz]`; the glass hall is inset one bay all round, and the columns stand on the bay grid except inside `street: [x0, x1]`. `clear` is the headroom from the highest ground to the soffit, and `hallH`/`trussH` are the wall and roof-truss heights. `paved` lists the undercroft rectangles on each side of the street. Ground height is a single value per `(x, z)`, so nobody can walk both under and on top of the same spot: the hall floor is never walkable outdoors, and the stairs and terrace (`stairs: {z, terrace, foot, doorX}`) are a solid block beside the street. Keep those edges on the 3 m raster (`x = -1660 + 3n`, `z = -1360 + 3n`) or feet will dip at the seams. The building record has `raised: true`, which keeps it out of the facade cells and draws it over the road on the phone map, and `exitHeading`, which turns the player down the stairs on the way out. It has no footprint collider, so traffic passes underneath. Verify with `tests/e2e/conference.spec.mjs`.

## Recipes

### Add a building
Named, enterable buildings are entries in `data/world.json` → `specials`. At load, the generator finds the generated building **nearest to `near`** that fits the style and converts it, so you never place coordinates by hand (unless you use `free`). If you rename or remove a key used by the printable map (`featuredKeys` in [`scripts/build-printable-map.mjs`](scripts/build-printable-map.mjs)), update that list and run `npm run build:print-map` ([README → Printable map](README.md#printable-map)).

```json
{
  "key": "corner_books",
  "near": [-420, 980],
  "style": "shop",
  "interior": "shop",
  "type": "shop",
  "shopKind": "bookstore",
  "name": "Fog & Folio Books",
  "sign": "FOG & FOLIO",
  "enterable": true
}
```

| Field | Meaning |
|---|---|
| `key` | Unique id. Used to find the building from code and from NPC posts (`post.key`). |
| `near` | `[x, z]`. The closest unclaimed building that fits is used. Pick a point in the district you want. |
| `style` | Look of the facade: `victorian`, `shop`, `apartment`, `industrial`, `hotel`, `club`, `library`, `garage`, … (see `styleSpecs` in `world.json` and `applySpecial` in [`js/world/layout.js`](js/world/layout.js)). Some styles require a minimum building width. |
| `row` | Optional generated-block frontage to require (`N`, `S`, `E`, or `W`) so a special faces the intended street. |
| `mural` | Optional `{ "image": "art/...", "maxWidth": 12 }` artwork mounted on the special building's front wall. Industrial mural façades omit the roll-up door and entrance so the wall reads as painted over. Prefer AVIF assets under 200 KiB to keep the city lightweight. |
| `murals` | Optional array of mural specifications, supported on both converted and free buildings. Each has `image`, optional `wall` (`front` default, `back`, `left`, `right`, relative to the front door), `maxWidth`, `maxHeight` (default 6 metres), and `fitImage: true` to preserve the image's aspect ratio. `fit: "base"` fits a sloped exposed foundation; `baseAlign: "bottom"` and optional `bottomGap` pin it near the street terrain. `bottom` (metres above the ground floor) raises the mural's lower edge, for example above a door, and caps its height to the wall above that point. Existing `mural` specifications also accept these fields. |
| `interior` | Which room builder runs when you enter (see below). Omit or `null` for a building with no interior (e.g. `garage_rental`). |
| `type` | Category used for the map icon and some logic. Usually the same as `interior`. |
| `shopKind` | For `interior: "shop"` (and cafe/bakery/bookstore): picks the stock. Valid kinds are the `shops` values used in `items.json` (`toy`, `curio`, `electronics`, `hardware`, `camping`, `grocery`, `bakery`, `cafe`, `boutique`, `bookstore`, `record`). |
| `name`, `sign` | Display name (map, door label) and the text on the sign. |
| `signStyle` | Optional sign-atlas style; `snake` and `cow` add the King of Snake and Psychedelic Ice Cream mascot logos. |
| `colors` | Optional `{ body, trim, roof }` as integers (decimal of `0xRRGGBB`). Applies to any style except where the style sets its own palette (`club`, `library`, `hotel`). |
| `floors` | Optional. |
| `enterable` | `true` makes a door you can use. |
| `free`, `at`, `w`, `d`, `rot` | For a building placed at exact coordinates instead of converting a generated one (see `museum_gg`). |

Built-in `interior` types ([`js/interiors/types.js`](js/interiors/types.js)): `home`, `apartment`, `hotel`, `generic`, `police`, `museum`, `gallery`, `gym`, `shop`, `cafe`, `bakery`, `bookstore`, `pawn`, `electronics`, `bar`, `cardroom`, `library`, `comedy`, `startup`, `conference`, `uni_library`, `music_school`, `uni_hall`, `smoothie`. A building registers its own behaviour with `registerType` (see [Add an interior type](#add-an-interior-type)). The club and dog shelter are registered by [`js/club.js`](js/club.js) and [`js/dogs.js`](js/dogs.js).

Dog Circus uses the external `dog_circus` interior with a staffed desk around the clock. [The venue](js/dogs/circus.js) owns boarding dogs and retail stock; [the walk controller](js/dogs.js) owns the checked-out companion, commands and vehicle handoff. Keep the `dog_circus` and `daphne_home` building keys stable: saved walks and Pip's delivery waypoints use them.

**Seattle Gallery** uses a purpose-built `gallery` facade: black front/side walls, windows only at the back, and a front door. Its free-standing plot is at `[-655, 746]` beside Arguello and Fell, on Golden Gate Park's eastern edge; it does not replace an existing building. The two side murals are configured on `seattle_gallery` in `world.json`. The Sasquatch image is original AI-created artwork; the Space Needle drawing is the supplied artwork.

**Oregon Coffee** (`oregon_coffee`) is a free-standing special at `[-583, 368.5]` on McAllister, with `rot` π so the door faces the street. Its `oregon` style draws a solid board-formed concrete facade with side slit windows, a canopy, a parapet and a rooftop satellite dish (the `dish()` helper in `js/world/buildings.js`). The front mural uses `bottom: 3.75` to start above the door. The `oregon_coffee` interior (`js/interiors/oregon.js`) loads `art/OregonCoffee_poster.jpg`.
**Murals on ordinary buildings:** `world.json` → `murals` adds art to any generated building without turning it into a special. Each entry is a mural specification as above plus `near: [x, z]` (a point on or beside the building; the nearest footprint within 25 m wins) and an optional `name` for the mesh. To find a spot, stand by the wall and read `SF3AM.player.pos` in the browser console. `"fit": "base"` sizes the mural to the windowless stone foundation that a slope exposes below the ground floor, starting at the downhill corner of that wall; the mural keeps its image proportions, and a building with no exposed base on that wall logs a warning and gets no mural. The "AUSTRALIA" galah mural (`art/Australia_galah_cockatoos_2026_mural.avif`) uses this on the beige corner building next to Tamalpais Cafe in the Haight.

**Good Boy Baloo:** `good_boy_baloo` uses `art/GoodBoyBaloo_mural.avif`, a cutout of the supplied `art/IMG_2129--compressed.jpg` photo with decorative lettering and a large heart. It fits the exposed basement of the lavender house south of the University of the City, near `[-522, -39]`. Its `right` wall faces west onto Presidio Ave, not into the block; the image keeps its proportions within a 12 m by 3 m limit.

**Museum paintings:** every `museum` interior except arcades hangs six gilt-framed works (four on the back wall, one per side wall) from [`js/interiors/paintings.js`](js/interiors/paintings.js). `PAINTINGS` lists public-domain works whose images live in `art/paintings/<id>.jpg` (900 px, from Wikimedia Commons; `src` is the Commons page, linked from the close-up view), plus `grid_study`, a procedurally drawn grid portrait after Chuck Close (his works are still in copyright, so never add real ones). `CURATED` fixes the hanging for the Magpie Museum and Garden Museum; other museums get a seeded pick by name. To add a painting, drop a public-domain JPEG in `art/paintings/` and add an entry with `id`, `title`, `artist`, `year`, `src` and `note`.

[`js/interiors/gallery.js`](js/interiors/gallery.js) builds the sparse room, six frames, coffee stand and Dan (9 AM-9 PM, every seventh day off). The gallery and self-service counter are always open. [`js/gallery.js`](js/gallery.js), loaded through `MODULES`, defines the opening collection, print prices and rotation. `flags.seattleGallery` saves six works, `lastDay` (including the hour as a fraction of a day) and `rotations`. Every `HANG_DAYS` (3.5 days, or 84 in-game hours) one frame is replaced, round-robin, alternating times of day. Most hangings are a fresh photograph of the rendered game scene (including interiors when indoors); every `ART_EVERY`-th (3rd) hanging is generative art, preserving two photos per generated work. For those, the gallery asks the configured text AI in the background (`requestSvgArt`, subjects in `ART_SUBJECTS`, up to 90 s via `api/ai.php`'s client `timeout`) to draw an SVG, which `parseSvgArt` checks for anything external or trivial before it is rasterized. If no drawing is ready when the hanging is due, a seeded procedural painter (`fallbackArt`, styles in `PAINTERS`) paints it instead. All works include the game attribution bar and are bounded JPEG thumbnails stored with the save; long time jumps retain only the last six hangings, capturing the current scene rather than reconstructing past scenes. Saves without a collection start their first interval at the current game day and hour; existing collections retain their works, rotation count and last hanging day under the new interval. Purchased prints keep their image even after the wall rotates; hold/use one from the bag to view it. To change the initial hanging, edit `INITIAL_WORKS`; keep six entries to match the room's six frames.

Things that go with a new building:
- **Opening hours** are in `HOURS` in [`js/interiors.js`](js/interiors.js), keyed by interior type (24h `[open, close]`, a close earlier than the open means after midnight). Groceries are 7–23. Types with no entry are always open.
- **Map icon**: the POI is created automatically. The icon is chosen from `KIND` in [`js/world.js`](js/world.js) and `ICON`/`CATS` in [`js/apps/map.js`](js/apps/map.js). A new `type` falls back to 🛍 / 📍 until you add it to both.
- **Random enterable shops** (not named ones) are tuned in `world.json` → `enterables` (`perBlock`, and per-district `kinds` weights).
- Generated building mix per district is `styleMix`; sizes are `styleSpecs`.

### Add a named NPC
Named people are entries in `data/npcs.json` → `named`. They have a fixed place ("post"), a persistent identity, a profile for the Cracker app, texts for Messages, and their own talk menu.

```json
{
  "id": "ada_ruiz",
  "name": "Ada Ruiz",
  "title": "Bookseller at Fog & Folio",
  "female": true,
  "skin": 2, "hair": 1, "hairStyle": "bun",
  "outfit": "dress", "top": 8018490, "bottom": 2368558,
  "hat": null, "accessories": ["glasses"],
  "post": { "key": "corner_books" },
  "traits": ["shy", "nerdy"],
  "style": "soft-spoken, loves footnotes",
  "age": 34,
  "employer": "Fog & Folio Books",
  "interests": ["poetry", "sourdough"],
  "secret": "writes the shop's handwritten staff picks as anonymous love letters",
  "vehicle": "none",
  "greeting": "Oh! Hello. Looking for anything in particular?",
  "lines": ["The fog is the only thing in this city that reads slower than me."],
  "topics": { "books": "Everything on that wall is a favourite. Ask me anything." }
}
```

**Identity and look**

| Field | Meaning |
|---|---|
| `id` | Unique, stable id (also seeds their look and profile; don't rename once players have saves). |
| `name`, `title`, `female` | Display and dialogue. `title` is shown under the name and given to the AI. |
| `skin`, `hair` | An index into the 8 skin tones / 10 hair colours (`SKINS`/`HAIRS` in `js/npcs.js` and `js/models/people.js`), or a raw integer colour. |
| `hairStyle` | `short`, `bob`, `long`, `bun`, `curly`, `ponytail`, `bald`. |
| `outfit` | `casual`, `hoodie`, `coat`, `dress`, `suit`, `uniform`, `tourist`, `hipster`, `punk`, `chef`, `cop`, `dj`, `mascot` (a wolf suit minus the head, which is carried as the `wolfhead` accessory) (the `OUT` table in `people.js`). |
| `top`, `bottom` | Optional integer colours that override the outfit's. |
| `hat` | `cap`, `beanie`, `fedora`, `hardhat`, `copcap`, or `null` for none. |
| `accessories` | Any of `glasses`, `headphones`, `scarf`, `bag`, `backpack`. |

**Placement (`post`)**: use exactly one style.

| `post` | Result |
|---|---|
| `{ "key": "building_key", "fwd": 2.8, "side": 1.9 }` | Stands by the door of a `specials` building. `fwd`/`side` are optional offsets. |
| `{ "shopKind": "cafe", "n": 0 }` | Outside the n-th generated shop of that kind. |
| `{ "lm": "marina", "dx": 0, "dz": 60 }` | Offset from a landmark in `world.json` → `landmarks`. Snapped to the nearest sidewalk unless `"exact": true` (use for lawns). Optional `"heading"`. |
| `{ "district": "Haight", "seed": 1 }` | A sidewalk point inside the district. |
| `{ "x": 100, "z": 200 }` | Explicit world coordinates (snapped to a sidewalk). |

**Personality (used by the dialogue menu, the Cracker profile and the AI prompt)**: `traits` (any from the `traits` pool, which also drive `greetByTrait` lines), `style`, `age`, `employer`, `interests`, `secret`, `vehicle`.

**What they say**
- `greeting`: the first line when you talk to them.
- `lines`: random lines they say when chatting (mixed with the global small talk).
- `topics`: a map of `topic → reply`. If the player's typed line contains the topic word (for example `race`, `cars`, `music`), that reply is used. The first two topics also appear as buttons in the talk menu.
- With the AI engine available, these fields become the prompt for free-text conversation. Without it, the fixed lines are used.

**Optional behaviour**

| Field | Effect |
|---|---|
| `raceId` | Adds a "🏁 Race challenge" choice. Must match a `races.json` race `id`. |
| `friend` | Another named NPC's `id`; used when swapping numbers and for text threads. |
| `role` | `cop` (patrols, uses cop dialogue) or `karen` (busybody neighbor of either gender who complains about tents; see Gary Brisco). |
| `pet` | A dog-walker, e.g. `{ "kind": "dog", "breed": "bordercollie", "name": "Pip" }`. Breeds: `golden`, `poodle`, `dalmatian`, `pitbull`, `bordercollie`. |
| `jogger` | `true` for a jogger. |
| `special` | `"cracker"` (the Cracker app seller; Vinh Tran on the sidewalk outside Fillmore Circuits uses it, while his brother Vic at the counter inside is built in [`js/interiors/shops.js`](js/interiors/shops.js)), `"herb"` (dealer menu; with `sells: "joint"\|"edible"` and a `herb: { pitch, sold, more, no, broke, out }` block), `"mascot"` (Wolfy's "📉 Any market tips?" choice, `wolfyTip()` in `js/apps/adverse.js`). |
| `pawn` | `true` adds a "Pawn / sell" choice. |
| `hold` | A pose for the NPC to hold (`drum` sits and drums). |
| `lift` | Raise them off the ground (metres), e.g. for a seat. |
| `props` | `[{ "kind": "log_seat", "y": 0, "z": -0.05 }]`: furniture attached to them. `kind` is any name in `makeFurniture` (`js/models/props.js`: `chair`, `barstool`, `table`, `log_seat`, `bongos`, `djembe`, `sofa`, `piano`, `lamp`, `rug`, …). |
| `hours` | `[from, to]` in game hours; they only appear during their shift. |
| `fair` | With `hours`: also leave when it rains. |

Moss Hallett and Dusty Ortega (the Sharon Meadow drum circle) are good full examples that use `hold`, `lift`, `props`, `hours`, `fair` and `special`.

### Tune the background crowd (ambient NPCs)
Everyone not in `named` is generated from pools at the top level of `data/npcs.json`:
- `firstNamesF`, `firstNamesM`, `lastNames`: name pools.
- `jobs`: `{ title, employer: [...], outfit, w, acc }`. `w` is a spawn weight and `acc` the default accessories. `outfit` is one of the outfit names above.
- `traits`, `styles`, `interests`, `secrets`, `moods`, `relationships`, `vehicles`, `streets`: used to build profiles and texts.

How many people spawn is code: the `DENSITY` table (per district multiplier), `SPAWN_R`/`DESPAWN_R` and `G.npcScale` in [`js/npcs.js`](js/npcs.js). Crowd size also adapts to frame rate automatically.

**Campus students** are a separate crowd, spawned by `spawnStudents()` in [`js/npcs.js`](js/npcs.js). While the player is within 240 m of `W.campus`, about 14 students are kept around by day (6 in heavy rain, 3 at night). Students have ids that start with `s`, `n.student = true`, a backpack, a major from `STUDENT_TITLES` and the employer "University of the City". They only walk between the campus walk points (`campus: true` sidewalk points) in short hops, and they never take crosswalks. A student who would spawn in plain view walks out of a campus building door instead.

### Add or change dialogue
[`data/dialogue.json`](data/dialogue.json):
- `dayGreet` (by time of day), `greetByTrait`, `greetDefault`, `returning`, `farewell`, `unknown`: the building blocks of a greeting.
- `topics`: `{ id: { label, keywords: [...], lines: [...] } }`. When a typed line contains a keyword, one of its `lines` can answer. Add a new topic by adding a new object.
- `jobLines`: lines by job `title`.
- `reactions`: what NPCs say about events (honks, races, DJ, bubbles, crashes, tents…).
- `roles`: lines for `cop` and `karen`.
- `textThemes` and `textActivity`: scripts for NPC-to-NPC text threads in the Cracker app. Placeholders such as `{time}`, `{place}`, `{district}` are filled in.

### Add an item
Items are in `data/items.json` → `items`:

```json
{
  "id": "fog_horn_toy",
  "name": "Fog Horn Toy",
  "desc": "A tiny brass foghorn. It sounds exactly as sad as the real one.",
  "value": 35,
  "rarity": "common",
  "shape": "bell",
  "palette": ["#c8a050", "#3a2a4a", "#e8e0d0"],
  "fn": "chime",
  "shops": ["toy", "curio"]
}
```

| Field | Meaning |
|---|---|
| `id`, `name`, `desc` | Identity. |
| `value` | Base value; shop price = `value` × the shop's `markup` (top-level `markup`). Also the sell price at the pawn shop. |
| `rarity` | `common`, `uncommon`, `rare`, `epic` (colours in `rarityColors`). |
| `shape` | The inline-SVG icon, one of the shapes in [`js/items/svg.js`](js/items/svg.js) (`SHAPES`). Missing or unknown names show a generic parcel (kraft box with a green tag) in the bag, in hand and on the ground. A new shape is a small drawing function added there. |
| `palette` | Colours the shape uses. |
| `fn` | What "use" does when held. Existing: `bubble`, `camera`, `drone`, `tent`, `eat`, `drink`, `umbrella`, `chime`, `bark`, `squeak`, `sparkle`, `play`, `flashlight`, `fortune`, `joint`, `edible`, `skateboard`, `kite`. A **new `fn` needs a `case` in the `use` switch in [`js/items.js`](js/items.js)**; items without `fn` are collectibles. |
| `shops` | Shop kinds that stock it. Each shop shows a daily rotating selection. |
| `alwaysStocked` | `true` keeps a staple in every matching shop even when the rest of that shop's stock rotates. |
| `noSell` | `true` stops the pawn shop and data broker buying it. |
| `useMsg` | Optional toast shown instead of the default message when the item is used (the Jungle Juice smoothies use it with `fn: "drink"`). |

Other keys in the file: `bagCapacity` (bag slots), `markup` per shop kind, `drinks` (bar menu: `id`, `name`, `price`, `desc`, `strength`), `fortunes` (fortune cookie lines) and `gen` (adjectives, nouns and `kindShapes` for the daily **generated** curios, toys and camping items, which the AI can also name).

Kites are items with `fn: "kite"` and a `kite` kind (`diamond`, `dragon` or `octopus`). The use handler delegates to [`js/kites.js`](js/kites.js); add icon drawings in [`js/items/svg.js`](js/items/svg.js), and include `shops` / `alwaysStocked` to control where each kind is sold. Kites can be flown outdoors; the module also handles the timed Crissy Field festival and its NPC flyers.

The weekly treat at Psychedelic Ice Cream follows the weekly rotation pattern from [`js/noodle.js`](js/noodle.js). Add or edit classics and offline fallback treats in `CLASSICS` / `PSYCHEDELIC_FALLBACKS` in [`js/icecream.js`](js/icecream.js); AI requests must still validate their fields and leave a playable procedural fallback when unavailable. The interior builder is registered in [`js/interiors/types.js`](js/interiors/types.js), and the shop's opening hours belong in `HOURS` in [`js/interiors.js`](js/interiors.js).

### Add a race
A race is an entry in `data/races.json` → `races`, plus an NPC who offers it. Copy an existing race and edit.

1. Add the race. Key fields:
   - `id`, `name`, `npcName` (the host's name), `district`, `vehicle` (a key from the top-level `vehicles` table: `racer`, `hotrod`, `horse`, `bike`, `skateboard`, or add your own with `maxSpeed`, `boost`, `accel`, `brake`, `turn`, …), `laps`, `reward: { money, points }`.
   - `route`: `{ "mode": "road", "anchors": [[x, z], …] }` (snapped to road nodes; an optional `"head": [[x, z], …]` adds free points before the first anchor and `"tail": [[x, z], …]` adds them after the last, so an open route can start or finish mid-block or off the road, e.g. the Open Road Run starting outside Marigold Market and the Lone Mountain Crit finishing through the campus quad), `{ "mode": "free", … }` (explicit waypoints with a spline, used by the steeplechase), or `{ "mode": "ellipse", cx, cz, rx, rz, startAngle, dir }` (the polo field). `closed: true` loops back to the start. See the `notes` string at the top of the file.
   - `rival` and `field`: `{ name, skill (0–1), color, vehicle }` for the opponents. Horses also take a `coat`; a rival can take a `look` (a `people.js` look object, e.g. `"outfit": "mascot"`) to ride as a specific character.
   - `intro`, `win`, `lose`, `newsWin`, `newsLose`: dialogue and the headline that goes to the News app.
   - Optional: `unlock` (a flag name that must be set first) with `lockedLine`, `cpEvery` (checkpoint spacing), `jumps`, `halfWidth`, `stand: false` (no registration stand; the race is only offered by its host NPC).
   - Optional `tip: { shop, near: [x, z], who, ask, line }`: the browsing Customer inside the named shop (any non-café, non-bakery shop; see [`js/interiors/shops.js`](js/interiors/shops.js)) gets a 🏁 `ask` choice that answers with `line`, sets the race's `unlock` flag and waypoints the host. `who` is descriptive only. `near` picks the right shop when several share the name.
2. Add (or edit) a named NPC with `"raceId": "<your race id>"` and a `post` near the start. The "🏁 Race challenge" option appears in their talk menu.
3. Add a topic `race` to that NPC's `topics` so they can talk about it.
4. Races automatically appear in the Map app (🏁) and the Life Coach records.

Races use roads from the generated map: after changing `world.json`, re-check the `anchors` still lie on roads.

### Add or change a music station

The game's music has three related but separate layers:

1. **Music for SFO**, the default city bed, is synthesized in [`js/audio.js`](js/audio.js). It stays available on `G.audio.ambient` while the rain, wind, city noise and occasional foghorn are updated. Scaffold's `sfo` channel does not start another engine; it only keeps this bed audible.
2. **Scaffold**, the phone streaming app, is controlled by [`js/music/scaffold.js`](js/music/scaffold.js) and rendered by [`js/apps/scaffold.js`](js/apps/scaffold.js). Selecting a generated station fades out the city bed, creates a music engine routed into `G.audio.music`, and maintains an endless queue of track metadata.
3. **Foundation Nightclub** uses the same `DJEngine` class in [`js/club/engine.js`](js/club/engine.js). [`js/club.js`](js/club.js) owns the venue: opening hours, the auto-DJ, outdoor bass leakage, the player DJ controls, and crowd/light reactions. Its public-facing styles are still house and trance even though the shared engine also has the Scaffold-only rock style.

All generated engines use Web Audio oscillators, filters, envelopes and look-ahead timers; there are no music files to replace. Their output goes through `G.audio.music`, while the original ambient bed goes through `G.audio.ambient`. Both ultimately connect to the game's master gain, so the normal mute control affects every source.

#### Add a Scaffold station

Add an object to `CHANNELS` in `js/music/scaffold.js`. The app lists that array in order, and the station id is saved in `G.state.flags.scaffold.channel`, so keep ids stable.

**Venice Chamber** (`chamber`) uses its own [chamber engine](js/music/chamber.js). Each 32-bar miniature builds a theme from the track ID, answers it in imitation, breaks into a short 3+3+2 dance, and returns to a minor-key cadence. The bowed and plucked voices are synthesized locally; no recordings or scores are bundled.

**Division Street** (`division`) is a song-plus-speech hybrid in [`js/music/division.js`](js/music/division.js). It has its own `DivisionEngine` (drums, bass, double-tracked rhythm guitars, lead guitar with drive and delay, organ/synth keys) and a `DivisionStreet` controller that extends The Pipeline's speech lifecycle. `kindAt` shuffles each block of three songs so that one is `vocal`, one is `solo` and one is `instrumental`. `makeSong(id, choices)` builds a deterministic blueprint and validates any AI choices against `SONG_CHOICES`: `form` (keys of `FORMS`, the section list in bars), distinct `verse`/`chorus`/`bridge` progressions from `PROGRESSIONS`, `lead`, `tone` (`TONES`), key, BPM (clamped to `BPM`), an 8-step `hook`, and for vocal songs `lyrics` with `verse1`/`verse2` (4 lines), `chorus` (4) and `bridge` (2), each line at most 48 characters and 9 words. Invalid lyrics fall back to `LYRIC_BANK`. Solo songs always get a guitar lead and the `showcase` or `duel` form. Lyric `cues` are spoken by device speech on their bar and skipped if late or blocked. DJ breaks (`makeBreak`) are AI-only and wait until the AI response is ready, so the station plays music only when AI or speech is unavailable. The hosts are `DJS`; change them together with the break prompt and the pitch/rate in `configureUtterance`. Bands named in breaks must be fictional; guitar and amp makers may be real.

**Classic Literature** is a spoken station, implemented in [`js/music/literature.js`](js/music/literature.js) using The Pipeline's device-speech lifecycle. It lazily loads [`data/literature.json`](data/literature.json), not the boot-time `DATA` list. `books` entries have `id`, `title`, `author`, `source` (a Project Gutenberg ebook URL), `poetry`, optional `translator`/`editor`, and ten `passages` with `id`, `title`, `text` and `words`. Only the selected passages are bundled. Keep original wording and attribution; remove formatting/line-number/editorial apparatus, not the author's text. Check the edition's copyright status in your jurisdiction (these editions are public-domain in the USA).

The rotation interleaves the five books, then advances to each book's next selection: ten selections per book make 50 episodes before repeating. `flags.scaffold.literatureEpisode` saves the current episode; resuming restarts that excerpt, not a sentence offset. Excerpts are roughly 500-750 words, with slower poetry delivery, rather than a hard five-minute cutoff. Original prose paragraphs distinguish narrator and alternating dramatic readers; short speech chunks avoid browser long-utterance stalls. Maya and Jules may discuss the excerpt afterward (target 160-240 words; shorter valid replies accepted), using supplied fictional News updates and museum/library context without inventing current real-world events. Offline/error status is explicit and never substitutes AI text for the original reading.

Each episode ends with 45 seconds of the existing New Orleans Depot `JazzEngine`. The interlude timer counts unblocked audio time; mute, volume zero, game pause, hidden tab, Foundation and studio holds silence playback without consuming the interlude. **Next** skips the episode/interlude; **Read** opens the original ebook during readings and discussion, and is hidden during jazz. No AI voice/audio service is required.

```js
{
  id: 'rocksalt',
  name: 'Rock Salt',
  genre: 'Rock',
  icon: '🤘',
  color: '#b33d2e',
  blurb: 'Gritty guitars, steady backbeats and riffs.',
  engine: 'rock',
  bpm: [102, 138],
  keys: [4, 9, 7, 2, 0, 11, 5],
  len: 48,
  drops: [16, 36],
  place: ['Mission', 'Ocean Beach', 'The Embarcadero'],
  words: ['Voltage', 'Aftershock', 'Feedback', 'Last Exit'],
  artists: ['The Fault Lines', 'Mercury Static', 'Redwood Riot'],
}
```

| Field | Purpose |
|---|---|
| `id` | Stable saved identifier and the prefix for queued track ids. |
| `name`, `genre`, `icon`, `color`, `blurb` | All station card and now-playing presentation. |
| `engine` | `house`, `trance` and `rock` use `DJEngine`. `jazz` uses `JazzEngine`, `portland` uses `PortlandJazzEngine`, `newark` uses `NewarkEngine` ([`js/music/newark.js`](js/music/newark.js)), and `detroit` uses `DetroitEngine` ([`js/music/detroit.js`](js/music/detroit.js)). |
| `bpm`, `keys` | Random ranges/pitches for generated tracks. Keys are pitch-class numbers (`C=0` through `B=11`). |
| `len`, `drops` | Track length in bars (`jazz` and `detroit` calculate it from their song forms instead); `drops` is for `DJEngine` build/drop triggers. |
| `place`, `words`, `artists` | Pools for the offline track-title and artist generator. Add a matching adjective list in `ADJ` when introducing a new `engine` value. |

`DEFAULT_CHANNEL` should normally remain `sfo`. `byId` falls back to the first array entry, which prevents an old or invalid saved id from breaking the app.

When the AI client is available, `fetchAITracks` asks for three fictional tracks using the station's genre, blurb and tempo range. The response is JSON-validated: titles/artists must be strings, the key is parsed as a note name, and the tempo is clamped to the station range. If the AI is unavailable, timed out or returns invalid entries, `localTrack` immediately supplies a track from the arrays above. AI content is therefore optional and not part of the save data.

The controller in `js/music/scaffold.js` keeps at most an ahead-of-time queue, applies track key/tempo/timbre/form at bar boundaries where the engine supports it, advances automatically at `len`, and exposes `nowPlaying()` to the UI. Channel volume, station choice and skip are handled in the controller; `js/apps/scaffold.js` should not synthesize audio itself.

Newark Path is a sampler-style, old-school hip-hop station. Its 32-bar tracks move from a chopped intro through a drum break and back to the full beat. When AI is available, each track blueprint can choose the drum pocket, chop rhythm, bass phrasing, keys or brass for the sample source, and the drum break's position. Invalid or absent choices fall back to track-ID-seeded values. All sound is synthesized and chopped locally; the AI never supplies audio.

Detroit Fire is a long-form electronic station backed by `DetroitEngine` ([`js/music/detroit.js`](js/music/detroit.js)). Tracks run 80, 96, or 112 bars across multi-section arrangements (intro, grooves, breakdowns/builds, drops, optional bridge, and outro) and range across tech house, electro, deep house, trance, and occasional hardstyle with selectable bass and lead synths, stereo reverb, and ping-pong delay. When AI is available, each track blueprint can choose `style`, `bass`, `lead`, and `bars`; invalid or absent choices fall back to track-ID-seeded values.

#### The Pipeline talk station

The `pipeline` channel is a speech station, not a synthesis `engine`. [`js/music/pipeline.js`](js/music/pipeline.js) takes fresh snapshots of today's News headlines/alerts and NextGossip posts for each bulletin without marking them read. It rotates through headlines, the six latest alerts and the eight latest posts. Keep the explicit eyewitness/reaction/opinion/unverified-rumor labels when adding sources. Source reads are always scripted. One AI request can return three optional parts, each validated separately: `replies` (a quip/comeback pair per source), `banter` (2–4 off-topic host lines inserted after the first story), and `ad` (a host-read sponsor spot). Missing, timed-out or malformed parts fall back to source-only reads and the scripted sponsor break.

Sponsor names come from enterable `cafe`, `bakery` or `restaurant` buildings in the generated world. Each sponsor's `menu` is the names of that day's venue-specific shop stock (`stockFor` items whose `shops` include the venue kind), so ads only name things the player can buy. Ads are fictional and may make subjective claims. AI reads must name the sponsor and at least one menu item when a menu exists, and are rejected if they contain numbers, prices, deals, discounts or opening hours. Scripted breaks plug a rotating menu item, or the venue kind if the menu is empty. Change `HOSTS`, the host prompt, and the delivery pitch/rate in this module together when changing presenters.

Playback uses the Web Speech API (`speechSynthesis`), preferring local English device voices. This is separate from WebAudio, so the speech controller explicitly cancels/restarts the current line on game mute, zero volume, pause, hidden tabs, suspended audio contexts or Foundation taking over. Station switches and save/new-game loads cancel speech and discard stale AI responses. Closing Scaffold alone does not stop the station. With only one voice, pitch and rate distinguish the hosts; without speech support, Scaffold reports unavailability. Voice errors are shown in Scaffold; **Next** retries with a fresh bulletin. Test with actual installed voices as well as the mocked speech lifecycle tests, since browser voice availability and autoplay policies vary.

#### Add a synthesis style

Before assigning an `engine` name that is not already supported, update the engine:

- For house, trance or another `DJEngine` style, add a progression to `PROG`, recognize the style in `_step`, and synthesize the intended drum/bass/harmonic/lead pattern there. Add the public style to `setStyle` callers' documentation and make `trackMeta` show the appropriate harmonic mode if it is not minor.
- For a rhythmically different instrument model, add a separate engine beside [`js/music/jazz.js`](js/music/jazz.js). It should expose the same lifecycle/mix contract used by Scaffold (`start`, `stop`, `setOutsideMix`, `level`, `ctx`, `bar`, `running`) and implement track application in `startEngine`/`applyTrack`.
- For a new style that Foundation should expose in DJ mode, also add the appropriate selector in `showUi`, update `updateUi`/`engineEvent` labels, and revise `djFrame`'s crowd-preferred tempo range. Do not add a Scaffold-only style to the club UI accidentally.

`DJEngine`'s state (`key`, `bpm`, `timbre`, `style`, `phase`, `bar`) is also the input for Foundation's game systems. The scheduler emits beat, bar, build, drop, key and style events which `js/club.js` turns into visual pulses, light flashes, crowd reactions and DJ feedback.

#### How Scaffold and Foundation cooperate

Only one of their generated engines should be audible. While Foundation's module reports `G.mods.club.api.engine`, Scaffold reduces its engine level to zero but retains its selected station and playback state. Near Foundation while it is open, the club creates its engine for the exterior low-pass bass leak; inside, the full-range mix is restored. Leaving the club allows Scaffold's stored volume level to fade back in.

Any other feature that plays its own music can set `G.musicHold = true` to pause Scaffold the same way, including The Pipeline, which reports `blocked()`. The Scaffold app then shows that a studio session is in progress. Clear the flag when finished. The **Music Lab** in the School of Music ([`js/interiors/campus.js`](js/interiors/campus.js), `openMusicLab`) uses this flag. It runs its own Newark Path or Portland Jazz engine from the house defaults and exposes their knobs: key, tempo, timbre and swing apply live, while the other selects rebuild the track. It stops when the player leaves the building.

Foundation has its own progression and interaction rules:

- Two DJs supply the alternating initial/automatic house or trance styles.
- The auto-DJ changes key, requests builds/drops and alternates DJs on bar boundaries.
- Player DJ mode queues key/style changes for the next bar, glides tempo through `bpmNow`, changes timbre continuously and requests four-bar build/drop sections.
- Crowd mood rewards musical tempo changes, time spent performing and drops; it also reacts to key changes, idle sets and the active engine analyser level.

When testing a music change, start a local HTTP server, open the phone's Scaffold app, switch to each station, verify the next/skip and volume controls, and confirm console/audio-context errors are absent. For Foundation, also test the booth controls, an entrance/leaving transition, the exterior bass leak and a switch back to Scaffold. Use the browser's audio unlock gesture before expecting playback.

### Add a comedian or channel
- Club comedians: [`data/comedy.json`](data/comedy.json) → `comedians`. Each has `id`, `name`, `tier` (`open` mic 10 AM–5 PM or `pro`), `style`, `portrait` (emoji), `skill` (0–1; higher = bigger laughs), `patience` (how long before they call the cops on a heckler), `persona` (used to prompt the AI), `look` (same fields as an NPC but colours are integers), and `bits` (the written jokes; the first is the opener and the last the closer), plus `crowd`, `friendly`, `roast`, `ignore`, `cops` lines for heckling. Venue hours are in `venue` (and `HOURS.comedy` in `js/interiors.js`); how many bits per set are in `tiers`.
- Other channels in the Comedy Decentralized phone app: [`data/comedy_channels.json`](data/comedy_channels.json) → `channels`: `id`, `name`, `place`, `flag`, `tz` (hours added to the game clock to get that city's local time, which decides LIVE vs RERUN), `subs`, a stage `theme` (`wall`, `base`, `neon`, `neonColor`, `curtain`, `floor`) and `comedians` (`id`, `name`, `style`, `skill`, `look`, `bits`).
- With the AI engine, sets and heckle reactions are written live (tagged `AI`); the JSON material is the fallback and the "Giggles Classics" reruns.

### Add a party venue or theme
Evening parties (7 PM–3 AM by default) are planned from [`data/parties.json`](data/parties.json). Planning in [`js/parties/plan.js`](js/parties/plan.js) is pure and seeded per save and day, so a day's parties are fixed once planned (cached in `flags.parties.plans`). Day 1 is a Monday.
- Frequency: `odds[i]` is the chance of a party on weekday `i` (0 = Monday) and `second[i]` the chance of a second one. The defaults average about 2–3 a week and most Saturdays have one. `window` is `[start, end]` hours, with the end on the next day. `sizes` gives the guest ranges for `cozy`/`lively`/`packed`.
- Venues: `venues[]` entries have `key` (a world building key: a `specials` entry, a wharf building with a `key`, or a campus building), `kind` (matched against `theme.venues`), `weight`, `cap` (max guests) and an optional `host` (a named NPC id; otherwise one of `promoters`). `private: true` venues only let you in if you know about the party. With no party, they answer the door with "Nobody answers…". A venue whose key isn't in the world is skipped. The two homes are interiors `party_flat` and `party_victorian` ([`js/interiors/residences.js`](js/interiors/residences.js), registered by `js/parties.js`). Their buildings are `railroad_flat` and `haight_victorian` in `specials`, and their hosts are named NPCs in `data/npcs.json`.
- Themes: `themes[]` entries have `id`, `name`, `sign` (the banner), `blurb`, `venues` (kinds), `music` (pick list of `newark`, `portland`, `detroit` or `null`), `art` (chance of easels with paintings), `dance` (share of guests dancing when music plays), `props` (`makeFurniture` kinds), `lines` (guest small talk) and `incidents` (`{a}`, `{b}` guests, `{host}`, `{venue}`, `{theme}`, `{n}` headcount).
- Discovery (`discover` in `plan.js`), checked when the parties are announced from 10 AM: if the host or a named guest is in your phone contacts, they text you an invite. If you've talked to one of them before, `discovery.tip` is the chance they pass the word through NextGossip. Otherwise `discovery.flyer`/`privateFlyer` is the chance a flyer notification goes up. Chatting with a guest or host that day also tells you about their party. Known parties are listed in the **Plus One** phone app ([`js/apps/plusone.js`](js/apps/plusone.js)).
- Simulation: parties are only built when you walk in ([`js/parties/decor.js`](js/parties/decor.js) adds the banner, lights, bar, guests, art and music). Each party is resolved after it ends whether or not you went: 1–2 incidents are posted to NextGossip by guests who were there, and packed parties sometimes make the News. With AI available, one new theme may be invented per afternoon (validated by `validTheme`, at most 12, saved in `flags.parties.themes`).

### Change Bloopy Labs (the startup)
The startup building (`bloopy_labs` in `world.json` → `specials`, interior `startup`, open 8 AM–11 PM in `HOURS`) is built by [`js/interiors/startup.js`](js/interiors/startup.js) and almost all of its words and numbers are in [`data/startup.json`](data/startup.json):

| Key | Controls |
|---|---|
| `pay` | Sales pay per sent pitch (`perAttempt`), commission range (`min`, `max`), deals per day (`perDay`), messages per lead (`maxMessages`), recurring weekly salary (`weeklySalary`, `salaryEveryDays`) and the CEO's one-time `bonus` after `bonusAfter` deals. The salary schedule starts on the first CEO conversation. |
| `people.ceo`, `people.dev` | The two named staff: `name`, `title`, `look` (same fields as a comedian's), `persona` (AI prompt), `greet`, `lines`, `topics` (regex → reply, as for named NPCs) and the answers behind their menu buttons. The CEO also has `work`, `lenny`, `bonus`, `status` (tokens `{deals}`, `{today}`, `{rival}`). |
| `snacks` | Fridge choices: `id` must be an item in `items.json` (the three `startup_*` items have `shops: []` so no shop sells them). One of each per player per day. |
| `robots` | Each robot: `name`, `color`/`eye` (integers), `tool` (`shovel`, `hammer` or `both`), starting `x`/`z` inside the pen, `greet`, `persona`, `lines` (the Chat button) and `fail` (what they say when a tool gets away). `robotQuips` are their short idle mutterings. |
| `lenny`, `bloopy` | The LENNY computer's greeting/quips/persona, and Bloopy's acknowledgements, idle lines, per-outcome messages and `typing` (a word in what you are typing → the monster's mood: `happy`, `proud`, `worried`, `sad`, `curious`). |
| `sales` | Contact names, roles and pain points per business type (`pain.<interior or shopKind>`), the benefit/spam/rude word lists used by the offline scorer, openers, follow-ups, the warm/lukewarm/cold replies, accept/decline lines and the always-no `rival` lead (Glimmr, where Mikki Tran works). Tokens: `{contact}`, `{biz}`, `{pain}`, `{me}`, `{pay}`. |

With the AI engine the business owners (and Bloopy) answer live; the JSON is the fallback. **Bloopy** is the phone app unlocked by `flags.bloopyOwned`, installed from the **Developer** app ([`js/apps/developer.js`](js/apps/developer.js)), which is only listed while the phone is plugged into the LENNY computer. Bloopy shares the Helper's agent loop; a new assistant personality is an entry in `PERSONAS` in [`js/agent/brain.js`](js/agent/brain.js) and `run(prompt, ui, 'yourkey')`. Agent actions live in [`js/agent/tools.js`](js/agent/tools.js) (world) and [`js/agent/phone.js`](js/agent/phone.js) (phone; `insight()` is the phone summary in the first prompt). Each action is `(args, ctx, {until, sleep}) => {ok, note}`; return `{ok: true, confirm, pending}` to make the player confirm in the chat first. Add a new action to the system prompt in `brain.js`, which must stay under the 4000-byte AI proxy limit.

### Change the conference center
The expo hall (interior `conference`, hours in `HOURS`) is built by [`js/interiors/conference.js`](js/interiors/conference.js), and its words are in [`data/conference.json`](data/conference.json):

| Key | Controls |
|---|---|
| `show`, `links` | The banner title, and the buttons behind the Alta Redwood screen (`label`, `url`, opened in a new tab). |
| `staff` | One person per booth id (`bloopy`, `glimmr`, `sf3am`, `beforehand`, `secondfog`, `altaredwood`, `gallery`, `nimbusloaf`) plus `desk` and `barista`: `name`, `title`, `portrait`, `look`, `persona` (AI prompt), `greet`, `lines`, `topics` (regex → reply). |
| `robots`, `robotQuips`, `robotReassure` | Bloopy's old models: like `robots` in `startup.json` without tools, plus `light` (second chest light). Keep `color`, `eye` and `light` neutral greys so they stay black and white. Starting `x`/`z` must be on the white platform. |
| `beforehand` | `[answer, question]` pairs on the Beforehand AI screen, shown in that order. |
| `visitors`, `coffee` | Attendees (`x`, `z`, `rot`, `name`, `lines`) and the Overpass Coffee menu (`id`, `name`, `price`, `desc`, `msg`). |

A new booth is a `booth(S, { x, z, w, color, carpet, title, desk })` call plus `staff(S, 'id', x, z)`. The room is far bigger than the others, so the builder ends with `bakeStatic(group)` from [`js/interiors/room.js`](js/interiors/room.js), which merges the plain box/cylinder/sphere props into a few meshes. Put anything that moves under an object with `userData.dynamic = true`, or it will be baked in place.

### Add news
[`data/news.json`](data/news.json): `headlines` are templates by category (`city`, `weather`, `wildlife`, `transit`, `food`, `sports`, `culture`, `tech`) using `{district}`, `{place}`, and the word lists in `tokens`. `events` are timed stories (`id`, `title`, `body`, `when`, `weight`). `rain` holds the start/stop messages, `welcome` the first message, and `daily.count` how many stories the app creates each day.

### Add a landmark, park or map point
- **Park**: `world.json` → `smallParks` (`name`, `at: [x, z]`, optional `dogShelter`) or `bigParks` (`name`, `x`, `z`, `w`, `d`). Parks automatically become map POIs.
- **Landmark data**: add an entry to `landmarks` (`{ x, z, … }`) so NPCs and races can refer to it by name. Drawing a new 3D landmark is code in [`js/world/landmarks.js`](js/world/landmarks.js), and a map point for it is added where POIs are built in [`js/world.js`](js/world.js) (`addPoi(name, x, z, 'landmark')`).
- **Glass Pyramid**: `landmarks.glass_pyramid` uses `{x,z,w,d,h,plaza,name}` for a non-enterable glass landmark between the northeast Presidio and outer Marina. `x,z` is the footprint center; `plaza` is the walkable margin in metres. Keep its matching `terrain.flatten` pad aligned. Layout reserves the plaza and solid footprint before trees are placed; the map marker sits on the east forecourt rather than inside the building.
- **Windmill parking**: `landmarks.windmill_garage` uses `{x,z,rot,w,d,h,name}`, with `x,z` at the entrance and the garage extending backwards along `rot`. The last two points of `Windmill Rd` are its entrance and an interior turnaround; keep the end inside the shell, clear of the rear wall. Layout reserves the paved footprint and adds wall colliders before placing trees. Move the north windmill's matching `terrain.flatten` pad with its landmark.
- **Trees**: `groves` (`name`, centre, `rMin`/`rMax`, `n`, `kinds`).
- **Terrain**: `terrain` has `hills`, `valleys`, `flatten` pads (for flat places like the polo field), `lakes`, and `fills` (`{ name, x0, z0, x1, z1, h, edge? }`): landfill that raises any ground lower than `h` inside the rect and blends back to natural height within `edge` metres (default 6.25). Fills can extend the shore into the bay.
- **Fisherman's Wharf**: `world.json` → `wharf` controls the waterfront rebuild:
  - `clear: [x0, z0, x1, z1]`: generated (non-`specials`) buildings inside it are removed.
  - `paved`: plaza rects drawn in `paveColor` on top of the `wharf_landfill` fill.
  - `lamps: { x: [from, to, step], z: [rows] }`: green banner lamp posts.
  - `buildings`: hand-placed waterfront buildings. They use the same fields as a `free` special (`at`, `w`, `d`, `rot` default π so they face the water, `floors`, `style`, `colors`, `sign`). An `interior` makes a building enterable.
  
  Piers, ramps, the seawall rail and the sea-lion floats are `addPier(x0, z0, x1, z1, y, opts)` calls in [`js/world/layout.js`](js/world/layout.js). The options are:
  - `y1` + `axis` (`'x'`/`'z'`): a sloped ramp from `y` to `y1`.
  - `solid`: concrete sides instead of piles.
  - `rails`: sides such as `['-z', '+x']`.
  - `gaps`: open spans along a rail.
  - `railCol`: railings block movement.
  - `deck`: colour.
  
  Earlier rects win where they overlap. The props (crab wheel sign, kiosk, ferry gate, benches, planters, bollards) are drawn in [`js/world/landmarks.js`](js/world/landmarks.js).
- **East border**: `world.json` → `eastEdge` closes the map east of Polk. It is built in the east-edge block of [`js/world/layout.js`](js/world/layout.js) and drawn in [`js/world/landmarks.js`](js/world/landmarks.js).
  - `limitX`: the movement clamp. `bounds.maxX` is deliberately left alone, because the road grid, map and colliders are sized from it.
  - `walk`: width of the sidewalk and setback in front of the wall.
  - `walls`: `{ from, to, covered, stubs, floors, main, depth }`. These are z ranges filled with west-facing towers.
    - A `covered` street gets one `main`-floor tower built across it, so the street ends at Polk.
    - A `stubs` street runs `stubLen` m east to a barricade. The barricade kinds cycle through `barricades` (`jersey`, `berm`, `construction`, `sawhorse`). A cap building stands `capGap` m behind it.
  - `freeway`: the drivable elevated deck. It climbs from `foot` (the south ramp start), runs elevated over `deck: [south, north]`, and lands at `end`.
    - `apron`: length of the paved pads at both ends.
    - `clear`: deck height above the highest nearby ground.
    - `open`: metres of unrailed ramp side.
    - `backdrop`: towers behind it.
    - Its sides are colliders, so nothing passes east of it.
  
  New towers are appended after all generated buildings, so existing building ids don't change.
- **University of the City**: `world.json` → `university` builds the campus around the fountain in the `park` (Lone Mountain Green). Its `_notes` describe the fields:
  - `paved`: grey paver plaza rects. Campus walk points for students are added every `spacing` m inside them.
  - `buildings`: placed exactly like `free` specials (`at`, `w`, `d`, `rot`, `floors`, `colors`, `interior`), and appended after all other buildings so existing building ids stay stable. Campus styles are `campus_library` (domed), `campus_hall` (arched windows and a campanile) and `glass`, all drawn in [`js/world/buildings.js`](js/world/buildings.js).
  - `props`: `benches`, `art` (`armillary` or `arcs`), `bollards`, `planters`, grind-height `rails` and the entrance `sign`. They are drawn in [`js/world/landmarks.js`](js/world/landmarks.js) and get colliders in [`js/world/layout.js`](js/world/layout.js).

  Its interiors are in [`js/interiors/campus.js`](js/interiors/campus.js):
  - `uni_library`: the Cervantes Library, with the Don Quixote lectern and librarians.
  - `music_school`: the School of Music, with the Music Lab.
  - `uni_hall`: Mission Hall, with a classroom and Padre Whidbey's office.
  - `smoothie`: Jungle Juice, where Jill works.

  Their hours are in `HOURS`. `W.campus` (name, centre, bounds) is exposed for other systems.

  **Coyote photo bounty**: every world photo goes through `takeScreenshot` in [`js/settings.js`](js/settings.js). This covers the point-and-shoot, vintage camera, drone and pause-menu screenshot, and it emits `bus` event `photo:taken` with `{camera, title}`.
  - `animals.inPhoto(kind, cam, minFrac)` returns animals of that kind that are in frame, large enough, and not hidden behind terrain or buildings.
  - `coyotePhoto()` in `campus.js` pays `COYOTE_BOUNTY` ($500) plus `COYOTE_POINTS` for each recognisable coyote in a photo that hasn't already been paid in the current batch. Each paid coyote is tagged `paidBatch`, so repeat shots of it don't pay. `archive.batch` goes up when Theo reports new photos, which lets the same coyote pay again. Respawned coyotes count as new ones.
  - Progress is stored in `G.state.flags.coyoteArchive` (`photos`, `paid`, `unmentioned`, `batch`). The librarian Theo Park greets the player about any unmentioned photos, which also starts a new batch.
- **Streets**: `avenues` (north–south, `x`) and `streets` (east–west, `z`), each with a `type` that maps to `roadWidth`. `specialRoads` are hand-drawn curves (`pts`), e.g. Lincoln Blvd.
- **Districts**: `districts` are `rect: [x0, z0, x1, z1]`. Later entries win where they overlap; they drive building style mix, shop mix, NPC names and the HUD label.

### Change the story objectives
The tip at the top of the screen is a list of steps in `STEPS` in [`js/story.js`](js/story.js):

```js
{ id: 'cafe', text: 'Find a café nearby…', target: () => /* {x,z,name} for the auto waypoint */, done: () => !!SS().visitedCafe }
```
`done()` is checked every half second; steps complete in order. Progress is stored in `G.state.flags`, so keep old step ids stable.
When inserting or appending objectives, bump `goalsVersion` and add a migration branch in `migrateGoals()`; update the README's Life Coach table and the save-migration e2e test as well.

### Add a phone app
In [`js/apps.js`](js/apps.js) `init()`:

```js
registerApp({ id: 'notes', name: 'Notes', icon: '📝', color: '#7a2f8f',
  render(root, api) { root.append(el('p', {}, 'Hello')); /* api.setBack(fn), api.refresh(), api.home */ },
  onClose() {}, badge: () => 0, hidden: () => false, overlay: false });
```
Put the code in `js/apps/yourapp.js` and import it. A per-frame hook can be called from `update(dt)` at the bottom of `apps.js`. `overlay: true` keeps the game playable underneath (as the Helper and Bloopy do). `hidden: () => bool` hides an app from the home screen (Cracker, Bloopy and the Developer app use it; the Developer app is only reachable by opening it directly while connected). Holding the **●** home button takes a screenshot of whatever is on the phone.

**List it in the SF3AM Store.** Every phone app should have an entry in [`data/appstore.json`](data/appstore.json) → `catalog` (name, icon and colour still come from `registerApp`; an app with no entry is simply always installed and not listed):

| Field | Meaning |
|---|---|
| `id` | The `registerApp` id. |
| `category`, `desc` | Label and one-line blurb shown in the Store. |
| `core` | `true` = built in, no Delete button. Use it for apps other systems rely on (Settings, Messages, Map, …). |
| `start` | `"available"` = not downloaded at the start of a new game (listed in the Store, hidden from the home screen until downloaded). Omit for installed. |
| `found` | A `G.state.flags` key (for example `crackerOwned`). The app is only listed once the flag is set, and is tagged **SIDELOADED**. |

Deleting an app only hides it (`flags.store.own[id] = false`); its data is kept. `isInstalled(id)` in [`js/apps/appstore.js`](js/apps/appstore.js) is the check to use if a background feature of your app (hex codes, per-frame updates) should stop while the app is deleted; the `store:install` / `store:remove` bus events fire when the player downloads or deletes one (the AR headset and Cracker listen for `store:remove` in `apps.js`).

**AI-built apps.** Every 3 game days (up to 9) the Store gets a new generated app: the AI invents it when available, otherwise one of `seeds` is used. A seed or AI concept is `{ name, icon, color?, category: "game"|"chat"|"oracle", tagline, premise, persona, lines[] }`; `lines` are the scripted fallback replies. `game` is a five-turn text adventure, `chat` talks in character (`persona`), `oracle` generates one line per tap (`premise`). The runtimes are in [`js/apps/genapps.js`](js/apps/genapps.js). To publish one immediately while testing: `await SF3AM.mods.apps.developApp(true)`.

### Add an interior type
Register from any module's `init`:

```js
G.mods.interiors.registerType('bookshop', (b, api) => ({ name, size, group, spawn, exits, colliders, interactables, update, lights, mood }));
```
The contract (local room coordinates, `+Z` is the door wall, interactables in world space via `api.world`) is described at the top of [`js/interiors.js`](js/interiors.js). The easiest start is to copy a builder from [`js/interiors/types.js`](js/interiors/types.js) and the helpers in [`js/interiors/kit.js`](js/interiors/kit.js), [`room.js`](js/interiors/room.js) and [`people.js`](js/interiors/people.js) (seated and standing room NPCs). Then point a `specials` entry at it with `"interior": "bookshop"` and add its hours to `HOURS`.

### Add a feature module
Feature modules are loaded one by one, and a failing module logs a warning but doesn't stop the game. To add one: create `js/yourmodule.js` exporting `init(G)` (and optionally `update(dt)`), then add its name to `MODULES` in [`js/main.js`](js/main.js). Modules find each other through `G.mods.<name>` (for example `G.mods.npcs.spawnAt(...)`, `G.mods.apps.setWaypoint(x, z, name)`, `G.mods.interiors.registerType(...)`). Shared helpers (`G`, `bus`, `el`, `rng`, …) are in [`js/core.js`](js/core.js); `bus.on/emit` carries events such as `newday`, `interior:enter`, `state:saving`.

## Settings and constants
Where the "knobs" are:

| Setting | Location |
|---|---|
| Starting money, name, clock, inventory, stats | `defaultState()` in `js/main.js` (money `250`, 9:30 AM, day 1) |
| Day length | `G.clock.secPerDay` in `js/main.js` (600 s per game day, so roughly 25 s per game hour) |
| Where the player starts | By the door of the building with `key: "player_apartment"` in `world.json` |
| Bag size | `items.json` → `bagCapacity` |
| Shop prices | `items.json` → `markup` and each item's `value` |
| Opening hours | `HOURS` in `js/interiors.js` |
| NPC population | `DENSITY`, `SPAWN_R`, `DESPAWN_R` in `js/npcs.js` |
| Traffic density, signals, streetcar route | `world.json` → `traffic`, `signals` |
| Random world | `world.json` → `seed` (changes the generated city) |
| Modules loaded at boot | `MODULES` in `js/main.js` |
| Headlight beam on the vehicle you drive | `js/headlights.js`: `spot.intensity = 420 * k * glow * dusk` (brightness), `beamMat.opacity = 0.16 * …` (how visible the cone is), `REACH` (cone length, m), `spot.angle`, `SMALL` (`bike: 0.35`, `scooter: 0.5`: the multiplier that makes two-wheelers fainter), `LIGHT_Y`/`DOWN` (lamp height and downward aim) |
| Game name/credit/watermark text | `js/core.js` (`GAME_NAME`, `CREDIT_NAME`, `WATERMARK`) |
| Phone tabs (Settings app) | `TABS` in `js/settings.js` |
| Server database (`sqlite`/`mysql`/`file`) | `config.php` → `db` (override in `config.local.php`) |
| AI engine | `config.php` → `ai.ollama` (local, `model`, `url`, `timeout`) and `ai.cloud` (OpenAI-compatible `url`, `key`, `model`); put secrets in the git-ignored `config.local.php` (example: `config.local.example.php`) |

Headlights: only the vehicle **you are driving** gets a real spotlight plus a soft additive beam cone ([`js/headlights.js`](js/headlights.js), a feature module). It fades in when the lamps should be on (daylight below 0.5, or rain above 0.5) and out in daylight, when you get out or go indoors. Traffic and parked vehicles keep only their glowing lamp meshes (set in `js/models/vehicles.js` and `js/traffic.js`), so they look as before. The two-wheelers use the `SMALL` multiplier and a narrower cone. The module keeps one permanent light at intensity 0 when unused so the scene's light count never changes. Vehicles opt in by exposing `userData.headlights` (every model in `models/vehicles.js` does). While driving a vehicle with lamps, the top (💬 Talk, `/`) button shows 💡 and always calls `toggle()` to override the automatic choice (talk-only targets move to the right button's prompt, which falls back to `talk`); the override resets to automatic every time you get into a vehicle. The right (👍) button still honks.

The AI client ([`js/ai.js`](js/ai.js)) tries the PHP proxy, then a local Ollama directly, then returns `null`, and callers use their written fallback. A new feature that uses AI should follow that pattern: `const r = await ai.chat({ system, messages, json, max_tokens })`, and when `r` is `null`, fall back to data you ship in `data/`. Every call site words its own tone rules; see [AI_CONTENT.md](AI_CONTENT.md) for the call-site inventory and how to loosen or tighten them.

## Saves and compatibility
- Server saves accept up to **8 MiB** of encoded state, including gallery art, photos and illustrated menus (`SAVE_MAX_BYTES` in `api/save.php`). Keep PHP `post_max_size` and any reverse proxy's request-body limit at least **10 MiB** to allow the JSON envelope. Server rejection is reported in-game; the browser copy is attempted first, and load selects the newer copy.
- Saves store the player's position, inventory, clock, stats and `flags` (plus the story and race progress). They store ids, not data, so:
  - **Don't rename or remove** item `id`s, race `id`s, NPC `id`s or story step `id`s that players may already have.
  - **Changing the map** (`seed`, streets, `bounds`, districts, `specials`) can move or remove buildings. A saved position may then be inside something; New Game is safest.
- Added content (new NPCs, items, races, comedians, news) is safe for existing saves.

## Checking your changes
1. **Valid JSON** (a typo makes the game load that file as empty):
   ```
   node -e "for (const f of require('fs').readdirSync('data')) if (f.endsWith('.json')) { JSON.parse(require('fs').readFileSync('data/'+f)); console.log('ok', f); }"
   ```
2. **Syntax of changed scripts**: `node --check js/yourfile.js` (copy to a `.mjs` file first if Node complains about `import`).
3. **Run it** and watch the console. For a new building, walk to it, open the Map app and search for its name. For a new NPC, find them, talk to them, and look them up in the Cracker app if you own it. For a race, accept it from the NPC and check the route flares.
4. In the Settings app, the **Debug** tab shows whether PHP is available, the storage driver and the AI tier.

If something looks wrong, a good rule is that world and NPC data is only read once at boot, so reload after every JSON change.
