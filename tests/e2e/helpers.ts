import { expect, type Page, type BrowserContext } from '@playwright/test';

export const ACCOUNTS = {
  user: { email: 'asha@demo.local', password: 'DemoUser#2026' },
  user2: { email: 'ravi@demo.local', password: 'DemoUser#2026' },
  pro: { email: 'dr.meera@demo.local', password: 'DemoPro#2026' },
  admin: { email: 'admin@demo.local', password: 'DemoAdmin#2026' },
};

export async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

let n = 0;
export async function register(page: Page, name = 'E2E user') {
  const email = `e2e${Date.now()}${n++}@test.local`;
  await page.goto('/register');
  await page.getByLabel('Name to show').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password-123456');
  await page.getByLabel('I am 18 or older').check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  return { email, password: 'password-123456' };
}

// Wait until the service worker controls the page, so the app shell is cached for offline use.
export async function swReady(page: Page) {
  await page.waitForFunction(async () => {
    const r = await navigator.serviceWorker.ready;
    return !!r.active && !!navigator.serviceWorker.controller;
  }, undefined, { timeout: 20_000 }).catch(async () => {
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
  });
}

export async function goOffline(ctx: BrowserContext, page: Page, offline: boolean) {
  await ctx.setOffline(offline);
  await page.evaluate((o) => window.dispatchEvent(new Event(o ? 'offline' : 'online')), offline);
}

export async function apiAs(page: Page, path: string) {
  return page.evaluate(async (p) => (await fetch(p)).json(), path);
}
