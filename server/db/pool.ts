import pg from 'pg';

// Return DATE columns as 'YYYY-MM-DD' strings, not local-midnight Date objects.
pg.types.setTypeParser(1082, (v) => v);
// bigint counts/sequences fit in JS numbers for this app's scale.
pg.types.setTypeParser(20, (v) => Number(v));

export type Pool = pg.Pool;
export type Db = pg.Pool | pg.PoolClient;

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({ connectionString, max: 10 });
}

export async function tx<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
