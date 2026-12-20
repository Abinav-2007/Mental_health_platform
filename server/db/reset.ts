// DESTRUCTIVE: wipes every table and re-creates the synthetic demo. Never run by normal startup.
import { createPool } from './pool.js';
import { loadConfig } from '../config.js';
import { migrate } from './migrate.js';
import { seedBase } from './seed.js';

if (!process.argv.includes('--yes')) {
  console.error('This deletes ALL data in the database. Re-run with --yes to confirm (npm run db:reset -- --yes).');
  process.exit(1);
}
const pool = createPool(loadConfig().databaseUrl);
try {
  await pool.query('drop schema public cascade; create schema public;');
  await migrate(pool);
  await seedBase(pool, { log: console.log });
  console.log('database reset complete');
} finally {
  await pool.end();
}
