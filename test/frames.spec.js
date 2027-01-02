// Same-site frames, which a site has to turn on, and errors inside workers.
import { test, expect } from '@playwright/test';
import { start } from './helpers.js';

const entries = async (page) => {
  await page.getByRole('button', { name: 'Report a bug' }).click();
  return (await page.getByRole('dialog').getByRole('listitem').allTextContents()).join('\n');
};
const addFrame = (page, { hidden = false, src = '/test/fixture-frame.html' } = {}) => page.evaluate(([isPrivate, address]) => new Promise((resolve) => {
  const frame = document.createElement('iframe');
  frame.onload = () => resolve();
  frame.src = address;
  const box = document.createElement('div');
  if (isPrivate) box.setAttribute('data-private', '');
  box.append(frame);
  document.body.append(box);
}), [hidden, src]);
const act = (frame) => frame.evaluate(async () => {
  console.warn('from the frame', new Error('inner jane@example.com'));
  await fetch('/status/503?token=abc');
  setTimeout(() => { throw new Error('frame crash'); });
  await new Promise((resolve) => setTimeout(resolve, 50));
});

test('frames are left alone unless the site turns them on', async ({ page }) => {
  await start(page);
  await addFrame(page);
  const frame = page.frames()[1];
  expect(await frame.evaluate(() => frameOriginal[0] === console.log && frameOriginal[1] === fetch)).toBe(true);
  await frame.evaluate(() => console.warn('from the frame'));
  expect(await entries(page)).not.toContain('from the frame');
});

test('with frames on, a frame is recorded, masked, followed when it loads again, and put back', async ({ page }) => {
  await start(page, '{ frames: true }');
  await addFrame(page);
  const frame = page.frames()[1];
  await act(frame);
  await frame.locator('#pay').click();
  await frame.locator('#name').click();
  await Promise.all([frame.waitForNavigation(), frame.evaluate(() => location.reload())]);
  await frame.evaluate(() => console.log('after the reload'));
  const text = await entries(page);
  for (const line of ['console.warn: from the frame', 'inner [email]', '/status/503?token=[hidden] -> 503', 'frame crash', 'click: button#pay "Pay now"', 'click: [private element]', 'after the reload']) expect(text).toContain(line);
  for (const secret of ['jane@example.com', 'abc', 'Asha Rao']) expect(text).not.toContain(secret);
  expect(text.match(/after the reload/g)).toHaveLength(1);
  expect(text.match(/frame crash/g)).toHaveLength(1);
  await page.evaluate(() => widget.destroy());
  expect(await frame.evaluate(() => frameOriginal[0] === console.log && frameOriginal[1] === fetch)).toBe(true);
});

test('a frame that is there already, a private one, and one from another site', async ({ page }) => {
  await page.goto('/test/fixture.html');
  await addFrame(page);
  await addFrame(page, { hidden: true });
  await page.evaluate(() => { window.widget = MaskedBug.init({ frames: true }); });
  // Sandboxed frames count as another site, so this one cannot be read.
  await page.evaluate(() => new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.onload = resolve;
    frame.src = '/test/fixture-frame.html';
    document.body.append(frame);
  }));
  const [, open, hidden] = page.frames();
  await open.evaluate(() => console.log('was there already'));
  await hidden.locator('#pay').click();
  const text = await entries(page);
  expect(text).toContain('was there already');
  expect(text).toContain('click: [private element]');
  expect(text).not.toContain('Pay now');
});

test('an uncaught error inside a worker is recorded once', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    const address = trustedTypes.createPolicy('test', { createScriptURL: (url) => url }).createScriptURL('/test/fixture-worker.js');
    await new Promise((resolve) => new Worker(address).addEventListener('error', resolve));
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  const text = await entries(page);
  expect(text).toMatch(/error: .*worker broke for \[email\]/);
  expect(text.match(/worker broke/g)).toHaveLength(1);
});
