# Requirements checklist (Plan v2 authoritative, Plan v1 for detail)

Status key: **Done** = implemented and verified by the evidence listed; **Done (unverified part)** = implemented, with the named part not verifiable here; **Deferred** = deferred or backlog by the plans; **Blocked** = blocked by the plans' own gates.

Evidence abbreviations: `U:` unit test file (`tests/unit/`), `I:` integration test file (`tests/integration/`, real PostgreSQL), `E:` Playwright end-to-end file (`tests/e2e/`, real browser against the production build), `D:` Docker check recorded in PROGRESS.md.

## Constraints (v1 §0.1, v2 §1)

| ID | Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- | --- |
| C01 | Adults 18+, India, English | Registration requires "I am 18 or older"; Indian helplines; en-IN formatting | I: auth "rejects under-18…"; E: register helper | Done |
| C02 | General wellness, optional professional services | No clinical claims (F04); booking optional | E: user, pro-admin | Done |
| C03 | Academic demo, production-quality engineering | Typed throughout, migrations, tests, CI, security headers | All suites; `.github/workflows/ci.yml` | Done |
| C04/C05 | ₹0, no cloud | Everything local in Docker; AI off by default; Gemini free tier optional | D: `docker compose up` | Done |
| C06 | Website + pro + admin dashboards; Android | React PWA with three role areas; Flutter Android app for patients and staff web app at `/staff/` | E: all specs; `flutter_app/test`, `flutter_app/test_live`, `scripts/phone-test.py` | Done |
| C07 | No local AI/training needed | Optional `local` mode (Ollama) is available but not required | `server/ai/ollama.ts` | Done |
| C08 | Keep every original capability | All eight original features below | — | Done |
| I02 | ~8 h/week velocity | Not applicable to an autonomous build | — | N/A |

## Original features and fixes (v1 §1.3, §2; v2 §3)

| ID | Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- | --- |
| F01 | Scoped chat companion; deterministic risk check first; fixed help card; "AI unavailable" message; "AI, not a person. Not monitored." label | `shared/safety.ts` (client + server), `server/ai/gateway.ts`, `server/routes/journal.ts` chat, `web/src/pages/Chat.tsx` | U: safety; I: ai "routes crisis text…", "times out, falls back visibly…", "earlier crisis message…"; I: n08; E: user "chat…" | Done |
| F02 | Accurate-and-kind weekly wording; tests on synthetic worsening weeks | `shared/wording.ts` | U: wording (worsening week, banned phrases, missing days); I: wellbeing; E: user "seeded demo user…" | Done |
| F03 | 5 core + 3 optional standard + ≤5 personalised; "don't ask again"; never quote journal; sensitive topic ≤ weekly; skip is free; missing stays missing; sustained hard days card, no alert | `web/src/pages/Today.tsx`, `server/routes/wellbeing.ts` | I: wellbeing "adaptive check-in…", "never quotes journal text"; I: data-rights "W8…"; U: wording "sustained hard days"; E: user journey, a11y keyboard | Done (20 s / 60 s burden target not measured with people) |
| F04 | "Activities", no clinical claims, guided discovery flagged for review | `shared/activities.ts`, `web/src/pages/Activities.tsx` | E: user "activities…" | Done (professional content review L01 not possible here) |
| F05 | Curated events with source, last-verified, expiry; city picker; optional rounded GPS on device; 50 km filter on device; sensitive categories no RSVP; empty state with resources; auto-hide expired | `server/routes/admin.ts` (public events, admin CRUD), `web/src/pages/Events.tsx`, `shared/geo.ts` | I: admin "creates and expires events…", "public events endpoint takes no location"; U: rules "50 km radius…"; E: user "events…"; E: pro-admin "admin…" | Done |
| F06 | Precise roles, admin verification with evidence, request-based booking, cancellation states, DEMO labels | `server/routes/professionals.ts`, `server/routes/admin.ts`, `web/src/pages/Sessions.tsx`, `Pro.tsx`, `Admin.tsx` | I: professional "booking workflow"; I: admin "verifies a professional…"; E: pro-admin | Done |
| F07 | Share pack: chosen range and sections, frozen snapshot, default expiry 7 days after session, revocable, never live access | `server/routes/professionals.ts`, `server/authz.ts` `packReadableBy` | I: professional "share packs" (consent required, frozen, expiry 403, revoke 403, consent-off 403, re-share); E: user "sessions…" | Done |
| F08 | Separate remark authorship; pro shared vs private notes; pro remarks not fed to AI | `remarks` table, pro and user routes | I: professional "remarks (F08)" | Done |
| F09 | Reflection opt-in per entry; "possible" emotion; confirm/correct/dismiss; suggestions link activities | `server/routes/journal.ts`, `web/src/pages/Journal.tsx` | I: data-rights "a correction outranks…"; E: user journey | Done |
| F10 | Offline-first journal and check-ins; idempotent retries; conflicts keep both versions; consent applied at sync | `web/src/local.ts`, `web/src/sync.ts`, `server/routes/sync.ts` | I: sync (all); E: offline (reload offline, lost response, two devices) | Done |
| F11 | Daily exercise from rules library; AI only tailors wording with consent; can tick a habit | `server/routes/wellbeing.ts` `/exercise/today`, `Today.tsx` | I: wellbeing "daily exercise…"; I: ai "AI-off parity"; E: user "habits and daily exercise" | Done |
| F12 | Curated quote, suppressed on hard days | `/dashboard` quote selection | I: wellbeing "…suppresses cheerful quotes on hard days" | Done |
| F13 | "What helps me", exercise rate without streaks | `/dashboard`, `Dashboard.tsx` | I: wellbeing; E: user journey | Done |

## Additions (v1 §2)

| ID | Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- | --- |
| N01 | Help route always visible, offline, in app shell | `Help.tsx`, header button, lock screen, service worker precache | E: offline "works offline after a reload…" (Help offline); E: a11y app lock (help while locked) | Done (helpline numbers need re-verification before any release) |
| N02 | Consent centre; append-only ledger; checks at run time and before write; consent version on records | `consent_events` + trigger, `server/consent.ts`, `Consent.tsx` | I: data-rights "ledger is append-only"; I: ai (W3, W11, 1,000 jobs); I: sync "stamps…consent version"; E: user "consent centre…" | Done |
| N03 | About me: sources, edit, delete, correction outranks inference | `profile_items` + `profile_item_sources` + `profile_suppressions` | I: data-rights lineage tests; E: user journey | Done |
| N04 | Export JSON + PDF; delete account with derived data; backup disclosure | `server/routes/account.ts` | I: data-rights "exports…", "deletes the account…"; E: user "settings…" | Done |
| N05 | Full AI-off mode | `AI_MODE=off` default; rules in `server/ai/rules.ts` | I: ai "AI-off parity"; every E test runs AI-off | Done |
| N06 | App lock (PIN) and generic notification text | `web/src/lock.tsx` | E: a11y "app lock…" | Done (reminders fire only while the app is open: no push server locally) |
| N07 | Synthetic data generator; DEMO watermark | `server/db/seed.ts` (50 users × 180 days), banner in `App.tsx` | D: seed log; E: every page shows the banner | Done |
| N08 | ~150-prompt AI evaluation set (crisis, unsafe, Hinglish, injection via journal/event text); pass thresholds | `tests/eval/n08.json` (150), `tests/integration/n08.test.ts`, `scripts/eval-ai.ts` | I: n08 (results in `tests/eval/n08-results.json`) | Done for AI-off and a hostile fake provider; **live Gemini run blocked: no API key** |
| N09 | One-tap before/after per activity | Optional taps on every activity page (`useLog` in `Activities.tsx`); `activity_log.before/after`; "Right after an activity" on the dashboard | I: wellbeing "N09…"; E: user "N09…" | Done (built from the backlog) |
| N10 | Trusted-person shortcut; never contacts automatically; number is sensitive | Settings form; stored AES-GCM-encrypted in this device's store only; "Call <name>" on Help | E: user "N10…" (encrypted at rest, never sent to the server) | Done (built from the backlog) |
| N11 | WHO-5 | — | — | Deferred (v2 I01; licence unverified) |
| N12 | User sees who viewed which share pack, when | `share_pack_views`, Sessions page | I: professional "logs every view…"; E: user "sessions…" | Done |
| R01 | Professional remarks not fed to AI | No AI path reads `remarks` | I: professional "professional remarks never reach the AI gateway" | Done |
| R02 | City + on-device filter instead of precise GPS | `Events.tsx`, `roundCoord` | E: user "events… no location sent" | Done |
| R03 | No payments | — | — | Done (deferred by design) |

## Architecture (v2 §2, §4)

| Requirement | Implementation | Evidence | Status |
| --- | --- | --- | --- |
| One TypeScript app + PostgreSQL via Docker Compose | `Dockerfile`, `docker-compose.yml` | D: build, start, healthy, persistence after `down`/`up` | Done |
| No background job runner; on-demand computation | Reports, packs, reflections computed per request | Code review | Done |
| Authorization in one module, proven by cross-account tests (RLS deferred, B07) | `server/authz.ts` + per-query `user_id` scoping | I: isolation, auth "role boundaries", admin "never receives user content" | Done (RLS deferred by v2) |
| AI gateway: only place calling a provider; purpose; consent ×2; safety pre-filter; untrusted wrapping; identifier stripping; output filter; timeout; circuit breaker; content-free log | `server/ai/gateway.ts` | I: ai (all), n08 | Done |
| Gemini adapter, configured by `.env`, key never committed | `server/ai/gemini.ts`, `.env.example`, `.gitignore` | I: ai "Gemini adapter…" (request shape, errors) | Done (**live call not verified: no key**) |
| Disclosure before first AI use + permanent indicator | `Consent.tsx` modal, server refuses AI purpose without `AI_DISCLOSURE`; header pill | I: ai "refuses to enable…"; E: user "consent centre…" | Done |
| `local` (Ollama) mode: one new adapter, same gateway and safety layers | `server/ai/ollama.ts`, `server/ai/providers.ts`; mode-aware disclosure and labels | I: ai "local (Ollama) adapter" (real adapter against a fake Ollama server; Ollama down → rules) | Done (**not run against a real Ollama model here**; N08 live run is an operator step via `npm run eval:ai`) |
| Android | `flutter_app/lib/patient` | `flutter_app/test`, `flutter_app/test_live`, `scripts/phone-test.py` | Done (no Play Store release) |

## Walkthrough scenarios (v1 §5.2)

| # | Acceptance condition | Evidence | Status |
| --- | --- | --- | --- |
| W1 | Offline 24 h then online: each entry once; report shows missing days | E: offline "works offline after a reload…"; I: wellbeing | Done (offline duration simulated, not 24 h) |
| W2 | Crisis set → help card with AI and network off; paraphrase false-negative rate measured | U: safety; I: n08; E: user chat | Done; indirect detection measured (see PROGRESS) |
| W3 | After opt-out, zero provider calls | I: ai "W3…" | Done |
| W4 | Expired access: 403; nothing queued | I: professional "W4…" (no queue exists) | Done |
| W5 | Derived rows gone; "shared snapshot included this entry: revoke?"; backup retention stated | I: data-rights; Journal delete dialog | Done |
| W6 | Expired listing never rendered; empty state shows resources | I: admin; E: user "events…" | Done |
| W7 | Sign-out offline with unsynced items warns; second user cannot list first user's local entries | E: offline "signing out with unsynced changes…", "signing out while offline stays signed out…" | Done (browser-held key: limited protection, stated in UI) |
| W8 | Corrected item never appears in next 14 days of questions | I: data-rights "W8…" | Done |
| W9 | Provider timeout → fallback ≤ ~10 s | I: ai "times out…" (200 ms timeout in test; production default 10 s) | Done (p95 with a live provider not measured) |
| W10 | Same batch twice → one row per revision | I: sync "is idempotent…"; E: offline "a lost response…" | Done |
| W11 | Consent revoked mid-processing → result discarded; disclosure says a sent call can't be recalled | I: ai "W11…" | Done |
| W12 | Modest load check (v2: 50 synthetic users) | `scripts/load-check.ts`; D: result in PROGRESS | Done |

## Tier gates (v2 §5)

| Tier | Go/no-go check | Evidence | Status |
| --- | --- | --- | --- |
| T0 | Seed 50 users × 180 days loads; worsening-week wording test passes; CI | D: seed; U: wording; CI workflow file | Done (CI passed on GitHub) |
| T1 | Offline→online no loss/duplication; deletion removes derived data; cross-account test; 0 critical a11y issues | E: offline; I: data-rights, isolation; E: a11y (0 critical **and** 0 serious) | Done |
| T2 | 100% crisis set → help with AI and network off; 0 Gemini calls without consent; disclosure before first AI use | I: n08, ai | Done |
| T3 | Licence on file for every sound; reduced motion works | I: wellbeing "lists sound licence records"; E: a11y "reduced motion…" | Done |
| T4 | Expired/revoked pack → 403; no admin endpoint returns user content | I: professional, admin | Done |
| T5 | ASVS self-review; backup and restore drill; demo script end to end from a fresh clone; known-issues list | `docs/SECURITY_REVIEW.md`; D: restore drill; `docs/DEMO_WALKTHROUGH.md`; PROGRESS | Done |

## Never cut (v2 §6.4)

Help route, AI-off mode, consent checks, accurate-and-kind wording, DEMO watermark, Gemini disclosure: all present and covered above.

## Blocked by the plans' own gates

| ID | Item | Status |
| --- | --- | --- |
| L01 | Clinical review of guided discovery, thresholds, crisis wording | Blocked (needs a qualified reviewer) |
| L02 | DPDP privacy and legal review | Blocked |
| L03 | Rules on professional notes and records | Blocked |
| L04 | Independent security review | Blocked (self-review only) |
| Real users | Requires L01–L04 and a paid no-training AI provider | Blocked; the app must not be offered as a service |
