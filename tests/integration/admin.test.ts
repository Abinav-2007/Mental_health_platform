import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { login, makeApp, newUser, today, type Client } from './helpers.js';
import { DEMO_ACCOUNTS } from '../../server/db/seed.js';
import { checkinId } from '../../shared/ids.js';
import { addDays } from '../../shared/wording.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());
const MARK = 'ZZ-PRIVATE-CONTENT-MARKER';
let admin: Client;

beforeAll(async () => {
  admin = (await login(app, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password)).c;
  // Put the marker into every kind of user content.
  const u = await newUser(app);
  const pro = await login(app, DEMO_ACCOUNTS.pro.email, DEMO_ACCOUNTS.pro.password);
  const e = randomUUID();
  await u.c.post('/api/sync/push', { changes: [
    { change_id: randomUUID(), id: e, kind: 'journal', base_rev: 0, data: { title: MARK, body: `${MARK} exams`, written_at: new Date().toISOString() } },
    { change_id: randomUUID(), id: checkinId(u.id, today()), kind: 'checkin', base_rev: 0, data: { day: today(), mood: 3, energy: 3, stress: 3, anxiety: 3, motivation: 3, note: MARK } },
    { change_id: randomUUID(), id: randomUUID(), kind: 'thought_record', base_rev: 0, data: { day: today(), situation: MARK, thought: MARK } },
  ] });
  await u.c.post(`/api/journal/${e}/reflect`);
  await u.c.post('/api/profile', { label: MARK });
  await u.c.post('/api/chat', { text: MARK });
  await u.c.post('/api/consents', { purpose: 'P4_sharing', granted: true });
  const slot = (await u.c.get('/api/pros')).body.pros.find((p: any) => p.id === pro.id).slots[0];
  const b = (await u.c.post('/api/bookings', { slot_id: slot.id })).body.booking;
  await u.c.post(`/api/bookings/${b.id}/remarks`, { body: MARK });
  await pro.c.post(`/api/pro/bookings/${b.id}/remarks`, { body: MARK, visibility: 'pro_private' });
  await u.c.post('/api/share-packs', { booking_id: b.id, date_from: addDays(today(), -3), date_to: today(), sections: ['checkins', 'journal', 'remarks'], journal_ids: [e] });
});

describe('admin never receives user content', () => {
  it('no admin endpoint returns journal, check-in, chat, remark, profile or share-pack content', async () => {
    const paths = ['/api/admin/pros', '/api/admin/metrics', '/api/admin/events', '/api/admin/data-requests', '/api/admin/audit?limit=500',
      '/api/admin/content?type=quote', '/api/admin/content?type=exercise', '/api/admin/content?type=question', '/api/admin/content?type=sound', '/api/auth/me'];
    for (const p of paths) {
      const r = await admin.get(p);
      expect(r.status, p).toBe(200);
      expect(JSON.stringify(r.body), p).not.toContain(MARK);
    }
  });
});

describe('admin workflows', () => {
  it('verifies a professional with recorded evidence, which makes them bookable', async () => {
    const p = await newUser(app, 'professional');
    const u = await newUser(app);
    expect((await admin.post(`/api/admin/pros/${p.id}/decision`, { status: 'verified', evidence_note: '' })).status).toBe(400);
    expect((await admin.post(`/api/admin/pros/${p.id}/decision`, { status: 'verified', evidence_note: 'Checked synthetic register entry' })).status).toBe(200);
    await p.c.post('/api/pro/slots', { starts_at: new Date(Date.now() + 5 * 86400_000).toISOString(), duration_min: 50 });
    expect((await u.c.get('/api/pros')).body.pros.map((x: any) => x.id)).toContain(p.id);
    const audit = (await admin.get('/api/admin/audit')).body.entries;
    expect(audit.some((a: any) => a.action === 'pro.verified' && a.target_id === p.id)).toBe(true);
    // Changing credentials sends the profile back to pending.
    const r = await p.c.put('/api/pro/profile', { bio: '', languages: 'English', role_type: 'counsellor', registration_no: 'CNS-NEW-2' });
    expect(r.body.reverify).toBe(true);
    expect((await u.c.get('/api/pros')).body.pros.map((x: any) => x.id)).not.toContain(p.id);
  });
  it('curates content with validation', async () => {
    expect((await admin.post('/api/admin/content', { type: 'quote', body: { text: 'x', tone: 'loud' } })).status).toBe(400);
    const r = await admin.post('/api/admin/content', { type: 'quote', body: { text: 'A brand new gentle line.', tone: 'gentle' } });
    expect(r.status).toBe(201);
    expect((await admin.put(`/api/admin/content/${r.body.id}`, { body: { text: 'Edited gentle line.', tone: 'gentle' }, active: false })).status).toBe(200);
    expect((await admin.post('/api/admin/content', { type: 'sound', body: { title: 'S', generator: 'white', licence: '' } })).status).toBe(400);
  });
  it('creates and expires events; expired events disappear for users', async () => {
    const now = Date.now();
    const ev = { title: 'Admin test event', description: 'desc', category: 'community', city: 'Chennai', venue: 'Hall', lat: 13.08, lng: 80.27,
      starts_at: new Date(now + 86400_000).toISOString(), ends_at: new Date(now + 90000_000).toISOString(), source_url: 'https://example.org/e',
      last_verified: today(), expires_at: new Date(now + 2 * 86400_000).toISOString(), sensitive: false };
    expect((await admin.post('/api/admin/events', { ...ev, ends_at: ev.starts_at })).status).toBe(400);
    expect((await admin.post('/api/admin/events', { ...ev, source_url: 'javascript:alert(1)' })).status).toBe(400);
    const id = (await admin.post('/api/admin/events', ev)).body.id;
    const u = await newUser(app);
    expect((await u.c.get('/api/public/events')).body.events.map((e: any) => e.id)).toContain(id);
    await admin.post(`/api/admin/events/${id}/expire`);
    expect((await u.c.get('/api/public/events')).body.events.map((e: any) => e.id)).not.toContain(id);
    const seededExpired = (await admin.get('/api/admin/events')).body.events.filter((e: any) => e.expired);
    const pub = (await u.c.get('/api/public/events')).body.events.map((e: any) => e.id);
    for (const e of seededExpired) expect(pub).not.toContain(e.id);
  });
  it('the public events endpoint takes no location input', async () => {
    const r = await (await newUser(app)).c.get('/api/public/events?lat=13&lng=80');
    expect(r.body.events.every((e: any) => e.city)).toBe(true);
  });
  it('handles data-rights requests through a workflow', async () => {
    const u = await newUser(app);
    const id = (await u.c.post('/api/data-requests', { type: 'correction', note: 'please fix my name' })).body.id;
    expect((await admin.post(`/api/admin/data-requests/${id}`, { status: 'resolved' })).status).toBe(400);
    expect((await admin.post(`/api/admin/data-requests/${id}`, { status: 'resolved', resolution_note: 'Name corrected.' })).status).toBe(200);
    expect((await u.c.get('/api/data-requests')).body.requests[0]).toMatchObject({ status: 'resolved', resolution_note: 'Name corrected.' });
  });
  it('shows aggregate metrics only', async () => {
    const m = (await admin.get('/api/admin/metrics')).body;
    expect(m.users).toBeGreaterThanOrEqual(4);
    expect(typeof m.weekly_active).toBe('number');
    expect(m).toHaveProperty('checkin_skip_share');
  });
});
