// Flutter patient web app, served at /: the same app as on Android, with its encrypted store in the browser.
import { expect, test, type Page } from '@playwright/test';
import { ACCOUNTS, button, ready, register, text, type } from './helpers.js';

async function signIn(page: Page, who: { email: string; password: string }, name: string) {
  await page.goto('/');
  await type(page.getByLabel('Email'), who.email);
  await type(page.getByLabel('Password'), who.password);
  await button(page, 'Sign in').click();
  await expect(page.getByRole('heading', { name: `Hello, ${name}.` })).toBeVisible();
}

// Waits until mindful_sw.js controls the page and has cached the app. (waitForFunction would take the async
// predicate's Promise itself as truthy, so this polls.)
async function offlineReady(page: Page) {
  await expect.poll(() => page.evaluate(async () =>
    !!navigator.serviceWorker.controller && (await (await caches.open('mindful-web')).keys()).length > 10), { timeout: 30_000 }).toBe(true);
}

test('loads under its CSP, fetches nothing from other origins, logs no errors', async ({ page, baseURL }) => {
  const external: string[] = [], problems: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(baseURL!) && !/^(blob|data):/.test(r.url())) external.push(r.url()); });
  // A 401 is the normal answer to /auth/me while signed out.
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/');
  await ready(page);
  await expect(button(page, 'Sign in')).toBeVisible();
  await signIn(page, ACCOUNTS.user, 'Asha (DEMO)');
  await expect(page.getByRole('tab', { name: 'Journal' })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(external).toEqual([]);
  expect(problems).toEqual([]);
});

test('staff are turned away and pointed to /staff/', async ({ page }) => {
  await page.goto('/');
  await type(page.getByLabel('Email'), ACCOUNTS.pro.email);
  await type(page.getByLabel('Password'), ACCOUNTS.pro.password);
  await button(page, 'Sign in').click();
  await expect(text(page, /sign in at \/staff\//)).toBeVisible();
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});

test('a journal entry written offline is kept, then syncs once when back online', async ({ page, context }) => {
  const who = await register(page, 'Web Patient');
  await signIn(page, who, 'Web Patient');
  await offlineReady(page);
  await context.setOffline(true);
  await page.getByRole('tab', { name: 'Journal' }).click();
  await button(page, 'New entry').click();
  await type(page.getByLabel("What's on your mind?"), 'Written on a train with no signal.');
  await button(page, 'Save').click();
  await expect(text(page, 'Not synced yet')).toBeVisible();

  // Still there after a reload while offline: the app comes from the service worker, the entry from the encrypted store.
  await page.reload();
  await page.getByRole('tab', { name: 'Journal' }).click();
  await expect(text(page, /Written on a train/).first()).toBeVisible();
  await expect(text(page, 'Not synced yet').first()).toBeVisible();

  await context.setOffline(false);
  await expect.poll(async () => {
    const { records } = await (await page.request.get('/api/sync/pull')).json();
    return records.filter((r: any) => r.kind === 'journal' && JSON.stringify(r.data).includes('Written on a train')).length;
  }, { timeout: 30_000 }).toBe(1);
});

test('Help opens offline and signed out after one visit', async ({ page, context }) => {
  await page.goto('/');
  await ready(page);
  await offlineReady(page);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: /^Help/ }).first().click();
  await expect(text(page, /14416/).first()).toBeVisible();
  await expect(text(page, /112/).first()).toBeVisible();
});

test('the encrypted store keeps no readable entry text in the browser', async ({ page }) => {
  const who = await register(page, 'Private Patient');
  await signIn(page, who, 'Private Patient');
  await page.getByRole('tab', { name: 'Journal' }).click();
  await button(page, 'New entry').click();
  await type(page.getByLabel("What's on your mind?"), 'zebra-secret-phrase');
  await button(page, 'Save').click();
  await expect(text(page, 'Saved.')).toBeVisible();
  // Everything the page stored, as text: IndexedDB (SQLite pages) and localStorage.
  const dump = await page.evaluate(async () => {
    let out = JSON.stringify(localStorage);
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>((ok, fail) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
      for (const store of Array.from(db.objectStoreNames)) {
        const all = await new Promise<any[]>((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); });
        for (const v of all) out += v instanceof Blob ? await v.text() : v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? new TextDecoder().decode(v as ArrayBuffer) : JSON.stringify(v);
      }
      db.close();
    }
    return out;
  });
  expect(dump.length).toBeGreaterThan(1000);
  expect(dump).not.toContain('zebra-secret-phrase');
});
