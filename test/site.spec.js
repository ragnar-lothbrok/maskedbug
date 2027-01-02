// The demo page and the docs: the theme switch, the specimen plate and the masking bench.
import { test, expect } from '@playwright/test';

const PAGES = ['/', '/docs/', '/docs/reference.html', '/docs/report-format.html'];
const background = (page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

for (const path of PAGES) {
  test(`the colour switch on ${path} overrides the system setting and is not saved`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(path);
    const light = await background(page);
    await page.getByRole('radio', { name: 'Dark' }).check();
    const dark = await background(page);
    expect(dark).not.toBe(light);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.getByRole('radio', { name: 'Light' }).check();
    expect(await background(page)).toBe(light);
    await page.getByRole('radio', { name: 'Auto' }).check();
    expect(await background(page)).toBe(dark);
    await page.emulateMedia({ colorScheme: 'light' });
    expect(await background(page)).toBe(light);
    await page.getByRole('radio', { name: 'Dark' }).check();
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, '']);
    await page.goto(path);
    await expect(page.getByRole('radio', { name: 'Auto' })).toBeChecked();
    expect(await background(page)).toBe(light);
  });
}

test('the switch on the demo page also changes the widget', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Report a bug' });
  const colour = () => button.evaluate((node) => getComputedStyle(node).backgroundColor);
  const light = await colour();
  await page.getByRole('radio', { name: 'Dark' }).check();
  const dark = await colour();
  expect(dark).not.toBe(light);
  await page.getByRole('radio', { name: 'Auto' }).check();
  expect(await colour()).toBe(light);
});

test('each label on the plate shows what the report really holds', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('status').filter({ hasText: 'caught' })).toHaveText('1 of 5 caught');
  await page.getByRole('button', { name: 'Throw error' }).click();
  await page.getByRole('button', { name: 'Send request' }).click();
  await page.getByRole('textbox', { name: 'Type anything' }).click();
  await page.keyboard.type('my secret words');
  await page.getByRole('button', { name: 'Account of Asha Rao' }).click();
  await expect(page.locator('#count')).toContainText('All 5 caught');
  const labels = await page.locator('.tag.on p').allTextContents();
  expect(labels).toHaveLength(5);
  await page.getByRole('button', { name: 'Open the reporter' }).click();
  const report = (await page.getByRole('dialog').getByRole('listitem').allTextContents()).join('\n');
  for (const label of labels) expect(report).toContain(label);
  for (const secret of ['jane@example.com', '4111', 'hunter2', 'demo-secret-1', 'my secret words', 'Asha Rao']) expect(report + labels.join()).not.toContain(secret);
  await expect(page.getByRole('dialog').locator('.tape').first()).toHaveText('[email]');
});

test('the masking bench covers text as it is typed and never treats it as HTML', async ({ page }) => {
  await page.goto('/');
  const kept = page.getByRole('group', { name: 'What the report keeps' });
  await expect(kept).not.toContainText('jane@example.com');
  await page.getByRole('textbox', { name: 'What the page logs' }).fill('<img src=x onerror=alert(1)> asha@example.com');
  await expect(kept).toHaveText('<img src=x onerror=alert(1)> [email]');
  await expect(kept.locator('img')).toHaveCount(0);
  await expect(page.locator('#tally')).toContainText('1 private part taped over');
});

test('pages fit phones, tablets and desktops, with touch-sized controls on phones', async ({ page }) => {
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of PAGES) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0);
      if (width > 360) continue;
      const small = await page.evaluate(() => [...document.querySelectorAll('button,nav a,.theme label,.tag input,textarea')].filter((n) => n.getBoundingClientRect().height < 39.5).map((n) => n.textContent));
      expect(small, path).toEqual([]);
    }
  }
});
