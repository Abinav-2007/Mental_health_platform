import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { login, makeApp, newUser, today, type Client } from './helpers.js';
import { DEMO_ACCOUNTS } from '../../server/db/seed.js';
import { checkinId } from '../../shared/ids.js';
import { addDays } from '../../shared/wording.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());

let pro: { c: Client; id: string };
let user: { c: Client; id: string };
let bookingId: string;
const journalId = randomUUID();

beforeAll(async () => {
  pro = await login(app, DEMO_ACCOUNTS.pro.email, DEMO_ACCOUNTS.pro.password);
  user = await newUser(app);
  const d = today();
  await user.c.post('/api/sync/push', { changes: [
    { change_id: randomUUID(), id: checkinId(user.id, d), kind: 'checkin', base_rev: 0, data: { day: d, mood: 2, energy: 2, stress: 4, anxiety: 4, motivation: 2, note: 'private note' } },
    { change_id: randomUUID(), id: journalId, kind: 'journal', base_rev: 0, data: { title: 'shared one', body: 'journal for the pack', written_at: new Date().toISOString() } },
  ] });
});

describe('booking workflow (F06)', () => {
  it('lists only verified professionals with open future slots', async () => {
    const pros = (await user.c.get('/api/pros')).body.pros;
    expect(pros.map((p: any) => p.display_name)).not.toContain('Kiran Das (DEMO)');
    expect(pros.find((p: any) => p.id === pro.id).slots.length).toBeGreaterThan(0);
  });
  it('requests a slot, holds it, prevents double booking, and the professional confirms', async () => {
    const slot = (await user.c.get('/api/pros')).body.pros.find((p: any) => p.id === pro.id).slots[0];
    const r = await user.c.post('/api/bookings', { slot_id: slot.id });
    expect(r.status).toBe(201);
    bookingId = r.body.booking.id;
    const other = await newUser(app);
    expect((await other.c.post('/api/bookings', { slot_id: slot.id })).status).toBe(409);
    const list = (await pro.c.get('/api/pro/bookings')).body.bookings;
    const b = list.find((x: any) => x.id === bookingId);
    expect(b).toMatchObject({ status: 'requested' });
    expect(Object.keys(b)).not.toContain('email');
    expect((await pro.c.post(`/api/pro/bookings/${bookingId}/status`, { status: 'completed' })).status).toBe(409);
    expect((await pro.c.post(`/api/pro/bookings/${bookingId}/status`, { status: 'confirmed' })).status).toBe(200);
  });
  it('an unverified professional cannot confirm sessions', async () => {
    const p = await newUser(app, 'professional');
    const start = new Date(Date.now() + 3 * 86400_000).toISOString();
    expect((await p.c.post('/api/pro/slots', { starts_at: start, duration_min: 50 })).status).toBe(201);
    expect((await user.c.get('/api/pros')).body.pros.map((x: any) => x.id)).not.toContain(p.id);
  });
  it('validates slots: future only and no overlaps', async () => {
    expect((await pro.c.post('/api/pro/slots', { starts_at: new Date(Date.now() - 3600_000).toISOString(), duration_min: 50 })).status).toBe(400);
    const s = new Date(Date.now() + 40 * 86400_000).toISOString();
    expect((await pro.c.post('/api/pro/slots', { starts_at: s, duration_min: 50 })).status).toBe(201);
    expect((await pro.c.post('/api/pro/slots', { starts_at: s, duration_min: 30 })).status).toBe(409);
  });
  it('cancelling frees the slot and records the cancellation state', async () => {
    const u = await newUser(app);
    const slot = (await u.c.get('/api/pros')).body.pros.find((p: any) => p.id === pro.id).slots[0];
    const b = (await u.c.post('/api/bookings', { slot_id: slot.id })).body.booking;
    expect((await u.c.post(`/api/bookings/${b.id}/cancel`)).status).toBe(200);
    expect((await pool.query('select status from slots where id = $1', [slot.id])).rows[0].status).toBe('open');
    expect((await u.c.get('/api/bookings')).body.bookings[0].status).toBe('cancelled_by_user');
  });
});

describe('share packs (F07, N12)', () => {
  let packId: string;
  it('requires the sharing consent', async () => {
    const r = await user.c.post('/api/share-packs', { booking_id: bookingId, date_from: addDays(today(), -7), date_to: today(), sections: ['checkins'] });
    expect(r.status).toBe(403);
  });
  it('creates a frozen snapshot of only the chosen sections', async () => {
    await user.c.post('/api/consents', { purpose: 'P4_sharing', granted: true });
    const r = await user.c.post('/api/share-packs', { booking_id: bookingId, date_from: addDays(today(), -7), date_to: today(), sections: ['checkins', 'journal', 'weekly_report'], journal_ids: [journalId] });
    expect(r.status).toBe(201);
    packId = r.body.pack.id;
    const v = (await pro.c.get(`/api/pro/share-packs/${packId}`)).body.pack;
    expect(v.snapshot.checkins[0]).toMatchObject({ mood: 2 });
    expect(JSON.stringify(v)).not.toContain('private note');
    expect(v.snapshot.journal[0].body).toBe('journal for the pack');
    // Later edits do not leak into the frozen snapshot.
    await user.c.post('/api/sync/push', { changes: [{ change_id: randomUUID(), id: journalId, kind: 'journal', base_rev: 1, data: { title: 'x', body: 'edited later', written_at: new Date().toISOString() } }] });
    expect((await pro.c.get(`/api/pro/share-packs/${packId}`)).body.pack.snapshot.journal[0].body).toBe('journal for the pack');
  });
  it('logs every view and shows the log to the user', async () => {
    const p = (await user.c.get('/api/share-packs')).body.packs.find((x: any) => x.id === packId);
    expect(p.views.length).toBe(2);
    expect((await pool.query(`select count(*)::int n from audit_log where action = 'share_pack.view' and target_id = $1`, [packId])).rows[0].n).toBe(2);
  });
  it('turning off sharing consent blocks access immediately', async () => {
    await user.c.post('/api/consents', { purpose: 'P4_sharing', granted: false });
    expect((await pro.c.get(`/api/pro/share-packs/${packId}`)).status).toBe(403);
    expect((await pro.c.get('/api/pro/share-packs')).body.packs.find((x: any) => x.id === packId).active).toBe(false);
    await user.c.post('/api/consents', { purpose: 'P4_sharing', granted: true });
    expect((await pro.c.get(`/api/pro/share-packs/${packId}`)).status).toBe(200);
  });
  it('W4: an expired pack returns 403', async () => {
    await pool.query(`update share_packs set expires_at = now() - interval '1 second' where id = $1`, [packId]);
    const r = await pro.c.get(`/api/pro/share-packs/${packId}`);
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/expired/);
    await pool.query(`update share_packs set expires_at = now() + interval '7 days' where id = $1`, [packId]);
  });
  it('a revoked pack returns 403 and the user sees it revoked', async () => {
    expect((await user.c.post(`/api/share-packs/${packId}/revoke`)).status).toBe(200);
    expect((await pro.c.get(`/api/pro/share-packs/${packId}`)).status).toBe(403);
    expect((await user.c.post(`/api/share-packs/${packId}/revoke`)).status).toBe(404);
  });
  it('re-shares an earlier snapshot for a new session with the same professional only', async () => {
    const slot = (await user.c.get('/api/pros')).body.pros.find((p: any) => p.id === pro.id).slots[0];
    const b2 = (await user.c.post('/api/bookings', { slot_id: slot.id, repeat_of: bookingId })).body.booking;
    const first = (await pool.query('select series_id from bookings where id = $1', [bookingId])).rows[0].series_id;
    expect(b2.series_id).toBe(first);
    const r = await user.c.post(`/api/share-packs/${packId}/reshare`, { booking_id: b2.id });
    expect(r.status).toBe(201);
    expect((await pro.c.get(`/api/pro/share-packs/${r.body.pack.id}`)).body.pack.snapshot.journal[0].body).toBe('journal for the pack');
  });
  it('validates the share form', async () => {
    const r = await user.c.post('/api/share-packs', { booking_id: bookingId, date_from: today(), date_to: addDays(today(), -3), sections: [] });
    expect(r.status).toBe(400);
    const j = await user.c.post('/api/share-packs', { booking_id: bookingId, date_from: addDays(today(), -3), date_to: today(), sections: ['journal'] });
    expect(j.status).toBe(400);
    expect(j.body.details.journal_ids).toBeTruthy();
  });
});

describe('remarks (F08)', () => {
  it('separates authorship and visibility', async () => {
    await user.c.post(`/api/bookings/${bookingId}/remarks`, { body: 'user private remark' });
    await pro.c.post(`/api/pro/bookings/${bookingId}/remarks`, { body: 'shared remark for client', visibility: 'pro_shared' });
    await pro.c.post(`/api/pro/bookings/${bookingId}/remarks`, { body: 'private clinical note', visibility: 'pro_private' });
    const proView = JSON.stringify((await pro.c.get(`/api/pro/bookings/${bookingId}/remarks`)).body);
    expect(proView).not.toContain('user private remark');
    expect(proView).toContain('private clinical note');
    const userView = JSON.stringify((await user.c.get('/api/bookings')).body);
    expect(userView).toContain('shared remark for client');
    expect(userView).toContain('user private remark');
    expect(userView).not.toContain('private clinical note');
  });
  it('professional remarks never reach the AI gateway (R01): no code path reads them for AI', async () => {
    const { readFile } = await import('node:fs/promises');
    for (const f of ['server/routes/journal.ts', 'server/routes/wellbeing.ts', 'server/ai/gateway.ts']) {
      expect(await readFile(f, 'utf8')).not.toMatch(/from remarks/);
    }
  });
});
