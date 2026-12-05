# Cultural Sensitivity and Tone Audit

**Audit date:** December 5, 2026

**Most recent commit at audit:** `3f3fd34a5a4520b4d891527e39704b368425e5d4` (`3f3fd34`, `add table of contents and Ollama setup info to README`)

## Bottom line
No finding rises to "actually offensive." The game's satire mostly **punches up**: at startups and tech bros, the HOA busybody, data brokers and app-store hype. Cops come across as tired and lenient, not as villains. Homelessness and poverty are never the joke. The player's tent is "urban camping," and the punchline is the neighbor who complains. The cast is broad in ethnicity, age and job, with many non-white professionals and experts, such as Dr. Alvin Okafor, Dr. Imani Brooks, Tess Okonjo, Kofi Mensah, Delphine Oduya and Dwight Pruitt.

The findings below are small judgment calls and consistency fixes. None of them warrants an urgent change.

## Scope and method
- **Read in full:** `data/dialogue.json`, `comedy.json`, `npcs.json`, `startup.json`, `news.json`, `comedy_channels.json`, `appstore.json` and `items.json`.
- **Read in part:** the persona and line text in `js/apps/gossipdata.js`, `js/herb.js`, `js/story.js`, `js/interiors/campus.js`, `js/interiors/bars.js`, `js/apps/ar.js` and `js/apps/databroker.js`, plus the station blurbs in `js/music/scaffold.js` and the AI system prompts across `js/`.
- **Searched** `js/`, `api/` and `data/` for slurs, ethnic and religious terms, and common stereotype phrasings. Nothing alarming turned up.
- **Not done:** a live playthrough, and exhaustive sampling of AI output. Model output varies at runtime and depends on the configured model (see [AI_CONTENT.md](../AI_CONTENT.md)).

## What works well
- **Guardrails exist.** The shared tone clause (`TONES` / `ai.tone` in `js/ai.js`) says to "poke fun at San Francisco and tech culture with a wink, never at people." It forbids slurs, hateful content, sexual content and real named people. Comedy prompts add their own PG-13, no-slurs, nothing-hateful limits, and the NPC text-thread prompt says "No slurs."
- **Varied, specific people.** Characters are defined by their jobs, hobbies and odd secrets rather than by their ethnicity. Accents and other languages show up as warmth ("Buenos días, mija!", "Konbanwa", French from the Pacific Heights poodle owner) rather than as the joke.
- **Respectful cultural items.** The Japantown goods (maneki-neko, iron teapot, origami crane, koi windsock) are described plainly and affectionately.
- **The satire picks the right targets.** Examples include the startup fridge note ("WE ARE A SERIES-A COMPANY, NOT A SOUP KITCHEN"), the AR passer-by's "whatever, tech bro," Bloopy and Glimmr, and the Data Broker's "Data shared with: no one (yet)."

## Findings
| # | Area | Severity | Notes | Suggestion / status |
|---|------|----------|-------|---------------------|
| 1 | "Karen" busybody role (`role: "karen"`, tent encounter, tent item text) | Low | The joke targets entitled, fun-spoiling behavior, which is punching up. The name is a gendered meme, though, and before this audit every busybody was a woman. Karen Applewhite herself is drawn with sympathy (she secretly loves the streetcar bell). | **Addressed:** the owner judged the role mild, so it stays. A male counterpart now does the same job: **Gary Brisco**, a self-appointed Marina block captain (`data/npcs.json`). The tent encounter now picks either "Neighbor (Karen)" or "Neighbor (Gary)." Generated `karen`-role NPCs are no longer forced to be female; only the women get the first name Karen. The internal role id is unchanged so saves and dialogue stay compatible. |
| 2 | AI prompts that do not use `ai.tone` | Low–moderate | Free street chat (`persona()` / `smsPersona()` in `js/npcs.js`), interior people, club, dogs, startup NPCs, LENNY, items, the scaffold and AR reactions word their own rules or have none. Free chat is where the player can steer the model, so it carries the most risk. This gap is already listed as a deliberate deferred step in [AI_CONTENT.md](../AI_CONTENT.md#known-gaps-and-ideas-not-built). | Append `${ai.tone}` (or at least its hard limits) to these prompts, starting with street chat and SMS, then sample output on the configured model. |
| 3 | Herb sellers at Sharon Meadow | Very low | The sellers are mixed: Dusty Ortega (Latino-coded), Goldie Fitch (white grandmother, with a medical card) and Moss, who does not sell. Cannabis is treated as ordinary SF culture. | No change. When adding sellers, avoid skewing illicit or gray-market roles toward one ethnicity. |
| 4 | Vinh and Vic Tran (Fillmore Circuits, the semi-legal Cracker app) | Very low | The brothers are likable and competent, but Vietnamese-American brothers as the electronics and hacking guys brushes against a familiar trope. | Optional: give them interests or secrets that go beyond the shop. |
| 5 | Accent and nationality humor | Very low | Gunther Albrecht, the German tourist ("Where is bridge?", "wunderbar"), is gently mocked as a lost tourist rather than for being German. On the comedy channels (Wellington, Berlin, Helsinki), each performer jokes about their own home, which is self-deprecating rather than mocking. | No change. One nit: Rosa's "Buenos dias" is missing the accent on "días." |
| 6 | Mild stock types | Very low | Officer Whitcombe likes donuts. Jill is "Minnesota nice." Jungle Juice Smoothies borrows party slang. "Padre Whidbey" is explained in-game as a nickname. | No change. |

## Checked and fine
- The player is a fixed she/her protagonist, so comedians' "ma'am" and "her" lines are consistent.
- Pit bulls and other dog breeds are described positively.
- Dialogue about drum circles, buskers and tent reactions is affectionate, not contemptuous.
- The radio station blurbs (`js/music/scaffold.js`), including LA Pride, New Orleans Depot and Detroit Fire, celebrate rather than caricature.
- The museum and gallery notes (for example, El Greco's *Saint Martin and the Beggar*) are descriptive.

## Suggested follow-ups
1. Adopt `ai.tone` in the street-chat and SMS persona prompts (finding 2). This is the most useful remaining guardrail.
2. Re-run this review after large batches of new NPCs, comedy sets or news. Spot-check AI output on whichever local model is configured.
3. Optional character depth for the Tran brothers (finding 4).
