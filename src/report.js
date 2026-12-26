export const GITHUB_URL_LIMIT = 7500;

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
export function buildReport({ title, description, environment = [], events = [], screenshots = [], created = Date.now() }, masker) {
  const mask = (v, limit) => (typeof v === 'string' ? masker.text(v, limit) : v);
  return {
    format: 'bugcapsule/1',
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
}

export function toMarkdown(report, { omitted = 0 } = {}) {
  const code = (s) => `\`${String(s).replace(/`/g, "'").replace(/\s+/g, ' ')}\``;
  const lines = [`# ${report.title}`, '', report.description || '_No description given._', ''];
  const env = Object.entries(report.environment);
  if (env.length) lines.push('## Environment', '', ...env.map(([k, v]) => `- ${k}: ${code(v)}`), '');
  if (report.events.length || omitted) {
    lines.push('## What happened before the report (times in UTC)', '');
    if (omitted) lines.push(`_${omitted} earlier ${omitted === 1 ? 'entry was' : 'entries were'} left out to fit GitHub's link limit._`, '');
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

/** A prefilled "new issue" link. Drops the oldest entries first when it is too long. */
export function githubIssue(report, repo, limit = GITHUB_URL_LIMIT) {
  if (!isRepo(repo)) throw new Error('BugCapsule: repo must look like "owner/name"');
  // encodeURIComponent throws on half of an emoji.
  const enc = (s) => encodeURIComponent(s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD'));
  const make = (r, omitted) => {
    const body = toMarkdown(r, { omitted }).split('\n').slice(2).join('\n');
    return { url: `https://github.com/${repo}/issues/new?title=${enc(r.title)}&body=${enc(body)}`, title: r.title, body, omitted, shortened: false };
  };
  let result = make(report, 0);
  for (let n = 1; result.url.length > limit && n <= report.events.length; n++) {
    result = make({ ...report, events: report.events.slice(n) }, n);
  }
  const chars = [...report.description];
  let keep = chars.length;
  let environment = report.environment;
  while (result.url.length > limit && (keep > 0 || Object.keys(environment).length)) {
    if (keep > 0) keep = keep < 20 ? 0 : Math.floor(keep * 0.8);
    else environment = {};
    result = make({ ...report, environment, events: [], description: `${chars.slice(0, keep).join('')}… (shortened)` }, report.events.length);
    result.shortened = true;
  }
  return result;
}
