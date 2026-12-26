import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createMasker } from '../src/mask.js';
import { describe, describeArgs } from '../src/recorder.js';
import { buildReport, toMarkdown, toJSON, githubIssue, GITHUB_URL_LIMIT } from '../src/report.js';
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
  assert.ok(issue.url.length <= GITHUB_URL_LIMIT);
  assert.ok(issue.omitted > 0 && issue.omitted < 90);
  assert.match(issue.body, /entry-89/);
  assert.doesNotMatch(issue.body, /entry-0 /);
  assert.equal(new URL(issue.url).searchParams.get('body'), issue.body, 'the preview is what is sent');
});

test('github link copes with a huge description and broken emoji', () => {
  const issue = githubIssue(sample({ description: '😀 '.repeat(1900) + '\uD83D' }), 'a/b');
  assert.ok(issue.url.length <= GITHUB_URL_LIMIT, String(issue.url.length));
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
