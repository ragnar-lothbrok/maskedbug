// Keeps the documentation honest: these fail when the docs and the code drift apart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createMasker } from '../src/mask.js';
import { buildReport } from '../src/report.js';
import { TEXT } from '../src/strings.js';
import { sampleReport } from './sample.js';
import { check } from './schema.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(read('docs/report.schema.json'));
const pages = readdirSync(new URL('../docs', import.meta.url)).filter((name) => name.endsWith('.html'));

test('reports fit the published schema', () => {
  assert.deepEqual(check(schema, JSON.parse(JSON.stringify(sampleReport()))), []);
  const T = Date.UTC(2026, 0, 2);
  const every = buildReport({
    title: '', description: '', created: T, environment: [['Online', 'yes']],
    events: [
      { id: 1, time: T, type: 'console', level: 'debug', message: 'm' },
      { id: 2, time: T, type: 'error', message: 'm', stack: 'at a' },
      { id: 3, time: T, type: 'error', message: 'm', stack: undefined },
      { id: 4, time: T, type: 'request', method: 'GET', url: 'https://a.test/', status: 404, ms: 3 },
      ...['failed', 'aborted', 'timed out', 'opaque'].map((status, i) => ({ id: 5 + i, time: T, type: 'request', method: 'GET', url: 'https://a.test/', status, ms: 3 })),
      { id: 9, time: T, type: 'click', target: 'button' },
    ],
    screenshots: [{ name: 'screenshot-1.png', width: 2, height: 1, blob: null, canvas: null }],
  }, createMasker());
  assert.deepEqual(check(schema, JSON.parse(JSON.stringify(every))), []);
  const withDetails = buildReport({ context: [['App version', '2.4.1']] }, createMasker());
  assert.deepEqual(withDetails.context, { 'App version': '2.4.1' });
  assert.deepEqual(check(schema, JSON.parse(JSON.stringify(withDetails))), []);
  assert.equal(check(schema, { ...JSON.parse(JSON.stringify(withDetails)), context: { build: 981 } }).length, 1);
});

test('the schema rejects what it should', () => {
  const report = JSON.parse(JSON.stringify(sampleReport()));
  assert.equal(check(schema, { ...report, format: 'other/1' }).length, 1);
  assert.equal(check(schema, { ...report, extra: 1 }).length, 1);
  assert.equal(check(schema, { ...report, events: [{ time: 'x', type: 'click' }] }).length, 1);
  assert.equal(check(schema, { ...report, events: [{ ...report.events[1], status: 'odd' }] }).length, 1);
});

test('the schema names every status and console level the recorder can produce', () => {
  const recorder = read('src/recorder.js');
  const levels = JSON.parse(recorder.match(/const CONSOLE = (\[.*?\]);/)[1].replaceAll("'", '"'));
  assert.deepEqual(schema.properties.events.items.oneOf[0].properties.level.enum, levels);
  const words = new Set([...recorder.matchAll(/'(failed|aborted|timed out|opaque)'/g)].map((m) => m[1]));
  assert.deepEqual([...words].sort(), [...schema.properties.events.items.oneOf[2].properties.status.oneOf[1].enum].sort());
});

test('every option and data attribute in the code is documented', () => {
  const options = new Set([
    ...[...read('src/index.js').matchAll(/options\.(\w+)/g)].map((m) => m[1]),
    ...read('src/widget.js').match(/const \{([^}]+)\} = options;/)[1].split(',').map((part) => part.split('=')[0].trim()),
  ]);
  const attributes = [...new Set([...read('src/script.js').matchAll(/\bd\.(\w+)/g)].map((m) => m[1]))]
    .map((name) => `data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`);
  assert.ok(options.size >= 17 && attributes.length >= 12, 'the source still looks the way this test expects');
  for (const [name, text] of [['README.md', read('README.md')], ['docs/reference.html', read('docs/reference.html')]]) {
    for (const option of options) assert.match(text, new RegExp(`<code>${option}</code>|\`${option}\``), `${name} does not mention the ${option} option`);
    for (const attribute of [...attributes, 'data-manual', 'data-private']) assert.ok(text.includes(attribute), `${name} does not mention ${attribute}`);
  }
});

test('docs pages are self-contained and their links lead somewhere', () => {
  assert.ok(pages.includes('index.html') && pages.length >= 3);
  for (const page of pages) {
    const html = read(`docs/${page}`);
    assert.doesNotMatch(html, /<script|<iframe|@import|url\(|<link[^>]+href="(https?:)?\/\//i, `${page} loads something from outside`);
    for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https:\/\/|#)/.test(link)) continue;
      assert.ok(existsSync(new URL(`../docs/${link.split('#')[0]}`, import.meta.url)), `${page} links to missing ${link}`);
    }
    assert.match(html, /<meta name="viewport"/);
  }
});

test('the docs say the same size and version as the build', () => {
  const kb = Math.round(readFileSync(new URL('../dist/maskedbug.min.js', import.meta.url)).length / 1000);
  for (const name of ['README.md', 'docs/index.html']) assert.ok(read(name).includes(`about ${kb} KB`), `${name} should say about ${kb} KB`);
  assert.ok(read('dist/maskedbug.min.js').startsWith(`/*! MaskedBug ${JSON.parse(read('package.json')).version} `));
});

test('README and docs give the same commands for running it locally', () => {
  const readme = read('README.md');
  const section = readme.slice(readme.indexOf('## Run it locally')).split('\n## ')[0];
  const fromReadme = [...section.matchAll(/```bash\n([\s\S]*?)```/g)].flatMap((m) => m[1].split('\n')).map((line) => line.trim()).filter(Boolean);
  const page = read('docs/index.html');
  const part = page.slice(page.indexOf('<section id="run-locally">'), page.indexOf('</section>'));
  const fromDocs = [...part.matchAll(/<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>/g)].flatMap((m) => m[1].split('\n')).map((line) => line.trim()).filter(Boolean);
  assert.ok(fromReadme.length >= 7, 'the README section was found');
  assert.deepEqual(fromDocs, fromReadme);
  // The commands must exist, and the address must be the one the server uses.
  const scripts = Object.keys(JSON.parse(read('package.json')).scripts);
  for (const [, name] of section.matchAll(/npm run ([\w:]+)/g)) assert.ok(scripts.includes(name), `no npm script called ${name}`);
  const port = read('serve.mjs').match(/\|\| (\d+);/)[1];
  for (const text of [section, part]) assert.ok(text.includes(`http://127.0.0.1:${port}/`), `the default port is ${port}`);
  assert.ok(page.includes('href="#run-locally"') && readme.includes('](#run-it-locally)'));
});

test('every replaceable text is listed in the reference with its default', () => {
  const page = read('docs/reference.html');
  const escape = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  for (const [key, value] of Object.entries(TEXT)) assert.ok(page.includes(`<tr><td><code>${key}</code></td><td>${escape(value)}</td></tr>`), `docs/reference.html is missing or out of date for text.${key}`);
  assert.equal((page.match(/<tr><td><code>\w+<\/code><\/td><td>[^<]*<\/td><\/tr>/g) || []).length, Object.keys(TEXT).length, 'no leftover rows');
});

test('the docs name every screenshot tool', () => {
  const tools = JSON.parse(read('src/editor.js').match(/const TOOLS = (\[.*?\]);/)[1].replaceAll("'", '"'));
  assert.equal(tools.length, 6);
  for (const name of ['README.md', 'docs/index.html']) for (const tool of tools) assert.ok(read(name).toLowerCase().includes(TEXT[tool].toLowerCase()), `${name} does not mention ${TEXT[tool]}`);
});

test('every diagram can be opened in draw.io, says the same as its picture, and is used', () => {
  const names = readdirSync(new URL('../docs/diagrams/', import.meta.url));
  assert.equal(names.length, 3);
  const plain = (text) => text.replaceAll('&#xa;', '\n').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&amp;', '&');
  for (const name of names) {
    assert.match(name, /\.drawio\.svg$/);
    const svg = read(`docs/diagrams/${name}`);
    const source = plain(svg.match(/<svg[^>]* content="([^"]+)"/)[1]);
    assert.match(source, /^<mxfile [\s\S]*<\/mxfile>$/);
    const inSource = [...source.matchAll(/ value="([^"]+)"/g)].flatMap((m) => plain(m[1]).split('\n')).map((line) => line.trim());
    const inPicture = [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => plain(m[1]).trim());
    assert.ok(inSource.length > 10);
    assert.deepEqual(inPicture, inSource, name);
    assert.ok(read('README.md').includes(`](docs/diagrams/${name})`), `README shows ${name}`);
  }
});

test('links inside the README lead somewhere', () => {
  const readme = read('README.md');
  const outside = readme.replace(/^ *(`{3,})[\s\S]*?^ *\1$/gm, '');
  const anchors = [...outside.matchAll(/^#{2,4} (.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s/g, '-'));
  for (const [, link] of outside.matchAll(/(?:\]\(|src=")([^)"\s]+)[)"]/g)) {
    if (link.startsWith('#')) assert.ok(anchors.includes(link.slice(1)), `no heading for ${link}`);
    else if (!/^https:\/\//.test(link)) assert.ok(existsSync(new URL(`../${link.split('#')[0]}`, import.meta.url)), `missing ${link}`);
  }
});
