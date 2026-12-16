# Security review: PHP utilities

**Review date:** December 15, 2026  
**Game baseline:** `dd3c546`

Scope: PHP entry points and utilities, with attention to unauthenticated access
and whether each file is referenced by the application. This is a repository
review; deployment routing and server configuration were not verified.

| # | Severity | File | Lines | Finding | Confidence |
|---|----------|------|-------|---------|------------|
| 1 | ~~🟡 MEDIUM~~ | ~~`_c_shot.php`~~ | ~~3-6~~ | ~~Unauthenticated request bodies are written to web-root files named `_c_shot<n>.jpg`. The numeric suffix limits the target name; arbitrary path writes were not identified.~~ **Resolved: file deleted.** | ~~9/10~~ |

~~`_c_shot.php` describes itself as a throwaway test helper, and no application
references were found. It appears safe to remove from the current application
if no external workflow still uses it.~~ The similarly named `docs/_c_shot*.jpg`
files are separate assets and remain.

## Other PHP entry points

These are unauthenticated but have application call sites, so they are not
classified as unused utilities:

- `api/probe.php`: called by `js/storage.js` at startup; reports PHP
  major.minor version (patch level omitted since the follow-up below), storage
  driver, and AI tier/model.
- `api/ai.php`: called by `js/ai.js`; proxies requests to configured AI
  providers and applies an IP-based request limit.
- `api/auth.php`: public account discovery, registration, and login actions;
  deletion requires an authenticated session and password.
- `api/save.php`: used by the app; save/load operations check for a logged-in
  session.

`api/debug.php` has no application call site and is token-gated; its default
`debug_token` is empty, which disables it. `tests/php/run.php` is invoked by
`package.json` through the CLI, but may be requestable if deployment serves the
repository tree as PHP. That exposure depends on deployment routing and was not
verified. The PHP tests cover storage and credential helpers, not HTTP endpoint
exposure or deployed configuration.

## Follow-up (December 16, 2026)

| Item | Status |
|------|--------|
| `tests/php/run.php` web exposure | **Fixed:** the runner returns 404 and exits unless `PHP_SAPI` is `cli`. |
| `api/probe.php` reports the exact PHP version | **Fixed:** now reports major.minor only (e.g. `8.5`). |
| `api/debug.php` accepts the token as `?token=` | **Noted, no change.** Query strings can end up in access logs, proxy logs, and browser history. Prefer the `X-SF3AM-Debug` header; dropping the query fallback is a possible future hardening. |
| Root `config.local.php` / `config.php` direct requests | **Noted, no change.** When PHP runs, these files execute with no output, so secrets are not shown. If Apache keeps serving while the PHP handler is broken, they could be sent as plain text; a root `.htaccess` deny rule for `config*.php` would cover that case. That rule would do nothing on purely static hosts (which never get PHP secrets in the first place) or on non-Apache servers, so moving secrets outside the web root is the more general fix. |
