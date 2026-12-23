# Security self-review (OWASP ASVS 4.0, Level 1 focus)

Self-review by the builder on 2026-12-20 for the T5 gate. It is **not** an independent review (L04 remains open). "Pass" means the control is implemented and, where noted, covered by an automated test.

| ASVS area | Control | Result | Notes / evidence |
| --- | --- | --- | --- |
| V1 Architecture | Authorization centralised; trust boundaries documented | Pass | `server/authz.ts`; `docs/THREAT_MODEL.md` |
| V2.1 Passwords | Minimum length 10; no composition rules; longer than 72 bytes refused (bcrypt limit) instead of silently truncated | Pass | `server/routes/auth.ts` |
| V2.2 Anti-automation | Failed-login limit per account and per IP | Pass | I: auth "brute-force protection" |
| V2.4 Credential storage | bcrypt cost 12 via `bcryptjs` | Pass | A burst of 50 simultaneous logins takes ~17 s on one core (pure-JS bcrypt); acceptable for a demo |
| V2.5 Recovery | No password reset flow | N/A | Demo has no email; documented limitation |
| V3 Session management | Server-side sessions in Postgres; regenerated on login; destroyed on logout and account deletion; `HttpOnly`, `SameSite=Strict`; 7-day rolling expiry | Pass | I: auth cookie test; I: data-rights deletion. `Secure` is off on plain `http://localhost` (opt-in `SECURE_COOKIES=true`) |
| V4 Access control | Deny by default (`requireRole` per router); object-level checks by `user_id`; pros only via bookings; packs via `packReadableBy` | Pass | I: isolation, auth, professional, admin |
| V4.2 CSRF | `SameSite=Strict` + mandatory `x-mh-client` header on POST/PUT/PATCH/DELETE | Pass | I: auth "requires the CSRF client header" |
| V5 Validation | `zod` schemas on every body/query; UUIDs validated; event links restricted to http(s) | Pass | I: auth, sync "rejects…", admin "creates and expires events" |
| V5.3 Output encoding / XSS | Both web apps are Flutter: text is drawn by the engine, never inserted as HTML. CSP `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; frame-ancestors 'none'` on the apps (D33, D34) and `script-src 'self'` on `/api` | Pass | I: auth "sends security headers" |
| V5.3 SQL injection | Parameterised queries only | Pass | Code review: no string-built SQL with user input (one fixed list of table names in a test only) |
| V7 Errors and logging | Generic 500 messages; logs carry stack traces but no request bodies; AI log is content-free; audit log content-free | Pass with note | PostgreSQL error messages in stack traces can include a value (e.g. a duplicate key); acceptable for a local demo |
| V8 Data protection | Private by default; consent ledger; export and delete; `Cache-Control: no-store` on exports and pack views; on-device data encrypted at rest after sign-out | Pass with limits | No server-side encryption at rest: an operator can read content (stated in UI and docs) |
| V9 Communications | Localhost HTTP only; Gemini over HTTPS | Accepted for local demo | Serve behind TLS with `SECURE_COOKIES=true` before any non-local use |
| V10 Malicious code | No dynamic code execution; lockfile committed | Pass | |
| V12 Files | No file uploads | N/A | |
| V13 API | JSON only, 1 MB body limit, consistent error shape | Pass | |
| V14 Configuration | `helmet` headers; `x-powered-by` off; secrets from env or generated into the DB; `.env` git-ignored; container runs as `node` (non-root); port bound to `127.0.0.1` | Pass | `Dockerfile`, `docker-compose.yml` |
| V14.2 Dependencies | `npm audit` and `npm audit --omit=dev`: 0 vulnerabilities. The 4 moderate findings in the PWA build tooling (2026-12-20) went with the React app | Pass | Run on 2026-12-23 |

## Findings fixed during the review and testing

1. Idempotency key was global, so another user reusing a change id caused a 500. Now keyed per user (I: isolation).
2. Signing out while offline left the server session alive; it silently returned on reconnect. Now completed before reuse (E: offline).
3. Chat risk check ran over recent history, forcing help cards later and masking a missed phrase. Now checks the new message; crisis messages are excluded from AI context (I: ai).
4. Per-IP login limiting locked out legitimate users sharing one laptop. Now per-account with a looser per-IP ceiling (I: auth).
5. Event source links accepted any URL scheme. Now http(s) only (I: admin).
6. Concurrent duplicate sync requests could produce a 500. Now serialized per record (I: sync "concurrent pushes…").

## Open items (need L04 before real use)

Server-side encryption or RLS (B07) as a second wall; TLS; password reset; account lockout notifications; independent penetration test; dependency update policy.
