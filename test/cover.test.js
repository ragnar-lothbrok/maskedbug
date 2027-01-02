import test from 'node:test';
import assert from 'node:assert/strict';
import { changedPart } from '../src/cover.js';
import { createMasker } from '../src/mask.js';

test('only the private part of a text is covered', () => {
  const part = (text) => { const p = changedPart(text, createMasker().text(text, Infinity)); return p && text.slice(...p); };
  assert.equal(part('Nothing private here, version 2.4.1'), null);
  assert.equal(part('Order for jane@example.com is late'), 'jane@example.com');
  assert.equal(part('card 4111 1111 1111 1111 ok'), '4111 1111 1111 1111');
  assert.equal(part('from jane@example.com to asha@example.com today'), 'jane@example.com to asha@example.com', 'two parts become one');
  assert.equal(part('jane@example.com'), 'jane@example.com');
  assert.deepEqual([changedPart('token=', 'token=[hidden]'), changedPart('a=&b', 'a=[hidden]&b')], [null, null], 'only a mark was added');
});
