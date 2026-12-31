# SF3AM API and backend

The PHP backend is optional. The browser probes `api/probe.php` during startup and otherwise uses IndexedDB/localStorage accounts and saves. Browser clients should treat API failure as an unavailable backend rather than a fatal game error.

## Response format

The PHP endpoints return JSON with an `ok` boolean. Errors also include a human-readable `error`:

```json
{"ok":false,"error":"Not logged in"}
```

Responses disable caching and set `X-Content-Type-Options: nosniff`. Warnings and uncaught PHP exceptions are logged and are converted into a generic JSON server error instead of being sent to the client.

All request bodies are JSON. The shared request helpers accept an empty JSON body where appropriate, reject malformed JSON, and enforce a maximum body size per endpoint.

## Endpoints

### `GET /api/probe.php`

Detects PHP, reports the active storage driver, and checks which AI tier is usable. Also accepts `HEAD`.

```json
{
  "ok": true,
  "php": true,
  "version": "8.5",
  "driver": "sqlite",
  "session": "php",
  "ai": "ollama",
  "aiModel": "llama3.2"
}
```

`version` is the PHP major.minor version only (no patch level). `driver` is `sqlite`, `mysql`, or `file`. `ai` is `ollama`, `cloud`, or `fallback`. `aiModel` is the active Ollama or first usable cloud model, or `null` when no AI model is available.

### `GET` or `POST /api/auth.php`

`action` is normally supplied in a POST JSON body. A bodyless GET is equivalent to `{ "action": "me" }`.

| Action | Request fields | Result |
| --- | --- | --- |
| `me` | none | Current login state and username |
| `register` | `username`, `password` | Creates an account and starts its session |
| `login` | `username`, `password` | Starts a session for an existing account |
| `logout` | none | Ends the current session |
| `delete` | `password` | Requires the current password, then removes the user and save |

Successful responses have this shape:

```json
{"ok":true,"loggedIn":true,"username":"Player 1"}
```

Usernames must be 3-24 characters and contain only letters, numbers, spaces, underscores, or hyphens. Passwords are limited to 6-72 bytes. PHP uses `password_hash` and `password_verify`; usernames are unique without regard to case.

Authentication uses the `sf3am_sid` HTTP-only, SameSite=Lax session cookie. Failed login timing is reduced by always running a password-hash check, and repeated failures, logins, and registrations are rate-limited.

### `POST /api/save.php`

Save and load operations require a logged-in PHP session.

Save:

```json
{
  "action": "save",
  "state": {
    "player": {"name":"Player 1","money":250}
  }
}
```

The response contains the Unix update time:

```json
{"ok":true,"updated":1780000000}
```

Load:

```json
{"action":"load"}
```

Response:

```json
{"ok":true,"state":{},"updated":1780000000}
```

When no save exists, `state` and `updated` are `null`. The serialized game state is limited to 8 MiB. The raw request body may be up to 8 MiB plus 4 KiB for JSON escapes and whitespace.

### `POST /api/ai.php`

Requests a generated response through the configured tier order:

1. Ollama
2. Cloud/OpenAI-compatible provider
3. Deterministic client fallback

Request:

```json
{
  "system": "You are a local NPC.",
  "messages": [
    {"role":"user","content":"What's nearby?"}
  ],
  "json": false,
  "max_tokens": 256
}
```

The endpoint requires a valid `sf3am_sid` session. The same-origin browser client sends that cookie automatically; direct callers without an app-issued game session receive HTTP 401. Both guest and account sessions can use AI.

The system prompt and each message are limited to 4,000 bytes. The endpoint examines at most the last 20 submitted message entries and retains the non-empty `user`/`assistant` entries among them. `max_tokens` is clamped to 16-1,024. The endpoint accepts at most 64 KiB of request JSON and enforces configurable per-IP, per-guest-session, and per-account limits. Defaults are 120 requests per minute per IP, 400 requests per guest session per day, and 1,000 requests per account per day. If the rate limiter cannot persist its counters, AI requests fail closed with HTTP 503 rather than bypassing the protection.

On success:

```json
{"ok":true,"text":"Try the Bluebird Cafe.","tier":"ollama"}
```

If no provider answers, the endpoint intentionally returns HTTP 200 with:

```json
{"ok":false,"tier":"fallback"}
```

## Storage

`api/bootstrap.php` implements one `Store` interface with two backends:

- `PdoStore` for SQLite and MySQL/MariaDB
- `FileStore` for a guarded JSON/PHP file when PDO or the configured database is unavailable

The FileStore writes `store.json.php` with a PHP denial guard at the beginning. Runtime data directories also receive an `.htaccess` deny rule, and the application attempts to keep generated data, sessions, rate-limit counters, and logs private.

When PHP's request-based session garbage collection is disabled (`session.gc_probability = 0`), requests that open an app-managed file session (such as in `tmp_sessions`) trigger PHP's collector at most once per hour per directory. It uses the host's `session.gc_maxlifetime` to expire session files; it does not touch accounts or saves. The PHP default session location remains host-managed.

Deleting an account removes its database/file user record and server save in the same storage operation.

## Configuration

Defaults are in `config.php`. Deployment overrides belong in the git-ignored `config.local.php`; start from `config.local.example.php`.

Important settings:

- `db.driver`: `sqlite`, `mysql`, or `file`
- `db.path`: SQLite database path
- `db.host`, `db.port`, `db.name`, `db.user`, `db.pass`: MySQL/MariaDB settings
- `store_dir`: private directory for the file store, rate limits, and logs
- `session_dir`: optional preferred private PHP session directory
- `debug_token`: optional secret (>= 16 characters) enabling `GET /api/debug.php` via `X-SF3AM-Debug` header (returns `404` when empty or mismatched)
- `ai.ollama`: local Ollama URL, model, timeout, and enabled flag
- `ai.cloud`: cloud LLM settings (`enabled`, `provider`, `url`, `key` or `keys` array for key rotation/failover, `model`, `timeout`, optional `reasoning_effort`, and optional `fallbacks` list). Supports both OpenAI-compatible `/chat/completions` endpoints and native Google Gemini `:generateContent` endpoints (including `AQ.` Cloud Express Mode keys via `x-goog-api-key` and `AIza...` AI Studio keys).
- `ai.limits`: `per_ip_minute`, `per_guest_day`, and `per_user_day` request caps. Defaults are 120, 400, and 1,000, respectively.

Relative paths are resolved from the repository root. SQLite/MySQL initialization failures fall back to the flat-file store where possible.

## Static-browser mode

When `probe.php` cannot be reached, `js/storage.js` stores game data in IndexedDB with a localStorage mirror. Accounts in this mode exist only in that browser. If local Ollama permits the game origin, the browser can call it directly at `http://localhost:11434`; otherwise gameplay uses its deterministic content fallbacks.

Static mode is intentionally independent of the PHP files, so it remains suitable for static hosting.

## Tests

Run:

```sh
npm test
npm run test:frontend
npm run test:php
```

The JavaScript suite covers helpers, routes/rewards/unlocks, save snapshots and source selection, salary, app/gallery rotation, music/radio behavior, the page shell, relative module resolution and JSON validity. The PHP suite exercises credential validation and FileStore user/save behavior using temporary data; two additional SQLite/PDO checks run only when `pdo_sqlite` is installed. It does not test HTTP endpoints, MySQL or deployed session behavior. Tests should not call or mutate the configured production store.

`npm test` does not include the separate Playwright suite. Browser tests route local game assets and block external services; they do not exercise PHP accounts or AI providers. See the [README test guide](README.md#automated-tests) for prerequisites, coverage, single-worker execution and focused commands.
