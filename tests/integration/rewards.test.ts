import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { makeApp, newUser, today } from './helpers.js';
import { checkinId } from '../../shared/ids.js';
import { addDays } from '../../shared/wording.js';
import { happiness } from '../../shared/rewards.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());
const ci = (uid: string, day: string) =>
  ({ change_id: randomUUID(), id: checkinId(uid, day), kind: 'checkin', base_rev: 0, data: { day, mood: 3, energy: 3, stress: 3, anxiety: 3, motivation: 3, sleep_hours: 7.5, sleep_source: 'watch' } });
const log = (activity: string, day: string) => ({ change_id: randomUUID(), id: randomUUID(), kind: 'activity_log', base_rev: 0, data: { activity, day } });

describe('aquarium and coins', () => {
  it('starts with 24 coins and a goldfish, earns from records once per day each', async () => {
    const { c, id } = await newUser(app);
    const d = today();
    let a = (await c.get(`/api/aquarium?today=${d}`)).body;
    expect(a.coins).toBe(24);
    expect(a.fish.filter((f: any) => f.owned).map((f: any) => f.id)).toEqual(['goldfish']);
    await c.post('/api/sync/push', { changes: [ci(id, d), log('breathing', d), log('yoga', d)] });
    a = (await c.get(`/api/aquarium?today=${d}`)).body;
    expect(a.coins).toBe(24 + 10 + 10);
  });

  it('spends coins once, refuses when short, and keeps fish happy after feeding', async () => {
    const { c, id } = await newUser(app);
    const d = today();
    await c.post('/api/sync/push', { changes: [ci(id, addDays(d, -1)), ci(id, addDays(d, -2))] });
    expect((await c.post('/api/aquarium/adopt', { today: d, fish: 'pufferfish' })).status).toBe(409); // 44 < 80
    const [r1, r2] = await Promise.all([c.post('/api/aquarium/adopt', { today: d, fish: 'betta' }), c.post('/api/aquarium/buy', { today: d, item: 'seagrass' })]);
    // 44 coins cannot pay for both (40 + 30): exactly one goes through.
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    const fed = (await c.post('/api/aquarium/feed', { today: d })).body;
    expect(fed.fed_today).toBe(true);
    expect(fed.fish.find((f: any) => f.id === 'goldfish').happiness).toBe(100);
    expect((await c.post('/api/aquarium/place', { today: d, item: 'castle', x: 0.5, y: 0.8 })).status).toBe(409);
  });

  it('happiness falls with missed days but never below 30, slower with plants', () => {
    expect(happiness(0, 0)).toBe(100);
    expect(happiness(3, 0)).toBe(70);
    expect(happiness(3, 2)).toBe(82);
    expect(happiness(40, 3)).toBe(30);
  });
});

describe('books', () => {
  it('tracks pages only upward, pays a coin per 10 pages, and keeps e-book text behind "Get"', async () => {
    const { c } = await newUser(app);
    const d = today();
    expect((await c.post('/api/books/ikigai/progress', { pages_read: 30 })).status).toBe(404);
    await c.post('/api/books/ikigai/track');
    expect((await c.post('/api/books/ikigai/progress', { pages_read: 35 })).body.pages_read).toBe(35);
    expect((await c.post('/api/books/ikigai/progress', { pages_read: 5 })).body.pages_read).toBe(35);
    expect((await c.post('/api/books/ikigai/progress', { pages_read: 9999 })).status).toBe(400);
    expect((await c.get(`/api/aquarium?today=${d}`)).body.coins).toBe(24 + 3);
    expect((await c.get('/api/books/small-calm/content')).status).toBe(403);
    await c.post('/api/books/small-calm/track');
    expect((await c.get('/api/books/small-calm/content')).body.pages).toHaveLength(5);
    const b = (await c.get('/api/books')).body.books;
    expect(b.find((x: any) => x.id === 'ikigai')).toMatchObject({ status: 'own', pages_read: 35 });
    expect(b.find((x: any) => x.id === 'ikigai').buy_url).toContain('tag=');
  });
});
