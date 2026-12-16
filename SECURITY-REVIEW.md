# Security review: PHP utilities

**Review date:** December 15, 2026  
**Game baseline:** `dd3c546`

Scope: PHP entry points and utilities, with attention to unauthenticated access
and whether each file is referenced by the application. This is a repository
review; deployment routing and server configuration were not verified.

| # | Severity | File | Lines | Finding | Confidence |
|---|----------|------|-------|---------|------------|
| 1 | 🟡 MEDIUM | [`_c_shot.php`](./_c_shot.php) | 3-6 | Unauthenticated request bodies are written to web-root files named `_c_shot<n>.jpg`. The numeric suffix limits the target name; arbitrary path writes were not identified. | 9/10 |

`_c_shot.php` describes itself as a throwaway test helper, and no application
references were found. It appears safe to remove from the current application
if no external workflow still uses it. The similarly named `docs/_c_shot*.jpg`
files are separate assets.

## Other PHP entry points

These are unauthenticated but have application call sites, so they are not
classified as unused utilities:

- `api/probe.php`: called by `js/storage.js` at startup; reports PHP version,
  storage driver, and AI tier/model.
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
