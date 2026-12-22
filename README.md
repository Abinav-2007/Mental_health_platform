# Mindful (DEMO)

A local, synthetic-data demonstration of a wellness companion for adults in India, built to the Plan v2 baseline (Option A: one TypeScript app, PostgreSQL, offline-first PWA, AI gateway with `off` / `gemini` / `local` modes).

**This is a demo, not a service.** Every account and record is synthetic and labelled DEMO. Nobody monitors it. Real users stay blocked until clinical, legal and security review (L01–L04) has happened. In an emergency call 112; for mental-health support call Tele-MANAS 14416.

## Start it

Requirements: Docker with Compose v2. Nothing else; ₹0; no cloud.

```bash
docker compose up --build
```

Then open <http://localhost:3000>. The first start creates the database, applies migrations and loads the synthetic demo data (about 10 seconds). Later starts keep all data (stored in the `pgdata` Docker volume). The port is bound to `127.0.0.1` only.

Stop with `Ctrl+C`, or `docker compose down` (data is kept).

### Demo accounts (synthetic)

| Role | Email | Password |
| --- | --- | --- |
| User (rich history, a worsening last week, a past session and a share pack) | `asha@demo.local` | `DemoUser#2026` |
| Second user (for cross-account checks) | `ravi@demo.local` | `DemoUser#2026` |
| Professional (verified clinical psychologist) | `dr.meera@demo.local` | `DemoPro#2026` |
| Admin | `admin@demo.local` | `DemoAdmin#2026` |
| Other professionals and 48 synthetic users | `dr.arjun@demo.local`, `neha.counsel@demo.local`, `pending.pro@demo.local`, `synthetic01@demo.local` … `synthetic48@demo.local` | `Synthetic#2026` |

You can also register new users and professionals from the sign-in page.

The full click-by-click demonstration is in [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md).

### Destructive commands (never run by normal startup)

```bash
scripts/reset-demo.sh --yes
```
Wipes the demo database and re-creates the synthetic data.

```bash
scripts/backup.sh
```
Writes a logical backup to `backups/` (safe).

```bash
scripts/restore.sh backups/<file>.sql --yes
```
Replaces all current data with the backup.

## AI configuration

AI is **off** by default: every feature works with fixed rules (AI-off mode, N05). To try Google's Gemini free tier, create a `.env` file next to `docker-compose.yml` (see `.env.example`):

```
AI_MODE=gemini
GEMINI_API_KEY=your-key-from-google-ai-studio
```

Then run `docker compose up` again. The app shows a disclosure before first AI use and a permanent "AI: Gemini (free)" indicator. Each user must still opt in per purpose in the consent centre. **Use synthetic data only:** the unpaid tier's terms may let Google use inputs. Without a key, the app says "Gemini is not configured" and keeps working on rules. Before relying on a key, run the N08 evaluation set against it:

```bash
AI_MODE=gemini GEMINI_API_KEY=... DATABASE_URL=postgres://... npm run eval:ai
```

To keep everything on the laptop instead, install [Ollama](https://ollama.com), run `ollama pull llama3.2:3b`, and set `AI_MODE=local` in `.env` (Docker reaches Ollama at `host.docker.internal`; override with `OLLAMA_URL` / `OLLAMA_MODEL`). Nothing is sent to the internet in this mode. Small local models are not reliable for safety, so the fixed safety rules still run first and the output filter last; run `npm run eval:ai` with `AI_MODE=local` before relying on a model.

## Develop and test without Docker

Requires Node 22 and a PostgreSQL 16 server.

```bash
npm ci
```

```bash
export DATABASE_URL=postgres://mh:mh@127.0.0.1:5433/mh
```

```bash
npm run build && npm start
```

Or run `npm run dev:server` and `npm run dev:web` (Vite on :5173, proxying `/api`).

Tests (unit and integration use the `mh_test` database, end-to-end uses `mh_e2e`; both are wiped and re-seeded by the tests):

```bash
npm test
```

```bash
npm run test:e2e
```

Other checks: `npm run typecheck`, `npm run load:check` (50 concurrent synthetic users against `BASE_URL`, default `http://localhost:3000`), and `npx tsx scripts/walkthrough-smoke.ts` (drives the core walkthrough in a real browser against a running demo).

## Layout

| Path | What |
| --- | --- |
| `server/` | Express API: `authz.ts` (all authorization), `consent.ts` (ledger), `lineage.ts` (derived-data deletion), `ai/` (gateway, Gemini adapter, rules), `routes/`, `db/` (migrations, seed, reset) |
| `shared/` | Code used by server and browser: safety pre-filter, wording rules, schemas, help content, geo |
| `web/` | React PWA: `local.ts` (encrypted IndexedDB + outbox), `sync.ts` (sync engine), `session.tsx`, `lock.tsx`, `pages/` |
| `tests/` | `unit/`, `integration/` (real Postgres), `e2e/` (Playwright), `eval/` (N08 set and results) |
| `docs/` | Requirements checklist, decisions, threat model, security self-review, walkthrough |
| `PROGRESS.md` | Status, test results and known limitations |
