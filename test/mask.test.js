import test from 'node:test';
import assert from 'node:assert/strict';
import { createMasker, isSecretName } from '../src/mask.js';

const { text, url } = createMasker();
const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJl';

// [what it is, input, the part that must not survive]
const secrets = [
  ['email', 'mail jane.doe+shop@example.co.uk now', 'jane.doe'],
  ['encoded email', '/u/jane%40example.com/x', 'jane'],
  ['non-English email', 'señor@exámple.com', 'señor'],
  ['card with spaces', 'card 4111 1111 1111 1111', '1111'],
  ['card with dashes', '4111-1111-1111-1111', '1111'],
  ['card stuck to text', 'card4111111111111111x', '1111'],
  ['phone', 'call +44 (0)20 7946 0958', '7946'],
  ['uuid', 'user 3f2504e0-4f89-41d3-9a0c-0305e82c3301', '3f2504e0'],
  ['long hex id', 'order 507f1f77bcf86cd799439011', '507f'],
  ['long number', 'account 123456789012', '123456'],
  ['jwt', `got ${jwt}`, 'eyJ'],
  ['bearer', 'Bearer abc.def-ghi', 'abc.def'],
  ['authorization header', 'Authorization: Custom abc def', 'abc'],
  ['cookie header', 'Cookie: a=b; theme=dark', 'dark'],
  ['prefixed key', 'using sk_live_abcdefghijk', 'abcdefghijk'],
  ['cloud key', 'AKIAABCDEFGHIJKLMNOP', 'ABCDEF'],
  ['mixed token', 'x a8Fk29dLs0qPz7Xc3VbN1m y', 'a8Fk'],
  ['private key', '-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----', 'MIIabc'],
  ['password pair', 'password=hunter2', 'hunter2'],
  ['password with a space', 'password: "two words"', 'words'],
  ['unclosed quote', 'password: "two words', 'words'],
  ['json', '{"userPassword":"p w","x":1}', 'p w'],
  ['escaped json', '{\\"password\\":\\"hunter2\\"}', 'hunter2'],
  ['camel case', 'accessToken: abc', 'abc'],
  ['url login', 'https://bob:pw@host.test/a', 'bob'],
  ['url query in text', 'GET /a?name=Asha&city=Pune failed', 'Asha'],
  ['fragment token', 'https://x.test/#access_token=abc', '=abc'],
  ['data url', 'src data:text/plain,hello-there', 'hello'],
];
for (const [name, input, secret] of secrets) {
  test(`masks ${name}`, () => {
    const out = text(input);
    assert.ok(!out.includes(secret), out);
    assert.equal(text(out), out, 'masking twice changes nothing');
  });
}

test('leaves ordinary text alone', () => {
  for (const s of ['TypeError: x is undefined at app.js:120:45', 'Saved 3 of 12 items in 250 ms', 'my-long-component-name-with-parts-2', 'author: unknown', 'Release 2026-12-26 14:30:05', 'internationalisationframework']) {
    assert.equal(text(s), s);
  }
});

test('request addresses lose every query value but keep names', () => {
  assert.equal(url('/orders/42?email=a@b.com&page=2&flag#top', 'https://shop.test/x'), 'https://shop.test/orders/42?email=[hidden]&page=[hidden]&[hidden]#top');
  assert.equal(url('https://bob:pw@shop.test/u/a@b.com'), 'https://shop.test/u/[email]');
  assert.equal(url('blob:https://shop.test/3f2504e0'), 'blob:[hidden]');
  assert.equal(url('?a=1?b=2', 'https://shop.test/'), 'https://shop.test/?a=[hidden]');
});

test('site patterns: regex, string, object and sticky flags', () => {
  const m = createMasker({ patterns: [/EMP-\d+/y, 'Zeta', { pattern: /ward \w+/i, replace: '$&[ward]' }] });
  assert.equal(m.text('EMP-1 EMP-2 Zeta Ward Seven'), '[private] [private] [private] $&[ward]');
});

test('a cut-off secret is dropped, not half shown', () => {
  const out = text(`${'word '.repeat(798)}jane.doe.long.name@example.com`, 9999);
  assert.ok(!out.includes('jane'), out.slice(-60));
  assert.equal(text('x'.repeat(5000)), '[long text removed]');
});

test('hostile input stays quick', () => {
  // Processor time, not clock time, so a busy machine cannot fail or hide this.
  const started = process.cpuUsage();
  for (const s of ['a', '1', '1 ', '-', 'token', '?a', '"', '\\', 'a@', 'eyJaaaaa.', '%40']) text(s.repeat(5000).replace(/(.{3000})/, '$1 '));
  const used = process.cpuUsage(started);
  assert.ok((used.user + used.system) / 1000 < 1500, `${(used.user + used.system) / 1000} ms`);
});

test('secret names', () => {
  for (const n of ['password', 'apiKey', 'x-api-key', 'sessionId', 'PIN', 'userToken']) assert.ok(isSecretName(n), n);
  for (const n of ['author', 'spinner', 'name', 'items']) assert.ok(!isSecretName(n), n);
});

test('addresses of people and devices are hidden, versions and this machine are not', () => {
  const m = createMasker();
  for (const [input, expected] of [
    ['from 203.0.113.7:8080', 'from [ip]:8080'], ['http://198.51.100.24/a', 'http://[ip]/a'], ['ip 192.0.2.1.', 'ip [ip].'],
    ['2001:db8:85a3::8a2e:370:7334', '[ip]'], ['[2001:db8:0:0:0:0:0:1]', '[[ip]]'], ['mac 00:1B:44:11:3A:B7', 'mac [id]'],
  ]) assert.equal(m.text(input), expected);
  for (const plain of ['v1.2.3.4', 'Chrome/140.0.0.0', 'http://127.0.0.1:4178/', '300.1.1.1', '1.2.3.4.5', 'at 12:30:45', 'std::string', 'Fade::add', '::1']) assert.equal(m.text(plain), plain);
});

test('passwords and codes in an ordinary sentence', () => {
  const m = createMasker();
  for (const [input, expected] of [
    ['My password is hunter2.', 'My password is [hidden]'], ['Password "hunter2" fails', 'Password "[hidden]" fails'], ['OTP 482913 was refused', 'OTP [hidden] was refused'],
    ['the verification code is 482913', 'the verification code is [hidden]'], ['next=%2Fa%3Ftoken%3Dabc123', 'next=%2Fa%3Ftoken%3D[hidden]'],
  ]) assert.equal(m.text(input), expected);
  for (const plain of ['password is required', 'The password reset page is blank', 'pin 4 is loose', 'error code 4001', 'token expired']) assert.equal(m.text(plain), plain);
});

test('more key formats', () => {
  const m = createMasker();
  for (const key of ['ya29.' + 'a0AfH6SMBxyz-abc_123', 'SG.' + 'abcdefghijklmnop.qrstuvwxyz-abcd', 'wJalrXUtnFEMI/K7MDENG/' + 'bPxRfiCYEXAMPLEKEY']) assert.equal(m.text(`key ${key} end`), 'key [token] end');
  const path = 'src/components/Api2/LongFolderName/FileAbc';
  assert.equal(m.text(path), path);
});
