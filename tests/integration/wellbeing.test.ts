import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { makeApp, newUser, today } from './helpers.js';
import { checkinId } from '../../shared/ids.js';
import { addDays } from '../../shared/wording.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());
const ci = (uid: string, day: string, mood: number, stress: number, personalised: unknown[] = []) =>
  ({ change_id: randomUUID(), id: checkinId(uid, day), kind: 'checkin', base_rev: 0, data: { day, mood, energy: mood, stress, anxiety: stress, motivation: mood, personalised } });

describe('dashboard (F02, F12, F13)', () => {
  it('reports a worsening week honestly with missing days, and suppresses cheerful quotes on hard days', async () => {
    const { c, id } = await newUser(app);
    const d = today();
    const changes = [];
    for (let i = 7; i <= 13; i++) changes.push(ci(id, addDays(d, -i), 4, 2));
    for (const i of [0, 1, 2, 4, 6]) changes.push(ci(id, addDays(d, -i), 1, 5));
    changes.push({ change_id: randomUUID(), id: randomUUID(), kind: 'activity_log', base_rev: 0, data: { activity: 'breathing', day: addDays(d, -5) } });
    await c.post('/api/sync/push', { changes });
    const r = (await c.get(`/api/dashboard?today=${d}`)).body;
    expect(r.report.overall).toBe('harder');
    expect(r.report.missingDays).toBe(2);
    expect(r.report.text.join(' ')).not.toMatch(/great|awesome|!/i);
    expect(r.hard_today).toBe(true);
    expect(r.quote.tone).toBe('gentle');
    expect(r.sustained_low).toBe(true);
    expect(r.series.filter((s: any) => s.day >= addDays(d, -6))).toHaveLength(5);
    expect(r.what_helps.activities[0]).toMatchObject({ activity: 'breathing', times: 1 });
    expect(r.exercise_rate.last7).toBe(1);
  });
  it('N09: summarises before/after taps per activity, ignoring logs without both', async () => {
    const { c } = await newUser(app);
    const d = today();
    const log = (activity: string, before: number | null, after: number | null) =>
      ({ change_id: randomUUID(), id: randomUUID(), kind: 'activity_log', base_rev: 0, data: { activity, day: d, before, after } });
    await c.post('/api/sync/push', { changes: [log('breathing', 2, 4), log('breathing', 3, 4), log('breathing', 2, null), log('sounds', 3, 3)] });
    const r = (await c.get(`/api/dashboard?today=${d}`)).body;
    expect(r.what_helps.before_after).toEqual([
      { activity: 'breathing', times: 2, avg_change: 1.5 },
      { activity: 'sounds', times: 1, avg_change: 0 },
    ]);
    const bad = await c.post('/api/sync/push', { changes: [log('breathing', 7, 1)] });
    expect(bad.body.results[0].status).toBe('invalid');
  });

  it('a user with no data gets empty, non-judgemental states', async () => {
    const { c } = await newUser(app);
    const r = (await c.get(`/api/dashboard?today=${today()}`)).body;
    expect(r.report.overall).toBe('no_data');
    expect(r.series).toEqual([]);
    expect(r.what_helps.activities).toEqual([]);
    expect(r.sustained_low).toBe(false);
  });
  it('validates query parameters', async () => {
    const { c } = await newUser(app);
    expect((await c.get('/api/dashboard?today=tomorrow')).status).toBe(400);
  });
});

describe('adaptive check-in questions (F03)', () => {
  it('chooses up to five from goals, honours "don\'t ask again", and asks a sensitive topic at most weekly', async () => {
    const { c, id } = await newUser(app);
    await c.put('/api/goals', { goals: ['study', 'work', 'sleep', 'stress', 'mood', 'relationships'] });
    const d = today();
    const qs = (await c.get(`/api/checkin/questions?today=${d}`)).body.questions;
    expect(qs.length).toBeLessThanOrEqual(5);
    expect(qs.length).toBeGreaterThan(0);
    await c.post(`/api/checkin/questions/${qs[0].id}/suppress`);
    expect((await c.get(`/api/checkin/questions?today=${d}`)).body.questions.map((q: any) => q.id)).not.toContain(qs[0].id);
    const sensitive = (await pool.query(`select id, body->>'topic' as topic from content_items where type = 'question' and (body->>'sensitive')::boolean and body->>'topic' = 'study'`)).rows[0];
    await c.post('/api/sync/push', { changes: [ci(id, addDays(d, -2), 3, 3, [{ question_id: sensitive.id, answer: 2 }])] });
    for (let i = 0; i < 5; i++) {
      const ids = (await c.get(`/api/checkin/questions?today=${addDays(d, i)}`)).body.questions.map((q: any) => q.id);
      expect(ids).not.toContain(sensitive.id);
    }
  });
  it('never quotes journal text in questions', async () => {
    const { c, id } = await newUser(app);
    await c.put('/api/goals', { goals: ['study'] });
    await c.post('/api/sync/push', { changes: [{ change_id: randomUUID(), id: randomUUID(), kind: 'journal', base_rev: 0, data: { title: '', body: 'UNIQUEJOURNALPHRASE exam', written_at: new Date().toISOString() } }] });
    void id;
    expect(JSON.stringify((await c.get(`/api/checkin/questions?today=${today()}`)).body)).not.toContain('UNIQUEJOURNALPHRASE');
  });
});

describe('daily exercise (F11)', () => {
  it('works with AI off, picks gentle tasks after hard days, and records completion', async () => {
    const { c, id } = await newUser(app);
    const d = today();
    await c.post('/api/sync/push', { changes: [ci(id, d, 1, 5)] });
    const r = (await c.get(`/api/exercise/today?today=${d}&hour=20`)).body;
    const body = (await pool.query('select body from content_items where id = $1', [r.exercise.id])).rows[0].body;
    expect(body.intensity).toBe('gentle');
    expect(r.done_today).toBe(false);
    await c.post('/api/sync/push', { changes: [{ change_id: randomUUID(), id: randomUUID(), kind: 'activity_log', base_rev: 0, data: { activity: 'exercise', day: d, exercise_id: r.exercise.id } }] });
    expect((await c.get(`/api/exercise/today?today=${d}&hour=20`)).body.done_today).toBe(true);
  });
  it('lists sound licence records', async () => {
    const { c } = await newUser(app);
    const s = (await c.get('/api/library/sounds')).body.sounds;
    expect(s.length).toBeGreaterThanOrEqual(3);
    for (const x of s) expect(x.licence).toBeTruthy();
  });
});
