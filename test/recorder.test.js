// The recorder on its own, with a stand-in for the browser window. Clicks need real
// elements, so they are tested in the browser (widget.spec.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecorder } from '../src/recorder.js';
import { createMasker } from '../src/mask.js';
import { environment } from '../src/environment.js';

class FakeXHR extends EventTarget {
  open() { return 'opened'; }
  send(outcome) {
    this.status = typeof outcome === 'number' ? outcome : 0;
    if (typeof outcome === 'string') this.dispatchEvent(new Event(outcome));
    this.dispatchEvent(new Event('loadend'));
  }
}

function setup(options, answer = async () => ({ status: 200, type: 'basic' })) {
  const win = new EventTarget();
  win.heard = {};
  const add = win.addEventListener;
  win.addEventListener = (type, fn, capture) => { (win.heard[type] ||= []).push(fn); add.call(win, type, fn, capture); };
  const printed = [];
  let now = 0;
  win.document = { baseURI: 'https://shop.example/basket' };
  win.console = Object.fromEntries(['log', 'info', 'warn', 'error', 'debug'].map((level) => [level, (...args) => { printed.push([level, ...args]); return level; }]));
  win.performance = { now: () => now };
  win.Promise = Promise;
  win.URL = URL;
  win.fetch = function fetch(...args) { return answer(...args); };
  win.XMLHttpRequest = class extends FakeXHR {};
  // Own methods, as in a browser, so that putting them back can be checked.
  win.XMLHttpRequest.prototype.open = FakeXHR.prototype.open;
  win.XMLHttpRequest.prototype.send = FakeXHR.prototype.send;
  const before = { ...win.console, fetch: win.fetch, open: win.XMLHttpRequest.prototype.open, send: win.XMLHttpRequest.prototype.send };
  const recorder = createRecorder(win, createMasker(), options);
  return { win, recorder, printed, before, wait: (ms) => { now += ms; }, list: () => recorder.snapshot().map(({ id, time, ...rest }) => rest) };
}
const fire = (win, type, props) => win.dispatchEvent(Object.assign(new Event(type), props));

test('recorder: console calls still print, and are kept masked', () => {
  const { win, printed, list } = setup();
  const shared = { email: 'jane@example.com' };
  assert.equal(win.console.warn('Failed for', shared), 'warn');
  assert.deepEqual(printed, [['warn', 'Failed for', shared]]);
  assert.deepEqual(list(), [{ type: 'console', level: 'warn', message: 'Failed for {email: "[email]"}' }]);
});

test('recorder: only failed or slow requests are kept, with the query hidden', async () => {
  const answers = { '/ok': { status: 200 }, '/slow': { status: 200 }, '/bad?token=abc': { status: 500 }, '/opaque': { status: 0, type: 'opaque' } };
  const s = setup({ slowMs: 1000 }, async (url) => { s.wait(url === '/slow' ? 1500 : 10); return answers[url]; });
  for (const [url, answer] of Object.entries(answers)) assert.equal(await s.win.fetch(url, { method: 'post' }), answer, 'the page gets the same response');
  assert.deepEqual(s.list(), [
    { type: 'request', method: 'POST', url: 'https://shop.example/slow', status: 200, ms: 1500 },
    { type: 'request', method: 'POST', url: 'https://shop.example/bad?token=[hidden]', status: 500, ms: 10 },
  ]);
});

test('recorder: a failed fetch rejects with the same error', async () => {
  const error = new TypeError('no network');
  const s = setup({}, async (url) => { throw url === '/stop' ? Object.assign(new Error('x'), { name: 'AbortError' }) : error; });
  await assert.rejects(s.win.fetch('/a'), (e) => e === error);
  await assert.rejects(s.win.fetch('/stop'));
  assert.deepEqual(s.list().map((r) => [r.method, r.status]), [['GET', 'failed'], ['GET', 'aborted']]);
});

test('recorder: XMLHttpRequest outcomes', () => {
  const { win, list } = setup();
  for (const outcome of [200, 404, 'timeout', 'abort', undefined]) {
    const xhr = new win.XMLHttpRequest();
    assert.equal(xhr.open('get', '/x?id=7'), 'opened');
    xhr.send(outcome);
  }
  assert.deepEqual(list().map((r) => `${r.method} ${r.url} ${r.status}`), [404, 'timed out', 'aborted', 'failed'].map((status) => `GET https://shop.example/x?id=[hidden] ${status}`));
});

test('recorder: errors, rejections and files that did not load', () => {
  const { win, list } = setup({ ignore: (el) => el.own });
  const error = Object.assign(new Error('Bad jane@example.com'), { stack: 'Error: Bad jane@example.com\n    at pay (https://shop.example/a.js:1:2)' });
  fire(win, 'error', { message: 'Bad jane@example.com', filename: 'https://shop.example/a.js?v=1', lineno: 1, colno: 2, error });
  fire(win, 'unhandledrejection', { reason: error });
  fire(win, 'unhandledrejection', { reason: { code: 7 } });
  // An error on an element reaches the window with that element as its target.
  for (const target of [{ nodeName: 'IMG', src: '/a.png?key=1' }, { nodeName: 'IMG', own: true }]) {
    const event = new Event('error');
    Object.defineProperty(event, 'target', { value: target });
    for (const fn of win.heard.error) fn(event);
  }
  const [message, rejection, plain, image, ...rest] = list();
  assert.equal(message.message, 'Bad [email] (https://shop.example/a.js?v=[hidden]:1:2)');
  assert.equal(message.stack, 'at pay (https://shop.example/a.js:1:2)');
  assert.equal(rejection.message, 'Unhandled rejection: Error: Bad [email]');
  assert.equal(plain.message, 'Unhandled rejection: {code: 7}');
  assert.equal(image.message, 'Could not load <img> https://shop.example/a.png?key=[hidden]');
  assert.deepEqual(rest, [], 'the widget ignores its own elements');
});

test('recorder: keeps the newest of each kind and drops old entries', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const { win, recorder } = setup({ keepMinutes: 2 });
  for (let i = 0; i < 40; i++) win.console.log(`line ${i}`);
  fire(win, 'error', { message: 'one error', filename: '' });
  const kept = recorder.snapshot();
  assert.equal(kept.filter((r) => r.type === 'console').length, 30);
  assert.equal(kept[0].message, 'line 10');
  assert.equal(kept.at(-1).message, 'one error', 'one kind does not push out another');
  t.mock.timers.tick(90_000);
  win.console.log('newer');
  t.mock.timers.tick(60_000);
  assert.deepEqual(recorder.snapshot().map((r) => r.message), ['newer']);
});

test('recorder: a snapshot is a copy', () => {
  const { win, recorder } = setup();
  win.console.log('a');
  recorder.snapshot()[0].message = 'changed';
  win.console.log('b');
  assert.deepEqual(recorder.snapshot().map((r) => r.message), ['a', 'b']);
});

test('recorder: an object that throws does not reach the page', () => {
  const { win, printed, list } = setup();
  const hostile = new Proxy({}, { ownKeys() { throw new Error('trap'); } });
  win.console.log(hostile);
  win.console.log('after');
  assert.equal(printed.length, 2);
  assert.deepEqual(list().map((r) => r.message), ['after']);
});

test('recorder: stop puts everything back and forgets', () => {
  const { win, recorder, before } = setup();
  win.console.log('a');
  assert.notEqual(win.console.log, before.log);
  recorder.stop();
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) assert.equal(win.console[level], before[level]);
  assert.equal(win.fetch, before.fetch);
  assert.equal(win.XMLHttpRequest.prototype.open, before.open);
  assert.equal(win.XMLHttpRequest.prototype.send, before.send);
  win.console.log('b');
  fire(win, 'error', { message: 'late' });
  assert.deepEqual(recorder.snapshot(), []);
});

test('browser details are short, readable and masked', () => {
  const agents = {
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0': 'Edge 140 on Windows',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15': 'Safari 18 on macOS',
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.1 Mobile/15E148 Safari/604.1': 'Chrome 140 on iOS',
    'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0': 'Firefox 146 on Android',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 OPR/120.0.0.0': 'Opera 120 on Linux',
    something: 'Unknown browser on unknown system',
  };
  for (const [userAgent, expected] of Object.entries(agents)) {
    const details = Object.fromEntries(environment({
      navigator: { userAgent, language: 'en-GB', onLine: false }, screen: { width: 1440, height: 900 }, document: { title: 'Order for jane@example.com' },
      location: { href: 'https://shop.example/basket?customer=7#top' }, devicePixelRatio: 1.25, innerWidth: 1200, innerHeight: 700,
    }, createMasker()));
    assert.equal(details.Browser, expected);
    assert.equal(details.Page, 'https://shop.example/basket?customer=[hidden]#top');
    assert.equal(details['Page title'], 'Order for [email]');
    assert.equal(details.Screen, '1440 x 900, pixel ratio 1.25');
    assert.equal(details.Online, 'no');
  }
});
