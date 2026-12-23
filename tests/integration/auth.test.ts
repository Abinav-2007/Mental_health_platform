import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { client, login, makeApp, newUser } from './helpers.js';
import { DEMO_ACCOUNTS } from '../../server/db/seed.js';

const { app, pool } = makeApp();
afterAll(() => pool.end());

describe('authentication and validation', () => {
  it('rejects under-18, weak passwords and bad emails with field errors', async () => {
    const r = await client(app).post('/api/auth/register', { email: 'nope', password: 'short', display_name: '', adult: false });
    expect(r.status).toBe(400);
    expect(Object.keys(r.body.details)).toEqual(expect.arrayContaining(['email', 'password', 'display_name', 'adult']));
  });
  it('rejects duplicate emails', async () => {
    const r = await client(app).post('/api/auth/register', { email: DEMO_ACCOUNTS.user.email, password: 'password-123456', display_name: 'x', adult: true });
    expect(r.status).toBe(409);
  });
  it('rejects wrong passwords without revealing which part was wrong', async () => {
    const a = await client(app).post('/api/auth/login', { email: DEMO_ACCOUNTS.user.email, password: 'wrong' });
    const b = await client(app).post('/api/auth/login', { email: 'nobody@x.local', password: 'wrong' });
    expect(a.status).toBe(401); expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
  });
  it('requires the CSRF client header on state-changing requests', async () => {
    const r = await request(app).post('/api/auth/login').send({ email: DEMO_ACCOUNTS.user.email, password: DEMO_ACCOUNTS.user.password });
    expect(r.status).toBe(403);
  });
  it('sets an httpOnly SameSite=Strict session cookie and logs out', async () => {
    const c = client(app);
    const r = await c.post('/api/auth/login', { email: DEMO_ACCOUNTS.user.email, password: DEMO_ACCOUNTS.user.password });
    const cookie = String(r.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/); expect(cookie).toMatch(/SameSite=Strict/);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    await c.post('/api/auth/logout');
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });
  it('returns 401 to anonymous API calls', async () => {
    for (const p of ['/api/dashboard?today=2026-12-20', '/api/sync/pull', '/api/pro/bookings', '/api/admin/metrics', '/api/chat']) {
      expect((await request(app).get(p)).status).toBe(401);
    }
  });
  it('sends security headers', async () => {
    const r = await request(app).get('/api/health');
    expect(r.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('role boundaries', () => {
  it('a user cannot reach professional or admin APIs', async () => {
    const { c } = await newUser(app);
    for (const p of ['/api/pro/bookings', '/api/pro/share-packs', '/api/admin/pros', '/api/admin/metrics', '/api/admin/audit']) expect((await c.get(p)).status).toBe(403);
  });
  it('a professional cannot reach user or admin APIs', async () => {
    const { c } = await login(app, DEMO_ACCOUNTS.pro.email, DEMO_ACCOUNTS.pro.password);
    for (const p of ['/api/dashboard?today=2026-12-20', '/api/sync/pull', '/api/chat', '/api/profile', '/api/admin/metrics', '/api/pros']) expect((await c.get(p)).status).toBe(403);
  });
  it('an admin cannot reach user content APIs', async () => {
    const { c } = await login(app, DEMO_ACCOUNTS.admin.email, DEMO_ACCOUNTS.admin.password);
    for (const p of ['/api/sync/pull', '/api/chat', '/api/reflections', '/api/profile', '/api/share-packs', '/api/pro/share-packs', '/api/account/export.json']) expect((await c.get(p)).status).toBe(403);
  });
});

describe('brute-force protection', () => {
  it('blocks after repeated failed logins but not successful ones', async () => {
    const { app: a, pool: p } = (await import('./helpers.js')).makeApp();
    const { createApp } = await import('../../server/app.js');
    const { loadConfig } = await import('../../server/config.js');
    const strict = createApp(p, loadConfig({ DATABASE_URL: 'x', SESSION_SECRET: 'integration-test-secret-integration-test' } as NodeJS.ProcessEnv), { provider: null, loginLimit: 3 }).app;
    void a;
    const c = client(strict);
    for (let i = 0; i < 5; i++) await c.post('/api/auth/login', { email: DEMO_ACCOUNTS.user.email, password: DEMO_ACCOUNTS.user.password });
    for (let i = 0; i < 3; i++) expect((await c.post('/api/auth/login', { email: DEMO_ACCOUNTS.user.email, password: 'bad' })).status).toBe(401);
    const blocked = await c.post('/api/auth/login', { email: DEMO_ACCOUNTS.user.email, password: DEMO_ACCOUNTS.user.password });
    expect(blocked.status).toBe(429);
    // Other accounts on the same IP are unaffected.
    expect((await c.post('/api/auth/login', { email: DEMO_ACCOUNTS.user2.email, password: DEMO_ACCOUNTS.user2.password })).status).toBe(200);
    await p.end();
  });
});

describe('behind a hosting proxy', () => {
  it('sets the secure session cookie when the proxy says https', async () => {
    const { createApp } = await import('../../server/app.js');
    const { loadConfig } = await import('../../server/config.js');
    const cfg = (env: Record<string, string>) => loadConfig({ DATABASE_URL: 'x', SESSION_SECRET: 'integration-test-secret-integration-test', SECURE_COOKIES: 'true', ...env } as NodeJS.ProcessEnv);
    const body = { email: DEMO_ACCOUNTS.user.email, password: DEMO_ACCOUNTS.user.password };
    const proxied = await request(createApp(pool, cfg({ TRUST_PROXY: '1' }), { provider: null }).app).post('/api/auth/login').set({ 'X-Forwarded-Proto': 'https', 'x-mh-client': '1' }).send(body);
    expect(proxied.status).toBe(200);
    expect(String(proxied.headers['set-cookie'])).toMatch(/Secure/);
    // Without TRUST_PROXY the forwarded header is ignored, so no secure cookie is sent over what looks like http.
    const direct = await request(createApp(pool, cfg({}), { provider: null }).app).post('/api/auth/login').set({ 'X-Forwarded-Proto': 'https', 'x-mh-client': '1' }).send(body);
    expect(direct.headers['set-cookie']).toBeUndefined();
  });
});
