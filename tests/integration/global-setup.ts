import { createPool } from '../../server/db/pool.js';
import { migrate } from '../../server/db/migrate.js';
import { seedBase } from '../../server/db/seed.js';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://mh:mh@127.0.0.1:5433/mh_test';

// Fresh schema + small synthetic seed once per run.
export default async function setup() {
  const pool = createPool(TEST_DB);
  await pool.query('drop schema public cascade; create schema public;');
  await migrate(pool);
  await seedBase(pool, { syntheticUsers: 2 });
  await pool.end();
}
