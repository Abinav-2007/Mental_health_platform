import { expect, test } from '@playwright/test';
import { goOffline, register, signIn, swReady, ACCOUNTS } from './helpers.js';

test.describe('offline-first journal and check-in (F10, W1, N01)', () => {
  test('works offline after a reload, then syncs every entry exactly once', async ({ page, context }) => {
    await register(page, 'Offline Tester');
    await swReady(page);
    await goOffline(context, page, true);
    await page.reload(); // boots from the service-worker cache with the cached session
    await expect(page.getByText(/You're offline/).first()).toBeVisible();

    for (const dim of ['Mood', 'Energy', 'Stress', 'Anxiety', 'Motivation']) await page.getByRole('group', { name: dim }).getByLabel(/^4 of 5/).check();
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByText('Check-in saved on this device.')).toBeVisible();

    await page.getByRole('link', { name: 'Journal', exact: true }).click();
    await page.getByRole('link', { name: 'New entry' }).click();
    await page.getByLabel("What's on your mind?").fill('Written with no network at all.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible();
    await page.getByLabel("What's on your mind?").fill('Written with no network at all. Edited twice offline.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Not synced yet')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /Offline · 2 to sync/ })).toBeVisible();

    // Help is part of the offline shell.
    await page.getByRole('link', { name: /Help/ }).first().click();
    await expect(page.getByRole('link', { name: 'Call 14416' })).toBeVisible();
    await expect(page.getByText('This page works offline.')).toBeVisible();

    await goOffline(context, page, false);
    await expect(page.getByRole('status').filter({ hasText: 'Synced' })).toBeVisible({ timeout: 15_000 });
    // "Synced" must mean the server already has everything: read it once, no polling.
    const pulled = await page.evaluate(async () => (await (await fetch('/api/sync/pull?since=0')).json()).records);
    const journals = pulled.filter((r: any) => r.kind === 'journal');
    expect(journals).toHaveLength(1);
    expect(journals[0].data.body).toContain('Edited twice offline');
    expect(pulled.filter((r: any) => r.kind === 'checkin')).toHaveLength(1);
  });

  test('a lost response is retried without creating duplicates (W10)', async ({ page }) => {
    await register(page);
    let dropped = 0;
    await page.route('**/api/sync/push', async (route) => {
      if (dropped === 0) { dropped++; await route.fetch(); await route.abort('connectionreset'); return; } // server applied it; client never heard
      await route.continue();
    });
    await page.getByRole('link', { name: 'Journal', exact: true }).click();
    await page.getByRole('link', { name: 'Write your first entry' }).click();
    await page.getByLabel("What's on your mind?").fill('Response lost in transit.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(/Sync failed|Offline/).first()).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByRole('status').filter({ hasText: 'Synced' })).toBeVisible({ timeout: 15_000 });
    const pulled = await page.evaluate(async () => (await (await fetch('/api/sync/pull?since=0')).json()).records);
    expect(pulled.filter((r: any) => r.kind === 'journal')).toHaveLength(1);
    expect(dropped).toBe(1);
  });

  test('two devices edit the same entry offline: both versions kept, user chooses', async ({ browser }) => {
    const d1 = await browser.newContext(); const d2 = await browser.newContext();
    const p1 = await d1.newPage(); const p2 = await d2.newPage();
    const acct = await register(p1, 'Two Devices');
    await p1.getByRole('link', { name: 'Journal', exact: true }).click();
    await p1.getByRole('link', { name: 'Write your first entry' }).click();
    await p1.getByLabel("What's on your mind?").fill('Original text');
    await p1.getByRole('button', { name: 'Save' }).click();
    await p1.waitForURL(/\/journal\/[0-9a-f-]{36}$/);
    await expect(p1.getByText('Not synced yet')).toHaveCount(0);
    const url = p1.url();

    await signIn(p2, acct);
    await p2.goto(url);
    await expect(p2.getByLabel("What's on your mind?")).toHaveValue('Original text');

    await goOffline(d1, p1, true);
    await goOffline(d2, p2, true);
    await p1.getByLabel("What's on your mind?").fill('Phone version');
    await p1.getByRole('button', { name: 'Save' }).click();
    await p2.getByLabel("What's on your mind?").fill('Laptop version');
    await p2.getByRole('button', { name: 'Save' }).click();

    await goOffline(d1, p1, false);
    await expect(p1.getByRole('status').filter({ hasText: 'Synced' })).toBeVisible({ timeout: 15_000 });
    await goOffline(d2, p2, false);
    await expect(p2.getByText(/changed on two devices/)).toBeVisible({ timeout: 15_000 });
    await p2.getByRole('link', { name: 'Choose which to keep' }).click();
    await expect(p2.getByText('Phone version')).toBeVisible();
    await expect(p2.getByText('Laptop version')).toBeVisible();
    await p2.getByRole('button', { name: "Keep the other device's version" }).click();
    await expect(p2.getByText('No conflicts. Everything is in sync.')).toBeVisible();
    await p1.evaluate(() => window.dispatchEvent(new Event('online')));
    await p1.goto(url);
    await expect(p1.getByLabel("What's on your mind?")).toHaveValue('Laptop version', { timeout: 15_000 });
    await d1.close(); await d2.close();
  });

  test('signing out with unsynced changes asks first, and kept data stays encrypted for the same account (W7)', async ({ page, context }) => {
    const acct = await register(page, 'Shared Device');
    await swReady(page);
    await goOffline(context, page, true);
    await page.getByRole('link', { name: 'Journal', exact: true }).click();
    await page.getByRole('link', { name: 'Write your first entry' }).click();
    await page.getByLabel("What's on your mind?").fill('Unsynced secret thought');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible();
    await page.goto('/me/settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('dialog', { name: "You have changes that haven't synced" })).toBeVisible();
    await page.getByRole('button', { name: /keep them on this device/ }).click();
    await goOffline(context, page, false);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    // The kept data is encrypted at rest and the key is gone.
    const raw = await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      const out: string[] = [];
      for (const d of dbs) {
        const db: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open(d.name!); r.onsuccess = () => ok(r.result); });
        const tx = db.transaction(['outbox', 'meta'], 'readonly');
        const all: any[] = await new Promise((ok) => { const r = tx.objectStore('outbox').getAll(); r.onsuccess = () => ok(r.result); });
        const key = await new Promise((ok) => { const r = tx.objectStore('meta').get('key'); r.onsuccess = () => ok(r.result); });
        out.push(JSON.stringify({ n: all.length, key: key ?? null, plain: all.some((o) => JSON.stringify(o).includes('secret')) }));
        db.close();
      }
      return out;
    });
    expect(raw.some((r) => r.includes('"n":1'))).toBe(true);
    expect(raw.every((r) => r.includes('"key":null') && r.includes('"plain":false'))).toBe(true);

    // Another account on the same device sees none of it.
    await signIn(page, ACCOUNTS.user2);
    await page.goto('/journal');
    await expect(page.getByText('Unsynced secret thought')).toHaveCount(0);
    await page.goto('/me/settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    // The same account signs in again: the kept change syncs.
    await signIn(page, acct);
    await expect(page.getByRole('status').filter({ hasText: 'Synced' })).toBeVisible({ timeout: 15_000 });
    await page.goto('/journal');
    await expect(page.getByText('Unsynced secret thought')).toBeVisible();
  });
});

test('signing out while offline stays signed out after reconnecting', async ({ page, context }) => {
  await register(page, 'Offline Signout');
  await swReady(page);
  await goOffline(context, page, true);
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await goOffline(context, page, false);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  const me = await page.evaluate(async () => (await fetch('/api/auth/me')).status);
  expect(me).toBe(401);
});
