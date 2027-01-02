// The optional language files, used the way a site would use them.
import { test, expect } from '@playwright/test';
import { picture } from './helpers.js';

test('a language file chosen in the script tag', async ({ page }) => {
  await page.goto('/test/fixture-lang.html');
  await page.getByRole('button', { name: 'Fehler melden' }).click();
  await expect(page.getByRole('dialog', { name: 'Fehler melden' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Text kopieren' })).toBeVisible();
  expect(await page.locator('[data-maskedbug]').getAttribute('lang')).toBe('de');
});

for (const lang of ['de', 'es', 'fr', 'hi']) {
  test(`${lang}: the dialog and the editor fit a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/test/fixture.html');
    await page.addScriptTag({ url: `/dist/lang/${lang}.js` }).catch(() => page.evaluate((url) => new Promise((resolve) => {
      // The test page accepts only trusted addresses.
      const script = document.createElement('script');
      script.onload = resolve;
      script.src = trustedTypes.createPolicy('lang', { createScriptURL: (u) => u }).createScriptURL(url);
      document.head.append(script);
    }), `/dist/lang/${lang}.js`));
    await page.evaluate((code) => { MaskedBug.init({ lang: code, repo: 'a/b', text: { close: 'X' } }).open(); }, lang);
    await expect(page.getByRole('button', { name: 'X', exact: true })).toBeVisible();
    const wide = () => page.evaluate(() => { const d = document.querySelector('[data-maskedbug]').shadowRoot.querySelector('dialog'); return d.scrollWidth - d.clientWidth; });
    expect(await wide()).toBeLessThanOrEqual(0);
    await page.locator('input[type=file]').setInputFiles(await picture(page));
    await expect(page.locator('canvas.stage')).toBeVisible();
    expect(await wide()).toBeLessThanOrEqual(0);
  });
}
