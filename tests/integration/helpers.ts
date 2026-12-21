import request from 'supertest';
import { createPool, type Pool } from '../../server/db/pool.js';
import { loadConfig } from '../../server/config.js';
import { createApp } from '../../server/app.js';
import type { Provider } from '../../server/ai/gateway.js';
import { TEST_DB } from './global-setup.js';

export function makeApp(opts: { aiMode?: 'off' | 'gemini' | 'local'; provider?: Provider | null; timeoutMs?: number } = {}) {
  const pool: Pool = createPool(TEST_DB);
  const cfg = { ...loadConfig({ DATABASE_URL: TEST_DB, AI_MODE: opts.aiMode ?? 'off', AI_TIMEOUT_MS: String(opts.timeoutMs ?? 300), SESSION_SECRET: 'integration-test-secret-integration-test' } as NodeJS.ProcessEnv) };
  const { app, gateway } = createApp(pool, cfg, { provider: opts.provider ?? null, loginLimit: 1000 });
  return { app, pool, gateway };
}

export type Agent = ReturnType<typeof request.agent>;
// A cookie-keeping client that always sends the CSRF header.
export function client(app: Parameters<typeof request.agent>[0]) {
  const a = request.agent(app);
  return {
    raw: a,
    get: (p: string) => a.get(p),
    post: (p: string, body?: unknown) => a.post(p).set('x-mh-client', '1').send(body as object),
    put: (p: string, body?: unknown) => a.put(p).set('x-mh-client', '1').send(body as object),
    patch: (p: string, body?: unknown) => a.patch(p).set('x-mh-client', '1').send(body as object),
    del: (p: string, body?: unknown) => a.delete(p).set('x-mh-client', '1').send(body as object),
  };
}
export type Client = ReturnType<typeof client>;

let n = 0;
export async function newUser(app: Parameters<typeof request.agent>[0], role: 'user' | 'professional' = 'user') {
  const c = client(app);
  const email = `t${Date.now()}${n++}@test.local`;
  const body: Record<string, unknown> = { email, password: 'password-123456', display_name: `Tester ${n}`, adult: true, role };
  if (role === 'professional') body.pro = { role_type: 'counsellor', registration_no: 'CNS-T-1' };
  const r = await c.post('/api/auth/register', body);
  if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.body)}`);
  const me = await c.get('/api/auth/me');
  return { c, id: me.body.user.id as string, email };
}

export async function login(app: Parameters<typeof request.agent>[0], email: string, password: string) {
  const c = client(app);
  const r = await c.post('/api/auth/login', { email, password });
  if (r.status !== 200) throw new Error(`login failed ${r.status}`);
  const me = await c.get('/api/auth/me');
  return { c, id: me.body.user.id as string };
}

export const today = () => new Date().toISOString().slice(0, 10);
