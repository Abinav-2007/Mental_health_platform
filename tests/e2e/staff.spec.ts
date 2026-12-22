// Flutter web app for professionals and admins, served at /staff/.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ACCOUNTS, register } from './helpers.js';

const ready = (page: Page) => expect(page.locator('flt-semantics-host, flutter-view').first()).toBeAttached();

test('loads under its own CSP, fetches nothing from other origins, and is not hijacked by the React service worker', async ({ page, baseURL }) => {
  const external: string[] = [], problems: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(baseURL!) && !/^(blob|data):/.test(r.url())) external.push(r.url()); });
  // A 401 is the normal answer to /auth/me while signed out.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  // Install the React app's service worker first, as on a laptop that already uses it.
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  problems.length = 0;
  await page.goto('/staff/');
  await ready(page);
  await page.waitForTimeout(1500);
  expect(external).toEqual([]);
  expect(problems).toEqual([]);
});

// Flutter draws its own fields and connects them on focus, so tests type like a person instead of setting values.
async function type(field: Locator, text: string) {
  await field.click();
  await expect(field).toBeFocused();
  await field.page().waitForTimeout(150);
  await field.press('ControlOrMeta+A');
  await field.page().keyboard.type(text);
  await expect(field).toHaveValue(text);
}
async function choose(scope: Page | Locator, page: Page, label: RegExp, option: string) {
  await scope.getByRole('button', { name: label }).click();
  await page.getByRole('menuitem', { name: option }).click();
}
const button = (scope: Page | Locator, name: string | RegExp) => scope.getByRole('button', { name, exact: true });

// Flutter repeats messages in a live region for screen readers, so look only at what is drawn.
const text = (page: Page, t: string | RegExp) => page.locator('flt-semantics-host').getByText(t);

async function staffLogin(page: Page, who: { email: string; password: string }) {
  await page.goto('/staff/');
  await type(page.getByLabel('Email'), who.email);
  await type(page.getByLabel('Password'), who.password);
  await button(page, 'Sign in').click();
}
async function staff(page: Page, who: { email: string; password: string }) {
  await staffLogin(page, who);
  await expect(button(page, 'Sign out')).toBeVisible();
}

test('a patient is turned away and pointed to the right app', async ({ page }) => {
  await staffLogin(page, ACCOUNTS.user);
  await expect(text(page, /open the Mindful Android app/)).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});

test('professional: confirm a request, remarks, share pack, availability, profile', async ({ page, browser }) => {
  const uctx = await browser.newContext();
  const u = await uctx.newPage();
  await register(u, 'Client For Staff');
  const post = async (path: string, data: object) => {
    const r = await u.request.post(`/api${path}`, { data, headers: { 'x-mh-client': '1' } });
    expect(r.ok(), await r.text()).toBe(true);
  };
  const { pros } = await (await u.request.get('/api/pros')).json();
  await post('/bookings', { slot_id: pros.find((p: any) => p.display_name.includes('Meera')).slots[0].id });

  await staff(page, ACCOUNTS.pro);
  await button(page, 'Confirm Client For Staff').click();
  await expect(text(page, 'Session marked confirmed.')).toBeVisible();
  await button(page, 'Remarks and notes for Client For Staff').click();
  const dlg = page.getByRole('alertdialog');
  await button(dlg, 'Add').click();
  await expect(dlg.getByText('Write a remark')).toBeVisible();
  await type(dlg.getByLabel('Remark'), 'Shared: try the breathing exercise.');
  await button(dlg, 'Add').click();
  await expect(dlg.getByText('Shared with client')).toBeVisible();
  await choose(dlg, page, /^Visibility/, 'Private professional note (only you)');
  await type(dlg.getByLabel('Remark'), 'Private: follow up next time.');
  await button(dlg, 'Add').click();
  await expect(dlg.getByText('Private note', { exact: true })).toBeVisible();
  await button(dlg, 'Close').click();
  const { bookings } = await (await u.request.get('/api/bookings')).json();
  expect(bookings[0].remarks.map((r: any) => r.body)).toEqual(['Shared: try the breathing exercise.']);

  // Share pack: opened read-only, then revoked by the client while the list is still on screen.
  await post('/consents', { purpose: 'P4_sharing', granted: true });
  const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  await post('/share-packs', { booking_id: bookings[0].id, date_from: day(-7), date_to: day(0), sections: ['weekly_report'], journal_ids: [], expires_days_after_session: 7 });
  await button(page, 'Share packs').click();
  const row = page.getByRole('row').filter({ hasText: 'Client For Staff' });
  await button(row, 'Open (read-only)').click();
  await expect(text(page, /This view is logged/)).toBeVisible();
  await button(page.getByRole('alertdialog'), 'Close').click();
  const { packs } = await (await u.request.get('/api/share-packs')).json();
  expect(packs[0].views).toHaveLength(1);
  await post(`/share-packs/${packs[0].id}/revoke`, {});
  await button(row, 'Open (read-only)').click();
  await expect(row.getByText('Revoked by client')).toBeVisible();
  await uctx.close();

  await button(page, 'Availability').click();
  await button(page, 'Add slot').click();
  await expect(text(page, 'Choose a date and time.')).toBeVisible();
  await type(page.getByLabel('Starts'), `${day(40)} 09:15`);
  await button(page, 'Add slot').click();
  await expect(text(page, 'Slot added.')).toBeVisible();
  await button(page, 'Profile').click();
  await type(page.getByLabel('Languages'), 'English, Tamil, Hindi');
  await button(page, 'Save profile').click();
  await expect(text(page, 'Profile saved.')).toBeVisible();
  await button(page, 'Your data').click();
  const download = page.waitForEvent('download');
  await button(page, 'Download JSON').click();
  expect((await download).suggestedFilename()).toBe('my-data.json');
});

test('a new professional registers and is verified by an admin', async ({ page, browser }) => {
  await page.goto('/staff/');
  await button(page, 'New here? Create a demo account').click();
  await type(page.getByLabel('Name to show'), 'New Staff E2E');
  await type(page.getByLabel('Email'), `staff${Date.now()}@test.local`);
  await type(page.getByLabel('Password'), 'password-123456');
  await choose(page, page, /^Professional role/, 'Clinical psychologist (RCI)');
  await type(page.getByLabel('Registration number'), 'RCI-E2E-2');
  await page.getByRole('checkbox', { name: 'I am 18 or older' }).click();
  await button(page, 'Create account').click();
  await expect(text(page, /Your profile is pending/)).toBeVisible();

  const actx = await browser.newContext();
  const a = await actx.newPage();
  await staff(a, ACCOUNTS.admin);
  await button(a, 'Record decision for New Staff E2E').click();
  await button(a, 'Save decision').click();
  await expect(text(a, 'Record the evidence you checked')).toBeVisible();
  await type(a.getByLabel('Evidence checked'), 'DEMO: synthetic number; no real register check possible.');
  await button(a, 'Save decision').click();
  await expect(text(a, 'Decision recorded for New Staff E2E.')).toBeVisible();
  await expect(a.getByRole('row').filter({ hasText: 'New Staff E2E' }).getByRole('cell', { name: 'verified', exact: true })).toBeVisible();
  await actx.close();
  await button(page, 'Check again').click();
  await expect(text(page, /Your profile is pending/)).toHaveCount(0);
});

test('admin: content, events, metrics, data requests, audit log', async ({ page, browser }) => {
  const uctx = await browser.newContext();
  const u = await uctx.newPage();
  const { email } = await register(u, 'Staff Requester');
  await u.request.post('/api/data-requests', { data: { type: 'access', note: 'Please send it' }, headers: { 'x-mh-client': '1' } });

  await staff(page, ACCOUNTS.admin);
  const dlg = page.getByRole('alertdialog');
  await button(page, 'Content').click();
  await button(page, 'Add item').click();
  await type(dlg.getByLabel('Quote', { exact: true }), 'Small staff kindnesses count.');
  await button(dlg, 'Save').click();
  await expect(page.getByRole('cell', { name: 'Small staff kindnesses count. (cheerful)', exact: true })).toBeVisible();
  await choose(page, page, /^Library/, 'Sounds and licences');
  await expect(page.getByRole('cell', { name: /^White noise · CC0/ })).toBeVisible();

  await button(page, 'Events').click();
  await button(page, 'Add event').click();
  await type(dlg.getByLabel('Title'), 'Staff e2e meetup');
  await type(dlg.getByLabel('Description'), 'A friendly meetup.');
  await type(dlg.getByLabel('Venue'), 'Town hall');
  await type(dlg.getByLabel('Source link'), 'https://example.org/e2e');
  await button(dlg, 'Save').click();
  await expect(text(page, 'Event saved.')).toBeVisible();
  await button(page, 'Expire Staff e2e meetup now').click();
  await expect(text(page, 'Event expired and hidden from users.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Staff e2e meetup' }).getByText('expired (hidden)')).toBeVisible();

  await button(page, 'Metrics').click();
  await expect(text(page, /Weekly active users/)).toBeVisible();
  await expect(text(page, /No content is ever shown here/)).toBeVisible();

  await button(page, 'Data requests').click();
  await button(page, `Update access from ${email}`).click();
  await choose(dlg, page, /^Status/, 'resolved');
  await button(dlg, 'Save').click();
  await expect(dlg.locator('span').getByText('Describe how the request was resolved.')).toHaveCount(1);
  await type(dlg.getByLabel('Resolution note'), 'Sent a full JSON export.');
  await button(dlg, 'Save').click();
  await expect(text(page, 'Request updated.')).toBeVisible();
  const { requests } = await (await u.request.get('/api/data-requests')).json();
  expect(requests[0]).toMatchObject({ status: 'resolved', resolution_note: 'Sent a full JSON export.' });
  await uctx.close();
  await button(page, 'Audit log').click();
  await expect(page.getByRole('cell', { name: 'event.expire' }).first()).toBeVisible();
});

test('works with the keyboard alone', async ({ page }) => {
  await page.goto('/staff/');
  await expect(page.getByLabel('Email')).toBeVisible();
  const key = async (k: string) => { await page.keyboard.press(k); await page.waitForTimeout(120); };
  const tabTo = async (target: Locator) => {
    for (let i = 0; i < 40; i++) {
      if (await target.evaluate((e) => e === document.activeElement).catch(() => false)) return;
      await key('Tab');
    }
    throw new Error(`Tab never reached ${target}`);
  };
  await tabTo(page.getByLabel('Email'));
  await page.keyboard.type(ACCOUNTS.admin.email);
  await key('Tab');
  await expect(page.getByLabel('Password')).toBeFocused();
  await page.keyboard.type(ACCOUNTS.admin.password);
  await key('Enter');
  await expect(button(page, 'Sign out')).toBeVisible();
  await tabTo(button(page, 'Content'));
  await key('Enter');
  await tabTo(button(page, 'Add item'));
  await key('Enter');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await key('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
});
