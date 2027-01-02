import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createMasker } from '../src/mask.js';
import { describe, describeArgs } from '../src/recorder.js';
import { buildReport, readContext, createTrackers, issueLink, toMarkdown, toJSON, githubIssue, LINK_LIMIT } from '../src/report.js';
import { fitText } from '../src/editor.js';
import { TEXT, createText } from '../src/strings.js';
import { sampleReport } from './sample.js';
import { zip } from '../src/zip.js';

const masker = createMasker();
const T = Date.UTC(2026, 0, 2, 3, 4, 5);
const PRIVATE = ['jane@example.com', '4111 1111 1111 1111', 'hunter2'];
const leak = PRIVATE.join(' / ').replace('hunter2', 'password=hunter2');

function sample(extra = {}) {
  return buildReport({
    title: `Broken ${leak}`, description: `Steps ${leak}`, created: T,
    environment: [['Page title', leak]],
    events: [
      { id: 1, time: T, type: 'console', level: 'log', message: leak },
      { id: 2, time: T, type: 'error', message: leak, stack: `at a (${leak})` },
      { id: 3, time: T, type: 'click', target: leak },
      { id: 4, time: T, type: 'request', method: 'GET', url: `https://a.test/${leak}`, status: 500, ms: 12 },
    ],
    ...extra,
  }, masker);
}

test('no output contains the private values, even if a record was never masked', async () => {
  const r = sample();
  const outputs = {
    markdown: toMarkdown(r), json: toJSON(r), github: decodeURIComponent(githubIssue(r, 'a/b').url),
    zip: Buffer.from(await zip([{ name: 'report.md', data: toMarkdown(r) }, { name: 'report.json', data: toJSON(r) }]).arrayBuffer()).toString('utf8'),
  };
  for (const [name, out] of Object.entries(outputs)) {
    assert.match(out, /\[email\]/, name);
    for (const p of PRIVATE) assert.ok(!out.includes(p), `${name} leaks ${p}`);
  }
});

test('times and numbers survive masking', () => {
  const r = sample();
  assert.equal(r.created, '2026-01-02T03:04:05.000Z');
  assert.equal(r.events[3].status, 500);
  assert.match(toMarkdown(r), /03:04:05 request: GET .* -> 500 \(12 ms\)/);
});

test('page text cannot break out of the code block', () => {
  const r = sample({ events: [{ id: 1, time: T, type: 'console', level: 'log', message: '````\n# owned' }] });
  assert.match(toMarkdown(r), /`````text\n[\s\S]*\n`````\n/);
});

test('github link stays under the limit and drops the oldest entries first', () => {
  const events = Array.from({ length: 90 }, (_, i) => ({ id: i, time: T, type: 'console', level: 'log', message: `entry-${i} ${'é "x" '.repeat(20)}` }));
  const issue = githubIssue(sample({ events }), 'a/b');
  assert.ok(issue.url.length <= LINK_LIMIT);
  assert.ok(issue.omitted > 0 && issue.omitted < 90);
  assert.match(issue.body, /entry-89/);
  assert.doesNotMatch(issue.body, /entry-0 /);
  assert.equal(new URL(issue.url).searchParams.get('body'), issue.body, 'the preview is what is sent');
});

test('github link copes with a huge description and broken emoji', () => {
  const issue = githubIssue(sample({ description: '😀 '.repeat(1900) + '\uD83D' }), 'a/b');
  assert.ok(issue.url.length <= LINK_LIMIT, String(issue.url.length));
  assert.ok(issue.shortened);
  assert.throws(() => githubIssue(sample(), 'a/b/../../evil'));
});

test('zip opens with the system unzip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'maskedbug-'));
  try {
    writeFileSync(join(dir, 'a.zip'), Buffer.from(await zip([{ name: 'report.md', data: 'héllo' }, { name: 'b.bin', data: new Uint8Array([0, 255, 1]) }]).arrayBuffer()));
    assert.match(execFileSync('unzip', ['-t', join(dir, 'a.zip')], { encoding: 'utf8' }), /No errors detected/);
    assert.equal(execFileSync('unzip', ['-p', join(dir, 'a.zip'), 'report.md'], { encoding: 'utf8' }), 'héllo');
  } finally { rmSync(dir, { recursive: true }); }
});

test('console arguments: secrets, getters, cycles and styling', () => {
  let ran = false;
  const o = { password: 'hunter2', nested: { apiKey: 'k1' }, get boom() { ran = true; return 1; } };
  o.self = o;
  const out = describe(o);
  assert.ok(!/hunter2|k1/.test(out) && !ran, out);
  assert.equal(describeArgs(['password', 'hunter2']), 'password [hidden]');
  assert.equal(describeArgs(['%cHi', 'color:red', 3]), 'Hi 3');
});

test('the sample report in the README is what the code produces', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.ok(readme.includes(`\`\`\`\`markdown\n${toMarkdown(sampleReport()).trimEnd()}\n\`\`\`\`\n`));
});

test('the built files are plain ASCII, so pages in any encoding show them correctly', () => {
  for (const name of ['maskedbug.min.js', 'maskedbug.esm.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../dist/${name}`, import.meta.url), 'latin1'), /[^\x00-\x7f]/, name);
  }
});

test('site details: only simple values, masked, with secret names hidden', () => {
  const source = { version: '2.4.1', build: 981, beta: false, apiToken: 'abc', owner: 'jane@example.com', list: [1], when: new Date(0), nothing: null, fn() {}, '': 'x' };
  assert.deepEqual(readContext(() => source, masker), [['version', '2.4.1'], ['build', '981'], ['beta', 'false'], ['apiToken', '[hidden]'], ['owner', '[email]']]);
  assert.deepEqual(readContext(source, masker).length, 5);
  for (const bad of [null, 'text', 5, () => { throw new Error('x'); }, () => 'text', async () => ({ a: 1 })]) assert.deepEqual(readContext(bad, masker), []);
  assert.equal(readContext(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`k${i}`, i])), masker).length, 20);
  assert.equal(readContext({ long: 'word '.repeat(200) }, masker)[0][1].length, 301);
});

test('site details reach every output, masked again, and are left out when empty', () => {
  const r = sample({ context: [['Customer', leak], [leak, 'x']] });
  for (const out of [toMarkdown(r), toJSON(r), decodeURIComponent(githubIssue(r, 'a/b').url)]) {
    assert.match(out, /Customer/);
    for (const p of PRIVATE) assert.ok(!out.includes(p), `leaks ${p}`);
  }
  assert.match(toMarkdown(r), /## Details from the site\n\n- Customer: `/);
  assert.ok(!('context' in sample()));
  assert.doesNotMatch(toMarkdown(sample()), /Details from the site/);
});

const createTracker = (options) => createTrackers(options)[0];

test('trackers: GitLab and a link template build the right address', () => {
  const r = sample();
  const lab = issueLink(r, createTracker({ gitlab: 'team/sub/shop' }));
  assert.ok(lab.url.startsWith('https://gitlab.com/team/sub/shop/-/issues/new?issue%5Btitle%5D='));
  assert.equal(new URL(lab.url).searchParams.get('issue[description]'), lab.body);
  assert.equal(createTracker({ gitlab: 'a/b', gitlabHost: 'https://git.example.org/gl/' }).place, 'git.example.org/gl/a/b');
  const own = createTracker({ issueUrl: 'https://tracker.example/new?body={body}&title={title}&x=$&' });
  assert.equal(own.name, 'tracker.example');
  const link = issueLink(r, own);
  assert.equal(new URL(link.url).searchParams.get('body'), link.body);
  assert.equal(new URL(link.url).searchParams.get('x'), '$');
  for (const p of PRIVATE) assert.ok(!decodeURIComponent(link.url + lab.url).includes(p));
  assert.deepEqual(createTrackers({}), []);
});

test('trackers: Gitea, Forgejo and Codeberg, several at once, and http only on an internal network', () => {
  const [berg] = createTrackers({ gitea: 'a/b' });
  assert.deepEqual([berg.name, berg.place], ['Codeberg', 'codeberg.org/a/b']);
  const own = createTracker({ gitea: 'a/b.c', giteaHost: 'https://git.example.org/forge/' });
  assert.deepEqual([own.name, own.place], ['git.example.org', 'git.example.org/forge/a/b.c']);
  const issue = issueLink(sample(), own);
  assert.ok(issue.url.startsWith('https://git.example.org/forge/a/b.c/issues/new?title='));
  assert.equal(new URL(issue.url).searchParams.get('body'), issue.body);
  assert.deepEqual(createTrackers({ issueUrl: 'https://t.example/n?b={body}', gitea: 'a/b', repo: 'a/b', gitlab: 'a/b' }).map((t) => t.name), ['GitHub', 'GitLab', 'Codeberg', 't.example']);
  for (const host of ['localhost:3000', 'git', 'git.internal', 'forge.local', '10.1.2.3', '192.168.0.9:8080', '172.16.5.5', '[::1]:3000']) {
    assert.equal(createTracker({ gitea: 'a/b', giteaHost: `http://${host}` }).place, `${host}/a/b`);
    assert.ok(createTracker({ gitlab: 'a/b', gitlabHost: `http://${host}` }).link('t', 'b').startsWith(`http://${host}/a/b/-/issues/new`));
  }
});

test('trackers: a long report still fits, whatever the tracker', () => {
  const events = Array.from({ length: 90 }, (_, i) => ({ id: i, time: T, type: 'console', level: 'log', message: `entry-${i} ${'é "x" '.repeat(20)}` }));
  for (const tracker of [createTracker({ gitlab: 'a/b' }), createTracker({ issueUrl: 'https://t.example/n?b={body}' })]) {
    const issue = issueLink(sample({ events, context: [['k', 'v']] }), tracker);
    assert.ok(issue.url.length <= LINK_LIMIT && issue.omitted > 0);
    assert.match(issue.body, /entry-89/);
    const huge = issueLink(sample({ description: 'word '.repeat(3000), context: Array.from({ length: 20 }, (_, i) => [`key${i}`, 'v'.repeat(300)]) }), tracker);
    assert.ok(huge.url.length <= LINK_LIMIT && huge.shortened, String(huge.url.length));
  }
});

test('trackers: wrong settings are refused', () => {
  const bad = [
    { repo: 'nope' }, { repo: 'a/b', gitlab: 'one' }, { gitea: 'one' }, { gitea: 'a/..' }, { gitea: 'a/b/c' }, { gitea: 'a/b', giteaHost: 'http://git.example.org' },
    ...['10.0.0.1.example.org', '8.8.8.8', '172.32.0.1', 'localhost.example.org', 'internal.example.com'].map((name) => ({ gitea: 'a/b', giteaHost: `http://${name}` })), { gitlab: 'one' }, { gitlab: '/a/b' }, { gitlab: 'a/../b' }, { gitlab: 'a/b?x=1' },
    { gitlab: 'a/b', gitlabHost: 'http://git.example.org' }, { gitlab: 'a/b', gitlabHost: 'git.example.org' }, { gitlab: 'a/b', gitlabHost: 'https://git.example.org/?x=1' },
    { issueUrl: 'http://t.example/n?b={body}' }, { issueUrl: 'javascript:alert(1)//?{body}' }, { issueUrl: 'data:text/html,x?{body}' }, { issueUrl: 'https://t.example/n?title={title}' },
    { issueUrl: 'https://t.example/{body}?a=1' }, { issueUrl: 'https://t.example/n?b={body}#frag' }, { issueUrl: '//t.example/n?b={body}' }, { issueUrl: 'https://u:p@t.example/n?b={body}' },
  ];
  for (const options of bad) assert.throws(() => createTrackers(options), /^Error: MaskedBug: /, JSON.stringify(options));
});

test('own wording: replacements, placeholders and wrong keys', () => {
  const warned = [];
  const warn = console.warn;
  console.warn = (m) => warned.push(m);
  try {
    const t = createText({ sent: 'Danke', issueOmitted: '{n} fehlen', shapeAdded: 'fertig', nonsense: 'x', close: 5, toString: 'y' });
    assert.equal(t('sent'), 'Danke');
    assert.equal(t('issueOmitted', { n: 3 }), '3 fehlen');
    assert.equal(t('shapeAdded', { tool: 'Pen' }), 'fertig');
    assert.equal(t('close'), 'Close');
    assert.equal(t('issuePublic', { place: '$& {tracker}' }), TEXT.issuePublic.replace('{place}', () => '$& {tracker}'));
    assert.equal(warned.length, 3);
    assert.equal(createText()('copy'), 'Copy text');
    assert.equal(createText(null)('copy'), 'Copy text');
  } finally { console.warn = warn; }
  for (const [key, value] of Object.entries(TEXT)) assert.ok(typeof value === 'string' && value.trim() && /^[a-zA-Z]+$/.test(key), key);
});

test('site details: one broken value does not lose the rest, and names that mask alike are both kept', () => {
  const source = { version: '2.4.1', get broken() { throw new Error('x'); }, 'jane@example.com': 'a', 'asha@example.com': 'b' };
  const context = readContext(source, masker);
  assert.deepEqual(context, [['version', '2.4.1'], ['[email]', 'a'], ['[email] 2', 'b']]);
  assert.deepEqual(sample({ context }).context, { version: '2.4.1', '[email]': 'a', '[email] 2': 'b' });
  // Cutting happens once: the report holds exactly what the dialog showed.
  const long = readContext({ [`name ${'word '.repeat(20)}`]: 'word '.repeat(200) }, masker);
  assert.deepEqual(Object.entries(sample({ context: long }).context), long);
});

test('text on a screenshot always fits inside the picture', () => {
  const inside = (p, width, w, h) => p.x >= 0 && p.x + width * (p.size / 21) <= w && p.y - p.size / 2 >= 0 && p.y + p.size / 2 <= h;
  assert.deepEqual(fitText(100, 21, 50, 80, 400, 300), { size: 21, x: 50, y: 80 }, 'left alone when there is room');
  for (const [x, y] of [[0, 0], [400, 300], [390, 5], [200, 299]]) for (const width of [100, 390, 900]) assert.ok(inside(fitText(width, 21, x, y, 400, 300), width, 400, 300), `${width} wide at ${x}, ${y}`);
  assert.ok(fitText(900, 21, 0, 0, 400, 300).size < 21, 'long text is made smaller');
});
