// Shared by the browser tests for the newer features.
import { execFileSync } from 'node:child_process';

export const shadow = "document.querySelector('[data-maskedbug]').shadowRoot";

export async function start(page, options = '{}') {
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/test/fixture.html');
  await page.evaluate(`window.widget = MaskedBug.init(${options})`);
  return problems;
}

export async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return file.path();
}

export const fromZip = (zipPath, name) => execFileSync('unzip', ['-p', zipPath, name]);

// A 400 x 300 picture: left half red, right half blue.
export async function picture(page) {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const x = c.getContext('2d');
    x.fillStyle = '#f00'; x.fillRect(0, 0, 200, 300);
    x.fillStyle = '#00f'; x.fillRect(200, 0, 200, 300);
    return c.toDataURL().split(',')[1];
  });
  return { name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') };
}

/** Size of a PNG and the colour at each point. */
export async function pixels(page, png, points) {
  return page.evaluate(async ([data, list]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = image.width; c.height = image.height;
    const x = c.getContext('2d');
    x.drawImage(image, 0, 0);
    return { size: [image.width, image.height], colours: list.map(([a, b]) => [...x.getImageData(a, b, 1, 1).data].join()) };
  }, [png.toString('base64'), points]);
}

/** Opens the dialog and the screenshot editor, and returns a drag(from, to) helper in picture coordinates. */
export async function openEditor(page, { open = true } = {}) {
  if (open) await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.locator('input[type=file]').setInputFiles(await picture(page));
  const canvas = page.locator('canvas.stage');
  await canvas.scrollIntoViewIfNeeded();
  const at = async (x, y) => {
    const box = await canvas.boundingBox();
    return [box.x + x * box.width / 400, box.y + y * box.height / 300];
  };
  return {
    at,
    async drag(from, to) {
      await page.mouse.move(...await at(...from));
      await page.mouse.down();
      await page.mouse.move(...await at(...to), { steps: 6 });
      await page.mouse.up();
    },
  };
}
