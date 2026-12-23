// Both web apps are Flutter: the patient app at / and the staff app at /staff/.
import { expect, type Locator, type Page } from '@playwright/test';

export const ACCOUNTS = {
  user: { email: 'asha@demo.local', password: 'DemoUser#2026' },
  user2: { email: 'ravi@demo.local', password: 'DemoUser#2026' },
  pro: { email: 'dr.meera@demo.local', password: 'DemoPro#2026' },
  admin: { email: 'admin@demo.local', password: 'DemoAdmin#2026' },
};

export const ready = (page: Page) => expect(page.locator('flt-semantics-host, flutter-view').first()).toBeAttached();

// Flutter draws its own fields and connects them on focus, so tests type like a person instead of setting values.
export async function type(field: Locator, text: string) {
  await field.click();
  await expect(field).toBeFocused();
  await field.page().waitForTimeout(150);
  await field.press('ControlOrMeta+A');
  await field.page().keyboard.type(text);
  await expect(field).toHaveValue(text);
}
export const button = (scope: Page | Locator, name: string | RegExp) => scope.getByRole('button', { name, exact: true });

// Flutter repeats messages in a live region for screen readers, so look only at what is drawn.
export const text = (page: Page, t: string | RegExp) => page.locator('flt-semantics-host').getByText(t);

let n = 0;
/** A new patient account, made through the API; the session cookie lands in the page's browser context. */
export async function register(page: Page, name = 'E2E user') {
  const email = `e2e${Date.now()}${n++}@test.local`;
  const password = 'password-123456';
  const r = await page.request.post('/api/auth/register', { data: { email, password, display_name: name, adult: true }, headers: { 'x-mh-client': '1' } });
  expect(r.ok(), await r.text()).toBe(true);
  return { email, password };
}
