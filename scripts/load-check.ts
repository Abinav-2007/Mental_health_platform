// Modest load check (Plan v2: 50 synthetic users, no large-scale test). Each user signs in, pulls, pushes a
// check-in and loads the dashboard, all concurrently. Usage: BASE_URL=http://localhost:3000 npm run load:check
import { randomUUID } from 'node:crypto';


const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const users = [
  { email: 'asha@demo.local', password: 'DemoUser#2026' }, { email: 'ravi@demo.local', password: 'DemoUser#2026' },
  ...Array.from({ length: 48 }, (_, i) => ({ email: `synthetic${String(i + 1).padStart(2, '0')}@demo.local`, password: 'Synthetic#2026' })),
];
const timings: Record<string, number[]> = { login: [], pull: [], push: [], dashboard: [] };
let errors = 0;

async function timed<T>(name: string, fn: () => Promise<Response>): Promise<Response> {
  const t = performance.now();
  const r = await fn();
  timings[name].push(performance.now() - t);
  if (!r.ok) { errors++; if (errors <= 3) console.error(name, r.status, await r.clone().text()); }
  return r;
}

async function session(u: { email: string; password: string }) {
  const h = { 'content-type': 'application/json', 'x-mh-client': '1' };
  const login = await timed('login', () => fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: h, body: JSON.stringify(u) }));
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];

  const today = new Date().toISOString().slice(0, 10);
  await timed('pull', () => fetch(`${BASE}/api/sync/pull?since=0`, { headers: { cookie } }));
  for (let i = 0; i < 3; i++) {
    await timed('push', () => fetch(`${BASE}/api/sync/push`, { method: 'POST', headers: { ...h, cookie }, body: JSON.stringify({ changes: [{ change_id: randomUUID(), id: randomUUID(), kind: 'activity_log', base_rev: 0, data: { activity: 'breathing', day: today } }] }) }));
    await timed('dashboard', () => fetch(`${BASE}/api/dashboard?today=${today}`, { headers: { cookie } }));
  }
}

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };
const t0 = performance.now();
await Promise.all(users.map(session));
const wall = Math.round(performance.now() - t0);
const report = Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, { n: v.length, p50_ms: pct(v, 50), p95_ms: pct(v, 95), max_ms: Math.round(Math.max(...v)) }]));
console.log(JSON.stringify({ base: BASE, concurrent_users: users.length, wall_ms: wall, errors, report }, null, 2));
process.exit(errors ? 1 : 0);
