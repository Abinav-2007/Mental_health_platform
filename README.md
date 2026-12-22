# Mindful (DEMO)

A local, offline-first wellness companion for adults in India, demonstrated entirely on synthetic data. One Express API backed by PostgreSQL serves three clients, with an optional AI layer that is off by default:

| Client | For | Where |
| --- | --- | --- |
| Android app (Flutter) | Patients, including offline | An APK that reaches the server over USB |
| Staff web app (Flutter) | Therapists and admins, on a PC | <http://localhost:3000/staff/> |
| Original web app (React) | Everyone | <http://localhost:3000> |

> **This is a demo, not a service.** Every account and record is synthetic and labelled DEMO. It is not a medical service and nobody monitors it. Real use is blocked until clinical, legal and security review has happened. In an emergency call 112; for mental-health support call Tele-MANAS on 14416.

## Contents

- [Features](#features)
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

## Features

### For users

| Area | What it does |
| --- | --- |
| Check-in | Short adaptive daily check-in, daily exercise and habit ticks |
| Journal | Offline-first entries with conflict handling; optional, correctable reflection per entry |
| Activities | Breathing, sounds, focus game and thought record, with optional before and after mood taps |
| Chat | Scoped companion; a fixed-rule risk check runs first and shows a help card when needed |
| Dashboard | Weekly report, "what helps me" and a quote that is gentle on hard days |
| Events | Curated local events, filtered by city or rounded location on the device |
| Sessions | Request-based booking; frozen, expiring and revocable share packs; view log |
| Privacy | Consent centre, "About me" editing, JSON and PDF export, account deletion, app lock (PIN) |
| Help | Always available, including offline, with an optional trusted-person shortcut stored only on the device |

### For professionals and administrators

| Role | What it does |
| --- | --- |
| Professional | Manage availability and bookings, read active share packs, write shared remarks and private notes |
| Admin | Verify professionals and manage events and content; never receives user content |

## Technology

| Layer | Choice |
| --- | --- |
| Language | TypeScript (Node.js 22 or later) |
| Server | Express 5, Zod, express-session, Helmet |
| Database | PostgreSQL 16 |
| Android and staff web | Flutter 3.50.4; encrypted SQLite on Android, with the key in the Android Keystore |
| Original web app | React 19, React Router, Vite, installable PWA with encrypted IndexedDB |
| AI (optional) | Google Gemini or a local Ollama model, behind a single gateway |
| Testing | Vitest, Supertest, Playwright, axe, flutter_test, Android emulator |
| Delivery | Docker Compose, GitHub Actions |

## Quick start

Requirement: Docker with Compose v2.

```bash
docker compose up --build
```

Open <http://localhost:3000/staff/> as a therapist or admin, or <http://localhost:3000> for the original web app. The first start creates the database, applies migrations and loads the demo data. Later starts keep all data in the `pgdata` volume. The port is bound to `127.0.0.1` only.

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

For live reload, run these in two terminals. Vite serves on port 5173 and proxies `/api` to port 3000.

```bash
npm run dev:server
```

```bash
npm run dev:web
```

The Flutter apps are in `flutter_app/`. Build the staff web app before `npm start` to have it at `/staff/`:

```bash
npm run build:staff
```

`npm run flutter:shared` regenerates the Dart copies of the shared wording and safety rules after a change in `shared/`.

## Testing

Create the two test databases once. The tests wipe and re-seed them.

```bash
psql postgres://mh:mh@127.0.0.1:5433/mh -c "create database mh_test" -c "create database mh_e2e"
```

| Command | What it runs |
| --- | --- |
| `npm run typecheck` | Type check for web, server and tests |
| `npm test` | Unit and integration tests, including the safety evaluation set |
| `cd flutter_app && flutter test` | Flutter unit and screen tests |
| `npm run build && npm run test:flutter-live` | The Android app's own sync code against a real server and database |
| `npm run build && npm run build:staff && npm run test:e2e` | End-to-end and accessibility tests of both web apps |
| `scripts/phone-test.py <apk> <folder>` | The release APK on an emulator: offline, killed, restarted, synced, reminded. Changes the device clock, so never run it on your own phone |
| `npm run load:check` | 50 concurrent synthetic users against `BASE_URL` (default `http://localhost:3000`) |
| `npx tsx scripts/walkthrough-smoke.ts` | Core walkthrough in a real browser against a running demo |

The end-to-end and smoke tests need Playwright's Chromium:

```bash
npx playwright install chromium
```

Continuous integration runs all of these, except the load and smoke scripts, on every push and pull request. It also builds the APK and the Docker image.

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
| `shared/` | Safety pre-filter, wording rules, schemas, help content and geography, used by server and browser |
| `flutter_app/` | Flutter apps: `lib/patient/` (Android), `lib/staff/` (web) and `lib/core/` (shared by both) |
| `web/` | React PWA: encrypted local store, sync engine, app lock and pages |
| `tests/` | `unit/`, `integration/`, `e2e/` and `eval/` |
| `scripts/` | Backup, restore, reset, evaluation, load and smoke scripts |
| `docs/` | Requirements, decisions, threat model, security review and walkthrough |

## Status and limitations

The planned demo scope is implemented. The WHO-5 questionnaire and database row-level security are deferred. Test results are recorded in [PROGRESS.md](PROGRESS.md).

- Live Gemini calls and a real Ollama model have not been verified; both adapters are tested against fakes.
- Operators with database access can read content; privacy relies on application rules, not server-side encryption.
- Rule-based crisis detection misses much indirect phrasing. The Help button is always visible.
- In the React app, reminders work only while it is open. In the Android app they also arrive when it is closed, and stop after two weeks without opening it.
- The Android app syncs only while it is open.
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
