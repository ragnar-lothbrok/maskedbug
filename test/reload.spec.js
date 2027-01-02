// History that carries over to the next page of the tab, which a site has to turn on.
import { test, expect } from '@playwright/test';

const entries = async (page) => {
  await page.getByRole('button', { name: 'Report a bug' }).click();
  return (await page.getByRole('dialog').getByRole('listitem').allTextContents()).join('\n');
};
const load = (page, options) => page.goto('/test/fixture.html').then(() => page.evaluate((o) => { window.widget = MaskedBug.init(o); }, options));
const stored = (page) => page.evaluate(() => sessionStorage.length + Object.keys(localStorage).filter((k) => k !== 'probe').length);

test('by default nothing is stored and a reload starts afresh', async ({ page }) => {
  await load(page, {});
  await page.evaluate(() => { addEventListener('pagehide', () => { localStorage.setItem('probe', `stored:${sessionStorage.length}`); }); console.log('first page'); });
  await load(page, {});
  expect(await page.evaluate(() => localStorage.getItem('probe'))).toBe('stored:0');
  expect(await entries(page)).not.toContain('first page');
});

test('with keepOnReload the history carries over, masked, and storage is emptied again', async ({ page }) => {
  await load(page, { keepOnReload: true });
  await page.evaluate(() => {
    console.log('first page for jane@example.com');
    addEventListener('pagehide', () => { localStorage.setItem('probe', sessionStorage.getItem('maskedbug')); });
  });
  await load(page, { keepOnReload: true });
  const raw = await page.evaluate(() => localStorage.getItem('probe'));
  expect(raw).toContain('first page for [email]');
  expect(raw).not.toContain('jane@example.com');
  expect(await stored(page)).toBe(0);
  await page.evaluate(() => console.log('second page'));
  await load(page, { keepOnReload: true });
  const text = await entries(page);
  expect(text).toContain('first page for [email]');
  expect(text.indexOf('second page')).toBeGreaterThan(text.indexOf('first page'));
  expect(text.match(/first page/g)).toHaveLength(1);
});

test('the time limit counts across pages, and destroy leaves nothing behind', async ({ page }) => {
  await load(page, { keepOnReload: true, keepMinutes: 0.02 });
  await page.evaluate(() => console.log('too old'));
  await page.waitForTimeout(1400);
  await load(page, { keepOnReload: true, keepMinutes: 0.02 });
  expect(await entries(page)).not.toContain('too old');
  await page.evaluate(() => { console.log('before destroy'); widget.destroy(); });
  await load(page, { keepOnReload: true });
  expect(await entries(page)).not.toContain('before destroy');
});
