// NextGossip content. Slots: {who} (how neighbors describe the player), {place}, {place2}, {street}, {n2} (another local), {animal}, {food}, {dog}, {breed}, {venue}, {kind}, {hours}.
export const PLAYER_DESC = [
  'a woman in a purple blazer', 'the woman with the orange scarf', 'a very put-together woman with an orange crossbody bag',
  'someone in a sharp purple jacket', 'that professional-looking woman with the orange scarf',
];

/** Real events (verified). `proof` is what Fact-check shows. */
export const SEEN = {
  crash: [
    'Heard a bang near {place} just now. Something met a lamppost. Everyone seems fine, the lamppost is questionable.',
    'Fender bender by {place}. Nobody hurt, lots of staring, one very polite honk.',
    'Okay who just hit something on {street}? I felt that in my coffee.',
  ],
  race: [
    '{who} is racing near {place}. Light-blue flares all down the street. SF at its best.',
    'Race night! Light-blue flares lit up {place} and somebody is going way too fast. Love it.',
  ],
  racewin: [
    'Race at {place} is over and {who} won it. I had money on someone else. Not mad. A little mad.',
    'Pretty sure {who} just won the race by {place}. Congrats, I guess. Where are my snacks?',
  ],
  racelose: [
    'The race near {place} just ended and {who} did not win. Brave effort, though. Truly.',
    'Saw {who} come in behind the pack at the {place} race. Style points, at least.',
  ],
  dogwalk: [
    'Saw {who} walking {dog} the {breed} near {place}. The dog is clearly in charge.',
    '{dog} the {breed} is out for a stroll with {who}, and the whole block just got happier.',
  ],
  dj: [
    '{who} just took over the booth at Foundation. The floor is already shaking.',
    'Is that {who} behind the decks at Foundation?! Somebody film this.',
  ],
  tent: [
    'Somebody pitched a tent near {place}. It is SF, nobody blinked. Mostly.',
    'There is a tent up by {place} now. Cozy, honestly. Hope the fog is kind.',
  ],
  sleepHotel: ['Saw {who} head up to a room at the Redwood Hotel looking very ready for sleep.'],
  sleepHome: ['Lights just went out up at {place}. Somebody is calling it an early night.'],
  sleepTent: ['{who} is sleeping in that tent by {place}. Respect. The wind is not.'],
  enter: [
    'Just saw {who} slip into {venue}. Fancy.',
    '{who} just walked into {venue}. I hope the line was short.',
    'Spotted {who} heading into {venue} at {time}. No further comment.',
  ],
  rental: [
    'Someone just picked up a {kind} rental by {place}. Vroom.',
    '{who} is driving off in a rental near {place}. Hope she parks better than the last guy.',
  ],
  robotaxi: [
    'A robotaxi is gliding up to pick up {who} near {place}. No driver, no small talk, perfect.',
  ],
  honk: [
    'Who keeps honking on {street}? (It was {who}, I saw the whole thing.)',
    'Honk honk on {street}. {who} has opinions about traffic.',
  ],
  ar: [
    '{who} is wandering {place} in a giant headset, waving at things that are not there.',
    'Saw {who} near {place} with a headset on, talking to what I can only assume is a dinosaur.',
    'There is a person in an AR headset at {place}. Tech bro? Tourist? Both?',
  ],
  talk: [
    '{who} just stopped me near {place} to chat. Nice person, honestly.',
    'Had a nice little chat with {who} by {place}. She asked good questions.',
    'Talked to {who} for a minute. Tourists are one thing, but she seems like she actually lives here.',
  ],
};

export const RUMORS = [
  'Word is the sea lions at Pier 39 have unionized. They want more herring and fewer selfies.',
  'Heard from a guy who heard from a guy: Sutro Tower is really just a giant antenna for the fog.',
  'Pretty sure {n2} is writing a novel set around {place}. Will not say what happens to the barista.',
  'The F line will definitely not be late today. (It is already late.)',
  'Saw {n2} buying nine bags of {food} at 3 AM. Not judging. Judging a little.',
  'A coyote was spotted near {place} wearing what looked like a tiny scarf. Tourist?',
  'Rumor: a famous DJ is flying in to play Foundation this weekend. Source: my cousin\u2019s friend\u2019s roommate.',
  'Anyone else hear the foghorn in a minor key lately? Just me?',
  '{n2} swears there is a hidden speakeasy behind the dry cleaner on {street}. I checked. It is a dry cleaner.',
  'My neighbor insists the robotaxis hold meetings at night. Parked in a circle. Facing inward.',
  'They are saying {place} is getting a new {food} cart. They have been saying that since spring.',
  'A pelican apparently took a whole sandwich off a bench near {place}. Witnesses are shaken.',
  'Somebody claims they saw a parrot ride the streetcar on {street}. Standing. Holding the pole.',
  'I heard the fog rolls in on purpose when {n2} leaves the house. Can\u2019t prove it.',
  'Is it true {place} closes early on Tuesdays now? Asking for a hungry friend.',
  'Apparently a raccoon at {place} learned to open the good trash cans. We are all in danger.',
  'Heard there is a secret race route nobody has ever finished. Probably a story. Probably.',
  'The seagulls near {place} have a leader now. Pretty sure it is the one with the limp.',
  'My barista says the foam art on {street} is getting competitive. Names are being named.',
  '{n2} told me the library has a book that is always checked out. By the same ghost.',
  'Rumor has it the next robotaxi update lets them honk back. This city is not ready.',
  'Heard {place} has the best view of the bridge when the fog lifts. Someone should check. Someone else.',
  'A guy on {street} says he can predict the weather by how annoyed the pigeons are. Today: very.',
  'They say you can hear the Foundation bass from {place} on a clear night. I say it\u2019s the fog.',
  'Is anyone else convinced the hills are getting steeper? Asking for my knees.',
];

/** Job flavored chatter (made up). First regex that matches the author's title is used. */
export const JOB = [
  { re: /barista|cafe|coffee/i, lines: ['Three people ordered \u201cjust a regular coffee\u201d today. Regular WHAT, friends.', 'Slow morning at the counter. Even the fog is waiting for its latte.'] },
  { re: /bartender|bar\b/i, lines: ['Someone tried to pay for a Fog Cutter with a very sincere compliment. Almost worked.', 'Quiet night so far. Suspiciously quiet.'] },
  { re: /librarian|library/i, lines: ['Shhh. Somebody returned a book with a pressed flower in it and now I am emotional.', 'The quiet reading room has gotten louder lately. I blame the heater.'] },
  { re: /dealer|card/i, lines: ['A man at my table swore he never bluffs. He then bluffed. Beautiful.', 'Lucky Seven is lively tonight. Hold your cards like you mean it.'] },
  { re: /racer|rider|jockey|runner|driver|champion|challenger/i, lines: ['Practice laps done. The fog is my pace car.', 'Anyone feel like racing? Asking for no reason. Definitely not me.'] },
  { re: /ranger|park/i, lines: ['Reminder: the buffalo do not care about your selfie.', 'The park was gorgeous at dawn. Also, someone fed the ducks pizza again.'] },
  { re: /streetcar|conductor/i, lines: ['Ding ding. The line is running on time and I will not be taking questions.', 'To the person who waved at the streetcar from a moving robotaxi: I saw you.'] },
  { re: /dj/i, lines: ['Set list is in my head and my head is loud.', 'The best crowd is a crowd that closes its eyes on the drop.'] },
  { re: /officer|patrol|cop/i, lines: ['Quiet shift. If you are reading this, please enjoy the speed limit.', 'Reminder to everyone: the cable car has the right of way. So does the cable car\u2019s mood.'] },
  { re: /fisher|shipwright|captain|cap\b/i, lines: ['Tide was strange this morning. The gulls knew first.', 'Back in my day the fog had manners.'] },
  { re: /musician|accordion|street/i, lines: ['Played for forty minutes and a pigeon was the biggest tipper. I accept.', 'Somebody requested \u201csomething sad but upbeat.\u201d I know exactly the song.'] },
  { re: /pawn|broker/i, lines: ['Today someone brought in a very serious-looking spoon. We talked for an hour.', 'Everything has a story. Some stories have a price tag.'] },
  { re: /tourist/i, lines: ['Is it normal for the hills to look this steep, or is the map lying?', 'Found a sourdough bowl bigger than my head. Zero regrets.'] },
  { re: /photograph|painter|artist/i, lines: ['The light at {place} just did something unreasonable. Worth the climb.', 'Golden hour lasted four minutes today. I used every one.'] },
  { re: /dog|poodle|dalmatian|staffy|shelter/i, lines: ['If your dog stares at you like you owe it money, you probably do.', 'Another day, another very good boy who is not mine. Yet.'] },
  { re: /jogger|messenger|bike/i, lines: ['Hill number six. My legs have filed a formal complaint.', 'To the person in the robotaxi who waved at me: thank you. I needed that.'] },
];

export const STYLE = {
  'bouncy with lots of exclamations': t => t.replace(/\.(\s|$)/g, '!$1'),
  'hushed and conspiratorial': t => `psst: ${t.charAt(0).toLowerCase()}${t.slice(1)}`,
  'surfer-chill': t => `dude, ${t.charAt(0).toLowerCase()}${t.slice(1)}`,
  'tired and coffee-driven': t => `${t} (need coffee)`,
  'warm and rambling': t => `${t} Anyway, take care, neighbors.`,
};
