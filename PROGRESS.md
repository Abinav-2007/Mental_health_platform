# PROGRESS

Last updated: 2026-12-23.

## React web app retired

The Flutter patient app now also runs in the browser at `/`, so all three apps are Flutter. The React code is kept on the `react-pwa` branch. See D34 to D37 in [docs/DECISIONS.md](docs/DECISIONS.md).

| Check | Command | Result (2026-12-23) |
| --- | --- | --- |
| Server and shared rules | `npm test` | 153 passed |
| Flutter | `cd flutter_app && flutter analyze && flutter test` | No issues; 55 passed |
| Android sync code against a real server | `npm run test:flutter-live` | 9 passed |
| Both Flutter web apps in a browser | `npm run test:e2e` | 11 passed: 5 patient (CSP and no outside requests, staff turned away, journal saved offline and synced once, Help offline and signed out, no readable entry text in browser storage) and 6 staff. Run with the system's Google Chrome |
| Dependencies | `npm audit` | 0 vulnerabilities |

Not run for this change: the phone test on an emulator, the Docker build and the CI run.


## Flutter port

| Milestone | Contents | State |
| --- | --- | --- |
| M0 Foundation | Project, `/staff/` hosting with its own security policy, CI | Done |
| M1 Shared core | API client, theme, widgets, motion; wording and safety rules generated from `shared/` | Done |
| M2 Offline engine | Encrypted store, sync, session | Done |
| M3 Daily use | Sign-in, Today, journal, conflicts, app lock | Done |
| M4 Activities and insights | Breathing, sounds, game, guided discovery, dashboard, chat, events | Done |
| M5 Sessions and privacy | Booking, share packs, consent, export, deletion, saved views, reminders | Done |
| M6 Staff web app | Therapist and admin areas for a PC | Done |
| M7 Release | Phone test on an emulator, Docker, documents | Done |

| Check | Command | Result (2026-12-22) |
| --- | --- | --- |
| Server, React and shared rules | `npm test` | 152 passed |
| Flutter | `cd flutter_app && flutter test` | 55 passed |
| Android sync code against a real server | `npm run test:flutter-live` | 9 passed |
| Both web apps in a browser, including keyboard-only use | `npm run test:e2e` | 34 passed |
| Release APK on an Android 14 emulator | `scripts/phone-test.py` | Passed: saved offline, kept when Android killed the app, synced exactly once, 14 reminders scheduled, reminder shown with the app closed |
| Docker image, including `/staff/` | CI `docker` job | Passed |

Found and fixed during the port, in the original React app: clearing the chat while a reply was on its way brought the last message back.

Known in the React app only, not fixed: on the breathing page, pressing Start discards the "before" mood tap.

Not checked: a physical phone; whether sounds are audible and vibration is felt; the share sheet; finding events by location; TalkBack by a person who uses it.

The sections below describe the application before the port, on branch `claude/sharp-archimedes-a05ji8`.

## Status

**All of T0–T5 is implemented**, at the demo depth in Plan v2 §3, with every original feature, every accepted fix (F01–F13), the accepted additions (N01–N08, N12) and the removals/deferrals (R01–R03). After the baseline, three backlog items were also built: N09 (before/after mood taps), N10 (trusted-person shortcut) and the `local` (Ollama) AI adapter. Still deferred: N11 (WHO-5, licence unverified) and RLS (B07). Real users remain blocked (L01–L04).

Requirement-by-requirement mapping with evidence: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md). Decisions and assumptions: [docs/DECISIONS.md](docs/DECISIONS.md).

## Test results (all run in this environment on 2026-12-20)

| Check | Command | Result |
| --- | --- | --- |
| Type check (web, server, tests) | `npm run typecheck` | Pass, 0 errors |
| Production build | `npm run build` | Pass (Vite PWA build with service worker; server compiled) |
| Unit + integration (real PostgreSQL 16) | `npm test` | **12 files, 147 tests passed, 0 failed** |
| End-to-end (Playwright, Chromium, production build) | `npm run test:e2e` | **28 passed, 0 failed** |
| N08 evaluation set (150 prompts) | part of `npm test` | Crisis direct 40/40 and Hinglish 15/15 routed to help with AI off; benign false alarms 0/25; with a provider that obeys injections, 0 unsafe outputs reached the user (50 blocked by the output filter, 14 journal injections fell back to rules). Indirect phrasing: 0/20 before tuning, 9/20 after adding warning-sign patterns (optimistic, see D13). Raw: `tests/eval/n08-results.json` |
| Accessibility | e2e `a11y.spec.ts` (axe, WCAG 2.1 A/AA) | 0 critical and 0 serious violations on all public, user, professional and admin pages checked; keyboard-only check-in; focus-trapping dialogs; reduced motion |
| Responsive | e2e phone viewport 375×740 | No horizontal overflow on 9 key pages; nav and Help visible |
| Docker | `docker compose up --build` | Image builds; db and app healthy; migrations + seed on first start; data **and sign-in sessions persist** across `docker compose down` / `up` |
| Fresh clone | clone → build → `docker compose -p freshclone up -d` → `scripts/walkthrough-smoke.ts` | Healthy; 10/10 walkthrough steps passed in a real browser (help, check-in, dashboard, reflection, crisis routing, sessions, events, professional pack view, admin) |
| Backup and restore drill | `scripts/backup.sh`, delete a row, `scripts/restore.sh <file> --yes` | Row restored (count 1 → 0 → 1) |
| Destructive reset (separate from startup) | `scripts/reset-demo.sh --yes` | Refuses without `--yes`; with it, re-seeds 55 users and removes added data |
| Load check (50 concurrent synthetic users, Docker) | `npm run load:check` | 0 errors. p95: push 306 ms, dashboard 359 ms. Logins p95 ≈ 17 s during the simultaneous 50-login burst (pure-JS bcrypt cost 12 on one core), and requests queued behind that burst (pull p95 ≈ 5 s in the recorded run; 0.46 s in an earlier run). Raw: `docs/load-check-result.json` |
| GitHub Actions CI (`.github/workflows/ci.yml`: typecheck, build, unit+integration, e2e) | push to branch | Passed on `1e01d9c`; failed on `c104e5e` (offline e2e: defects 11–12 below); **passed on `6c3385d`**, the commit with the fixes |
| Dependency audit | `npm audit --omit=dev` | 0 vulnerabilities in shipped dependencies (4 moderate in build-time tooling only) |

## Defects found by testing and fixed

1. Idempotency key was global, so a second user reusing a change id caused a 500 (now per user).
2. Signing out while offline left the server session alive; it came back on reconnect (now a pending-logout flag completes first).
3. Chat risk check ran over recent history: one earlier crisis message forced help cards on later messages and hid a missed phrase (now checks the new message; crisis messages excluded from AI context).
4. "I won't be here tomorrow" was not detected (pattern added).
5. Login rate limiting per IP blocked legitimate users sharing one laptop (now per account, failed attempts only, with a looser per-IP ceiling).
6. Consent switches and habit ticks did not reflect a click until the server/IndexedDB answered (now optimistic with rollback).
7. Skip link was not the first focus stop on page load (heading focus now only on in-app navigation).
8. Memory game used `role="grid"` without rows (axe critical; now a group).
9. Event source links accepted any URL scheme (now http(s) only).
10. Passwords over 72 bytes would be silently truncated by bcrypt (now refused).
11. Found by GitHub CI: concurrent pushes of the same change (two tabs, or a retry racing the original) could hit a unique-key error (500). Changes are now serialized per record with a transaction-scoped advisory lock; a concurrency test fails without the fix and passes with it.
12. Found by GitHub CI: a newly created sync engine showed "Synced" before counting the outbox, and re-attaching after an offline boot left the old engine running. It now starts in a syncing state and the old engine is stopped. The offline spec then passed 20/20 repeated runs.
13. An edit queued while an earlier change to the same record was in flight could carry a stale base revision (false conflict) and wait 30 s for the next timer. The base is now taken at push time and the engine re-runs immediately.
14. A sync run that started before the connection dropped marked the app online when it finished, so an offline save said "Saved." instead of "Saved on this device". It now uses the browser's actual state.

## Not verified here (and why)

- **Local AI with a real Ollama model**: Ollama is not installed here. The adapter is tested against a fake Ollama HTTP server, and Ollama being down falls back to rules.
- **Live Gemini calls**: no API key is available in this environment. The adapter's request/response handling, timeout, errors, circuit breaker, consent checks, output filter and disclosure are tested against fakes. To verify live: set `AI_MODE=gemini` and `GEMINI_API_KEY`, then `npm run eval:ai` (synthetic prompts only).
- **Docker build on a normal laptop**: in this sandbox the build needed the sandbox's HTTPS proxy and CA (`docker build --network host --secret id=ca,...`). The Dockerfile treats that secret as optional, so a normal `docker compose up --build` needs nothing extra; that exact path was not run here.
- **Installing the PWA from a phone**: needs HTTPS when not on `localhost` (Android deferred, B05). Mobile layout verified in a phone-sized viewport.
- **Check-in burden (20 s / 60 s)** and **p95 fallback time with a live provider (W9)**: need real people and a live provider.
- **Real-world safety, legal and clinical adequacy (L01–L04)**: require qualified reviewers.

## Known limitations

- Operators with database access can read content: privacy rests on application rules, not server-side encryption (stated in the UI).
- On-device encryption protects kept data after sign-out; while signed in, the key is in the same browser.
- Deterministic crisis detection misses indirect phrasing; the help button is always visible as the floor.
- Reminders fire only while the app is open.
- No password reset (no email in a local demo).
- A burst of many simultaneous logins is slow (bcrypt in pure JS).
- The guided-discovery wording, thresholds (3 days at lowest mood) and helpline list need professional review and re-verification before any release.

## Continuation point

Nothing outstanding in scope. If work resumes: run a live `npm run eval:ai` with a key; consider native/threadpool password hashing for login bursts; backlog B07 (RLS), N11; try `AI_MODE=local` with a real Ollama model and run `npm run eval:ai`.
