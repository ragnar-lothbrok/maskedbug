import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';
import { createMasker } from '../src/mask.js';

function setup(saved) {
  const data = new Map(saved === undefined ? [] : [['maskedbug', typeof saved === 'string' ? saved : JSON.stringify(saved)]]);
  const sessionStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  return { data, store: createStore({ sessionStorage }, createMasker()) };
}
const time = Date.now() - 1000;

test('what one page saves, the next one reads once', () => {
  const { data, store } = setup();
  const records = [
    { time, type: 'console', level: 'warn', message: 'slow' },
    { time, type: 'error', message: 'broke', stack: 'at a' },
    { time, type: 'error', message: 'no stack' },
    { time, type: 'request', method: 'GET', url: 'https://a.example/x', status: 404, ms: 12 },
    { time, type: 'request', method: 'GET', url: 'https://a.example/x', status: 'failed', ms: 12 },
    { time, type: 'click', target: 'button#save' },
  ];
  store.save(records);
  assert.deepEqual(store.take(), records);
  assert.equal(data.size, 0);
  assert.deepEqual(store.take(), []);
  store.save(records);
  store.save([]);
  assert.equal(data.size, 0, 'an empty history removes the old one');
});

test('stored entries are checked and masked again, as any script on the page can write there', () => {
  const good = { time, type: 'console', level: 'log', message: 'for jane@example.com', extra: 'no' };
  const bad = [null, 7, 'x', { ...good, type: '__proto__' }, { ...good, type: 'other' }, { ...good, level: 'loud' }, { ...good, message: 5 }, { ...good, time: 'now' },
    { ...good, time: Date.now() + 1e6 }, { time, type: 'request', method: 'GET', url: 'u', status: 'odd', ms: 1 }, { time, type: 'request', method: 'GET', url: 'u', status: 200 }];
  assert.deepEqual(setup([...bad, good]).store.take(), [{ time, type: 'console', level: 'log', message: 'for [email]' }]);
  for (const broken of ['{', 'null', '{"a":1}', '"text"']) assert.deepEqual(setup(broken).store.take(), []);
});

test('blocked or full storage is not an error', () => {
  const blocked = createStore({ get sessionStorage() { throw new Error('blocked'); } }, createMasker());
  blocked.save([{ time }]);
  blocked.clear();
  assert.deepEqual(blocked.take(), []);
});
