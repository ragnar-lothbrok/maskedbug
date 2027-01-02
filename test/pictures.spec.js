// Getting pictures in: paste, drop, several files, and captures of the page's own tab. Plus undo and redo.
import { test, expect } from '@playwright/test';
import { start, download, fromZip, picture, pixels, openEditor } from './helpers.js';

const shots = (page) => page.locator('.shots canvas');
const use = (page) => page.getByRole('button', { name: 'Use this image' }).click();

/** Sends a paste or drop event with files to the dialog, as the browser would. */
const give = (page, type, files) => page.evaluate(async ([kind, list]) => {
  const data = new DataTransfer();
  for (const f of list) {
    if (f.text !== undefined) data.setData('text/plain', f.text);
    else data.items.add(new File([f.base64 ? Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0)) : 'not an image'], f.name, { type: f.type }));
  }
  const event = kind === 'paste' ? new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    : new DragEvent(kind, { dataTransfer: data, bubbles: true, cancelable: true });
  document.querySelector('[data-maskedbug]').shadowRoot.querySelector('dialog input').dispatchEvent(event);
  return event.defaultPrevented;
}, [type, files]);
const png = async (page) => ({ name: 'a.png', type: 'image/png', base64: (await picture(page)).buffer.toString('base64') });

test('an image can be dropped, and a dropped file never makes the page navigate', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Report a bug' }).click();
  const image = await png(page);
  expect(await give(page, 'dragover', [image])).toBe(true);
  await expect(page.locator('dialog.drop')).toHaveCount(1);
  expect(await give(page, 'drop', [image])).toBe(true);
  await expect(page.locator('dialog.drop')).toHaveCount(0);
  await use(page);
  await expect(shots(page)).toHaveCount(1);
  expect(await give(page, 'drop', [{ name: 'notes.txt', type: 'text/plain' }])).toBe(true);
  await expect(page.getByText('That file could not be read as an image.')).toBeVisible();
  expect(await give(page, 'drop', [{ text: 'just words' }])).toBe(false);
});

test('an image can be pasted, but copied text wins over a picture of it', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox drops the files of a made-up paste event');
  await start(page);
  await page.getByRole('button', { name: 'Report a bug' }).click();
  const image = await png(page);
  expect(await give(page, 'paste', [{ text: 'cell' }, image])).toBe(false);
  await expect(page.locator('canvas.stage')).toHaveCount(0);
  expect(await give(page, 'paste', [image])).toBe(true);
  await use(page);
  await expect(shots(page)).toHaveCount(1);
});

test('several images are edited one after the other, and a broken one is skipped', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Report a bug' }).click();
  const image = await picture(page);
  await page.locator('input[type=file]').setInputFiles([image, { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('no') }, image, image]);
  await use(page);
  await expect(shots(page)).toHaveCount(1);
  await expect(page.locator('canvas.stage')).toBeVisible();
  await page.getByRole('button', { name: 'Discard image' }).click();
  await expect(page.locator('canvas.stage')).toBeVisible();
  await use(page);
  await expect(shots(page)).toHaveCount(2);
  await expect(page.locator('canvas.stage')).toHaveCount(0);
});

test('undo and redo, by button and by keyboard', async ({ page }) => {
  await start(page);
  const { drag } = await openEditor(page);
  const [undo, redo] = ['Undo', 'Redo'].map((name) => page.getByRole('button', { name }));
  await expect(redo).toBeDisabled();
  await drag([20, 20], [80, 80]);
  await drag([220, 20], [280, 80]);
  await undo.click();
  await redo.click();
  await expect(redo).toBeDisabled();
  await undo.click();
  await page.keyboard.press('Control+z');
  await expect(undo).toBeDisabled();
  await page.keyboard.press('Control+y');
  await expect(undo).toBeEnabled();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+Z');
  await expect(redo).toBeEnabled();
  // Something new ends the redo list.
  await drag([20, 200], [80, 260]);
  await expect(redo).toBeDisabled();
  await use(page);
  const { colours } = await pixels(page, fromZip(await download(page, 'Save zip'), 'screenshot-1.png'), [[50, 50], [250, 50], [50, 230]]);
  expect(colours).toEqual(['0,0,0,255', '0,0,255,255', '0,0,0,255']);
});

// A stand-in for the browser's prompt: a green picture the size of the window, twice as sharp.
async function fakeCapture(page, sameTab) {
  await page.evaluate((same) => {
    const c = document.createElement('canvas');
    c.width = innerWidth * 2; c.height = innerHeight * 2;
    const x = c.getContext('2d');
    setInterval(() => { x.fillStyle = '#0a0'; x.fillRect(0, 0, c.width, c.height); }, 30);
    let config = {};
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
      setCaptureHandleConfig(value) { config = value; },
      async getDisplayMedia() {
        MediaStreamTrack.prototype.getCaptureHandle = () => (same ? { handle: config.handle } : { handle: 'another tab' });
        return c.captureStream(30);
      },
    } });
    widget.destroy();
    window.widget = MaskedBug.init();
  }, sameTab);
}

test('a capture of this tab starts with the private parts covered', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const p = document.createElement('p');
    p.id = 'line';
    document.body.append('GET /cart?token=', Object.assign(document.createElement('b'), { textContent: 'x' }));
    p.textContent = 'Plain words first, then jane@example.com';
    const password = Object.assign(document.createElement('input'), { type: 'password', value: 'hunter2', id: 'pw' });
    const unseen = Object.assign(document.createElement('p'), { textContent: 'asha@example.com', hidden: true });
    const below = Object.assign(document.createElement('p'), { textContent: 'asha@example.com' });
    below.setAttribute('id', 'below');
    document.body.append(p, password, unseen, below);
    below.attributeStyleMap ? below.attributeStyleMap.set('margin-top', CSS.px(5000)) : (below.style.marginTop = '5000px');
  });
  await fakeCapture(page, true);
  const middle = (selector) => page.locator(selector).evaluate((n) => { const r = n.getBoundingClientRect(); return [Math.round((r.left + r.width / 2) * 2), Math.round((r.top + r.height / 2) * 2)]; });
  const words = await page.evaluate(() => {
    const text = document.querySelector('#line').firstChild;
    const spot = (from, to) => { const range = document.createRange(); range.setStart(text, from); range.setEnd(text, to); const r = range.getBoundingClientRect(); return [Math.round((r.left + r.width / 2) * 2), Math.round((r.top + r.height / 2) * 2)]; };
    return [spot(0, 11), spot(24, 40)];
  });
  const points = [words[0], words[1], await middle('#save'), await middle('#hidden-name'), await middle('#pw'), await middle('#field')];
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.getByRole('button', { name: 'Capture screen' }).click();
  // The button with an address in it, the two private elements, the line and the password.
  await expect(page.locator('.found')).toContainText('look private: 5.');
  await use(page);
  const { colours } = await pixels(page, fromZip(await download(page, 'Save zip'), 'screenshot-1.png'), points);
  const black = colours.map((c) => c === '0,0,0,255');
  expect(black.slice(0, 2)).toEqual([false, true]);
  expect(black.slice(3)).toEqual([true, true, false]);
  // Covers are ordinary shapes, so they can be taken away.
  await page.getByRole('button', { name: 'Capture screen' }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('a capture of anything else is left alone', async ({ page }) => {
  await start(page);
  await fakeCapture(page, false);
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.getByRole('button', { name: 'Capture screen' }).click();
  await expect(page.locator('canvas.stage')).toBeVisible();
  await expect(page.locator('.found')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
});
