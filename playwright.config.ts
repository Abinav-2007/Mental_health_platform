import { defineConfig, devices } from '@playwright/test';

const PORT = 3200;
const DB = process.env.E2E_DATABASE_URL ?? 'postgres://mh:mh@127.0.0.1:5433/mh_e2e';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Fresh synthetic database for every run, then the production build. Requires `npm run build` first.
  webServer: {
    command: `npm run db:reset -- --yes && node dist/server/server/index.js`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: DB, PORT: String(PORT), AI_MODE: 'off', NODE_ENV: 'production', SESSION_SECRET: 'e2e-only-secret-e2e-only-secret-e2e-only' },
  },
});
