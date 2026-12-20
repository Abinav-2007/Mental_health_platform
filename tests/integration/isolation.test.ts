import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { login, makeApp, newUser, type Client } from './helpers.js';
import { DEMO_ACCOUNTS } from '../../server/db/seed.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());

let A: { c: Client; id: string }, B: { c: Client; id: string };
const entryId = randomUUID();
const SECRET = 'cross-account-secret-7731';

beforeAll(async () => {
  A = await newUser(app); B = await newUser(app);
  await A.c.post('/api/sync/push', { changes: [{ change_id: randomUUID(), id: entryId, kind: 'journal', base_rev: 0, data: { title: 'mine', body: `${SECRET} exams`, written_at: new Date().toISOString() } }] });
  await A.c.post(`/api/journal/${entryId}/reflect`);
  await A.c.post('/api/chat', { text: `${SECRET} hello` });
});

describe('cross-account isolation', () => {
  it("B's pull never contains A's records", async () => {
    const r = await B.c.get('/api/sync/pull?since=0');
    expect(JSON.stringify(r.body)).not.toContain(SECRET);
  });
  it("B cannot overwrite or delete A's record by guessing its id", async () => {
    const w = await B.c.post('/api/sync/push', { changes: [{ change_id: randomUUID(), id: entryId, kind: 'journal', base_rev: 1, data: { title: 'x', body: 'hijack', written_at: new Date().toISOString() } }] });
    const d = await B.c.post('/api/sync/push', { changes: [{ change_id: randomUUID(), id: entryId, kind: 'journal', base_rev: 1, deleted: true }] });
    expect(w.body.results[0].status).toBe('invalid');
    expect(d.body.results[0].status).toBe('invalid');
    const rec = await pool.query('select data from records where id = $1', [entryId]);
    expect(rec.rows[0].data.body).toContain(SECRET);
  });
  it("B cannot replay A's change id", async () => {
    const cid = (await pool.query('select change_id from applied_changes where user_id = $1 limit 1', [A.id])).rows[0].change_id;
    const r = await B.c.post('/api/sync/push', { changes: [{ change_id: cid, id: randomUUID(), kind: 'journal', base_rev: 0, data: { title: '', body: 'x', written_at: new Date().toISOString() } }] });
    // Same change id but a different owner: applied as B's own change, never returning A's result.
    expect(r.status).toBe(200);
    expect(r.body.results[0].status).toBe('applied');
    expect(JSON.stringify(r.body)).not.toContain(entryId);
  });
  it("B cannot reflect on, see reflections of, or touch the About me of A", async () => {
    expect((await B.c.post(`/api/journal/${entryId}/reflect`)).status).toBe(404);
    expect(JSON.stringify((await B.c.get('/api/reflections')).body)).not.toContain(entryId);
    const items = await pool.query('select id from profile_items where user_id = $1', [A.id]);
    expect(items.rows.length).toBeGreaterThan(0);
    expect((await B.c.patch(`/api/profile/${items.rows[0].id}`, { label: 'hacked' })).status).toBe(404);
    expect((await B.c.del(`/api/profile/${items.rows[0].id}`)).status).toBe(404);
    const refl = await pool.query('select id from reflections where user_id = $1', [A.id]);
    expect((await B.c.patch(`/api/reflections/${refl.rows[0].id}`, { emotion_status: 'dismissed' })).status).toBe(404);
  });
  it("B's chat and export contain nothing of A's", async () => {
    expect(JSON.stringify((await B.c.get('/api/chat')).body)).not.toContain(SECRET);
    expect(JSON.stringify((await B.c.get('/api/account/export.json')).body)).not.toContain(SECRET);
  });
  it("B cannot see A's share packs or bookings", async () => {
    const asha = await login(app, DEMO_ACCOUNTS.user.email, DEMO_ACCOUNTS.user.password);
    const packs = (await asha.c.get('/api/share-packs')).body.packs;
    const bookings = (await asha.c.get('/api/bookings')).body.bookings;
    expect((await B.c.get(`/api/share-packs/${packs[0].id}`)).status).toBe(404);
    expect((await B.c.post(`/api/share-packs/${packs[0].id}/revoke`)).status).toBe(404);
    expect((await B.c.post(`/api/bookings/${bookings[0].id}/cancel`)).status).toBe(404);
    expect((await B.c.post(`/api/bookings/${bookings[0].id}/remarks`, { body: 'x' })).status).toBe(404);
    expect((await B.c.get('/api/share-packs')).body.packs).toHaveLength(0);
  });
  it('a professional without a booking cannot open a pack, and cannot search users', async () => {
    const other = await login(app, 'dr.arjun@demo.local', 'Synthetic#2026');
    const asha = await login(app, DEMO_ACCOUNTS.user.email, DEMO_ACCOUNTS.user.password);
    const pack = (await asha.c.get('/api/share-packs')).body.packs[0];
    expect((await other.c.get(`/api/pro/share-packs/${pack.id}`)).status).toBe(404);
    expect((await other.c.get('/api/pro/share-packs')).body.packs).toHaveLength(0);
    for (const p of ['/api/users', '/api/pro/users', '/api/pro/search?q=asha']) expect([403, 404]).toContain((await other.c.get(p)).status);
  });
});
