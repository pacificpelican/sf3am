# AI Token Usage Audit and Throttling Plan

**Original review:** December 15, 2026
**Call-volume update:** December 28, 2026
**Game baseline:** originally `1f2c697`; rate-limit and call-volume refresh at `f29eb51`

Scope: every `ai.chat()` call in `js/`, the proxy in [`api/ai.php`](../api/ai.php) and the cloud request builder in [`api/bootstrap.php`](../api/bootstrap.php). It focuses on **cloud spend on the native Gemini path** (`provider: 'gemini'`, `:generateContent`), which the current deployment uses: primary `gemini-3.5-flash-lite`, fallbacks `gemini-3.1-flash-lite` → `gemini-3.6-flash` → `gemini-4-hydrogen`, with two API keys.

Nothing here has been measured against live billing. The proxy does not record token usage yet (see Q4), so the volumes below are estimates from code: timers, `max_tokens` and prompt sizes. A game day is 10 real minutes (`secPerDay: 600` in `js/main.js`), so "daily" systems run about **6 times per real hour**.

## 1. Summary

1. **Thinking tokens are the biggest unseen cost.** For any `gemini-3+` model, `cloud_build_request` sends `thinkingLevel: LOW` (no `reasoning_effort` is configured) and raises `maxOutputTokens` to `max_tokens + 1024`. Gemini bills thought tokens as output. A 24-token AR quip may therefore bill up to ~1,050 output tokens, so the game's small `max_tokens` values are not a real cap.
2. **Failover multiplies spend and quota use when the budget is tight.** Two keys × four models gives **8 targets**. A 429 (quota) is not remembered: every later request walks the whole chain again, and the 20-request/day `gemini-4-hydrogen` fallback gets used up by flavour text.
3. **Abandoned requests can still be billed.** `js/ai.js` aborts after 7 s by default, but PHP keeps waiting `max(configured 15 s, requested)` *per target*. A slow reply can be paid for after the browser has dropped it.
4. **Most call volume is ambient, not player-initiated.** NextGossip ambient posts, unprompted SMS openers, AR street reactions, Harbor auto-hails and daily shop products all fire whether or not the player looks. These are the safest to throttle.
5. **The heaviest single calls are SVG illustrations and radio scripts** (900–1,024 `max_tokens` before thinking headroom): the noodle and ice-cream dish art, the gallery art, Division Street songs, The Pipeline and Classic Literature.
6. **All callers already degrade gracefully.** Every call site has a deterministic fallback, so throttling can be invisible as long as we pick *which* calls to drop.

## 2. What the proxy actually sends (Gemini path)

| Setting | Current behaviour | Cost effect |
|---|---|---|
| Thinking on `gemini-3.x` | `thinkingLevel` = configured `reasoning_effort` or **LOW** | Thought tokens billed as output on every call |
| Output cap on `gemini-3+` | `max_tokens + 1024` | Ceiling per call is ~1,000 tokens above what the game asked for |
| `gemini-4-*` with `minimal` | Mapped up to **LOW** | Hydrogen cannot be made cheaper through config |
| `max_tokens` clamp | 16–1024 | — |
| Prompt clamp | system and each message ≤ 4,000 bytes, ≤ 20 messages | An agent loop can still send ~8–15k input tokens |
| Rate limit | 120 accepted requests/min per IP, 400/day per guest session, 1,000/day per account | Requests fail closed when counters cannot be persisted; these are request caps, not token budgets |
| Failover | all keys × all models in order; only 404 and non-key 400 mark a model dead for **this request** | A 429 retries all 8 targets on every request |
| Server wait | `max(target timeout 15 s, client timeout)` **per target** | Up to 8 × 15 s of server work for a request the client dropped after 7 s |
| Cache | only `news-day-N` uses `cacheKey` (in memory, per tab) | Little reuse |
| Usage telemetry | `usageMetadata` ignored by `cloud_parse_response` | We cannot see real spend |

## 3. Call-site inventory

Per-call cost = `max_tokens` (+1024 thinking headroom on Gemini 3+) plus prompt. "Rate" is the estimated real-time frequency during active play.

### A. Ambient and background (runs without the player asking)

| System | File | `max_tokens` | Trigger | Est. rate |
|---|---|---|---|---|
| NextGossip ambient posts | `js/apps/gossip.js` (`ambient`, `aiText`) | 70 | every 55–125 s, plus up to ~12 event hooks (crash, race, enter, honk…) | **~30–50 / hr** |
| SMS openers | `js/apps/messages.js` → `npcs.textOpener` | 50 | every 75–185 s, 60% AI | **~15–20 / hr** |
| AR street reactions | `js/apps/ar.js` (`comment`, `aiReaction`) | 24 | every 8–15 s while AR is on and an NPC is within 15 m, 50% AI | **up to ~150 / hr** of AR use |
| Harbor auto-hails | `js/apps/harbor.js` (`autoHail`) | 60 | every 22–38 s while the minigame runs | ~100 / hr of play |
| Daily shop products | `js/items.js` (`dailyProducts`) | 140 | every `newday`, 1–2 items | ~9 / hr |
| Party themes | `js/parties.js` (`inventTheme`) | 380 | once per game day (12:00–18:00) until 12 themes exist | ~6 / hr, then stops |
| App Store apps | `js/apps/appstore.js` (`develop`) | 320 | `newday`: every 3 days up to 9, then weekly | ~2 / hr |
| Adverse market wrap | `js/apps/adverse.js` (`makeWrap`) | 70 | once per game day when there are settled markets | ≤ 6 / hr |
| News headline rewrite | `js/apps/news.js` (`enhance`) | 260 | first `ensureDaily()` of each day (cached) | ≤ 6 / hr |
| King of Snake dish + SVG | `js/noodle.js` | 180 + **900** | weekly rotation (70 real min); retries every `newday`/load until the text call succeeds | ~2 calls / 70 min |
| Psychedelic Ice Cream treat + SVG | `js/icecream.js` | 200 + **1000** | same as noodle | ~2 calls / 70 min |
| Seattle Gallery SVG art | `js/gallery.js` (`prepareArt`) | **1024**, 90 s timeout | pre-generated ahead of each generative hanging; on failure retries every 12 game hours (**5 real min**) | 1 per ~35 min, more on failure |
| Circus boutique edition | `js/dogs/circus-shop.js` | 90 | when the shop is opened (already lazy) | low |
| Cop line at comedy club | `js/comedy.js` (`callCops`) | 80 | only when heckling escalates | low |

### B. Listened or watched (only while the player is consuming it)

| System | File | `max_tokens` | Trigger | Notes |
|---|---|---|---|---|
| Scaffold music stations | `js/music/scaffold.js` (`fetchAITracks`) | 260 / 460 / 680 | when the queue drops below 2 tracks; 20 s cooldown | 3 tracks per call |
| Division Street songs | `js/music/division.js` (`composeSongs`) | **900** | queue < 2, 30 s cooldown | 3 songs per call |
| Division Street DJ breaks | `js/music/division.js` (`makeBreak`) | 700 | every 1–2 songs | — |
| The Pipeline talk radio | `js/music/pipeline.js` (`makeBulletin`) | **1000** | one per bulletin, continuously while it plays | paused when muted or tab hidden |
| Classic Literature | `js/music/literature.js` | **900**, 60 s timeout | one per ~5-minute episode, up to 4 retries | long prompt (~3.8 KB) |
| Comedy sets | `js/comedy.js` (`fetchAiSet`) | 420 | once per act, **only when `watched()`** | already lazy |

### C. Player-initiated (the player is waiting for the reply)

| System | File | `max_tokens` | Notes |
|---|---|---|---|
| Phone agent (Karl & co.) | `js/agent/brain.js` | 500, 40 s | **up to 6 steps × 2 attempts**; each step re-sends the whole history plus game state; the most expensive single request |
| NPC street chat | `js/npcs.js` | 90 | per player message |
| SMS replies | `js/npcs.js` (`textReply`) | 60 | per player message |
| NPC text threads (Cracker) | `js/npcs.js` (`aiThread`) | 280 | when a thread is opened or extended |
| Interior people / club / shelter / startup chats | `interiors/people.js`, `club.js`, `dogs.js`, `interiors/startup.js` | 70 | per player message; last 6 turns |
| Comedy heckles | `js/comedy.js` (`aiReact`) | 160 | per heckle |
| Sales desk, Lenny, Sendro, Data broker, Coder, Four-chess, GenApps (chat/game/oracle), Harbor radio replies | `js/apps/*.js` | 60–420 | per action inside the app |

### Rough hourly picture during active play (estimate)

- **Ambient (A)**: about 70–100 requests/hr with AR and Harbor off, and 200+/hr with them on. Most ask for < 150 tokens, but with LOW thinking each may bill several hundred output tokens.
- **Radio (B)**: about 10–30 requests/hr while a talk or Division station plays, each 700–1,000 output tokens plus thinking.
- **Interactive (C)**: depends on the player. One agent request can cost as much as an hour of gossip.

### December 28 call-volume update

The December 15 audit inventoried the call sites but did not translate the result into a practical playing-time budget. This update reviewed the current timers in `gossip.js`, `messages.js`, `ar.js`, `harbor.js`, `items.js`, and the Scaffold stations.

The most useful planning figure is **about 80–100 accepted `ai.chat` requests per hour during typical active play**. That reaches 300 requests in roughly **3–3¾ hours**. The guest allowance was raised from 300 to **400 requests per day** on December 28 to give an ordinary long play session more room; at the typical rate, 400 requests lasts about **4–5 hours**.

#### Bottom line

**Typical active gameplay reaches 300 game AI requests in about 3 hours 20 minutes**—roughly **180–260 minutes**, depending on play style.

Using about **90 calls/hour**:

- 300 ÷ 90 = **3.33 hours**
- Or roughly **200 gameplay minutes**

#### Typical ambient load

| Source | Approx. calls/hour |
|---|---:|
| NextGossip | ~40 |
| Unprompted SMS replies | ~15–20 |
| Daily/world generation | ~20–30 |
| Event-driven chatter and venue generation | ~5–10 |
| **Typical total** | **~80–100** |

The biggest timers are visible in `js/apps/gossip.js` and `js/apps/messages.js`. A game day lasts ten real minutes, so daily systems fire six times per hour (`js/main.js`).

#### By play style

| Play style | Estimated server AI requests/hour | Time to 300 | Time to 400 |
|---|---:|---:|---:|
| Quiet/open-world play, no AR or Harbor | 65–80 | 3¾–4⅝ hr | 5–6⅛ hr |
| **Typical active play** | **80–100** | **3–3¾ hr** | **4–5 hr** |
| Typical play plus regular AI radio | 90–130 | 2⅓–3⅓ hr | 3⅛–4½ hr |
| Continuous AR use near NPCs | 200–250 | 1⅕–1½ hr | 1⅗–2 hr |
| Harbor plus frequent player-triggered AI chats | 200–300+ | 1–1½ hr | 1⅓–2 hr |

One Helper-agent task can consume multiple calls—potentially several steps plus malformed-JSON retries—so heavy agent use materially shortens this (`js/agent/brain.js`).

#### Important counting distinction

These are estimates, not live telemetry. They also measure different things at different layers:

- The browser's `ai.chat` call may be skipped by the availability check, request-slot limit, or an in-memory cache.
- One accepted request is recorded by the PHP rate limiter before local Ollama or cloud routing.
- A successful Ollama reply can make **zero cloud-provider requests**.
- A cloud request can make multiple provider attempts when failover is required, although the daily guest/account cap still counts it as one proxy request.
- Cached browser responses do not consume another server request.

The 300-row answer is the original question; the 400-row answer is the resulting impact of the new default guest cap. The authenticated account cap remains 1,000 requests/day. Deterministic fallbacks keep the game playable after a cap is reached.

The December 28 review's recommended planning answer is therefore **about 3⅓ hours per 300 guest AI requests during ordinary play**, with substantially less time available when AR, talk radio, Harbor, or the Helper agent is used heavily.

## 4. The "lazy generation" proposal for King of Snake and Psychedelic Ice Cream

**Current behaviour.** `checkWeekly()` runs on `newday`, `state:loaded` and `game:start`, and whenever the menu opens. When the newest special is still the fallback, `maybeUpgradeWithAi()` asks for the dish JSON and then a 900–1,000-token SVG, **whether or not the player ever goes to Chinatown or Haight Street**. If the text call fails, it retries every game day (every 10 real minutes) for that week. Only the newest special is upgraded; skipped weeks are backfilled with fallbacks.

**Verdict: adopt it, in a "prepare on leave, reveal at rotation" form.** The idea is sound, but two details need handling.

1. *Savings.* In call count the savings are small: about 4 calls per 70 real minutes for both shops. In tokens they are meaningful, because 2 of those 4 calls are the largest output requests in the game, and the retry-every-day-on-failure loop runs exactly when quota is scarce. For a player who never visits, the cost drops to zero.
2. *Disruption risks with a naive "generate when visited".*
   - The menu modal is built once (`openMenuModal`) and does not re-render on `noodle:updated` / `icecream:updated`. If generation starts when the menu opens, the player sees the fallback dish and the AI dish appears only next time.
   - The rotation toast and Life Log entry ("King of Snake weekly special: *X*!") name the dish. If the name is generated later, the toast names the fallback, which is then replaced, so the toast and menu disagree.
   - The SVG call takes up to 45 s, which is too slow to start at the counter.

**Recommended design**

- Add a `next` slot to `kingOfSnake` / `psychedelicIceCream` state: a pre-made special for the upcoming week.
- **On leaving the shop** (`interior:exit` for that special, or the existing visit-end hook), if `next` is empty, generate the next week's dish and illustration in the background and store them in `next`. The player has just left, so latency doesn't matter.
- **At rotation**, use `next` when present (AI dish, art already done); otherwise use the deterministic fallback, as today.
- **On entering the shop** (`interior:enter`), if the current special is still a fallback and no request is in flight, start *one* upgrade. The player needs several seconds to reach the counter. If it finishes first, the menu shows it; if not, the fallback stays for this visit and nothing visibly changes.
- **Remove** the `newday` / `state:loaded` upgrade trigger, so failures retry at most once per visit instead of once per game day.
- **Toasts**: when the dish is a fallback, use name-free copy ("Chef Wen has a new weekly special. Come taste it."), or keep the name only when the dish came from `next`.
- Result: at most one generation per visit, zero for players who never visit, and a dish that is ready on the next visit.

**Apply the same pattern to other venue content**

| System | Lazy trigger |
|---|---|
| Seattle Gallery | Pre-generate the next generative piece when the player *leaves* the gallery, not 35 min ahead regardless. Replace the 5-minute failure retry with "retry on next visit". |
| Daily shop products (`items.js`) | Hang the deterministic product on `newday`; refine with AI only when a shop of that kind first renders its stock that day. The `news` toast uses the deterministic name, or wait for the refine. |
| App Store | Develop the new app when the Store app is opened, not on `newday`. |
| Party themes | Invent a theme only when a party is about to be announced *and* the player has attended or known about a party recently. |
| News headlines / Adverse wrap | Already roughly lazy (built on first view each day); keep them and add a persistent cache (Q6). |

## 5. Throttling proposals

### Quick wins (small code or config changes, no gameplay change)

- **Q1. Cut thinking for flavour text.** Set `'reasoning_effort' => 'minimal'` on the Gemini 3.x targets in `config.local.php`. The builder already supports it, and `gemini-4-*` silently stays LOW. A better version lets the client send a `think: 'off' | 'low'` hint per call (agent = low, everything else = minimal), and lowers the `+1024` headroom to about `+256` when thinking is minimal. *Expected effect: the largest per-call saving available; reply quality for one-line NPC banter should be unaffected (verify on a few prompts).*
- **Q2. Honour the client's deadline across the whole chain.** In `ai.php`, compute one `deadline = now + requested timeout`, pass `min(remaining, target timeout)` to each `http_request`, and stop when time runs out. Also check `connection_aborted()` (with `ignore_user_abort(false)`) between targets. *Effect: no paying for replies nobody will read.*
- **Q3. Remember 429s.** On HTTP 429 or a `RESOURCE_EXHAUSTED` body, write a short cooldown entry for `key|model` (using the same storage as `rate_hit`, and `retryDelay` from the error when present), and skip that target until it expires. Keep `gemini-4-hydrogen` for the *interactive* class only (see Q5). *Effect: one failed request no longer turns into 8, and the 20-requests/day model isn't wasted on gossip.*
- **Q4. Record usage.** Parse `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`) in `cloud_parse_response`. Add the totals to a daily counter file keyed by model and by a client-sent `purpose` tag (e.g. `gossip`, `noodle`, `agent`), and show them in `api/debug.php`. *Effect: replaces the estimates in §3 with real numbers; needed before tuning anything else.*

### Priority classes and a token budget (the core plan)

- **Q5. Add `priority` to `ai.chat()`**: `interactive` (C), `listened` (B), `venue` (lazy world content) and `ambient` (A). Send it to `ai.php` along with the `purpose` tag.
- **Q6. Daily budget with graduated tiers.** `ai.php` keeps a per-day count of requests and tokens (from Q4) against configurable limits (`ai.budget.daily_tokens`, `daily_requests`). Each response returns the current tier, and `js/ai.js` stores it:

| Tier | Trigger (example) | Behaviour | What the player notices |
|---|---|---|---|
| 🟢 Green | < 60% of budget | everything as today | nothing |
| 🟡 Yellow | 60–80% | `ambient` calls use templates (gossip, SMS openers, AR, Harbor hails); radio requests tracks less often (cooldown ×3) | NextGossip/SMS read a bit more formulaic |
| 🟠 Orange | 80–95% | also drop `venue` generation (fallback dishes/art/products); radio talk shows fall back to scripted bulletins and jazz; agent limited to 3 steps | shops show house specials; DJ breaks become station IDs |
| 🔴 Red | ≥ 95% or repeated 429s | only `interactive` calls, only on the primary model; chats capped at 1 call per 5 s | conversations still work; everything else is deterministic |

  Server-side tiering protects the key even with several players and tabs. A client-only budget would reset with every page load.
- **Q7. Visibility gating for ambient content.** Generate AI gossip only while NextGossip is open or has been opened in the last ~5 real minutes. Otherwise publish the templated `voice(text)` post, and optionally rewrite only the top few unread posts with AI when the app opens. Do the same for SMS openers: templates unless the Messages app is open; keep AI for replies. *Effect: probably the biggest saving in request count, with no visible loss, since nobody reads posts that aren't on screen.*
- **Q8. Sample, don't stream.** AR: at most one AI quip per ~60 s, with the rest from `ENT`/`DIS`. Harbor: AI only for the first hail of each vessel, then templates. Gossip event hooks: share one AI token bucket (e.g. 1 AI post per 3 min) and send the rest as templates.

### Medium-term efficiencies

- **Q9. Persistent content cache.** Use the existing `cacheKey` support plus a server- or `localStorage`-side cache for deterministic prompts (news day N, Adverse wrap day N, comedy set for comedian × tier × day). Players reloading the same day shouldn't pay twice.
- **Q10. Batch generation.** One call could return 5 gossip posts, 3 SMS openers or a week of party themes, instead of one call each. The fixed system-prompt and thinking cost is paid once.
- **Q11. Trim the agent loop.** Cap steps by tier, send `observe()` deltas rather than the full game state on each step, and drop the JSON retry, using `normalize()` and a canned reply instead. This is the most expensive interactive path.
- **Q12. Smaller prompts for long-form radio.** The Literature prompt is near the 3.8 KB limit by design; under Orange it can send the excerpt's first and last paragraphs. The Pipeline can skip the sponsor ad (adds ~70 words of output) under Yellow.
- **Q13. Shared preset library.** For heavy art (dish and gallery SVGs), keep the best AI results in a persistent pool in `data/` or server storage and reuse them across saves and players. New art is then only needed occasionally.

## 6. Suggested order

1. **Q4** (measure) and **Q1** (thinking) first: one gives the facts, the other is likely the biggest saving.
2. **Q2** and **Q3**, which remove waste when quota is already tight.
3. **Q7/Q8** (ambient gating) and the **lazy venue pattern** from §4, starting with noodle and ice cream as the reference implementation, then the gallery and shop products.
4. **Q5/Q6** budget tiers once Q4 provides real per-purpose numbers to set thresholds.
5. Q9–Q13 as needed.

## 7. Open questions and answers

- **Are the two keys in the same Google Cloud project?** *Answer (Dec 15): related, probably the same project, not confirmed.* Assume shared quota: key failover then adds no capacity and only repeats the request. That makes Q3 more urgent. Confirm in Google AI Studio → API keys (project column).
- **Free tier or paid?** *Answer: free tier.* Request-per-minute and request-per-day limits are the binding constraint, more than token cost. Prioritise cutting **request count**: Q3 (remember 429s), Q7/Q8 (ambient gating and sampling), the lazy venue pattern in §4, and Q10 (batching). Q1 (thinking) still matters because free-tier limits also count tokens per minute and slow replies hit timeouts.
- **Player-visible AI budget?** *Answer: no; throttling stays invisible.* Revisit only if SF3AM becomes a paid app. The tiers in Q6 should therefore degrade to templates silently, without toasts or indicators.
