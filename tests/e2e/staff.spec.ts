// Flutter web app for professionals and admins, served at /staff/.
import { expect, test, type Page } from '@playwright/test';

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
