import { expect, test } from '@playwright/test';
import { ACCOUNTS, register, signIn } from './helpers.js';

test.describe('user journey', () => {
  test('check-in, journal, reflection with correction, About me, dashboard', async ({ page }) => {
    await register(page, 'Journey Tester');
    // Validation: core questions required.
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByText('Please answer the five core questions')).toBeVisible();
    for (const [dim, v] of [['Mood', 2], ['Energy', 3], ['Stress', 4], ['Anxiety', 4], ['Motivation', 2]] as const) {
      await page.getByRole('group', { name: dim }).getByLabel(new RegExp(`^${v} of 5`)).check();
    }
    await page.getByRole('button', { name: 'Add more (optional)' }).click();
    await page.getByRole('group', { name: /Sleep quality/ }).getByLabel(/^3 of 5/).check();
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByText('Check-in saved.')).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Synced' })).toBeVisible();

    await page.getByRole('link', { name: 'Journal', exact: true }).click();
    await expect(page.getByText('No entries yet.')).toBeVisible();
    await page.getByRole('link', { name: 'Write your first entry' }).click();
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Write something first.')).toBeVisible();
    await page.getByLabel('Title (optional)').fill('Exam week');
    await page.getByLabel("What's on your mind?").fill('I feel anxious and worried about my exams. Could not sleep well.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Reflect on this' }).click();
    await expect(page.getByRole('heading', { name: 'Gathering your thoughts' })).toBeVisible();
    await expect(page.getByText(/Possibly/)).toBeVisible();
    await page.getByRole('button', { name: 'Correct it' }).click();
    await page.getByLabel('How did you actually feel?').fill('overwhelmed');
    await page.getByRole('button', { name: 'Save', exact: true }).last().click();
    await expect(page.getByText('You said:')).toBeVisible();

    await page.goto('/me/about');
    await expect(page.getByText('Sometimes feels overwhelmed')).toBeVisible();
    await expect(page.getByRole('list').getByText('Exams or studies weigh on you')).toBeVisible();
    await page.getByRole('button', { name: 'Remove Exams or studies weigh on you' }).click();
    await expect(page.getByText('It will not be inferred again')).toBeVisible();

    await page.goto('/me/dashboard');
    await expect(page.getByRole('heading', { name: /Your week/ })).toBeVisible();
    await expect(page.getByText(/There's no earlier week to compare with yet/)).toBeVisible();
    await expect(page.getByText(/6 days have no check-in/)).toBeVisible();
  });

  test('seeded demo user sees an honest worsening-week report', async ({ page }) => {
    await signIn(page, ACCOUNTS.user);
    await page.goto('/me/dashboard');
    await expect(page.getByText(/This week looked harder than last/)).toBeVisible();
    await expect(page.getByText(/2 days have no check-in/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Who you can talk to' })).toBeVisible();
    await page.getByText('Show as a table').click();
    await expect(page.getByRole('table').nth(1)).toBeVisible();
  });

  test('chat: rules reply, crisis routed to help card, clear history', async ({ page }) => {
    await register(page);
    await page.getByRole('link', { name: 'Chat' }).click();
    await expect(page.getByText('AI, not a person. Not monitored.')).toBeVisible();
    await page.getByLabel('Message').fill('I feel so lonely tonight');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByText(/might be feeling lonely/)).toBeVisible();
    await page.getByLabel('Message').fill("I can't do this anymore");
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', { name: 'Call 14416' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Call 112' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Clear history' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByText("Say hello, or tell me what's on your mind.")).toBeVisible();
  });

  test('consent centre: AI disclosure before first AI use, sharing toggle, history', async ({ page }) => {
    await register(page);
    await page.goto('/me/consent');
    await page.getByRole('switch', { name: 'Chat with AI' }).click();
    await expect(page.getByRole('dialog', { name: 'Before you use AI' })).toBeVisible();
    await expect(page.getByRole('dialog').getByText(/Gemini service, which may use them/)).toBeVisible();
    await page.getByRole('button', { name: 'I understand, turn it on' }).click();
    await expect(page.getByRole('switch', { name: 'Chat with AI' })).toBeChecked();
    await page.getByRole('switch', { name: 'Sharing with professionals' }).check();
    await expect(page.getByRole('switch', { name: 'Sharing with professionals' })).toBeChecked();
    await page.getByRole('button', { name: 'Turn all AI off' }).click();
    await expect(page.getByRole('switch', { name: 'Chat with AI' })).not.toBeChecked();
    await expect(page.getByText(/Ledger version 6/)).toBeVisible();
  });

  test('sessions: book, share pack, revoke; professional sees and loses access', async ({ page, browser }) => {
    await register(page, 'Booker');
    await page.goto('/me/consent');
    await page.getByRole('switch', { name: 'Sharing with professionals' }).check();
    await expect(page.getByRole('switch', { name: 'Sharing with professionals' })).toBeChecked();
    await page.goto('/');
    for (const dim of ['Mood', 'Energy', 'Stress', 'Anxiety', 'Motivation']) await page.getByRole('group', { name: dim }).getByLabel(/^3 of 5/).check();
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByText('Check-in saved.')).toBeVisible();
    await page.goto('/me/sessions');
    const meera = page.getByRole('listitem').filter({ hasText: 'Dr. Meera Iyer (DEMO)' }).filter({ hasText: 'Verified by admin' });
    await meera.getByText(/open slot/).click();
    await meera.getByRole('button', { name: /^Request/ }).first().click();
    await expect(page.getByText('Session requested.')).toBeVisible();
    await page.getByRole('button', { name: 'Create share pack' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Create share pack' }).click();
    await expect(page.getByText('Share pack created.')).toBeVisible();

    const proCtx = await browser.newContext();
    const pro = await proCtx.newPage();
    await signIn(pro, ACCOUNTS.pro);
    await pro.getByRole('tab', { name: 'Share packs' }).click();
    const row = pro.getByRole('listitem').filter({ hasText: 'Booker' });
    await row.getByRole('button', { name: 'Open (read-only)' }).click();
    await expect(pro.getByRole('dialog').getByRole('heading', { name: 'Check-ins' })).toBeVisible();
    await pro.getByRole('dialog').getByRole('button', { name: 'Close' }).click();

    await page.reload();
    await expect(page.getByText(/Viewed 1 time/)).toBeVisible();
    await page.getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByText('Revoked.')).toBeVisible();

    await pro.reload();
    await pro.getByRole('tab', { name: 'Share packs' }).click();
    await expect(pro.getByText(/Booker · .* revoked by client/).first()).toBeVisible();
    await proCtx.close();
  });

  test('events: city filter on device, empty state, no location sent', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await register(page);
    await page.goto('/events');
    await expect(page.getByText('Choose a city to see events.')).toBeVisible();
    await page.getByLabel('City').selectOption('Chennai');
    await expect(page.getByText(/Verified/).first()).toBeVisible();
    await page.getByLabel('City').selectOption('Delhi');
    await expect(page.getByRole('heading', { name: 'Nothing nearby right now' })).toBeVisible();
    await expect(page.getByText(/Tele-MANAS/).first()).toBeVisible();
    expect(requests.filter((u) => u.includes('/api/') && /lat|lng|city/i.test(u))).toEqual([]);
  });

  test('activities: thought record, focus game, sounds page, breathing controls', async ({ page }) => {
    await register(page);
    await page.goto('/activities/thought-record');
    await page.getByRole('button', { name: 'Save worksheet' }).click();
    await expect(page.getByText('Describe the situation.')).toBeVisible();
    await page.getByLabel('1. Situation: what happened?').fill('Presentation at work');
    await page.getByLabel('2. Thought: what went through your mind?').fill('Everyone will think I am bad at this');
    await page.getByLabel('5. An alternative, balanced view').fill('I prepared well; one slip is normal');
    await page.getByRole('button', { name: 'Save worksheet' }).click();
    await expect(page.getByText(/Presentation at work/)).toBeVisible();
    await page.goto('/activities/focus');
    await page.getByRole('button', { name: 'Card 1, face down' }).click();
    await expect(page.getByRole('button', { name: /^Card 1: / })).toBeVisible();
    await page.goto('/activities/sounds');
    await expect(page.getByText(/Licence: CC0 1.0 \(generated\)/).first()).toBeVisible();
    await page.getByRole('button', { name: 'Play White noise' }).click();
    await page.getByRole('button', { name: 'Stop White noise' }).click();
    await page.goto('/activities/breathing');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByText(/Breathe in · \d/)).toBeVisible();
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  });

  test('N09: one-tap mood before and after an activity feeds "What helps me"', async ({ page }) => {
    await register(page);
    await page.goto('/activities/thought-record');
    await page.getByRole('group', { name: 'How do you feel right now?' }).getByLabel(/^2 of 5/).check();
    await page.getByLabel('1. Situation: what happened?').fill('Missed the bus');
    await page.getByLabel('2. Thought: what went through your mind?').fill('My whole day is ruined');
    await page.getByRole('button', { name: 'Save worksheet' }).click();
    await page.getByRole('group', { name: 'And how do you feel now?' }).getByLabel(/^4 of 5/).check();
    await expect(page.getByRole('group', { name: 'And how do you feel now?' }).getByLabel(/^4 of 5/)).toBeChecked();
    // Navigate in-app (no reload): the dashboard refreshes itself when the pending tap syncs.
    await page.getByRole('link', { name: 'Me', exact: true }).click();
    await page.getByRole('link', { name: /^Dashboard/ }).click();
    await expect(page.getByText(/Guided discovery: you rated yourself/)).toContainText('2 higher');
  });

  test('N09: breathing keeps the mood tapped before Start, and a second session starts clean', async ({ page }) => {
    await register(page);
    await page.clock.install();
    await page.goto('/activities/breathing');
    const before = page.getByRole('group', { name: 'How do you feel right now?' });
    const after = page.getByRole('group', { name: 'And how do you feel now?' });
    const breathe = async () => {
      await page.clock.fastForward(25_000); // sessions under 20 seconds are not logged
      await page.getByRole('button', { name: 'Stop' }).click();
      await expect(after).toBeVisible();
    };
    await before.getByLabel(/^2 of 5/).check();
    await page.getByRole('button', { name: 'Start' }).click();
    await breathe();
    await after.getByLabel(/^4 of 5/).check();

    await page.getByRole('button', { name: 'Start' }).click();
    await expect(before).toBeVisible();
    await expect(before.getByRole('radio', { checked: true })).toHaveCount(0);
    await breathe();
    await expect(after.getByRole('radio', { checked: true })).toHaveCount(0);

    await expect.poll(async () => {
      const { records } = await (await page.request.get('/api/account/export.json')).json();
      return records.filter((r: any) => r.kind === 'activity_log').map((r: any) => `${r.data.activity} ${r.data.before} ${r.data.after}`).sort();
    }).toEqual(['breathing 2 4', 'breathing null null']);
  });

  test('N09: a second activity on Sounds or Guided discovery does not reuse the first "before" tap', async ({ page }) => {
    await register(page);
    await page.clock.install();
    const before = page.getByRole('group', { name: 'How do you feel right now?' });
    const after = page.getByRole('group', { name: 'And how do you feel now?' });
    const logs = async () => {
      const { records } = await (await page.request.get('/api/account/export.json')).json();
      return records.filter((r: any) => r.kind === 'activity_log').map((r: any) => `${r.data.activity} ${r.data.before} ${r.data.after}`).sort();
    };

    await page.goto('/activities/sounds');
    await before.getByLabel(/^2 of 5/).check();
    for (const round of [1, 2]) {
      await page.getByRole('button', { name: 'Play White noise' }).click();
      await expect(page.getByRole('button', { name: 'Stop White noise' })).toBeVisible();
      await page.clock.fastForward(35_000); // under 30 seconds is not logged
      await page.getByRole('button', { name: 'Stop White noise' }).click();
      await expect(after.getByRole('radio', { checked: true })).toHaveCount(0);
      if (round === 1) await after.getByLabel(/^4 of 5/).check();
    }
    await expect.poll(logs).toEqual(['sounds 2 4', 'sounds null null']);

    await page.goto('/activities/thought-record');
    await before.getByLabel(/^3 of 5/).check();
    for (const round of [1, 2]) {
      await page.getByLabel('1. Situation: what happened?').fill(`Situation ${round}`);
      await page.getByLabel('2. Thought: what went through your mind?').fill('A thought');
      await page.getByRole('button', { name: 'Save worksheet' }).click();
      await expect(page.getByLabel('1. Situation: what happened?')).toHaveValue('');
      await expect(after.getByRole('radio', { checked: true })).toHaveCount(0);
      if (round === 1) await after.getByLabel(/^5 of 5/).check();
    }
    await expect.poll(logs).toEqual(['sounds 2 4', 'sounds null null', 'thought_record 3 5', 'thought_record null null']);
  });

  test('habits and daily exercise', async ({ page }) => {
    await register(page);
    for (const h of ['Walk', 'Read', 'Water']) { await page.getByLabel('New habit').fill(h); await page.getByRole('button', { name: 'Add habit' }).click(); await expect(page.getByRole('checkbox', { name: h })).toBeVisible(); }
    await expect(page.getByLabel('New habit')).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Walk' }).check();
    await expect(page.getByRole('checkbox', { name: 'Walk' })).toBeChecked();
    await page.getByLabel('Also tick a habit (optional)').selectOption({ label: 'Read' });
    await page.getByRole('button', { name: 'Mark as done' }).click();
    await expect(page.getByText('Done today')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Read' })).toBeChecked();
    await page.goto('/me/dashboard');
    await expect(page.getByText('Walk: done on 1 of 7 days')).toBeVisible();
    await expect(page.getByText('Read: done on 1 of 7 days')).toBeVisible();
    await expect(page.getByText(/1<\/strong> of the last 7 days|of the last 7 days/).first()).toBeVisible();
  });

  test('settings: goals, data request, exports, delete account', async ({ page }) => {
    const acct = await register(page);
    await page.goto('/me/settings');
    await page.getByLabel('sleep').check();
    await page.getByRole('button', { name: 'Save goals' }).click();
    await expect(page.getByText('Goals saved.')).toBeVisible();
    await page.getByLabel('Details (the admin team will read this note)').fill('Please check my data');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText('Request sent to the admin team.')).toBeVisible();
    const json = await page.request.get('/api/account/export.json');
    expect(json.ok()).toBeTruthy();
    const pdf = await page.request.get('/api/account/export.pdf');
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await page.getByRole('dialog').getByLabel('Your password').fill(acct.password);
    await page.getByRole('dialog').getByLabel('Type DELETE to confirm').fill('DELETE');
    await page.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(page.getByText(/Account deleted/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible({ timeout: 10_000 });
    await page.getByLabel('Email').fill(acct.email);
    await page.getByLabel('Password').fill(acct.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  });
});

test('N10: trusted person is stored encrypted on the device only and shown on Help', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => sent.push(`${r.url()} ${r.postData() ?? ''}`));
  await register(page);
  await page.goto('/me/settings');
  await page.getByRole('button', { name: 'Save trusted person' }).click();
  await expect(page.getByText('Enter a name.')).toBeVisible();
  await page.getByLabel('Their name').fill('Priya');
  await page.getByLabel('Their phone number').fill('+91 98765 43210');
  await page.getByRole('button', { name: 'Save trusted person' }).click();
  await expect(page.getByText('Saved on this device only.')).toBeVisible();
  await page.getByRole('link', { name: 'Help: who to contact now' }).click();
  await expect(page.getByRole('link', { name: 'Call Priya' })).toHaveAttribute('href', 'tel:+919876543210');
  expect(sent.filter((s) => s.includes('98765'))).toEqual([]);
  const plain = await page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    let found = false;
    for (const d of dbs) {
      const db: IDBDatabase = await new Promise((ok) => { const r = indexedDB.open(d.name!); r.onsuccess = () => ok(r.result); });
      const all: unknown[] = await new Promise((ok) => { const r = db.transaction('meta').objectStore('meta').getAll(); r.onsuccess = () => ok(r.result); });
      if (JSON.stringify(all).includes('Priya')) found = true;
      db.close();
    }
    return found;
  });
  expect(plain).toBe(false);
});
