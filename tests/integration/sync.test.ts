import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { makeApp, newUser, today, type Client } from './helpers.js';
import { checkinId } from '../../shared/ids.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());

const journal = (body: string) => ({ title: 't', body, written_at: new Date().toISOString() });
const push = (c: Client, changes: unknown[]) => c.post('/api/sync/push', { changes });
const change = (id: string, base_rev: number, data: unknown, kind = 'journal', deleted = false) => ({ change_id: randomUUID(), id, kind, base_rev, data, deleted });

describe('offline sync (F10)', () => {
  it('applies a new record and pulls it back', async () => {
    const { c } = await newUser(app);
    const id = randomUUID();
    const r = await push(c, [change(id, 0, journal('hello offline'))]);
    expect(r.body.results[0]).toMatchObject({ status: 'applied', rev: 1 });
    const pull = await c.get('/api/sync/pull?since=0');
    expect(pull.body.records.find((x: any) => x.id === id).data.body).toBe('hello offline');
  });

  it('is idempotent: sending the same batch twice gives one row per revision (W10)', async () => {
    const { c, id: uid } = await newUser(app);
    const id = randomUUID();
    const batch = [change(id, 0, journal('once')), { ...change(id, 1, journal('twice')) }];
    const a = await push(c, batch);
    const b = await push(c, batch);
    expect(a.body.results.map((x: any) => x.status)).toEqual(['applied', 'applied']);
    expect(b.body.results.map((x: any) => x.status)).toEqual(['duplicate', 'duplicate']);
    const rows = await pool.query('select rev, data from records where user_id = $1', [uid]);
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ rev: 2, data: { body: 'twice' } });
    const cf = await pool.query('select count(*)::int n from conflicts where user_id = $1', [uid]);
    expect(cf.rows[0].n).toBe(0);
  });

  it('keeps both versions when two devices edit the same entry, and the user chooses', async () => {
    const { c, id: uid } = await newUser(app);
    const id = randomUUID();
    await push(c, [change(id, 0, journal('original'))]);
    const dev1 = await push(c, [change(id, 1, journal('edited on phone'))]);
    const dev2 = await push(c, [change(id, 1, journal('edited on laptop'))]);
    expect(dev1.body.results[0].status).toBe('applied');
    expect(dev2.body.results[0].status).toBe('conflict');
    const pull = await c.get('/api/sync/pull?since=0');
    const cf = pull.body.conflicts.find((x: any) => x.record_id === id);
    expect(cf.data.body).toBe('edited on laptop');
    expect(cf.server_data.body).toBe('edited on phone');
    expect((await c.post(`/api/sync/conflicts/${cf.id}/resolve`, { choice: 'mine' })).status).toBe(200);
    const rec = await pool.query('select rev, data from records where id = $1 and user_id = $2', [id, uid]);
    expect(rec.rows[0]).toMatchObject({ rev: 3, data: { body: 'edited on laptop' } });
    expect((await c.post(`/api/sync/conflicts/${cf.id}/resolve`, { choice: 'mine' })).status).toBe(404);
  });

  it('concurrent pushes of the same batch (two tabs, or a retry racing the original) never fail and store one row', async () => {
    const { c, id: uid } = await newUser(app);
    const batch = Array.from({ length: 5 }, () => change(randomUUID(), 0, journal('raced')));
    const results = await Promise.all([push(c, batch), push(c, batch), push(c, batch)]);
    for (const r of results) expect(r.status).toBe(200);
    const statuses = results.flatMap((r) => r.body.results.map((x: any) => x.status));
    expect(statuses.filter((s) => s === 'applied')).toHaveLength(5);
    expect(statuses.filter((s) => s === 'duplicate')).toHaveLength(10);
    expect((await pool.query('select count(*)::int n from records where user_id = $1', [uid])).rows[0].n).toBe(5);
  });

  it('two devices checking in offline on the same day collide on the deterministic id', async () => {
    const { c, id: uid } = await newUser(app);
    const id = checkinId(uid, today());
    const ci = (mood: number) => ({ day: today(), mood, energy: 3, stress: 3, anxiety: 3, motivation: 3 });
    expect((await push(c, [change(id, 0, ci(4), 'checkin')])).body.results[0].status).toBe('applied');
    expect((await push(c, [change(id, 0, ci(2), 'checkin')])).body.results[0].status).toBe('conflict');
  });

  it('rejects a check-in whose id does not match its day, and invalid data', async () => {
    const { c } = await newUser(app);
    const r = await push(c, [change(randomUUID(), 0, { day: today(), mood: 3, energy: 3, stress: 3, anxiety: 3, motivation: 3 }, 'checkin'), change(randomUUID(), 0, { day: today(), mood: 9 }, 'checkin')]);
    expect(r.body.results.map((x: any) => x.status)).toEqual(['invalid', 'invalid']);
  });

  it('propagates deletions as tombstones and flags edits to deleted records', async () => {
    const { c } = await newUser(app);
    const id = randomUUID();
    await push(c, [change(id, 0, journal('to delete'))]);
    const cursor = (await c.get('/api/sync/pull?since=0')).body.cursor;
    expect((await push(c, [change(id, 1, undefined, 'journal', true)])).body.results[0].status).toBe('applied');
    const pull = await c.get(`/api/sync/pull?since=${cursor}`);
    expect(pull.body.tombstones.map((t: any) => t.id)).toContain(id);
    const late = await push(c, [change(id, 1, journal('edited offline before seeing the delete'))]);
    expect(late.body.results[0].status).toBe('conflict');
    const cf = (await c.get('/api/sync/pull?since=0')).body.conflicts.find((x: any) => x.record_id === id);
    expect(cf.reason).toBe('deleted_elsewhere');
  });

  it('a delete based on a stale revision does not destroy a newer edit', async () => {
    const { c, id: uid } = await newUser(app);
    const id = randomUUID();
    await push(c, [change(id, 0, journal('v1'))]);
    await push(c, [change(id, 1, journal('v2 from other device'))]);
    expect((await push(c, [change(id, 1, undefined, 'journal', true)])).body.results[0].status).toBe('conflict');
    expect((await pool.query('select 1 from records where id = $1 and user_id = $2', [id, uid])).rows).toHaveLength(1);
  });

  it('limits active habits to three', async () => {
    const { c } = await newUser(app);
    const r = await push(c, [1, 2, 3, 4].map((i) => change(randomUUID(), 0, { name: `h${i}` }, 'habit')));
    expect(r.body.results.map((x: any) => x.status)).toEqual(['applied', 'applied', 'applied', 'invalid']);
  });

  it('stamps each record with the consent version at sync time', async () => {
    const { c, id: uid } = await newUser(app);
    await c.post('/api/consents', { purpose: 'P4_sharing', granted: true });
    const id = randomUUID();
    await push(c, [change(id, 0, journal('stamped'))]);
    const r = await pool.query('select consent_version from records where id = $1 and user_id = $2', [id, uid]);
    expect(r.rows[0].consent_version).toBe(1);
  });
});
