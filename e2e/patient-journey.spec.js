import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.use({ timezoneId: 'Asia/Kolkata' });

const PASSWORD = 'correct horse battery';

/** Registers through the form and skips the first settings. */
async function register(page) {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  await page.goto('/');
  await page.getByRole('link', { name: 'Create an account' }).click();
  await page.getByLabel('Full name').fill('Asha Rao');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await expect(recorded(page, 0)).toBeVisible();
  return email;
}

const recorded = (page, count) => page.getByRole('heading', { name: `${count} of 4 recorded` });
/** Through the navigation. On phones, some pages are behind Menu. */
async function goTo(page, name) {
  const link = page.getByRole('navigation').getByRole('link', { name, exact: true }).filter({ visible: true });
  const menu = page.getByRole('navigation').getByRole('link', { name: 'Menu' }).filter({ visible: true });
  if (await link.count()) return link.click();
  await menu.click();
  return page.getByRole('main').getByRole('link', { name: new RegExp(`^${name}`) }).click();
}
const stat = (page, name) => page.locator('.stat', { hasText: name }).locator('dd');

// The add button in the navigation, which every page has.
const openForm = (page) => page.locator('.sidebar-add, .tabbar-add').filter({ visible: true }).click();
async function addReading(page, value, { slot, ...fields } = {}) {
  await openForm(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Number on your meter/).fill(String(value));
  if (slot) await dialog.getByRole('radio', { name: slot }).check({ force: true });
  if (fields.Time) await dialog.getByRole('button', { name: 'Change time' }).click();
  if (fields.Note) await dialog.getByRole('button', { name: 'Add a note' }).click();
  for (const [label, text] of Object.entries(fields)) await dialog.getByLabel(label, { exact: true }).fill(text);
  await dialog.getByRole('button', { name: 'Save reading' }).click();
}

/** Closes what is shown after saving. */
async function closeResult(page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('a patient records a full day and reads the report', async ({ page, isMobile }) => {
  test.slow(); // by far the longest journey
  const email = await register(page);

  // The rules of the form, each with its own message.
  await openForm(page);
  const form = page.getByRole('dialog');
  const value = form.getByLabel(/^Number on your meter/);
  const save = form.getByRole('button', { name: 'Save reading' });
  await save.click();
  await expect(form).toContainText('Please enter a glucose value.');
  await value.fill('39');
  await save.click();
  await expect(form).toContainText('Value must be between 40 and 600 mg/dl.');
  await page.keyboard.press('Escape');

  await addReading(page, 200, { slot: 'After lunch', Time: '00:00' });
  await closeResult(page);
  await openForm(page);
  await value.fill('100');
  await form.getByRole('radio', { name: /After lunch/ }).check({ force: true });
  await save.click();
  await expect(form).toContainText('You already have an After lunch reading for this date.');
  await page.keyboard.press('Escape');

  for (const [index, [slot, reading]] of [['Morning (fasting)', 90], ['After breakfast', 130], ['After dinner', 61]].entries()) {
    await addReading(page, reading, { slot, Time: '00:00' });
    await closeResult(page);
    await expect(recorded(page, index + 2)).toBeVisible();
  }
  await expect(page.getByText('All 4 readings recorded today')).toBeVisible();

  // Adding is still offered, but says at once that today is full. Choosing today again does not get around it.
  await openForm(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Today is complete' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Add to another day' }).click();
  const yesterday = await dialog.getByLabel('Date').inputValue();
  await dialog.getByLabel('Date').fill(new Date(Date.parse(yesterday) + 86_400_000).toISOString().slice(0, 10));
  await dialog.getByLabel(/^Number on your meter/).fill('100');
  await expect(dialog).toContainText('Today already has 4 readings');
  await dialog.getByRole('button', { name: 'Save reading' }).click();
  await expect(dialog).toContainText('You can add only 4 readings per day.');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await goTo(page, 'History');
  await page.getByRole('button', { name: /^Edit 61 / }).click();
  await page.getByLabel(/^Number on your meter/).fill('80');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await closeResult(page);
  await page.getByRole('button', { name: /^Delete 200 / }).click();
  await page.getByRole('button', { name: 'Delete reading' }).click();
  await expect(page.getByRole('button', { name: /^Delete 200 / })).toHaveCount(0);

  await goTo(page, 'Reports');
  for (const type of ['Daily', 'Month to date', 'Custom range']) {
    await page.getByRole('link', { name: type, exact: true }).click();
    await expect(page.getByRole('heading', { name: `${type} report` })).toBeVisible();
    await expect(stat(page, 'Average')).toHaveText('100 mg/dL');
    await expect(stat(page, 'Lowest')).toHaveText('80 mg/dL');
    await expect(stat(page, 'Highest')).toHaveText('130 mg/dL');
  }
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Export CSV' }).click();
  expect((await readFile(await (await download).path(), 'utf8')).trim().split('\r\n')).toHaveLength(4);
  await page.getByRole('link', { name: 'Monthly', exact: true }).click();
  await expect(page.getByText('No readings were recorded in this period.')).toBeVisible();

  if (isMobile) await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  // Back on the page they left.
  await expect(page.getByRole('heading', { level: 1, name: isMobile ? 'Settings' : 'Reports' })).toBeVisible();
});

test('a second patient on the same device sees none of the first one’s data', async ({ page, isMobile }) => {
  await register(page);
  await addReading(page, 222, { Time: '00:00' });
  await closeResult(page);
  await expect(recorded(page, 1)).toBeVisible();
  if (isMobile) await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await register(page);
  await page.goto('/history?view=list');
  await expect(page.getByText('No readings yet.')).toBeVisible();
});

test('personal settings change every screen', async ({ page }) => {
  await register(page);
  await page.goto('/welcome');
  await page.getByRole('radio', { name: 'mmol/L' }).check();
  await page.getByLabel('Highest').fill('8.0');
  await page.getByRole('button', { name: 'Save and start' }).click();
  await expect(page.getByRole('button', { name: /After dinner.*around.*Record/ })).toBeVisible();

  // 9.0 mmol/L is within the general range but above this patient's own.
  await addReading(page, '9.0', { Time: '00:00' });
  await closeResult(page);
  await expect(page.locator('.day-value')).toHaveText('9.0 mmol/L');
  await expect(page.locator('.day').getByText('High', { exact: true })).toBeVisible();
  await page.goto('/reports');
  await expect(stat(page, 'Average')).toHaveText('9.0 mmol/L');

  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download reminders' }).click();
  expect(await readFile(await (await download).path(), 'utf8')).toContain('RRULE:FREQ=DAILY');

  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('no page scrolls sideways', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sweety-text', 'largest')); // the hardest case
  await register(page);
  await addReading(page, 145, { Time: '00:00', Note: 'a-very-long-unbroken-note-'.repeat(8) });
  await closeResult(page);
  for (const path of ['/', '/history', '/history?view=list', '/insights', '/reports', '/reports?type=month-to-date', '/experiments', '/share', '/menu', '/settings', '/welcome']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('readings survive a lost connection', async ({ page, context }) => {
  await register(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload(); // the app itself opens from the device
  await expect(page.getByText(/You can still add readings/)).toBeVisible();
  await addReading(page, 131, { Time: '00:00' });
  await expect(page.getByRole('heading', { name: 'Kept on this device' })).toBeVisible();
  await closeResult(page);
  await page.reload();
  await expect(recorded(page, 1)).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText('1 reading from this device is now saved')).toBeVisible({ timeout: 20_000 });
  await goTo(page, 'Reports');
  await expect(stat(page, 'Average')).toHaveText('131 mg/dL');
  await expect(stat(page, 'Readings')).toHaveText('1');
});

test('a patient starts an experiment, then shares a summary and stops sharing', async ({ page, browser }) => {
  await register(page);
  await goTo(page, 'Experiments');
  await page.getByRole('button', { name: 'New experiment' }).click();
  await page.getByRole('button', { name: 'Does a walk after eating help?' }).click();
  await page.getByRole('button', { name: 'Create experiment' }).click();
  await page.getByRole('button', { name: 'Start: Same meal, no walk' }).click();
  await page.getByRole('radio', { name: 'Lunch' }).check({ force: true });
  await expect(page.getByRole('dialog')).toContainText('The second check will be “After lunch”.');
  await page.getByLabel(/^Number on your meter/).fill('112');
  await page.getByRole('button', { name: 'Save reading' }).click();
  await expect(page.getByRole('dialog')).toContainText('Try started.');
  await closeResult(page);
  await goTo(page, 'Today');
  await expect(page.getByRole('heading', { name: /^Second check at/ })).toBeVisible();
  await expect(recorded(page, 1)).toBeVisible(); // it is one of the day's four

  await goTo(page, 'Doctor and family');
  await page.getByLabel('Write it down when you think of it').fill('Is my target right?');
  await page.getByRole('button', { name: 'Add question' }).click();
  await page.getByRole('button', { name: 'Share with doctor' }).click();
  await page.getByLabel('Who is it for?').fill('Dr Mehta');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = await page.getByLabel('Link', { exact: true }).inputValue();
  await page.getByRole('button', { name: 'Done' }).click();

  const doctor = await (await browser.newContext()).newPage();
  await doctor.goto(url);
  await expect(doctor.getByRole('heading', { name: 'Asha Rao: glucose summary' })).toBeVisible();
  await expect(doctor.getByText('Is my target right?')).toBeVisible();
  await expect(stat(doctor, 'Average')).toHaveText('112 mg/dL');

  await page.getByRole('button', { name: 'Stop sharing with Dr Mehta' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stop sharing' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await doctor.reload();
  await expect(doctor.getByRole('alert')).toContainText('no longer shared');
  await doctor.context().close();
});

test('a doctor reads the reports of a patient who added them', async ({ page, browser }) => {
  const other = await (await browser.newContext({ timezoneId: 'Asia/Kolkata' })).newPage();
  const email = `doctor-${crypto.randomUUID()}@example.com`;
  await other.goto('/register');
  await other.getByRole('radio', { name: 'I am a doctor' }).check({ force: true });
  await other.getByLabel('Full name').fill('Dr Mehta');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password').fill(PASSWORD);
  await other.getByRole('button', { name: 'Create account' }).click();
  await expect(other.getByText('No patient has added you yet.')).toBeVisible();

  await register(page);
  await addReading(page, 145, { slot: 'After lunch', Time: '00:00', Note: 'private thought' });
  await closeResult(page);
  await goTo(page, 'Doctor and family');
  await page.getByLabel('Your doctor’s email').fill(email);
  await page.getByRole('button', { name: 'Give access' }).click();
  await expect(page.getByRole('button', { name: 'Remove Dr Mehta' })).toBeVisible();

  await other.reload();
  await other.getByRole('link', { name: /^Asha Rao/ }).click();
  for (const type of ['Daily', 'Month to date']) {
    await other.getByRole('link', { name: type, exact: true }).click();
    await expect(other.getByRole('heading', { name: `${type} report` })).toBeVisible();
    await expect(stat(other, 'Average')).toHaveText('145 mg/dL');
  }
  await expect(other.getByRole('region', { name: /^Every reading/ })).toContainText('After lunch');
  await expect(other.getByText('private thought')).toHaveCount(0);

  await page.getByRole('button', { name: 'Remove Dr Mehta' }).click();
  await page.getByRole('button', { name: 'Remove access' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await other.reload();
  await expect(other.getByRole('alert')).toContainText('Patient not found.');
  await other.context().close();
});

test('a long table shows the latest rows, and all of them when asked or printed', async ({ page }) => {
  await register(page);
  const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  for (let index = 0; index < 16; index += 1) {
    const data = { value: 100 + index, date: day(2 + Math.floor(index / 4)), time: `0${index % 4}:00`, slot: ['morning', 'after_breakfast', 'after_lunch', 'after_dinner'][index % 4], notes: null };
    const response = await page.request.post('/api/readings', { data, headers: { 'X-Requested-With': 'sweety' } });
    expect(response.status()).toBe(201);
  }
  await page.goto('/reports?type=range');
  const rows = page.getByRole('region', { name: /^Every reading/ }).locator('tbody tr').filter({ visible: true });
  await expect(rows).toHaveCount(10);
  await page.emulateMedia({ media: 'print' });
  await expect(rows).toHaveCount(16);
  await page.emulateMedia({ media: 'screen' });
  await page.getByRole('button', { name: 'Show all 16 readings' }).click();
  await expect(rows).toHaveCount(16);
});
