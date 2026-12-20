import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { login, makeApp, newUser, today } from './helpers.js';
import { DEMO_ACCOUNTS } from '../../server/db/seed.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());

const push = (c: any, changes: unknown[]) => c.post('/api/sync/push', { changes });
const j = (id: string, body: string) => ({ change_id: randomUUID(), id, kind: 'journal', base_rev: 0, data: { title: '', body, written_at: new Date().toISOString() } });

describe('derived-data lineage (W5, N03)', () => {
  it('deleting an entry deletes its reflection and profile items that depended only on it', async () => {
    const { c, id: uid } = await newUser(app);
    const e1 = randomUUID(), e2 = randomUUID();
    await push(c, [j(e1, 'Exams tomorrow and work deadline too.'), j(e2, 'Another exam to study for.')]);
    await c.post(`/api/journal/${e1}/reflect`);
    await c.post(`/api/journal/${e2}/reflect`);
    const items = async () => (await c.get('/api/profile')).body.items as any[];
    const before = await items();
    expect(before.find((i) => i.topic === 'study').sources).toHaveLength(2);
    expect(before.find((i) => i.topic === 'work').sources).toHaveLength(1);
    await push(c, [{ change_id: randomUUID(), id: e1, kind: 'journal', base_rev: 1, deleted: true }]);
    const after = await items();
    expect(after.find((i) => i.topic === 'work')).toBeUndefined();
    expect(after.find((i) => i.topic === 'study').sources).toHaveLength(1);
    expect((await pool.query('select count(*)::int n from reflections where record_id = $1', [e1])).rows[0].n).toBe(0);
    expect((await pool.query('select count(*)::int n from reflections where user_id = $1', [uid])).rows[0].n).toBe(1);
  });
  it('a correction outranks an inference; removed topics are never re-inferred', async () => {
    const { c } = await newUser(app);
    const e = randomUUID();
    await push(c, [j(e, 'I feel so anxious and worried about my exam.')]);
    const refl = (await c.post(`/api/journal/${e}/reflect`)).body.reflection;
    expect(refl.possible_emotion).toBe('anxious');
    expect((await c.patch(`/api/reflections/${refl.id}`, { emotion_status: 'corrected' })).status).toBe(400);
    await c.patch(`/api/reflections/${refl.id}`, { emotion_status: 'corrected', corrected_emotion: 'disappointed' });
    let items = (await c.get('/api/profile')).body.items;
    expect(items.map((i: any) => i.topic)).toContain('emotion:disappointed');
    expect(items.map((i: any) => i.topic)).not.toContain('emotion:anxious');
    const study = items.find((i: any) => i.topic === 'study');
    await c.del(`/api/profile/${study.id}`);
    await c.post(`/api/journal/${e}/reflect`);
    items = (await c.get('/api/profile')).body.items;
    expect(items.map((i: any) => i.topic)).not.toContain('study');
  });
  it('W8: a removed topic never drives personalised questions in the next 14 days', async () => {
    const { c } = await newUser(app);
    const e = randomUUID();
    await push(c, [j(e, 'Money worries: rent and bills again.')]);
    await c.post(`/api/journal/${e}/reflect`);
    const item = (await c.get('/api/profile')).body.items.find((i: any) => i.topic === 'money');
    await c.patch(`/api/profile/${item.id}`, { status: 'confirmed' });
    const d0 = today();
    const qTopics = async (d: string) => ((await c.get(`/api/checkin/questions?today=${d}`)).body.questions as any[]).map((q) => q.topic);
    expect(await qTopics(d0)).toContain('money');
    await c.del(`/api/profile/${item.id}`);
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.now() + i * 86400_000).toISOString().slice(0, 10);
      expect(await qTopics(d)).not.toContain('money');
    }
  });
  it('reports share packs that included a deleted record', async () => {
    const asha = await login(app, DEMO_ACCOUNTS.user.email, DEMO_ACCOUNTS.user.password);
    const pack = (await pool.query(`select source_record_ids from share_packs where user_id = $1 and revoked_at is null`, [asha.id])).rows[0];
    const rid = pack.source_record_ids[0];
    expect((await asha.c.get(`/api/records/${rid}/shares`)).body.packs).toHaveLength(1);
    const rev = (await pool.query('select rev from records where id = $1', [rid])).rows[0].rev;
    const r = await push(asha.c, [{ change_id: randomUUID(), id: rid, kind: 'checkin', base_rev: rev, deleted: true }]);
    expect(r.body.results[0]).toMatchObject({ status: 'applied', affected_packs: 1 });
  });
});

describe('export and account deletion (N04)', () => {
  it('exports everything as JSON and PDF', async () => {
    const { c } = await newUser(app);
    await push(c, [j(randomUUID(), 'export me please')]);
    await c.post('/api/chat', { text: 'chat to export' });
    const json = await c.get('/api/account/export.json');
    expect(json.headers['content-disposition']).toMatch(/attachment/);
    expect(JSON.stringify(json.body)).toContain('export me please');
    expect(JSON.stringify(json.body)).toContain('chat to export');
    expect(Object.keys(json.body)).toEqual(expect.arrayContaining(['account', 'consent_ledger', 'records', 'reflections', 'about_me', 'chat', 'share_packs', 'ai_call_log']));
    const pdf = await c.get('/api/account/export.pdf').buffer(true).parse((res, cb) => { const ch: Buffer[] = []; res.on('data', (d: Buffer) => ch.push(d)); res.on('end', () => cb(null, Buffer.concat(ch))); });
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('the consent ledger is append-only outside account deletion', async () => {
    const { c, id } = await newUser(app);
    await c.post('/api/consents', { purpose: 'P4_sharing', granted: true });
    await expect(pool.query('delete from consent_events where user_id = $1', [id])).rejects.toThrow(/append-only/);
    await expect(pool.query('update consent_events set granted = false where user_id = $1', [id])).rejects.toThrow(/append-only/);
  });
  it('deletes the account and every derived row, requiring password and confirmation', async () => {
    const { c, id } = await newUser(app);
    const e = randomUUID();
    await c.post('/api/consents', { purpose: 'P4_sharing', granted: true });
    await push(c, [j(e, 'exam worries')]);
    await c.post(`/api/journal/${e}/reflect`);
    await c.post('/api/chat', { text: 'hi' });
    await c.post('/api/data-requests', { type: 'grievance', note: 'test' });
    const slot = (await c.get('/api/pros')).body.pros[0].slots[0];
    await c.post('/api/bookings', { slot_id: slot.id });
    expect((await c.del('/api/account', { password: 'wrong', confirm: 'DELETE' })).status).toBe(403);
    expect((await c.del('/api/account', { password: 'password-123456', confirm: 'nope' })).status).toBe(400);
    const r = await c.del('/api/account', { password: 'password-123456', confirm: 'DELETE' });
    expect(r.status).toBe(200);
    expect(r.body.disclosure).toMatch(/backups/);
    for (const t of ['users where id', 'records where user_id', 'consent_events where user_id', 'reflections where user_id', 'profile_items where user_id', 'chat_messages where user_id', 'bookings where user_id', 'data_requests where user_id', 'ai_calls where user_id', 'tombstones where user_id', 'applied_changes where user_id']) {
      expect((await pool.query(`select count(*)::int n from ${t} = $1`, [id])).rows[0].n, t).toBe(0);
    }
    expect((await pool.query('select status from slots where id = $1', [slot.id])).rows[0].status).toBe('open');
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });
});
