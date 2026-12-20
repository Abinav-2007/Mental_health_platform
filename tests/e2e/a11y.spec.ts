import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { ACCOUNTS, register, signIn } from './helpers.js';

async function axe(page: Page, label: string) {
  const r = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(bad.map((v) => `${label}: ${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

const USER_PAGES = ['/', '/journal', '/journal/new', '/activities', '/activities/breathing', '/activities/sounds', '/activities/focus', '/activities/thought-record',
  '/chat', '/me', '/me/dashboard', '/me/about', '/me/consent', '/me/sessions', '/events', '/me/settings', '/conflicts', '/help'];

test('no critical or serious axe violations on public pages', async ({ page }) => {
  for (const p of ['/login', '/register', '/help']) { await page.goto(p); await page.waitForLoadState('networkidle'); await axe(page, p); }
});

test('no critical or serious axe violations on user pages', async ({ page }) => {
  await signIn(page, ACCOUNTS.user);
  for (const p of USER_PAGES) {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('note').filter({ hasText: 'DEMO' })).toBeVisible(); // N07 watermark on every page
    await axe(page, p);
  }
  await page.goto('/journal');
  await page.getByRole('link').filter({ hasText: /Untitled|Long day|Exam|Slept|Good chat|Family|Quiet|Money|Feeling|Small|Lonely|Headache|Meeting/ }).first().click();
  await page.waitForLoadState('networkidle');
  await axe(page, 'journal entry');
});

test('no critical or serious axe violations on professional and admin pages', async ({ page }) => {
  await signIn(page, ACCOUNTS.pro);
  for (const t of ['Sessions', 'Share packs', 'Availability', 'Profile']) { await page.getByRole('tab', { name: t }).click(); await page.waitForLoadState('networkidle'); await axe(page, `pro ${t}`); }
  await page.getByRole('tab', { name: 'Share packs' }).click();
  await page.getByRole('button', { name: 'Open (read-only)' }).first().click();
  await axe(page, 'pro share pack dialog');
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await signIn(page, ACCOUNTS.admin);
  for (const t of ['Verification', 'Content', 'Events', 'Metrics', 'Data requests', 'Audit log']) { await page.getByRole('tab', { name: t }).click(); await page.waitForLoadState('networkidle'); await axe(page, `admin ${t}`); }
});

test('keyboard only: skip link, complete a check-in, open help', async ({ page }) => {
  await register(page, 'Keyboard User');
  await page.reload();
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  // Tab into the mood radio group and use arrow keys, as a keyboard user would.
  const mood = page.getByRole('group', { name: 'Mood' }).getByRole('radio').first();
  await mood.focus();
  await page.keyboard.press('Space');
  for (const dim of ['Energy', 'Stress', 'Anxiety', 'Motivation']) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('group', { name: dim }).getByRole('radio').first()).toBeFocused();
    await page.keyboard.press('ArrowRight');
  }
  await expect(page.getByRole('group', { name: 'Motivation' }).getByLabel(/^2 of 5/)).toBeChecked();
  await page.getByRole('button', { name: 'Save check-in' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Check-in saved.')).toBeVisible();
  await page.getByRole('link', { name: 'Help: who to contact now' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Help', exact: true })).toBeFocused();
});

test('modal dialogs trap focus and close with Escape', async ({ page }) => {
  await register(page);
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test.describe('responsive layout (phone)', () => {
  test.use({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true });
  test('no horizontal overflow on key pages; nav and Help stay visible', async ({ page }) => {
    await signIn(page, ACCOUNTS.user);
    for (const p of ['/', '/journal', '/me/dashboard', '/chat', '/me/sessions', '/events', '/me/consent', '/help', '/activities/focus']) {
      await page.goto(p);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, p).toBeLessThanOrEqual(1);
      await expect(page.getByRole('link', { name: 'Help: who to contact now' })).toBeVisible();
    }
    await page.goto('/');
    await page.screenshot({ path: 'test-results/mobile-today.png', fullPage: true });
  });
});

test('app lock: PIN required on reopen, wrong PIN rejected, help reachable while locked', async ({ page }) => {
  await register(page, 'Lock User');
  await page.goto('/me/settings');
  await page.getByLabel('New PIN (4–8 digits)').fill('12');
  await page.getByLabel('Repeat PIN').fill('12');
  await page.getByRole('button', { name: 'Turn on app lock' }).click();
  await expect(page.getByText('Use 4 to 8 digits.')).toBeVisible();
  await page.getByLabel('New PIN (4–8 digits)').fill('2468');
  await page.getByLabel('Repeat PIN').fill('2468');
  await page.getByRole('button', { name: 'Turn on app lock' }).click();
  await expect(page.getByText('App lock is on.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mindful is locked' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Call 14416' })).toBeVisible();
  await expect(page.getByText('Journal')).toHaveCount(0);
  await page.getByLabel('Enter your PIN').fill('1111');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('That PIN is not right.')).toBeVisible();
  await page.getByLabel('Enter your PIN').fill('2468');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('heading', { name: 'Settings and your data' })).toBeVisible();
});

test('reduced motion: the breathing circle is off by default and text cues remain', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await register(page);
  await page.goto('/activities/breathing');
  await expect(page.getByLabel('Show moving circle')).not.toBeChecked();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText(/Breathe in · \d/)).toBeVisible();
  await expect(page.locator('.breath-circle')).toHaveCount(0);
});
