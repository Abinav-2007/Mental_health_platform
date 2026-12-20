import { expect, test } from '@playwright/test';
import { ACCOUNTS, register, signIn } from './helpers.js';

test('professional: confirm request, remarks, availability, profile', async ({ page, browser }) => {
  // A user requests a session first.
  const uctx = await browser.newContext();
  const u = await uctx.newPage();
  await register(u, 'Client For Pro');
  await u.goto('/me/sessions');
  const meera = u.getByRole('listitem').filter({ hasText: 'Dr. Meera Iyer (DEMO)' }).filter({ hasText: 'Verified by admin' });
  await meera.getByText(/open slot/).click();
  await meera.getByRole('button', { name: /^Request/ }).first().click();
  await expect(u.getByText('Session requested.')).toBeVisible();

  await signIn(page, ACCOUNTS.pro);
  await expect(page.getByRole('heading', { name: 'Professional dashboard' })).toBeVisible();
  const req = page.getByRole('listitem').filter({ hasText: 'Client For Pro' });
  await req.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Session marked confirmed.')).toBeVisible();
  await page.getByRole('listitem').filter({ hasText: 'Client For Pro' }).getByRole('button', { name: 'Remarks and notes' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Add' }).click();
  await expect(dlg.getByText('Write a remark')).toBeVisible();
  await dlg.getByLabel('Remark').fill('Shared: try the breathing exercise.');
  await dlg.getByRole('button', { name: 'Add' }).click();
  await expect(dlg.getByText('Shared: try the breathing exercise.')).toBeVisible();
  await dlg.getByLabel('Visibility').selectOption('pro_private');
  await dlg.getByLabel('Remark').fill('Private: follow up next time.');
  await dlg.getByRole('button', { name: 'Add' }).click();
  await expect(dlg.getByText('Private note')).toBeVisible();
  await dlg.getByRole('button', { name: 'Close' }).click();

  await u.reload();
  await expect(u.getByText('Confirmed')).toBeVisible();
  await u.getByText(/Remarks \(1 from professional/).click();
  await expect(u.getByText('Shared: try the breathing exercise.')).toBeVisible();
  await expect(u.getByText('Private: follow up next time.')).toHaveCount(0);
  await uctx.close();

  await page.getByRole('tab', { name: 'Availability' }).click();
  await page.getByRole('button', { name: 'Add slot' }).click();
  await expect(page.getByText('Choose a date and time.')).toBeVisible();
  const d = new Date(Date.now() + 20 * 86400_000);
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T09:15`;
  await page.getByLabel('Starts').fill(local);
  await page.getByRole('button', { name: 'Add slot' }).click();
  await expect(page.getByText('Slot added.')).toBeVisible();
  await page.getByRole('tab', { name: 'Profile' }).click();
  await page.getByLabel('Languages').fill('English, Tamil, Hindi');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();
});

test('pending professional sees the verification banner; admin verifies them', async ({ page, browser }) => {
  await page.goto('/register');
  await page.getByLabel('I am joining as').selectOption('professional');
  const email = `pro${Date.now()}@test.local`;
  await page.getByLabel('Name to show').fill('New Pro E2E');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password-123456');
  await page.getByLabel('Professional role').selectOption('clinical_psychologist');
  await page.getByLabel('Registration number').fill('RCI-E2E-1');
  await page.getByLabel('I am 18 or older').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(/Your profile is pending/)).toBeVisible();

  const actx = await browser.newContext();
  const a = await actx.newPage();
  await signIn(a, ACCOUNTS.admin);
  const row = a.getByRole('listitem').filter({ hasText: 'New Pro E2E' });
  await expect(row.getByText('pending')).toBeVisible();
  await row.getByRole('button', { name: 'Record decision' }).click();
  await a.getByRole('button', { name: 'Save decision' }).click();
  await expect(a.getByText('Record the evidence you checked')).toBeVisible();
  await a.getByLabel('Evidence checked').fill('DEMO: synthetic number; no real register check possible.');
  await a.getByRole('button', { name: 'Save decision' }).click();
  await expect(a.getByText('Decision recorded for New Pro E2E.')).toBeVisible();
  await expect(a.getByRole('listitem').filter({ hasText: 'New Pro E2E' }).getByText('verified', { exact: true })).toBeVisible();
  await actx.close();

  await page.reload();
  await expect(page.getByText(/Your profile is pending/)).toHaveCount(0);
});

test('admin: content, events, metrics, data requests, audit log', async ({ page, browser }) => {
  const uctx = await browser.newContext();
  const u = await uctx.newPage();
  await register(u, 'Requester');
  await u.goto('/me/settings');
  await u.getByLabel('Request type').selectOption('access');
  await u.getByRole('button', { name: 'Send request' }).click();
  await expect(u.getByText('Request sent to the admin team.')).toBeVisible();
  await signIn(page, ACCOUNTS.admin);
  await page.getByRole('tab', { name: 'Content' }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByRole('dialog').getByLabel('Quote', { exact: true }).fill('Small kindnesses count.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Small kindnesses count. (cheerful)')).toBeVisible();
  await page.getByLabel('Library').selectOption('sound');
  await expect(page.getByText(/White noise · CC0/)).toBeVisible();

  await page.getByRole('tab', { name: 'Events' }).click();
  await page.getByRole('button', { name: 'Add event' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Title').fill('E2E community meetup');
  await dlg.getByLabel('Description').fill('A friendly meetup.');
  await dlg.getByLabel('Venue').fill('Town hall');
  await dlg.getByLabel('Source link').fill('https://example.org/e2e');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Event saved.')).toBeVisible();
  const ev = page.getByRole('listitem').filter({ hasText: 'E2E community meetup' });
  await ev.getByRole('button', { name: 'Expire now' }).click();
  await expect(page.getByText('Event expired and hidden from users.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'E2E community meetup' }).getByText('expired (hidden)')).toBeVisible();

  await page.getByRole('tab', { name: 'Metrics' }).click();
  await expect(page.getByText('Weekly active users', { exact: true })).toBeVisible();
  await expect(page.getByText(/No content is ever shown here/)).toBeVisible();

  await page.getByRole('tab', { name: 'Data requests' }).click();
  const req = page.getByRole('listitem').filter({ hasText: 'access' }).first();
  await req.getByRole('button', { name: 'Update' }).click();
  await page.getByRole('dialog').getByLabel('Status').selectOption('resolved');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Describe how the request was resolved.')).toBeVisible();
  await page.getByRole('dialog').getByLabel('Resolution note').fill('Sent a full JSON export.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Resolution: Sent a full JSON export.')).toBeVisible();
  await u.reload();
  await expect(u.getByText(/resolved · Sent a full JSON export\./)).toBeVisible();
  await uctx.close();
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.getByRole('cell', { name: 'event.expire' }).first()).toBeVisible();
});

test('users cannot open admin or professional areas in the UI', async ({ page }) => {
  await register(page);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await page.goto('/pro');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
});
