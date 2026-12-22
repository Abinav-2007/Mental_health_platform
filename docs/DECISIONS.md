# Decisions and assumptions

Plan v2 is authoritative; Plan v1 fills in detail. Where both were silent, the simplest reliable option was chosen and recorded here.

| # | Decision | Why |
| --- | --- | --- |
| D1 | Express 5 + React 19 + Vite + `vite-plugin-pwa` (Workbox), `pg` with plain SQL migrations, `zod` validation, `idb` for IndexedDB | Maintained, small, TypeScript end to end (A09). No ORM: the schema is small and SQL keeps lineage and consent queries explicit. |
| D2 | Auth: `bcryptjs` (cost 12), `express-session` with `connect-pg-simple` (sessions in Postgres), session regenerated on login, cookie `HttpOnly; SameSite=Strict`; extra `x-mh-client` header required on state-changing API calls; `helmet` CSP | Established libraries; no hand-written crypto. `Secure` cookies are opt-in (`SECURE_COOKIES=true`) because the demo is served over plain `http://localhost`. |
| D3 | Login rate limit keyed by account (failed attempts only) plus a looser per-IP ceiling | Evaluators share one laptop and one IP; per-IP-only limits blocked legitimate sign-ins in the 50-user check. |
| D4 | One `records` table (kind + JSONB) for all offline-capable user data: journal, check-in, habit, habit tick, activity log, thought record | One sync protocol for everything offline. Data volume is tiny. |
| D5 | Sync: client change ids for idempotency (keyed per user), server-assigned revisions, `base_rev` for conflict detection, conflicts stored server-side with both versions, tombstones for deletions, deterministic UUIDv5 ids for "one check-in per day" and "one tick per habit per day" | Meets F10/W10 without CRDTs. Two devices checking in on the same day surface as a conflict, not two rows. A delete based on a stale revision becomes a conflict instead of destroying a newer edit. |
| D6 | On-device data encrypted at rest (AES-GCM) with a per-user key served at sign-in; the key is removed on sign-out | Makes W7's "keep encrypted local data until the next sign-in by the same account" real. While signed in, the key sits next to the data, so protection is limited (stated in the UI). |
| D7 | Sign-out while offline is remembered and completed before the old session can be reused | Found by an e2e test: otherwise the old server session silently returned on reconnect. |
| D8 | Rules-based reflection (keyword lexicon for emotion and themes) works without P1 consent; P1 governs only sending text to an AI provider | "Everything works with AI switched off" (principle 2). Rules run on our own server; nothing leaves it. |
| D9 | Emotion items in About me are created only when the user confirms or corrects; themes are created as "possible" | A correction always outranks an inference by construction. Removed topics are stored as suppressions and never re-inferred. |
| D10 | Purpose P4 = "Sharing with professionals" | Plan v1 names P1–P4 but defines only P1–P3. Revoking P4 blocks every pack immediately. |
| D11 | Share-pack expiry default 7 days after the session end (1–30 configurable); snapshot is frozen JSON; check-in notes are not included | F07 example shares scores, not private notes. |
| D12 | Chat risk check applies to the new message only; earlier crisis messages are excluded from AI context | Found by the N08 run: checking the whole history forced help cards on later unrelated messages and masked a missed phrase. |
| D13 | The deterministic phrase list was extended with common indirect warning signs after the first N08 run (0/20 indirect detected) | Safety benefit outweighs over-triggering (accepted risk in F01). The post-tuning indirect rate is optimistic and labelled so. |
| D14 | Sounds are synthesised in the browser (white, pink, brown noise, waves, hum) and recorded as CC0 "generated" | No third-party audio to license; works offline. |
| D15 | Quotes are original lines written for this demo ("App library (original)") | Avoids misattributed quotations. |
| D16 | Reminders fire only while the app is open (no push service) | No server push infrastructure in a ₹0 local demo. Text is always "Time for your check-in". |
| D17 | Session secret: from `SESSION_SECRET` if set, otherwise generated once and stored in the database | `docker compose up` needs no manual `.env`, and sign-ins survive restarts. |
| D18 | Report window: the 7 days ending today if today has a check-in, otherwise ending yesterday | Avoids counting today as "missing" before the user has had a chance to check in. |
| D19 | Events API returns all active listings; filtering by city/radius happens only in the browser | Location never reaches the server (F05, R02). |
| D20 | "AI can optionally ask follow-up questions" in guided discovery, and using user remarks for AI personalisation, were not built | Both are optional in Plan v1; P2 personalisation uses goals and confirmed About me items only. |
| D21 | Gemini default model `gemini-2.5-flash` via REST `generateContent` with `x-goog-api-key` | Configurable (`GEMINI_MODEL`). Current free-tier model names, limits and terms are unverified (v2 §4). |
| D22 | Compose binds the app to `127.0.0.1:3000` | A local demo should not be reachable from the LAN. |
| D23 | Interpreted "1 day" (I02) and "adapt to all" (I01) as Plan v2 did | The authorisation message asked for the full T0–T5 scope, so the timeline concern no longer applies. |
| D24 | Built backlog items N09 and N10 and the `local` adapter after the baseline | Small, testable here, and named in the plans. N11 (WHO-5) stays deferred: its licence is unverified. |
| D25 | N10 trusted contact lives only in this device's encrypted store, not on the server | Plan v1 flags the number as sensitive; nothing needs it server-side. It must be re-entered on each device. |
| D26 | `local` mode defaults to `llama3.2:3b` at `http://127.0.0.1:11434` (`host.docker.internal` from Docker) and uses Ollama's `format: json` | Fits the measured 8 GB laptop (v1 §0.2). Model choice is configurable and its quality is unmeasured. |
| D27 | Flutter for the clients: an Android app for patients and a web app at `/staff/` for therapists and admins, from one project with two entry points | Chosen by the project owner. No patient code ships to browsers. The Express API is unchanged, because it holds the consent, safety and deletion rules. |
| D28 | The React app stays in the repository, working and tested | Chosen by the project owner. Cost: a new feature has to be built twice. Shared wording, activities and safety rules are generated from `shared/`, and a test fails if the Dart copies are out of date. |
| D29 | On Android, records are AES-GCM encrypted in SQLite and the key is in the Android Keystore; system backup is off | Stronger than D6: the key is not stored next to the data. |
| D30 | The phone reaches the server over USB (`adb reverse`) or an emulator | Keeps D22: the server stays private to the laptop. |
| D31 | Android reminders are local notifications for the next 14 days, renewed whenever the app opens | Arrive with the app closed and need no push service. They stop by themselves when the app is no longer used. |
| D32 | Share packs in the staff app are drawn on a canvas, not selectable, and the page prints blank | Discourages copying. It does not prevent screenshots. |
| D33 | `/staff/` has its own content security policy, which allows WebAssembly and inline styles | The Flutter engine needs both. `/` and `/api` keep the strict policy. |
