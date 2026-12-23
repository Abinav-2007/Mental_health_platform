# Threat model (v1.0 local demo)

Scope: one laptop running Docker Compose (app + PostgreSQL), browsers on the same laptop, an Android phone connected to it by USB, optional calls to Google's Gemini API. Data is synthetic. This model exists so the design can move toward real use later; it is not a substitute for L04.

## Assets

Journal entries, check-ins, chat, thought records, About me items, reflections (most sensitive); share-pack snapshots; remarks and private professional notes; consent ledger; account credentials; audit log.

## Actors and trust boundaries

| Actor | Can | Must not |
| --- | --- | --- |
| User | Read/write own data; share snapshots | Read anyone else's data |
| Professional | See bookings with them; read unexpired, unrevoked packs while the user's sharing consent is on; write remarks | Search users; see anyone without a booking; see user-private remarks; get live data |
| Admin | Verify professionals; curate content/events; content-free metrics; data requests; audit log | Read journals, check-ins, chats, remarks, packs |
| Operator (database access) | Everything (no encryption at rest on the server) | Stated honestly as a limitation |
| AI provider (Gemini free tier) | Receives only purpose-scoped, identifier-stripped text the user consented to | Receive anything without consent; be trusted for safety |
| Other person on the same device | Use the browser | Read the previous user's local data |

## Threats and mitigations

| Threat | Mitigation | Verified by |
| --- | --- | --- |
| Cross-account access by guessing ids | Every query scoped by `user_id`; ids checked for ownership in sync; per-user change-id keys | I: isolation |
| Role escalation | `requireRole` on every router; UI routes per role | I: auth "role boundaries"; E: pro-admin |
| Professional reads beyond consent | `packReadableBy`: owner, unrevoked, unexpired, live P4 consent, checked on every read; views logged | I: professional |
| Admin reads content | Admin routes select no content columns; automated marker test | I: admin |
| CSRF | `SameSite=Strict` cookie + required custom header | I: auth |
| Session fixation / theft | Regenerate on login; `HttpOnly`; sessions in DB; deleted on account deletion | I: auth; I: data-rights |
| Password guessing | bcrypt cost 12; per-account failed-attempt limit; uniform error | I: auth "brute-force protection" |
| XSS | Flutter draws text itself and inserts no HTML; CSP without inline or eval scripts (`script-src 'self' 'wasm-unsafe-eval'` on the apps, `script-src 'self'` on `/api`) | Code review; headers test |
| Prompt injection via journal/event/chat text | Text wrapped as `<untrusted>` data; identifiers stripped; strict JSON schema on output; output filter; risk check first | I: n08 (hostile provider), ai |
| Unsafe AI advice (diagnosis, medication, impersonation) | Output filter; rules fallback with notice | I: ai, n08 |
| Missed crisis expression | Deterministic rules, client and server; help always visible; measured miss rate | U: safety; I: n08 (K01 remains) |
| Consent revoked mid-processing | Check before call and before write; result discarded | I: ai W11 |
| Data left behind after deletion | FK cascades, lineage cleanup, tombstones; ledger deletable only within account deletion; backup retention disclosed | I: data-rights |
| Shared device | Per-user local DB, encrypted at rest; key removed at sign-out; app lock PIN; generic notifications | E: offline W7, a11y app lock |
| Offline sign-out leaves live session | Pending-logout flag completed before reuse | E: offline |
| Lost or stolen phone | Records AES-GCM encrypted, key in the Android Keystore; optional app PIN; no system backup; reminders never say anything personal | F: local, privacy |
| Phone data left after sign-out or account deletion | Key dropped first, then the database, saved views, reminders and export files | F: privacy; L: offline |
| Location sent from the phone | Approximate location only, used to filter events on the phone | F: insights |
| Staff copy or print a share pack | Text is not selectable; the page prints blank. Screenshots remain possible | Code review |
| Network exposure of the demo | Compose binds `127.0.0.1` only | `docker-compose.yml` |
| Secrets in git | `.env` ignored; no keys in code; session secret generated | `.gitignore` |

`F` = `flutter_app/test`, `L` = `flutter_app/test_live`.

## Residual risks

The Android app can be screenshotted, and appears in the recent-apps view; the APK is signed with a debug key; plain HTTP between phone and laptop is private only because it travels over USB. Operator can read content (no server-side encryption); browser-held key while signed in; indirect crisis phrasing; free-tier AI terms; synthetic professional verification; no independent review.
