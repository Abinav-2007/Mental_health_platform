# Threat model (v1.0 local demo)

Scope: one laptop running Docker Compose (app + PostgreSQL), browsers on the same laptop, optional calls to Google's Gemini API. Data is synthetic. This model exists so the design can move toward real use later; it is not a substitute for L04.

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
| XSS | React escaping; strict CSP (`script-src 'self'`); no `dangerouslySetInnerHTML` | Code review; headers test |
| Prompt injection via journal/event/chat text | Text wrapped as `<untrusted>` data; identifiers stripped; strict JSON schema on output; output filter; risk check first | I: n08 (hostile provider), ai |
| Unsafe AI advice (diagnosis, medication, impersonation) | Output filter; rules fallback with notice | I: ai, n08 |
| Missed crisis expression | Deterministic rules, client and server; help always visible; measured miss rate | U: safety; I: n08 (K01 remains) |
| Consent revoked mid-processing | Check before call and before write; result discarded | I: ai W11 |
| Data left behind after deletion | FK cascades, lineage cleanup, tombstones; ledger deletable only within account deletion; backup retention disclosed | I: data-rights |
| Shared device | Per-user local DB, encrypted at rest; key removed at sign-out; app lock PIN; generic notifications | E: offline W7, a11y app lock |
| Offline sign-out leaves live session | Pending-logout flag completed before reuse | E: offline |
| Network exposure of the demo | Compose binds `127.0.0.1` only | `docker-compose.yml` |
| Secrets in git | `.env` ignored; no keys in code; session secret generated | `.gitignore` |

## Residual risks

Operator can read content (no server-side encryption); browser-held key while signed in; indirect crisis phrasing; free-tier AI terms; synthetic professional verification; no independent review.
