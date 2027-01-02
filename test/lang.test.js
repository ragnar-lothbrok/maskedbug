import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { TEXT, createText, languageOf } from '../src/strings.js';

const at = (path) => new URL(`../${path}`, import.meta.url);
const files = readdirSync(at('src/lang'));
const marks = (text) => (text.match(/\{\w+\}/g) || []).sort();

test('every language file has every text, with the same placeholders', async () => {
  assert.deepEqual(files, ['de.js', 'es.js', 'fr.js', 'hi.js']);
  for (const file of files) {
    const { default: text } = await import(at(`src/lang/${file}`));
    assert.deepEqual(Object.keys(text).sort(), Object.keys(TEXT).sort(), file);
    for (const [key, value] of Object.entries(text)) {
      assert.ok(value.trim(), `${file}: ${key}`);
      assert.deepEqual(marks(value), marks(TEXT[key]), `${file}: ${key}`);
    }
    // Names used inside other texts have to match the buttons they point at.
    assert.ok(text.editHint.includes(text.blackout) && text.editHint.includes(text.crop), file);
  }
});

test('built language files hold the same texts, in plain ASCII, next to each other', async () => {
  const page = {};
  for (const file of files) {
    const code = readFileSync(at(`dist/lang/${file}`), 'utf8');
    assert.match(code, /^[\n -~]+$/);
    runInNewContext(code, page);
  }
  for (const file of files) {
    const { default: text } = await import(at(`src/lang/${file}`));
    assert.deepEqual({ ...page.MaskedBugLang[file.slice(0, -3)] }, text);
  }
});

test('a language that is not loaded falls back to English with a warning', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(languageOf('xx'), null);
  assert.equal(languageOf('constructor'), null);
  assert.match(warn.mock.calls[0].arguments[0], /no texts for "xx".*lang\/xx\.js/);
  assert.equal(createText({ ...languageOf('xx') })('close'), 'Close');
});
