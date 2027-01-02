import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { check } from './schema.js';

const schema = JSON.parse(readFileSync(new URL('../docs/report.schema.json', import.meta.url), 'utf8'));

const PRIVATE = ['jane@example.com', '4111', 'hunter2', 'typed-secret', 'typed-note', 'Asha Rao', 'body-secret', 'header-secret', 'query-secret', 'cookie-secret', 'Ward Seven', 'EMP-778'];

async function start(page, options = '{}') {
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto('/test/fixture.html?user=query-secret');
  await page.evaluate(`window.widget = MaskedBug.init(${options})`);
  return problems;
}

async function makeMess(page) {
  await page.evaluate(async () => {
    document.cookie = 'sid=cookie-secret';
    console.log('user jane@example.com', { card: '4111 1111 1111 1111', password: 'hunter2' }, 'EMP-778');
    setTimeout(() => { throw new Error('crash for jane@example.com'); });
    Promise.reject(new Error('rejected for jane@example.com'));
    await fetch('/status/500/jane@example.com?name=query-secret', { method: 'POST', body: 'body-secret', headers: { 'X-Thing': 'header-secret' } });
    await new Promise((resolve) => {
      const x = new XMLHttpRequest();
      x.open('PUT', '/status/404?name=query-secret');
      x.setRequestHeader('Authorization', 'header-secret');
      x.onloadend = resolve;
      x.send('body-secret');
    });
  });
  for (const id of ['save', 'field', 'note', 'hidden-name', 'ward']) await page.click(`#${id}`);
  await page.click('#mixed', { position: { x: 12, y: 8 } });
  await page.fill('#field', 'typed-secret-2');
}

const clean = (text, name) => { for (const p of PRIVATE) expect(text.includes(p), `${name} contains ${p}`).toBe(false); };

async function download(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return file.path();
}

// A 400 x 300 picture: left half red, right half blue.
async function picture(page) {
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

async function pixels(page, png, points) {
  return page.evaluate(async ([data, list]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const c = document.createElement('canvas');
    c.width = image.width; c.height = image.height;
    const x = c.getContext('2d');
    x.drawImage(image, 0, 0);
    return list.map(([a, b]) => [...x.getImageData(a, b, 1, 1).data].join());
  }, [png.toString('base64'), points]);
}

const OPTIONS = '{ repo: "a/b", patterns: [/EMP-\\d+/], privateSelector: ".ward", onSubmit: (r) => { window.sent = r; } }';

test('masking holds in every output', async ({ page, baseURL }) => {
  const calls = [];
  await start(page, OPTIONS);
  await page.evaluate(() => { window.open = (url) => { window.opened = url; }; });
  await makeMess(page);
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url())) calls.push(r.url()); });
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Broken for jane@example.com');
  await page.getByLabel('What went wrong?').fill('password: hunter2, card 4111 1111 1111 1111');

  const list = await page.getByRole('list', { name: 'Collected details' }).innerText();
  expect(list).toContain(`POST ${baseURL}/status/500/[email]?name=[hidden] -> 500`);
  expect(list).toContain(`PUT ${baseURL}/status/404?name=[hidden] -> 404`);
  expect(list).toContain('crash for [email]');
  expect(list.match(/crash for/g), 'the message is not repeated in the stack').toHaveLength(1);
  expect(list).toContain('Unhandled rejection: Error: rejected for [email]');
  expect(list).toContain('Page title: Orders for [email]');
  expect(list).toContain('input[type=text]#field');
  expect(list.match(/\[private element\]/g)).toHaveLength(2);
  expect(list).toContain('button#mixed "Open"');
  clean(list, 'list');

  const preview = page.getByLabel('Exact report text');
  const format = page.getByLabel('Exactly what will be shared');
  const md = readFileSync(await download(page, 'Save Markdown'), 'utf8');
  expect(md).toBe(await preview.inputValue());
  clean(md, 'markdown');

  await format.selectOption('json');
  const json = readFileSync(await download(page, 'Save JSON'), 'utf8');
  expect(json).toBe(await preview.inputValue());
  expect(JSON.parse(json).title).toBe('Broken for [email]');
  expect(check(schema, JSON.parse(json)), 'a real report fits docs/report.schema.json').toEqual([]);
  expect(JSON.parse(json).events.map((e) => e.type)).toEqual(expect.arrayContaining(['console', 'error', 'request', 'click']));
  clean(json, 'json');

  const zipPath = await download(page, 'Save zip');
  clean(readFileSync(zipPath).toString('latin1'), 'zip');
  expect(execFileSync('unzip', ['-p', zipPath, 'report.md'], { encoding: 'utf8' })).toBe(md);

  await page.getByRole('button', { name: 'GitHub issue…' }).click();
  expect(await page.evaluate(() => window.opened)).toBeUndefined();
  const shown = await preview.inputValue();
  await page.getByRole('button', { name: 'Continue to GitHub' }).click();
  const url = new URL(await page.evaluate(() => window.opened));
  expect(url.origin + url.pathname).toBe('https://github.com/a/b/issues/new');
  expect(`${url.searchParams.get('title')}\n\n${url.searchParams.get('body')}`).toBe(shown);
  clean(shown, 'github');

  expect(calls, 'the widget itself makes no requests').toEqual([]);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sent. Thank you.')).toBeVisible();
  const sent = await page.evaluate(async () => [JSON.stringify(window.sent.report), window.sent.markdown, window.sent.json, await (await window.sent.zip()).text()].join('\n'));
  expect(sent).toContain('[email]');
  clean(sent, 'callback');
});

test('clicks record exactly what the README says', async ({ page }) => {
  await start(page, '{ patterns: [/EMP-\\d+/] }');
  const targets = await page.evaluate(() => {
    const cases = [
      ['<button aria-label="Hidden Name">Edit</button>', 'button "Edit"'],
      ['<button aria-label="Close panel"><svg></svg></button>', 'button "Close panel"'],
      ['<button aria-label="Mail jane@example.com, EMP-42, 4111 1111 1111 1111"></button>', 'button "Mail [email], [private], [number]"'],
      ['<button data-private aria-label="Asha Rao"></button>', '[private element]'],
      ['<div data-private><button aria-label="Asha Rao"></button></div>', '[private element]'],
      ['<button aria-label="Open Asha Rao"><i data-private>Asha Rao</i></button>', 'button'],
      ['<a href="#x" id="l">Orders</a>', 'a#l "Orders"'],
      ['<summary>More</summary>', 'summary "More"'],
      ['<label>Paid plan</label>', 'label "Paid plan"'],
      ['<div role="button">B</div>', 'div "B"'], ['<div role="link">L</div>', 'div "L"'],
      ['<div role="tab">T</div>', 'div "T"'], ['<div role="menuitem">M</div>', 'div "M"'],
      ['<div role="checkbox">C</div>', 'div "C"'], ['<div role="switch">S</div>', 'div "S"'],
      ['<div role="option" aria-label="Chosen value">Chosen value</div>', 'div'],
      ['<input type="checkbox" aria-label="Asha Rao" value="typed">', 'input[type=checkbox]'],
      ['<textarea aria-label="Asha Rao">typed</textarea>', 'textarea'],
      ['<select aria-label="Asha Rao"><option>chosen</option></select>', 'select'],
      ['<p id="para" aria-label="Asha Rao">Just text</p>', 'p#para'],
      [`<button>${'word '.repeat(78)}jane.doe.long@example.com</button>`, null],
    ];
    const box = document.createElement('div');
    document.body.append(box);
    const policy = window.trustedTypes ? trustedTypes.createPolicy('test', { createHTML: (s) => s }) : { createHTML: (s) => s };
    for (const [html] of cases) {
      box.innerHTML = policy.createHTML(html);
      (box.querySelector('[data-private] button') || box.firstElementChild).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    }
    // Only the newest 20 clicks are kept, and there is one more case than that.
    widget.open();
    const list = [...document.querySelector('[data-maskedbug]').shadowRoot.querySelectorAll('li span')].map((s) => s.textContent);
    return { got: list.filter((t) => / click: /.test(t)).map((t) => t.replace(/^.* click: /, '')), want: cases.map((c) => c[1]).slice(-20) };
  });
  expect(targets.got).toHaveLength(20);
  expect(targets.got.at(-1)).not.toContain('jane');
  expect(targets.got.slice(0, -1)).toEqual(targets.want.slice(0, -1));
});

test('copy puts the preview on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test read the clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await start(page, OPTIONS);
  await makeMess(page);
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.getByRole('button', { name: 'Copy text' }).click();
  await expect(page.getByText('Copied.')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toBe(await page.getByLabel('Exact report text').inputValue());
  clean(text, 'clipboard');
});

test('removed items are gone from the report and can be restored', async ({ page }) => {
  await start(page);
  await page.evaluate(() => console.warn('take me out'));
  await page.getByRole('button', { name: 'Report a bug' }).click();
  const preview = page.getByLabel('Exact report text');
  expect(await preview.inputValue()).toContain('take me out');
  await page.getByRole('button', { name: /^Remove .*take me out/ }).click();
  await page.getByRole('button', { name: /^Remove Time zone/ }).click();
  expect(await preview.inputValue()).not.toMatch(/take me out|Time zone/);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Report a bug' }).click();
  expect(await preview.inputValue()).not.toContain('take me out');
  await page.getByRole('button', { name: 'Restore removed' }).click();
  expect(await preview.inputValue()).toMatch(/Time zone[\s\S]*take me out/);
});

test('console, fetch and XMLHttpRequest behave as before', async ({ page }) => {
  const logged = [];
  page.on('console', (m) => logged.push(`${m.type()}:${m.text()}`));
  await start(page);
  const result = await page.evaluate(async () => {
    const out = {};
    out.wrapped = console.log !== original.console.log && fetch !== original.fetch;
    out.shape = [fetch.name, fetch.length, console.log.name, XMLHttpRequest.prototype.open.length === original.open.length];
    out.returns = console.log('hello', 1);
    out.oddArgs = [console.log(), console.error(Symbol('s')), console.warn(new Proxy({}, { ownKeys() { throw new Error('no'); } }))].every((v) => v === undefined);
    const promise = fetch('/status/200', { method: 'POST', body: 'x' });
    out.isPromise = promise instanceof Promise;
    const response = await promise;
    out.body = await response.text();
    out.status404 = (await fetch(new Request('/status/404'))).status;
    out.badUrl = await fetch('http://[').catch((e) => e.name);
    out.noArgs = await fetch().catch((e) => e.name);
    const abort = new AbortController();
    const aborted = fetch('/slow', { signal: abort.signal }).catch((e) => e.name);
    abort.abort();
    out.aborted = await aborted;
    let unhandled = 0;
    await new Promise((resolve) => {
      addEventListener('unhandledrejection', (e) => { if (e.reason instanceof TypeError) { unhandled++; e.preventDefault(); resolve(); } });
      fetch('http://[');
    });
    await new Promise((r) => setTimeout(r, 50)); // time for a wrong second event
    out.unhandled = unhandled;
    const x = new XMLHttpRequest();
    const seen = [];
    x.onload = () => seen.push('load');
    x.open('GET', '/status/418');
    await new Promise((resolve) => {
      x.onloadend = () => { seen.push('loadend'); resolve(); };
      x.send();
    });
    out.xhr = [x.status, x.responseText, ...seen];
    const sync = new XMLHttpRequest();
    sync.open('GET', '/status/200', false);
    sync.send();
    out.sync = sync.responseText;
    try { new XMLHttpRequest().send(); } catch (e) { out.unopened = e.name; }
    try { new XMLHttpRequest().open('GET', 'http://['); } catch (e) { out.badOpen = e.name; }
    return out;
  });
  expect(result).toEqual({
    wrapped: true, shape: ['fetch', 1, 'log', true], returns: undefined, oddArgs: true, isPromise: true, body: 'test body', status404: 404,
    badUrl: 'TypeError', noArgs: 'TypeError', aborted: 'AbortError', unhandled: 1, xhr: [418, 'test body', 'load', 'loadend'],
    sync: 'test body', unopened: 'InvalidStateError', badOpen: 'SyntaxError',
  });
  expect(logged).toContain('log:hello 1');
});

test('destroy restores everything', async ({ page }) => {
  await start(page);
  const result = await page.evaluate(() => {
    const same = MaskedBug.init() === widget;
    widget.destroy();
    return {
      same,
      console: Object.entries(original.console).every(([k, fn]) => console[k] === fn),
      fetch: fetch === original.fetch, descriptor: JSON.stringify(Object.getOwnPropertyDescriptor(window, 'fetch')) === original.fetchDescriptor,
      open: XMLHttpRequest.prototype.open === original.open, send: XMLHttpRequest.prototype.send === original.send,
      host: document.querySelector('[data-maskedbug]'),
    };
  });
  expect(result).toEqual({ same: true, console: true, fetch: true, descriptor: true, open: true, send: true, host: null });
});

test('destroy leaves a later wrapper in place', async ({ page }) => {
  await start(page);
  expect(await page.evaluate(async () => {
    const ours = window.fetch;
    const later = (...args) => ours(...args);
    window.fetch = later;
    widget.destroy();
    return [window.fetch === later, (await fetch('/status/404')).status];
  })).toEqual([true, 404]);
});

test('blackouts replace the exported pixels', async ({ page }) => {
  const problems = await start(page, OPTIONS);
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.locator('input[type=file]').setInputFiles(await picture(page));
  const canvas = page.locator('canvas.stage');
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const at = (x, y) => [box.x + x * box.width / 400, box.y + y * box.height / 300];
  await page.mouse.move(...at(50, 50));
  await page.mouse.down();
  await page.mouse.move(...at(250, 150), { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Use this image' }).click();
  await expect(page.getByRole('img', { name: 'screenshot-1.png' })).toBeVisible();

  const zipPath = await download(page, 'Save zip');
  const fromZip = execFileSync('unzip', ['-p', zipPath, 'screenshot-1.png']);
  const points = [[60, 60], [150, 100], [240, 140], [20, 20], [350, 250]];
  const want = ['0,0,0,255', '0,0,0,255', '0,0,0,255', '255,0,0,255', '0,0,255,255'];
  expect(await pixels(page, fromZip, points)).toEqual(want);

  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Sent. Thank you.')).toBeVisible();
  const sent = await page.evaluate(async () => Array.from(new Uint8Array(await sent.screenshots[0].blob.arrayBuffer())));
  expect(await pixels(page, Buffer.from(sent), points)).toEqual(want);
  expect(problems).toEqual([]);
});

test('works with the keyboard alone, including drawing', async ({ page, browserName }) => {
  await start(page);
  await page.evaluate(() => { window.keys = 0; document.addEventListener('keydown', () => window.keys++); });
  const launch = page.getByRole('button', { name: 'Report a bug' });
  await launch.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.evaluate(() => { window.keys = 0; });
  await page.keyboard.type('hi');
  expect(await page.evaluate(() => window.keys), 'page shortcuts do not see typing').toBe(0);
  await page.locator('input[type=file]').setInputFiles(await picture(page));
  await page.locator('canvas.stage').focus();
  await page.keyboard.press('Enter');
  for (const key of ['Shift+ArrowRight', 'Shift+ArrowDown']) await page.keyboard.press(key);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Use this image' }).focus();
  await page.keyboard.press('Enter');
  const png = execFileSync('unzip', ['-p', await download(page, 'Save zip'), 'screenshot-1.png']);
  expect(await pixels(page, png, [[215, 165], [190, 140]])).toEqual(['0,0,0,255', '255,0,0,255']);
  await page.locator('input[type=file]').setInputFiles(await picture(page));
  await expect(page.locator('canvas.stage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  if (browserName !== 'webkit') await expect(launch).toBeFocused();
});

test('screen capture: picture, tracks stopped, and a refusal', async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 100;
    const x = c.getContext('2d');
    setInterval(() => { x.fillStyle = '#0a0'; x.fillRect(0, 0, 200, 100); }, 30);
    window.refuse = false;
    Object.defineProperty(navigator, 'mediaDevices', { value: { async getDisplayMedia() {
      if (window.refuse) throw new DOMException('no', 'NotAllowedError');
      window.widgetHidden = document.querySelector('[data-maskedbug]').getClientRects().length === 0 && !document.querySelector('[data-maskedbug]').shadowRoot.querySelector('dialog').open;
      return (window.stream = c.captureStream(30));
    } } });
    widget.destroy();
    window.widget = MaskedBug.init();
  });
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.getByRole('button', { name: 'Capture screen' }).click();
  await page.getByRole('button', { name: 'Use this image' }).click();
  expect(await page.evaluate(() => [widgetHidden, stream.getTracks().every((t) => t.readyState === 'ended')])).toEqual([true, true]);
  await page.evaluate(() => { window.refuse = true; });
  await page.getByRole('button', { name: 'Capture screen' }).click();
  await expect(page.getByText(/cancelled or is not allowed/)).toBeVisible();
});

test('a failed send keeps the draft', async ({ page }) => {
  await start(page, '{ onSubmit: async () => { throw new Error("down"); } }');
  await page.getByRole('button', { name: 'Report a bug' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Keep me');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(/Sending failed/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue('Keep me');
});

test('demo page loads cleanly from the script tag', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Open the reporter' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(errors).toEqual([]);
});

test('the dialog has exactly one main button', async ({ page }) => {
  await page.goto('/');
  const main = await page.evaluate(() => [{}, { repo: 'a/b' }, { repo: 'a/b', onSubmit() {} }].map((options) => {
    MaskedBug.init().destroy();
    MaskedBug.init(options).open();
    return [...document.querySelector('[data-maskedbug]').shadowRoot.querySelectorAll('.row .primary')].map((n) => n.textContent);
  }));
  expect(main).toEqual([['Copy text'], ['GitHub issue\u2026'], ['Send']]);
});
