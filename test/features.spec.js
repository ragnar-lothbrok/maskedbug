import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { check } from './schema.js';
import { TEXT } from '../src/strings.js';
import { start, download, fromZip, pixels, openEditor, shadow } from './helpers.js';

const schema = JSON.parse(readFileSync(new URL('../docs/report.schema.json', import.meta.url), 'utf8'));
const RED = '255,0,0,255';
const BLUE = '0,0,255,255';
const INK = '229,35,27,255';
const BLACK = '0,0,0,255';

test.describe('your own wording', () => {
  test('every text in the dialog and editor can be replaced', async ({ page }) => {
    const keys = Object.keys(TEXT);
    // ~7~ stands for the eighth text, so that no English word is left in the replacement.
    const custom = Object.fromEntries(keys.map((key, i) => [key, `~${i}~ ${(TEXT[key].match(/\{\w+\}/g) || []).join(' ')}`]));
    const n = (key) => `~${keys.indexOf(key)}~`;
    await start(page, `{ repo: 'a/b', onSubmit() {}, text: ${JSON.stringify(custom)} }`);
    await page.evaluate(() => { window.open = () => {}; });
    await page.getByRole('button', { name: n('button'), exact: true }).click();
    const english = Object.values(TEXT).filter((value) => value.length > 6 && !value.includes('{'));
    const seen = new Set();
    const look = async () => {
      const text = await page.evaluate(`[...${shadow}.querySelectorAll('*')].flatMap((el) => [el.getAttribute('aria-label'), ...[...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data)]).filter(Boolean).join('\\n')`);
      for (const value of english) expect(text.includes(value), `still in English: ${value}`).toBe(false);
      for (const [, i] of text.matchAll(/~(\d+)~/g)) seen.add(keys[i]);
    };
    await look();
    await page.getByRole('button', { name: `${n('issueButton')} GitHub` }).click();
    await look();
    await page.getByRole('button', { name: `${n('issueContinue')} GitHub` }).click();
    await look();
    await page.getByRole('button', { name: new RegExp(`^${n('removeItem')} .*Online`) }).click();
    await look();
    await page.getByRole('button', { name: n('copy'), exact: true }).click();
    await look();
    await page.getByRole('button', { name: n('send'), exact: true }).click();
    await expect(page.getByText(n('sent'))).toBeVisible();
    await look();
    const editor = await openEditor(page, { open: false });
    await look();
    await page.getByRole('button', { name: n('label'), exact: true }).click();
    await page.mouse.click(...await editor.at(50, 50));
    await look();
    await page.getByRole('button', { name: n('blackout'), exact: true }).click();
    await editor.drag([20, 20], [60, 60]);
    await look();
    await page.getByRole('button', { name: n('undo'), exact: true }).click();
    await look();
    await page.getByRole('button', { name: n('useImage'), exact: true }).click();
    await expect(page.getByRole('img', { name: 'screenshot-1.png' })).toBeVisible();
    await look();
    // Texts that only show after a failure or a keyboard action are covered by name in the unit tests.
    for (const key of ['button', 'close', 'title', 'description', 'details', 'restore', 'remove', 'removeItem', 'preview', 'issueOption', 'issueContinue', 'issuePublic', 'issueOpened', 'copy', 'saveZip', 'sent', 'issueImages', 'editTitle', 'editHint', 'crop', 'pen', 'label', 'labelText', 'labelMissing', 'shapeAdded', 'shapeRemoved', 'useImage', 'discard', 'canvas']) {
      expect([...seen], `the ${key} text was shown`).toContain(key);
    }
  });

  test('a partial list keeps the rest in English, and wrong keys are ignored with a warning', async ({ page }) => {
    const warnings = [];
    page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
    const problems = await start(page, "{ label: 'Old way', text: { title: 'Titel', issueOmitted: '{n} fehlen', nonsense: 'x', close: 5 } }");
    await page.getByRole('button', { name: 'Old way' }).click();
    await expect(page.getByRole('textbox', { name: 'Titel' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save zip' })).toBeVisible();
    expect(warnings.join('\n')).toMatch(/text\.nonsense/);
    expect(warnings.join('\n')).toMatch(/text\.close/);
    expect(problems).toEqual([]);
  });

  test('replacement text is shown as text, never as HTML', async ({ page }) => {
    await start(page, "{ text: { detailsHint: '<img src=x onerror=\"window.hacked=1\"><b>bold</b>' } }");
    await page.getByRole('button', { name: 'Report a bug' }).click();
    await expect(page.getByText('<b>bold</b>')).toBeVisible();
    expect(await page.evaluate(`[window.hacked === undefined, ${shadow}.querySelectorAll('img, b').length]`)).toEqual([true, 0]);
  });
});

test.describe('details from the site', () => {
  const CONTEXT = `{ context: () => ({ 'App version': '2.4.1', build: 981, beta: true, apiToken: 'tok-secret-value', owner: 'jane@example.com', nested: { a: 1 }, nothing: null, calls: ++window.calls }) }`;

  test('they appear masked in the list and in every output, and can be removed', async ({ page }) => {
    await page.addInitScript(() => { window.calls = 0; });
    await start(page, CONTEXT);
    await page.getByRole('button', { name: 'Report a bug' }).click();
    const list = await page.getByRole('list', { name: 'Collected details' }).innerText();
    for (const line of ['App version: 2.4.1', 'build: 981', 'beta: true', 'apiToken: [hidden]', 'owner: [email]', 'calls: 1']) expect(list).toContain(line);
    for (const secret of ['tok-secret-value', 'jane@example.com', 'nested', 'nothing']) expect(list).not.toContain(secret);

    const preview = page.getByLabel('Exact report text');
    const markdown = await preview.inputValue();
    expect(markdown).toContain('## Details from the site\n\n- App version: `2.4.1`\n- build: `981`');
    await page.getByLabel('Exactly what will be shared').selectOption('json');
    const report = JSON.parse(readFileSync(await download(page, 'Save JSON'), 'utf8'));
    expect(report.context).toEqual({ 'App version': '2.4.1', build: '981', beta: 'true', apiToken: '[hidden]', owner: '[email]', calls: '1' });
    expect(check(schema, report)).toEqual([]);
    const zipText = fromZip(await download(page, 'Save zip'), 'report.json').toString();
    expect(JSON.parse(zipText).context.owner).toBe('[email]');
    expect(zipText).not.toMatch(/tok-secret-value|jane@example/);

    await page.getByRole('button', { name: 'Remove build: 981' }).click();
    expect(JSON.parse(await preview.inputValue()).context.build).toBeUndefined();
    // Read again each time the dialog opens, so it is never stale.
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Report a bug' }).click();
    expect(JSON.parse(await preview.inputValue()).context.calls).toBe('2');
  });

  test('a plain object works, and a broken function does not stop a report', async ({ page }) => {
    const problems = await start(page, "{ context: { plan: 'trial' } }");
    await page.getByRole('button', { name: 'Report a bug' }).click();
    await expect(page.getByText('plan: trial')).toBeVisible();
    await page.evaluate("widget.destroy(); window.widget = MaskedBug.init({ context() { throw new Error('site bug'); } })");
    await page.getByRole('button', { name: 'Report a bug' }).click();
    const report = JSON.parse(await (async () => { await page.getByLabel('Exactly what will be shared').selectOption('json'); return page.getByLabel('Exact report text').inputValue(); })());
    expect(report.context).toBeUndefined();
    expect(check(schema, report)).toEqual([]);
    expect(problems).toEqual([]);
  });
});

test.describe('other issue trackers', () => {
  const body = async (page) => (await page.getByLabel('Exact report text').inputValue());

  test('GitLab: the link carries the same text as the preview', async ({ page }) => {
    await start(page, "{ gitlab: 'team/sub/shop', gitlabHost: 'https://git.example.org/' }");
    await page.evaluate(() => { window.open = (url) => { window.opened = url; }; console.log('user jane@example.com'); });
    await page.getByRole('button', { name: 'Report a bug' }).click();
    await page.getByRole('textbox', { name: 'Title' }).fill('Broken & odd #1');
    await page.getByRole('button', { name: 'GitLab issue…' }).click();
    expect(await page.evaluate(() => window.opened)).toBeUndefined();
    await expect(page.getByText(/This goes to git\.example\.org\/team\/sub\/shop\./)).toBeVisible();
    const shown = await body(page);
    await page.getByRole('button', { name: 'Continue to GitLab' }).click();
    const opened = await page.evaluate(() => window.opened);
    expect(opened.startsWith('https://git.example.org/team/sub/shop/-/issues/new?issue%5Btitle%5D=Broken%20%26%20odd%20%231&issue%5Bdescription%5D=')).toBe(true);
    const url = new URL(opened);
    expect(`${url.searchParams.get('issue[title]')}\n\n${url.searchParams.get('issue[description]')}`).toBe(shown);
    expect(shown).toContain('user [email]');
    expect(opened).not.toContain('jane');
    await expect(page.getByText('GitLab opened in a new tab.')).toBeVisible();
  });

  test('any tracker through a link template, and a long report still fits', async ({ page }) => {
    await start(page, "{ issueUrl: 'https://tracker.example/o/r/issues/new?labels=bug&title={title}&body={body}', issueLabel: 'Our tracker' }");
    await page.evaluate(() => { window.open = (url) => { window.opened = url; }; for (let i = 0; i < 30; i++) console.log(`entry-${i} ${'é "x" '.repeat(40)}`); });
    await page.getByRole('button', { name: 'Report a bug' }).click();
    await page.getByRole('button', { name: 'Our tracker issue…' }).click();
    await expect(page.getByText(/Older entries that do not fit in the link: \d+\./)).toBeVisible();
    const shown = await body(page);
    await page.getByRole('button', { name: 'Continue to Our tracker' }).click();
    const opened = await page.evaluate(() => window.opened);
    expect(opened.length).toBeLessThanOrEqual(7500);
    const url = new URL(opened);
    expect(url.origin + url.pathname).toBe('https://tracker.example/o/r/issues/new');
    expect(url.searchParams.get('labels')).toBe('bug');
    expect(`${url.searchParams.get('title')}\n\n${url.searchParams.get('body')}`).toBe(shown);
    expect(shown).toContain('entry-29');
  });

  test('wrong settings are refused before the page is touched', async ({ page }) => {
    await start(page, '{}');
    const refused = await page.evaluate(() => {
      widget.destroy();
      const before = [console.log, window.fetch];
      const bad = [
        { repo: 'a/b', gitlab: 'one' }, { gitlab: 'only-one-part' }, { gitlab: 'a/../b' }, { gitlab: 'a/b', gitlabHost: 'http://git.example.org' },
        { gitlab: 'a/b', gitlabHost: 'javascript:alert(1)' }, { issueUrl: 'http://tracker.example/new?body={body}' }, { issueUrl: 'javascript:alert(1)//?{body}' },
        { issueUrl: 'https://tracker.example/new?title={title}' }, { issueUrl: 'https://tracker.example/{body}?a=1' }, { issueUrl: 'https://u:p@tracker.example/new?b={body}' },
      ];
      const results = bad.map((options) => { try { MaskedBug.init(options).destroy(); return 'accepted'; } catch (e) { return /^MaskedBug: /.test(e.message) ? 'refused' : e.message; } });
      return { results, untouched: console.log === before[0] && window.fetch === before[1] && !document.querySelector('[data-maskedbug]') };
    });
    expect(refused.results).toEqual(Array(10).fill('refused'));
    expect(refused.untouched).toBe(true);
  });

  test('the reporter can choose between several trackers', async ({ page }) => {
    await start(page, "{ repo: 'a/b', gitea: 'c/d', giteaHost: 'https://git.example.org', issueUrl: 'https://t.example/n?b={body}', issueLabel: 'Help desk' }");
    await page.evaluate(() => { window.opened = []; window.open = (url) => { opened.push(url); }; });
    await page.getByRole('button', { name: 'Report a bug' }).click();
    await page.getByRole('button', { name: 'git.example.org issue…' }).click();
    await expect(page.getByText(/This goes to git\.example\.org\/c\/d\./)).toBeVisible();
    await expect(page.getByRole('button', { name: 'GitHub issue…' })).toBeVisible();
    // Another tracker shows its own text first, too.
    await page.getByRole('button', { name: 'Help desk issue…' }).click();
    await expect(page.getByRole('button', { name: 'git.example.org issue…' })).toBeVisible();
    expect(await page.evaluate(() => opened)).toEqual([]);
    await page.getByRole('button', { name: 'Continue to Help desk' }).click();
    await page.getByLabel('Exactly what will be shared').selectOption({ label: 'GitHub issue' });
    await page.getByRole('button', { name: 'Continue to GitHub' }).click();
    const opened = await page.evaluate(() => window.opened.map((url) => new URL(url).host));
    expect(opened).toEqual(['t.example', 'github.com']);
  });

  test('settings work as data attributes, and a wrong one leaves the page running', async ({ page }) => {
    await page.goto('/test/fixture-attributes.html');
    await page.getByRole('button', { name: 'Tell us' }).click();
    await page.getByRole('button', { name: 'GitLab issue…' }).click();
    await expect(page.getByText(/This goes to git\.example\.org\/team\/shop\./)).toBeVisible();

    const errors = [];
    // Firefox prints an Error object as just "Error", so read its message.
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.args()[0].evaluate((e) => String(e && e.message)).catch(() => m.text())); });
    await page.goto('/test/fixture-bad-attributes.html');
    await expect(page.locator('#alive')).toBeVisible();
    expect(await page.locator('[data-maskedbug]').count()).toBe(0);
    expect((await Promise.all(errors)).join('\n')).toMatch(/gitlab must look like/);
  });
});

test.describe('more screenshot tools', () => {
  const exported = async (page, points) => pixels(page, fromZip(await download(page, 'Save zip'), 'screenshot-1.png'), points);
  const use = async (page) => {
    await page.getByRole('button', { name: 'Use this image' }).click();
    await expect(page.getByRole('img', { name: 'screenshot-1.png' })).toBeVisible();
  };

  test('crop cuts the exported image down, and what was outside is gone', async ({ page }) => {
    await start(page);
    const editor = await openEditor(page);
    await editor.drag([150, 100], [250, 200]); // a blackout across the middle
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await editor.drag([10, 10], [30, 290]); // a first crop that is replaced by the next one
    await editor.drag([100, 50], [300, 250]);
    await use(page);
    const result = await exported(page, [[10, 10], [190, 190], [60, 60], [140, 140], [40, 100], [160, 100]]);
    // A drag ends on a fraction of a pixel, and the box is rounded outwards, so allow a pixel or two.
    for (const side of result.size) expect(Math.abs(side - 200)).toBeLessThanOrEqual(2);
    expect(result.colours).toEqual([RED, BLUE, BLACK, BLACK, RED, BLUE]);
    await page.getByLabel('Exactly what will be shared').selectOption('json');
    expect(JSON.parse(await page.getByLabel('Exact report text').inputValue()).screenshots).toEqual([{ name: 'screenshot-1.png', width: result.size[0], height: result.size[1] }]);
  });

  test('undo takes the crop back, and a crop that is too small is ignored', async ({ page }) => {
    await start(page);
    const editor = await openEditor(page);
    await page.getByRole('button', { name: 'Crop', exact: true }).click();
    await editor.drag([100, 100], [108, 108]);
    await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
    await editor.drag([100, 50], [300, 250]);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await use(page);
    expect((await exported(page, [])).size).toEqual([400, 300]);
  });

  test('crop works from the keyboard', async ({ page }) => {
    await start(page);
    await openEditor(page);
    await page.getByRole('button', { name: 'Crop', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.locator('canvas.stage').focus();
    await page.keyboard.press('Enter'); // starts at the middle: 200, 150
    for (const key of ['Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowDown', 'Shift+ArrowDown']) await page.keyboard.press(key); // each step is 33
    await page.keyboard.press('Enter');
    await use(page);
    const result = await exported(page, [[5, 5], [60, 60]]);
    expect(result.size).toEqual([66, 66]);
    expect(result.colours).toEqual([BLUE, BLUE]);
  });

  test('pen draws a freehand line into the pixels', async ({ page }) => {
    await start(page);
    const editor = await openEditor(page);
    await page.getByRole('button', { name: 'Pen', exact: true }).click();
    await page.mouse.move(...await editor.at(50, 150));
    await page.mouse.down();
    for (const point of [[120, 150], [120, 60], [300, 60], [300, 250]]) await page.mouse.move(...await editor.at(...point), { steps: 3 });
    await page.mouse.up();
    await use(page);
    // The line is three pixels wide and a drag lands on fractions of a pixel, so look just around each point.
    const around = ([x, y]) => [-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].map((dy) => [x + dx, y + dy]));
    for (const point of [[80, 150], [120, 100], [210, 60], [300, 200]]) {
      expect((await exported(page, around(point))).colours, `ink near ${point}`).toContain(INK);
    }
    expect((await exported(page, [[80, 100], [350, 250]])).colours).toEqual([RED, BLUE]);
  });

  test('text is placed where you click, needs words first, and is masked like other typed text', async ({ page }) => {
    await start(page);
    const editor = await openEditor(page);
    const snapshot = () => page.evaluate(`${shadow}.querySelector('canvas.stage').toDataURL()`);
    const untouched = await snapshot();
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    await expect(page.getByLabel('Text to place')).toBeFocused();
    await page.mouse.click(...await editor.at(40, 150));
    await expect(page.getByRole('status').filter({ hasText: 'Type the text first' })).toHaveCount(1);
    expect(await snapshot()).toBe(untouched);

    await page.getByLabel('Text to place').fill('Wrong total for jane@example.com');
    await page.mouse.click(...await editor.at(40, 150));
    const withEmail = await snapshot();
    expect(withEmail).not.toBe(untouched);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await snapshot()).toBe(untouched);
    await page.getByLabel('Text to place').fill('Wrong total for [email]');
    await page.mouse.click(...await editor.at(40, 150));
    expect(await snapshot(), 'the address was masked before it was drawn').toBe(withEmail);

    await use(page);
    const png = fromZip(await download(page, 'Save zip'), 'screenshot-1.png');
    const counts = await page.evaluate(async (data) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }));
      const c = document.createElement('canvas');
      c.width = image.width; c.height = image.height;
      const x = c.getContext('2d');
      x.drawImage(image, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let ink = 0; let near = 0;
      for (let i = 0; i < d.length; i += 4) {
        const row = Math.floor(i / 4 / c.width);
        if (d[i] === 229 && d[i + 1] === 35 && d[i + 2] === 27) { ink++; if (row > 120 && row < 180) near++; }
      }
      return { ink, near };
    }, png.toString('base64'));
    expect(counts.ink).toBeGreaterThan(200);
    expect(counts.near).toBe(counts.ink);
  });

  test('text placed at the edge is moved inside the picture', async ({ page }) => {
    await start(page);
    const editor = await openEditor(page);
    await page.getByRole('button', { name: 'Text', exact: true }).click();
    await page.getByLabel('Text to place').fill('This total is wrong');
    await page.mouse.click(...await editor.at(396, 297));
    await use(page);
    const points = [];
    for (let y = 270; y < 300; y += 3) for (let x = 0; x < 400; x += 2) points.push([x, y]);
    const { colours } = await exported(page, points);
    const columns = points.filter((_, i) => colours[i] === INK).map(([x]) => x);
    expect(columns.length).toBeGreaterThan(40);
    expect(Math.max(...columns) - Math.min(...columns), 'the whole line is there, not just its start').toBeGreaterThan(100);
    expect(Math.max(...columns)).toBeLessThan(398);
  });

  test('a second finger does not disturb the shape being drawn', async ({ page }) => {
    await start(page);
    const editor = await openEditor(page);
    await page.mouse.move(...await editor.at(50, 50));
    await page.mouse.down();
    await page.mouse.move(...await editor.at(150, 100), { steps: 3 });
    const [x, y] = await editor.at(390, 290);
    await page.evaluate(`for (const type of ['pointerdown', 'pointermove', 'pointerup']) ${shadow}.querySelector('canvas.stage').dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 99, isPrimary: false, clientX: ${x}, clientY: ${y} }))`);
    await page.mouse.move(...await editor.at(160, 110), { steps: 2 });
    await page.mouse.up();
    await use(page);
    expect((await exported(page, [[100, 80], [300, 200], [380, 280]])).colours).toEqual([BLACK, BLUE, BLUE]);
  });
});

test('sending: what was sent is complete, and what is added meanwhile is kept', async ({ page }) => {
  await start(page, '{ onSubmit: (r) => { window.sent = r; return new Promise((done) => { window.finish = done; }); } }');
  const title = page.getByRole('textbox', { name: 'Title' });
  const details = page.getByRole('textbox', { name: 'What went wrong?' });
  await openEditor(page);
  await page.getByRole('button', { name: 'Use this image' }).click();
  await title.fill('Blank total');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.waitForFunction(() => window.finish);
  await details.fill('One more thing');
  await page.evaluate(() => window.finish());
  await expect(page.getByText('Sent. Thank you.')).toBeVisible();
  await expect(title).toHaveValue('');
  await expect(details).toHaveValue('One more thing');
  await expect(page.getByRole('img', { name: 'screenshot-1.png' })).toHaveCount(0);
  // A callback may build the zip later, after the draft has been emptied.
  const names = await page.evaluate(async () => new TextDecoder('latin1').decode(await (await window.sent.zip()).arrayBuffer()));
  expect(names).toContain('screenshot-1.png');
});

test('everything fits on a phone-sized screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/index.html');
  const sideways = () => page.evaluate(`[document.documentElement.scrollWidth > innerWidth, ${shadow}.querySelector('dialog').scrollWidth > ${shadow}.querySelector('dialog').clientWidth, innerWidth]`);
  await openEditor(page);
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  expect(await sideways()).toEqual([false, false, 360]);
  await page.getByRole('button', { name: 'Use this image' }).click();
  expect(await sideways()).toEqual([false, false, 360]);
});
