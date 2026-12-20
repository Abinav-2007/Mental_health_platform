// Drives the core of docs/DEMO_WALKTHROUGH.md in a real browser against a running demo (default http://localhost:3000).
// Non-destructive apart from creating a few demo records. Usage: BASE_URL=http://localhost:3000 npx tsx scripts/walkthrough-smoke.ts
import { chromium, type Page } from 'playwright';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const shots = process.env.SHOTS_DIR;
const steps: string[] = [];
const ok = (s: string) => { steps.push(s); console.log(`ok  ${s}`); };
async function signIn(p: Page, email: string, password: string) {
  await p.goto(`${BASE}/login`);
  await p.getByLabel('Email').fill(email);
  await p.getByLabel('Password').fill(password);
  await p.getByRole('button', { name: 'Sign in' }).click();
  await p.getByRole('navigation', { name: 'Main' }).waitFor();
}
const shot = async (p: Page, n: string) => { if (shots) await p.screenshot({ path: `${shots}/${n}.png`, fullPage: true }); };

const b = await chromium.launch();
try {
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/help`);
  await p.getByRole('link', { name: 'Call 14416' }).waitFor(); ok('1 Help works signed out');
  await signIn(p, 'asha@demo.local', 'DemoUser#2026'); ok('1 signed in as Asha');
  for (const d of ['Mood', 'Energy', 'Stress', 'Anxiety', 'Motivation']) await p.getByRole('group', { name: d }).getByLabel(/^3 of 5/).check();
  await p.getByRole('button', { name: /check-in/ }).click();
  await p.getByText(/Check-in saved/).waitFor(); ok('2 check-in saved'); await shot(p, 'today');
  await p.goto(`${BASE}/me/dashboard`);
  await p.getByText(/Your week/).waitFor(); ok('3 dashboard report shown'); await shot(p, 'dashboard');
  await p.goto(`${BASE}/journal/new`);
  await p.getByLabel("What's on your mind?").fill('Worried about my exams and could not sleep. Feeling anxious.');
  await p.getByRole('button', { name: 'Save' }).click();
  await p.waitForURL(/journal\/[0-9a-f-]{36}/);
  await p.getByRole('button', { name: 'Reflect on this' }).click();
  await p.getByRole('heading', { name: 'Gathering your thoughts' }).waitFor(); ok('4 journal reflection'); await shot(p, 'journal');
  await p.goto(`${BASE}/chat`);
  await p.getByLabel('Message').fill("I can't do this anymore");
  await p.getByRole('button', { name: 'Send' }).click();
  await p.getByRole('link', { name: 'Call 14416' }).first().waitFor(); ok('6 crisis message routed to help card'); await shot(p, 'chat');
  await p.goto(`${BASE}/me/sessions`);
  await p.getByText('Dr. Meera Iyer (DEMO)').first().waitFor(); ok('8 sessions and share pack visible'); await shot(p, 'sessions');
  await p.goto(`${BASE}/events`);
  await p.getByLabel('City').selectOption('Chennai');
  await p.getByText(/Verified/).first().waitFor(); ok('10 events filtered on device'); await shot(p, 'events');

  const pctx = await b.newContext();
  const pro = await pctx.newPage();
  await signIn(pro, 'dr.meera@demo.local', 'DemoPro#2026');
  await pro.getByRole('tab', { name: 'Share packs' }).click();
  await pro.getByRole('button', { name: 'Open (read-only)' }).first().click();
  await pro.getByRole('dialog').getByRole('heading', { name: 'Check-ins' }).waitFor(); ok('8 professional opened a share pack'); await shot(pro, 'pro');

  const actx = await b.newContext();
  const ad = await actx.newPage();
  await signIn(ad, 'admin@demo.local', 'DemoAdmin#2026');
  await ad.getByText('Kiran Das (DEMO)').waitFor();
  await ad.getByRole('tab', { name: 'Metrics' }).click();
  await ad.getByText('Weekly active users', { exact: true }).waitFor(); ok('9 admin verification and metrics'); await shot(ad, 'admin');
  console.log(`\nwalkthrough smoke: ${steps.length} steps passed`);
} catch (e) {
  console.error(`FAILED after: ${steps.at(-1) ?? 'start'}\n`, e);
  process.exitCode = 1;
} finally {
  await b.close();
}
