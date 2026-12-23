# Mindful (DEMO)

A local, offline-first wellness companion for adults in India, demonstrated entirely on synthetic data. One Express API backed by PostgreSQL serves one Flutter codebase in three forms, with an optional AI layer that is off by default:

| Client | For | Where |
| --- | --- | --- |
| Patient web app (Flutter) | Patients, in a browser, including offline | <http://localhost:3000> |
| Android app (Flutter) | Patients, including offline | An APK that reaches the server over USB |
| Staff web app (Flutter) | Therapists and admins, on a PC | <http://localhost:3000/staff/> |

The earlier React web app has been retired; its code is kept on the `react-pwa` branch.

> **This is a demo, not a service.** Every account and record is synthetic and labelled DEMO. It is not a medical service and nobody monitors it. Real use is blocked until clinical, legal and security review has happened. In an emergency call 112; for mental-health support call Tele-MANAS on 14416.

## Contents

- [Themes](#themes)
- [Architecture](#architecture)
- [Core features](#core-features)
- [Privacy management](#privacy-management)
- [Technology](#technology)
- [Quick start](#quick-start)
- [Android app](#android-app)
- [Demo accounts](#demo-accounts)
- [Configuration](#configuration)
- [Development](#development)
- [Testing](#testing)
- [Data management](#data-management)
- [Project structure](#project-structure)
- [Status and limitations](#status-and-limitations)
- [Documentation](#documentation)

## Themes

The project is built around five promises. Each one shapes code, not only wording.

| Theme | What it means in the app |
| --- | --- |
| Help is always one tap away | A red Help button on every patient page, working offline and signed out. Tele-MANAS (14416) and 112 are the default route |
| Private by default | No consent means no AI and no sharing. Data stays on the device and a local server; there is no cloud |
| AI is optional and off by default | Every feature works on fixed rules. AI is used only after a per-purpose opt-in |
| Honest about bad weeks | The weekly report does not cheer a hard week, and quotes are suppressed on hard days |
| Missing data is never invented | Gaps in charts and reports are shown and stated as gaps |

The visual theme is a calm, light palette (soft off-white background, deep green brand colour, red reserved for Help and danger), defined once in `flutter_app/lib/core/theme.dart` and used by all three apps. Touch targets are at least 48 px, motion follows the system's reduced-motion setting, and every screen carries a DEMO label while synthetic data is in use. There is no dark mode.

## Architecture

```text
 Android app (Flutter)        Patient web app (Flutter web)      Staff web app (Flutter web)
 encrypted SQLite + outbox     encrypted SQLite (WASM) + outbox   therapists and admins
          \                              |                              /
           \____________ HTTPS/JSON, session cookie, CSRF header ______/
                                         |
                         Express 5 API (server/), Zod on every body
     auth + roles | consent ledger | sync + records | wellbeing | sessions + share packs | admin
                                         |                         \
                                  PostgreSQL 16                  AI gateway (server/ai/)
                     users, records (JSONB), consent events,     off | Gemini | Ollama
                     share packs, view log, audit log, sessions
```

- **One patient app, two platforms.** `flutter_app/lib/patient/` runs on Android and in the browser. `platform.dart` picks the few parts that differ: the storage engine, exports, reminders and wording.
- **Offline first.** Clients write to an encrypted local store first; an outbox sends idempotent changes to `/api/sync` with a base revision. Retries never duplicate data, and concurrent edits come back as explicit conflicts with both versions.
- **Safety before intelligence.** `shared/safety.ts` is one pure rule set, used by the server and, as generated Dart in `shared_data.g.dart`, by the Flutter apps. It runs on every chat message before any AI and replaces the reply with a fixed help card when it finds risk.
- **One AI gateway.** The only place that calls a provider. It checks consent before the call and before saving the result, strips identifiers, wraps user text as untrusted data, enforces a JSON schema, filters unsafe output and falls back to rules after a timeout.
- **Least-privilege roles.** `requireRole` guards every router. Professionals see only their own clients, and only through share packs. Admin routes select no user-content columns.
- **One deployment.** Docker Compose runs the API and the database on one machine, bound to `127.0.0.1`. The planned next step is a self-hosted edge box (Raspberry Pi 5 class) on a clinic or campus network.

## Core features

### For users

| Area | What it does |
| --- | --- |
| Today (check-in) | Short adaptive daily check-in (five core ratings, optional extras), a daily exercise and habit ticks |
| Journal | Offline-first entries with conflict handling; optional, correctable AI reflection per entry, marked "possible" |
| Activities | Paced breathing, synthesised sounds, a focus game and a thought record, with optional before and after mood taps |
| Chat | Scoped companion labelled "AI, not a person. Not monitored."; the fixed risk check runs first and shows a help card when needed |
| Dashboard | Honest weekly report, a 28-day chart with gaps for missing days, "what helps me" and a quote that steps aside on hard days |
| Events | Curated local events, filtered by city or by a rounded location on the device only |
| Sessions | Request-based booking with verified professionals; frozen, expiring and revocable share packs with a view log |
| Reminders | Daily check-in reminder; on Android it also arrives when the app is closed |
| Help | Always available, including offline, with an optional trusted-person shortcut stored only on the device |

### For professionals and administrators

| Role | What it does |
| --- | --- |
| Professional | Manage profile, availability and bookings; read active share packs; write shared remarks and private notes |
| Admin | Verify professionals and manage events, quotes and exercises; never receives user content |

## Privacy management

| Control | How it works |
| --- | --- |
| Consent centre | Four purposes, each off until the user turns it on: P1 journal reflection with AI, P2 personalisation with AI, P3 chat with AI, P4 sharing with professionals. Each change is appended to a ledger that a database trigger keeps append-only; the latest entry wins and withdrawal takes effect at once |
| Share packs | The user picks the date range and sections. The pack is a frozen snapshot that expires (by default 7 days after the session) and can be revoked; turning P4 off blocks every pack. Every professional view is logged and shown to the user |
| About me | Everything the app has learned about the user, with its source. Each item can be confirmed, corrected or removed, and a removed item is not inferred again |
| Derived-data deletion | Deleting a record also deletes what was derived from it, such as reflections and About me sources. The app warns when the record is in an active share pack |
| Export | Full download as JSON or PDF (`/api/account/export.json`, `/api/account/export.pdf`) |
| Account deletion | Removes the account and its data from the live database at once. Copies in backups made earlier remain until those backups are rotated out, and the app says so |
| On-device encryption | AES-GCM with a per-account key that is removed at sign-out. Android keeps the key in the Android Keystore. The browser keeps the data in SQLite (WebAssembly) on IndexedDB and the key in its own site storage, as the retired React app did. That stops casual reading of the stored data, but not someone who has the unlocked browser profile |
| App lock | Optional PIN, hashed with PBKDF2 inside the encrypted store; locks at start and after 5 minutes in the background. A forgotten PIN means signing in again |
| Location | Events use a city picker or a rounded location filtered on the device; location is never sent to the server |
| AI data handling | Identifiers are stripped before any provider call. `AI_MODE=local` keeps all text on the machine |

## Technology

| Layer | Choice |
| --- | --- |
| Language | TypeScript (Node.js 22 or later) |
| Server | Express 5, Zod, express-session, Helmet |
| Database | PostgreSQL 16 |
| Apps | Flutter 3.50.4 for Android and the web; encrypted SQLite on Android and, through WebAssembly, in the browser; a service worker keeps the patient web app working offline |
| AI (optional) | Google Gemini or a local Ollama model, behind a single gateway |
| Testing | Vitest, Supertest, Playwright, flutter_test, Android emulator |
| Delivery | Docker Compose, GitHub Actions |

## Quick start

Requirement: Docker with Compose v2.

```bash
docker compose up --build
```

Open <http://localhost:3000> as a patient, or <http://localhost:3000/staff/> as a therapist or admin. The first start creates the database, applies migrations and loads the demo data. Later starts keep all data in the `pgdata` volume. The port is bound to `127.0.0.1` only.

To stop, press `Ctrl+C` or run the command below. Data is kept.

```bash
docker compose down
```

## Android app

Each CI run on GitHub builds the APK. Open the latest run of the `flutter-port` branch and download the `mindful-patient-apk` artifact. To build it yourself instead, you need Flutter 3.50.4 and the Android SDK:

```bash
cd flutter_app && flutter build apk --release
```

The file is written to `flutter_app/build/app/outputs/flutter-apk/app-release.apk`. It is signed with a debug key, so it is for this demo only.

To run it, start the server, turn on USB debugging on the phone and connect the cable. An emulator works the same way. Let the phone reach the server on this computer (repeat this after reconnecting the cable):

```bash
adb reverse tcp:3000 tcp:3000
```

```bash
adb install -r app-release.apk
```

The first sign-in needs the connection. After that you can unplug: check-ins, journal, habits and activities are saved on the phone and sync when it is connected again. The dashboard, exercise, events and sessions show the last saved copy. Chat, booking and sharing need the connection.

For a server at another address, build with `--dart-define=SERVER=https://...`.

### Without a cable: the hosted demo

`render.yaml` sets up the server and its database on [Render](https://render.com) (free plan, synthetic data only):

1. Sign in to Render with GitHub and choose **New → Blueprint**.
2. Pick this repository and the `feature/aquarium-yoga-books-and-hosting` branch, then **Apply**. The first build takes about 15 minutes; the server creates its tables and demo accounts itself.
3. Open `https://mindful-hacksprint.onrender.com/api/health`. If Render gave the service another address, set it as the repository variable `HOSTED_SERVER` (Settings → Secrets and variables → Actions → Variables) and re-run CI.
4. From the latest CI run, download `mindful-hosted-apk` and install `mindful-hosted.apk` on the phone (allow installs from this source when asked).

The free server sleeps after 15 minutes without use, so the first sign-in after a break can take about a minute. The free database is deleted after 30 days.

## Demo accounts

All accounts are synthetic. New users and professionals can also register from the sign-in page.

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| User | `asha@demo.local` | `DemoUser#2026` | Rich history, a worsening last week, a past session and a share pack |
| User | `ravi@demo.local` | `DemoUser#2026` | For cross-account checks |
| Professional | `dr.meera@demo.local` | `DemoPro#2026` | Verified clinical psychologist |
| Admin | `admin@demo.local` | `DemoAdmin#2026` | |
| Professionals | `dr.arjun@demo.local`, `neha.counsel@demo.local`, `pending.pro@demo.local` | `Synthetic#2026` | |
| Users | `synthetic01@demo.local` to `synthetic48@demo.local` | `Synthetic#2026` | |

A guided demonstration is in [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md).

## Configuration

All settings are optional. For Docker, put them in a `.env` file next to `docker-compose.yml`; see [.env.example](.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `AI_MODE` | `off` | `off` (fixed rules only), `gemini` or `local` |
| `GEMINI_API_KEY` | empty | Key from Google AI Studio |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model |
| `OLLAMA_URL` | see below | Ollama address |
| `OLLAMA_MODEL` | `llama3.2:3b` | Ollama model |
| `SESSION_SECRET` | generated | At least 32 characters; generated and stored in the database if empty |

`OLLAMA_URL` defaults to `http://host.docker.internal:11434` under Docker and `http://127.0.0.1:11434` otherwise.

The following apply only when running without Docker.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://mh:mh@127.0.0.1:5433/mh` | PostgreSQL connection |
| `PORT` | `3000` | HTTP port |
| `AI_TIMEOUT_MS` | `10000` | Time before an AI call falls back to rules |
| `SECURE_COOKIES` | `false` | Set to `true` when served over HTTPS |

### AI modes

Every feature works with AI off. Each user must also opt in per purpose in the consent centre.

**Gemini.** Set `AI_MODE=gemini` and `GEMINI_API_KEY`. Use synthetic data only: the terms of the unpaid tier may let Google use inputs. Without a key the app reports that Gemini is not configured and continues on rules.

**Local.** Install [Ollama](https://ollama.com), pull the model and set `AI_MODE=local`. No data is sent to the internet.

```bash
ollama pull llama3.2:3b
```

In both modes the fixed safety rules run before the model and an output filter runs after it. Run the evaluation set against a provider before relying on it (this needs a reachable database):

```bash
AI_MODE=local npm run eval:ai
```

## Development

Requirements: Node.js 22 or later and a PostgreSQL 16 server.

```bash
npm ci
```

```bash
export DATABASE_URL=postgres://mh:mh@127.0.0.1:5433/mh
```

Production build and start:

```bash
npm run build && npm start
```

For live reload of everything at once (the database in Docker on port 5433, the API, the Flutter patient web app on port 5173 and, when `adb devices` lists a phone or emulator, the Flutter app on it), run:

```bash
scripts/dev.sh
```

The staff app at <http://localhost:3000/staff/> is a release build; the script rebuilds it first when it is missing or older than the Flutter code. Use `PORT=3001 scripts/dev.sh` when port 3000 is taken. `Ctrl+C` stops what the script started.

To run the parts yourself instead, use two terminals. The second runs the Flutter patient web app with hot reload on port 5173 and passes `/api` on to port 3000 (set `PORT` if the API is elsewhere).

```bash
npm run dev:server
```

```bash
npm run dev:web
```

The Flutter apps are in `flutter_app/`. To serve the release builds of both web apps (the patient app at `/`, the staff app at `/staff/`) from `npm start` or `npm run dev:server`, build them first:

```bash
npm run build:web
```

`npm run flutter:shared` regenerates the Dart copies of the shared wording and safety rules after a change in `shared/`.

## Testing

Create the two test databases once. The tests wipe and re-seed them.

```bash
psql postgres://mh:mh@127.0.0.1:5433/mh -c "create database mh_test" -c "create database mh_e2e"
```

| Command | What it runs |
| --- | --- |
| `npm run typecheck` | Type check for the server, scripts and tests |
| `npm test` | Unit and integration tests, including the safety evaluation set |
| `cd flutter_app && flutter test` | Flutter unit and screen tests |
| `npm run build && npm run test:flutter-live` | The Android app's own sync code against a real server and database |
| `npm run build && npm run build:web && npm run test:e2e` | End-to-end tests of both Flutter web apps, including offline use of the patient app |
| `scripts/phone-test.py <apk> <folder>` | The release APK on an emulator: offline, killed, restarted, synced, reminded. Changes the device clock, so never run it on your own phone |
| `npm run load:check` | 50 concurrent synthetic users against `BASE_URL` (default `http://localhost:3000`) |

The end-to-end tests need Playwright's Chromium:

```bash
npx playwright install chromium
```

Continuous integration runs all of these, except the load check, on every push and pull request. It also builds the APK and the Docker image.

## Data management

| Command | Effect |
| --- | --- |
| `scripts/backup.sh` | Writes a backup to `backups/`; safe |
| `scripts/restore.sh backups/<file>.sql --yes` | **Destructive:** replaces all data with the backup |
| `scripts/reset-demo.sh --yes` | **Destructive:** wipes the database and re-creates the demo data |

These scripts act on the Docker deployment. Normal startup never deletes data.

## Project structure

| Path | Contents |
| --- | --- |
| `server/` | Express API: authorization, consent ledger, derived-data deletion, routes |
| `server/ai/` | AI gateway, Gemini and Ollama adapters, rules |
| `server/db/` | Migrations, seed and reset |
| `shared/` | Safety pre-filter, wording rules, schemas, help content and geography, used by the server and copied into Dart for the apps |
| `flutter_app/` | Flutter apps: `lib/patient/` (Android and web), `lib/staff/` (web) and `lib/core/` (shared by both); `web/` holds the web shell, the offline service worker and SQLite for the browser |
| `tests/` | `unit/`, `integration/`, `e2e/` and `eval/` |
| `scripts/` | Dev launchers, web build, backup, restore, reset, evaluation, load and phone-test scripts |
| `docs/` | Requirements, decisions, threat model, security review and walkthrough |

## Status and limitations

The planned demo scope is implemented. The WHO-5 questionnaire and database row-level security are deferred. Test results are recorded in [PROGRESS.md](PROGRESS.md).

- Live Gemini calls and a real Ollama model have not been verified; both adapters are tested against fakes.
- Operators with database access can read content; privacy relies on application rules, not server-side encryption.
- Rule-based crisis detection misses much indirect phrasing. The Help button is always visible.
- In the web app, reminders work only while a Mindful tab is open. In the Android app they also arrive when it is closed, and stop after two weeks without opening it.
- The web app works offline only after one visit online, and only in a browser that allows service workers (localhost, or HTTPS elsewhere).
- The apps sync only while they are open.
- There is no iOS app and no Play Store release.
- There is no password reset.
- Helpline numbers, thresholds and crisis wording need professional review before any release.

## Documentation

| Document | Subject |
| --- | --- |
| [Requirements](docs/REQUIREMENTS.md) | Requirement-by-requirement status and evidence |
| [Decisions](docs/DECISIONS.md) | Design decisions and assumptions |
| [Threat model](docs/THREAT_MODEL.md) | Threats and mitigations |
| [Security review](docs/SECURITY_REVIEW.md) | Security self-review |
| [Demo walkthrough](docs/DEMO_WALKTHROUGH.md) | Click-by-click demonstration |
| [Progress](PROGRESS.md) | Status, test results and known limitations |
