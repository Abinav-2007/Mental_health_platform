import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { seedBase } from './db/seed.js';
import { createApp } from './app.js';

const cfg = loadConfig();
const pool = createPool(cfg.databaseUrl);

// Wait for Postgres (docker compose may start us first), then migrate and seed if empty. Never resets data.
for (let i = 0; ; i++) {
  try { await pool.query('select 1'); break; } catch (e) {
    if (i >= 30) throw e;
    console.log('waiting for database...');
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const applied = await migrate(pool);
if (applied.length) console.log(`migrations applied: ${applied.join(', ')}`);
if (process.env.SEED_ON_START !== 'false') await seedBase(pool, { log: console.log });

if (!cfg.sessionSecret) {
  await pool.query(`insert into app_secrets (name, value) values ('session', $1) on conflict (name) do nothing`, [randomBytes(48).toString('base64')]);
  cfg.sessionSecret = (await pool.query(`select value from app_secrets where name = 'session'`)).rows[0].value;
}

const here = path.dirname(fileURLToPath(import.meta.url));
// Built by scripts/build-web.sh into dist/, next to the compiled server; `tsx watch` runs from server/ and uses ../dist.
const dist = path.basename(path.resolve(here, '../..')) === 'dist' ? path.resolve(here, '../..') : path.resolve(here, '../dist');
const webDir = process.env.WEB_DIR ?? path.join(dist, 'web');
const staffDir = process.env.STAFF_DIR ?? path.join(dist, 'staff');
const { app, gateway } = createApp(pool, cfg, { webDir, staffDir });
app.listen(cfg.port, () => {
  console.log(`Demo running at http://localhost:${cfg.port}  (AI: ${JSON.stringify(gateway.status())})`);
});
