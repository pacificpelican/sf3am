*SF3AM* an open-world game
-modern casual 3D game with immersive world and movable camera; open world game with interactions with NPCs and animals; set of races available when talking to the right NPC; many vehicles and NPCs and animals in game including named individuals
- please consult the file(s) in "./spec" in the current working directory for the expected conventions and patterns to be used in this game--it is not an absolute rule but stay as close to the guidelines while still maintaining some technical flexibility and sophistication
- the "./art" folder in the current working directory may have some artworks, if it does please consult those when designing the game
---
# **SF3am** the game
*as referenced in the Coffee Craft game*
- a very large map - open map, simplified San Francisco, maybe from Van Ness to Park Presidio Boulevard, from about Haight Street north: so the city that includes Pacific Heights, the Inner Richmond, Fisherman's Wharf, Hayes Valley, Fillmore, Alamo Square, Western Addition, The Presidio out to the Golden Gate Bridge; the "western" (upper middle) part of San Francisco (touches from other areas of the city here and there are still welcome)
- the game has cars that are drivable and also Robo Taxis are available; the cars can be requested on the Car Rental app (in-game phone); NPCs also ride robo taxis and drive cars; also there is a rideable old fashioned street car line that runs along the southern part of the map ('Market Street').
- the game also has special 'levels' where when a user talks to a certain NPC and is tipped off to or challenged to a race: these races will involve special or specially modified vehicles provided for the level, connected to the NPC character or the area; the levels use the same normal map except the path of the race is clearly lit up with light blue flares on each side of the route temporarily while the race happens, but the game and the clock and NPCs keep going during the race and they may even react to the player or the NPC they are racing
- NPC dialogue should be enhanced with AI when possible
- the game should have a modern, smooth, moody design where possible; the player should be able to wander the map and every block or so should have a building that can be entered--so the screen should change to an 'interior' when the player enters but the controls and UI should stay as much the same as outside as possible
- there should be a system to items--the player can possess a dozen or so; they can call up their bag with the (') button and then select an item; when possessing the item they can use it for what it is worth--most items are just collector's items and are only for the novelty but one item that can be held and used is a bubble cannon for example; items can be sold at pawn shops or sometimes to random NPCs, and they can be bought at stores, which make up many or the buildings that can be entered.
- The AI api when available should assist in crafting new products for the stores as the game goes on--each item should have a little image (SVG or something) and a name (and optionally a function) and the game should make new images and names up and the AI should assist where possible
- I want the credits for this game adjusted just a little bit please from the defaults that may be listed in [./spec](./spec)--I would like it to be in general [Daniel McKeown](https://danmckeown.info) (we are just swapping in a different URL for this project)
- there should be ridable horses which are rare but one or two levels are horse racing levels and you can rent a horse on the car rental app after the first horse race
- there should be a skill that you can acquire after encountering a specific NPC at an electronics shop in the Western Addition or somewhere who sells you a 'Cracker app' that then appears on your phone--when you go to the app and switch it to 'on' then you will see short hex-style codes floating above people; clicking on the code (or manually entering the code in on a field in the app) looks up a bunch of data on the NPC and displays it in the app; this also enables the ability to listen in on their text conversations--click a phone link in their profile in the app and it opens up a text conversation where the NPC texts back and forth with another NPC in the game about what they are doing or stuff in the game or whatever really (this feature should have fallback like all of them but will inevitably be made more unpredictable if the app has an AI api hooked up)
- many of the houses in the game should be 'old Victorians' and they should be more common in the 'west' part of the map, which will be a little less dense and have more houses; the eastern and southern parts of the map should have larger apartment and industrial buildings; a few landmarks to include could be a tower like the one on Twin Peaks in San Francisco; a suspension bridge (possibly just out of reach), a couple large parks in the western part of the map, with one including a few windmills, an old polo grounds with a grandstand (a site for a horse race), and a buffalo paddock; the other big park is a former WWII and before fort, with some of the old admin buildings and officer houses (the suspension bridge could be at the edge of this); a marina on the water at the northern edge of the map; plenty of up and down elevation variation
- Map design should be a bit varied, with some buildings having alleys, some streets having bike lanes; if there were some stoplights and NPCs mostly obeyed them, that would be cool 
- I would like the map to be pretty good sized--for a small independent game of course, not looking for platform game scale; but I would like to see a map with sophisticated variation and a set of pre-built and in-game-generated NPCs (with AI input when available); the playable character should be a woman, professionally dressed, and the NPCs and animals should be 3d and realistic-for-the-platform, with features more curvy than blocky; I would like for the game to have a camera that can be moved around and zoomed by the player with out the UI elements (on-screen controller etc.) changing in size
- day and night cycles, the game allows user to sleep nights off or drink at a couple walk-in bars, clubs, card game rooms; the user has an apartment they can go to, or there is the Redwood Hotel they can pay to stay at, or if the buy a tent from a store they can pitch a tent and urban camp, risking being annoyed by NPC Karens or cops if they pitch it in an inconspicuous place (but they probably don't bother you, it's SF after all)
- There should be a club called Foundation Nightclub where you are friendly with the DJs and can take a turn at the controls--it should be a very simple UI to tweak the key/tempo/timbre of the generated house or trance music, with an emphasis on the reactions of the NPCs in the club 
- A few other nice touches would be a few 'painted lady' type houses in the southeast of the map that have the intricate exteriors and rounded windows
- There should be a Japan Town in the middle of the map, a few nice buildings and a traditional Japanese style tower like the one in SF
- the game should have animals, including pigeons, seagulls, raccoons, pelicans, and sea lions up north by the marina/wharf, and a few coyotes roaming the parks
- the Golden Sun Public Library has "White Fang" by Jack London 
- News app on phone offers a record of notifications and announcements
- there should be plenty of parks mixed into the city along with the two big ones; one of them should have a dog shelter in it where you can visit inside with a bunch of dogs running around: also you can volunteer to walk one and then you take the dog around the neighborhood before returning it (there should be golden, retrievers, standard poodles, dalmatians, and staffordshire pit bull terriers and the dog you get is random each time 
- You have a pet green cheek conure at your place and you can watch it on its perch when you are at home and can walk it like you can walk the shelter dogs 

---

# phone games for Sf3am
- coder's challenge: you complete a character or two in a simple HTML element and when that happens the element does a cool melting graphic and you get points and when you are wrong it goes on fire (can recycle front end code from the game or wherever; please no "foo bar")*
- Tokyo Harbor game (as described in another draft)
- AR headset game where you see dinosaurs and colors turn light and tropical
- Prediction markets app where you bet on horse races and over/under on the BPM at Foundation Nightclub and how many times the streetcar will be late that day and whether it will rain in a given day*
- Sendro app where you can request money from people you know or pay them
- an app version of the game's current poker mini-game 
- Gossip Boss app where NPCs post stuff they saw and heard* (neighbor app)
- Scaffold - the music streaming app from the Foundation nightclub--choose between the default current game music, or a couple other channels: House Pride and Trance Station: there would be AI powered automated generative music*
- Comedy Decentralized app which has a live stream of comedy clubs, including the still-to-be-created Giggles Comedy Club in the city ☑️
- blackjack - an app version of the blackjack game that is already available at a card room* 

* AI assisted where possible (other apps may also use AI)

# Tokyo harbor game
- evade all the other boats and ships in your vessel
- the player is in a small ship that is larger than most boats but much smaller than large container ships
- The player sees a third person view of the ship from above
- The missions start as they approach the mouth of the harbor and soon many NPC ships and boats are coming and going--not in some absurd buildup, but numerous enough that the player needs to move around a good number on their journey to the port
- there is a radio app that allows the user to open up text chats with nearby and passing boats, the conversations should be written by AI when the AI api is available
