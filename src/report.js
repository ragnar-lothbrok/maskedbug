import { isSecretName } from './mask.js';

/** Longest issue link, for every tracker. */
export const LINK_LIMIT = 7500;
const CONTEXT_NAME = 40;
const CONTEXT_VALUE = 300;

const clock = (time) => new Date(time).toISOString().slice(11, 19);

export function formatEvent(e) {
  const at = `${clock(e.time)} `;
  switch (e.type) {
    case 'console': return `${at}console.${e.level}: ${e.message}`;
    case 'request': return `${at}request: ${e.method} ${e.url} -> ${e.status} (${e.ms} ms)`;
    case 'click': return `${at}click: ${e.target}`;
    default: return `${at}error: ${e.message}${e.stack ? `\n${e.stack.replace(/^/gm, '    ')}` : ''}`;
  }
}

/** Everything that leaves the widget is built here, and masked here once more. */
export function buildReport({ title, description, environment = [], context = [], events = [], screenshots = [], created = Date.now() }, masker) {
  const mask = (v, limit) => (typeof v === 'string' ? masker.text(v, limit) : v);
  const report = {
    format: 'maskedbug/1',
    title: mask(title || '', 200).replace(/\s+/g, ' ').trim() || 'Bug report',
    description: mask(description || '', 4000).trim(),
    created: new Date(created).toISOString(),
    environment: Object.fromEntries(environment.map(([key, value]) => [key, mask(String(value))])),
    events: events.map(({ id, time, ...rest }) => ({
      time: new Date(time).toISOString(),
      ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined).map(([k, v]) => [k, k === 'type' || k === 'level' ? v : mask(v, 1600)])),
    })),
    screenshots: screenshots.map(({ name, width, height }) => ({ name, width, height })),
  };
  // Only present when the site supplied something, so older readers see no change.
  if (context.length) report.context = Object.fromEntries(context.map(([key, value]) => [mask(String(key), CONTEXT_NAME + 1), mask(String(value), CONTEXT_VALUE + 1)]));
  return report;
}

/**
 * Details the site adds itself, such as an app version: an object, or a function that returns one.
 * Only text, numbers and true/false are kept, and all of it is masked.
 */
export function readContext(source, masker) {
  try {
    const value = typeof source === 'function' ? source() : source;
    if (!value || typeof value !== 'object') return [];
    const used = new Set();
    return Object.keys(value).slice(0, 20).flatMap((key) => {
      let item;
      try { item = value[key]; } catch { return []; }
      if (!['string', 'number', 'boolean'].includes(typeof item)) return [];
      const base = masker.text(key, CONTEXT_NAME - 4).trim();
      if (!base) return [];
      // Two names can look the same once masked; both lines are kept.
      let name = base;
      for (let n = 2; used.has(name); n++) name = `${base} ${n}`;
      used.add(name);
      return [[name, isSecretName(key) ? '[hidden]' : masker.text(String(item), CONTEXT_VALUE)]];
    });
  } catch {
    // A site's mistake here must not stop someone reporting a bug.
    return [];
  }
}

export function toMarkdown(report, { omitted = 0 } = {}) {
  const code = (s) => `\`${String(s).replace(/`/g, "'").replace(/\s+/g, ' ')}\``;
  const lines = [`# ${report.title}`, '', report.description || '_No description given._', ''];
  const env = Object.entries(report.environment);
  if (env.length) lines.push('## Environment', '', ...env.map(([k, v]) => `- ${k}: ${code(v)}`), '');
  const context = Object.entries(report.context || {});
  if (context.length) lines.push('## Details from the site', '', ...context.map(([k, v]) => `- ${k.replace(/\s+/g, ' ')}: ${code(v)}`), '');
  if (report.events.length || omitted) {
    lines.push('## What happened before the report (times in UTC)', '');
    if (omitted) lines.push(`_${omitted} earlier ${omitted === 1 ? 'entry was' : 'entries were'} left out to fit the link limit._`, '');
    if (report.events.length) {
      const log = report.events.map(formatEvent).join('\n');
      const longest = Math.max(2, ...(log.match(/`+/g) || []).map((run) => run.length));
      const fence = '`'.repeat(longest + 1);
      lines.push(`${fence}text`, log, fence, '');
    }
  }
  if (report.screenshots.length) {
    lines.push('## Screenshots', '', ...report.screenshots.map((s) => `- ${s.name} (${s.width} x ${s.height}), saved separately`), '');
  }
  return lines.join('\n');
}

export const toJSON = (report) => JSON.stringify(report, null, 2);

export function isRepo(repo) {
  return /^[\w-]+\/[\w.-]+$/.test(repo || '');
}

/** Names and addresses that only exist inside a network or on this computer. */
const INTERNAL = /^(localhost|[\w-]+|.+\.(localhost|local|internal|intranet|lan|corp|home|home\.arpa|test)|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[::1\]|\[f[cd][0-9a-f:]+\])$/;

/** A link carries the whole report, so it has to be https, except on an internal network. */
function address(value, what) {
  let url;
  try { url = new URL(value); } catch { url = null; }
  const safe = url && (url.protocol === 'https:' || (url.protocol === 'http:' && INTERNAL.test(url.hostname)));
  if (!safe || url.username || url.search || url.hash) throw new Error(`MaskedBug: ${what} must be an https:// address, or http:// for a server on your own network`);
  return url;
}

const baseOf = (url) => url.origin + url.pathname.replace(/\/+$/, '');

/** Where prefilled issues go: GitHub, GitLab, Gitea or Forgejo, and any tracker that takes a title and body in a link. */
export function createTrackers({ repo, gitlab, gitlabHost, gitea, giteaHost, issueUrl, issueLabel } = {}) {
  const list = [];
  if (repo) {
    if (!isRepo(repo)) throw new Error('MaskedBug: repo must look like "owner/name"');
    list.push({ name: 'GitHub', place: `github.com/${repo}`, link: (title, body) => `https://github.com/${repo}/issues/new?title=${title}&body=${body}` });
  }
  if (gitlab) {
    if (!/^[\w.-]+(\/[\w.-]+)+$/.test(gitlab) || /(^|\/)\.+(\/|$)/.test(gitlab)) throw new Error('MaskedBug: gitlab must look like "group/project"');
    const host = address(gitlabHost || 'https://gitlab.com', 'gitlabHost');
    list.push({ name: 'GitLab', place: `${host.host}${baseOf(host).slice(host.origin.length)}/${gitlab}`, link: (title, body) => `${baseOf(host)}/${gitlab}/-/issues/new?issue%5Btitle%5D=${title}&issue%5Bdescription%5D=${body}` });
  }
  if (gitea) {
    if (!isRepo(gitea) || /\/\.+$/.test(gitea)) throw new Error('MaskedBug: gitea must look like "owner/name"');
    const host = address(giteaHost || 'https://codeberg.org', 'giteaHost');
    list.push({ name: giteaHost ? host.hostname : 'Codeberg', place: `${host.host}${baseOf(host).slice(host.origin.length)}/${gitea}`, link: (title, body) => `${baseOf(host)}/${gitea}/issues/new?title=${title}&body=${body}` });
  }
  if (issueUrl) {
    const template = String(issueUrl);
    const [start, query = ''] = template.split('?');
    if (!query.includes('{body}') || /\{(title|body)\}/.test(start) || template.includes('#')) throw new Error('MaskedBug: issueUrl needs {body} after the "?", for example https://tracker.example/new?title={title}&body={body}');
    const url = address(start, 'issueUrl');
    list.push({ name: String(issueLabel || url.hostname).slice(0, 40), place: url.hostname, link: (title, body) => template.replace(/\{(title|body)\}/g, (whole, part) => (part === 'title' ? title : body)) });
  }
  return list;
}

/** A prefilled "new issue" link. Drops the oldest entries first when it is too long. */
export function issueLink(report, tracker, limit = LINK_LIMIT) {
  // encodeURIComponent throws on half of an emoji.
  const enc = (s) => encodeURIComponent(s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD'));
  const make = (r, omitted) => {
    const body = toMarkdown(r, { omitted }).split('\n').slice(2).join('\n');
    return { url: tracker.link(enc(r.title), enc(body)), title: r.title, body, omitted, shortened: false };
  };
  let result = make(report, 0);
  for (let n = 1; result.url.length > limit && n <= report.events.length; n++) {
    result = make({ ...report, events: report.events.slice(n) }, n);
  }
  const chars = [...report.description];
  let keep = chars.length;
  let extras = { environment: report.environment, context: report.context };
  while (result.url.length > limit && (keep > 0 || extras.environment)) {
    if (keep > 0) keep = keep < 20 ? 0 : Math.floor(keep * 0.8);
    else extras = {};
    result = make({ ...report, environment: {}, context: undefined, ...extras, events: [], description: `${chars.slice(0, keep).join('')}… (shortened)` }, report.events.length);
    result.shortened = true;
  }
  return result;
}

export function githubIssue(report, repo, limit) {
  if (!isRepo(repo)) throw new Error('MaskedBug: repo must look like "owner/name"');
  return issueLink(report, createTrackers({ repo })[0], limit);
}
