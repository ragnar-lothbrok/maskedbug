import { h } from './dom.js';
import css from './styles.js';
import { environment } from './environment.js';
import { createEditor, captureFrame, readImage } from './editor.js';
import { buildReport, toMarkdown, toJSON, githubIssue, formatEvent } from './report.js';
import { zip } from './zip.js';

let copies = 0;

export function createWidget({ masker, recorder, options, host }) {
  const { repo, onSubmit, submitLabel = 'Send', label = 'Report a bug', button = true } = options;
  const root = host.attachShadow({ mode: 'open' });
  try {
    // Works under a strict style-src, where a <style> element would be blocked.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch { root.append(h('style', {}, css)); }

  const uid = `bugcapsule-${++copies}`;
  let env = [];
  let events = [];
  const removed = new Set();
  let shots = [];
  let shotNumber = 0;
  let created = Date.now();

  const live = h('div', { class: 'sr', role: 'status' });
  const announce = (text) => { live.textContent = text; };
  const status = h('p', { class: 'status', role: 'status' });
  const say = (text, bad = false) => { status.textContent = text; status.className = `status${bad ? ' bad' : ''}`; };

  const launcher = h('button', { type: 'button', class: 'launch', 'aria-haspopup': 'dialog', onclick: () => open() }, label);
  const title = h('input', { type: 'text', maxlength: '200', autocomplete: 'off', oninput: refresh });
  const description = h('textarea', { rows: '4', oninput: refresh });
  const file = h('input', { type: 'file', accept: 'image/*', class: 'sr', tabindex: '-1', 'aria-hidden': 'true', onchange: attach });
  const shotList = h('div', { class: 'shots' });
  const items = h('ul', { 'aria-label': 'Collected details', tabindex: '-1' });
  const restore = h('button', { type: 'button', onclick() { removed.clear(); renderItems(); refresh(); items.focus(); } }, 'Restore removed');
  const format = h('select', { onchange: refresh },
    h('option', { value: 'markdown' }, 'Markdown'), h('option', { value: 'json' }, 'JSON'),
    repo && h('option', { value: 'github' }, 'GitHub issue'));
  const output = h('textarea', { class: 'out', readonly: true, rows: '10', 'aria-label': 'Exact report text' });
  const note = h('p', { class: 'hint' });
  const canCapture = Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  const captureButton = h('button', { type: 'button', onclick: capture }, 'Capture screen');
  const attachButton = h('button', { type: 'button', onclick: () => file.click() }, 'Attach image');
  const githubButton = repo && h('button', { type: 'button', onclick: openGithub }, 'GitHub issue…');
  const sendButton = onSubmit && h('button', { type: 'button', class: 'primary', onclick: send }, submitLabel);

  const form = h('main', {},
    h('label', {}, 'Title', title),
    h('label', {}, 'What went wrong?', description),
    h('section', {},
      h('h3', {}, 'Screenshots'),
      h('p', { class: 'hint' }, 'A screenshot shows everything that is visible. Text masking does not apply to pictures, so black out private parts yourself.'),
      h('div', { class: 'row' }, canCapture && captureButton, attachButton, file),
      shotList),
    h('section', {},
      h('div', { class: 'row between' }, h('h3', {}, 'Collected details'), restore),
      h('p', { class: 'hint' }, 'Emails, tokens and long numbers are masked by pattern, which can miss things. Remove anything you do not want to share.'),
      items),
    h('section', {},
      h('label', {}, 'Exactly what will be shared', format),
      output, note),
    h('section', {},
      h('div', { class: 'row' },
        sendButton,
        h('button', { type: 'button', onclick: copy }, 'Copy text'),
        h('button', { type: 'button', onclick: () => save(new Blob([toMarkdown(report())], { type: 'text/markdown' }), 'md') }, 'Save Markdown'),
        h('button', { type: 'button', onclick: () => save(new Blob([toJSON(report())], { type: 'application/json' }), 'json') }, 'Save JSON'),
        h('button', { type: 'button', onclick: async () => save(zipOf(report()), 'zip') }, 'Save zip'),
        githubButton),
      status));
  const editorSlot = h('main', { hidden: true });
  const heading = h('h2', { id: `${uid}-title` }, label);
  const dialog = h('dialog', { 'aria-labelledby': `${uid}-title` },
    h('header', {}, heading, h('button', { type: 'button', onclick: () => close() }, 'Close')), form, editorSlot, live);

  dialog.addEventListener('cancel', (e) => {
    // Escape in the editor goes back to the form instead of closing everything.
    if (e.target === dialog && !editorSlot.hidden) { e.preventDefault(); leaveEditor(); }
  });
  dialog.addEventListener('close', () => { if (button && !host.hidden) launcher.focus(); });
  // Keep typing in the widget away from the page's own keyboard shortcuts.
  for (const type of ['keydown', 'keyup', 'keypress', 'input', 'paste']) host.addEventListener(type, (e) => e.stopPropagation());
  root.append(...[button && launcher, dialog].filter(Boolean));

  const isKept = (key) => !removed.has(key);

  function report() {
    return buildReport({
      title: title.value,
      description: description.value,
      created,
      environment: env.filter(([key]) => isKept(`env:${key}`)),
      events: events.filter((e) => isKept(e.id)),
      screenshots: shots,
    }, masker);
  }

  function refresh() {
    const r = report();
    note.textContent = '';
    if (format.value === 'github') {
      const issue = githubIssue(r, repo);
      output.value = `${issue.title}\n\n${issue.body}`;
      note.textContent = [
        `This goes to github.com/${repo}. Anyone who can see that repo can read the issue once you submit it there.`,
        issue.omitted && `${issue.omitted} older ${issue.omitted === 1 ? 'entry does' : 'entries do'} not fit in the link; copy or save the full report to add them.`,
        issue.shortened && 'Your description was shortened too.',
        r.screenshots.length && 'Images cannot travel in a link: save the zip, then drag the images into the issue.',
      ].filter(Boolean).join(' ');
    } else {
      output.value = format.value === 'json' ? toJSON(r) : toMarkdown(r);
      if (r.screenshots.length) note.textContent = `${r.screenshots.length === 1 ? 'The screenshot above is' : 'The screenshots above are'} included in the zip${onSubmit ? ' and when you send' : ''}.`;
    }
    if (githubButton) githubButton.textContent = format.value === 'github' ? 'Continue to GitHub' : 'GitHub issue…';
  }

  function renderItems() {
    const rows = [
      ...events.map((e) => [e.id, formatEvent(e)]),
      ...env.map(([key, value]) => [`env:${key}`, `${key}: ${value}`]),
    ].filter(([key]) => isKept(key));
    items.replaceChildren(...rows.map(([key, text]) => h('li', {},
      h('span', {}, text),
      h('button', {
        type: 'button', 'aria-label': `Remove ${text.slice(0, 80)}`, onclick() {
          const index = [...items.children].indexOf(this.parentNode);
          removed.add(key);
          renderItems();
          refresh();
          const next = items.children[Math.min(index, items.children.length - 1)];
          (next && next.querySelector('button') || restore).focus();
          announce('Removed');
        },
      }, 'Remove'))));
    if (!rows.length) items.append(h('li', {}, h('span', {}, 'Nothing collected.')));
    restore.hidden = !removed.size;
  }

  function renderShots() {
    shotList.replaceChildren(...shots.map((shot) => {
      shot.canvas.setAttribute('role', 'img');
      shot.canvas.setAttribute('aria-label', shot.name);
      return h('div', {}, shot.canvas, h('button', {
        type: 'button', 'aria-label': `Remove ${shot.name}`, onclick() {
          shots = shots.filter((s) => s !== shot);
          renderShots();
          refresh();
          attachButton.focus();
        },
      }, 'Remove'));
    }));
  }

  function edit(base) {
    const editor = createEditor({
      base, announce,
      onCancel: leaveEditor,
      async onDone(canvas) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) { leaveEditor(); say('That image could not be saved.', true); return; }
        // Only the flattened picture is kept; the original is dropped here.
        shots.push({ name: `screenshot-${++shotNumber}.png`, width: canvas.width, height: canvas.height, canvas, blob });
        renderShots();
        refresh();
        leaveEditor();
      },
    });
    editorSlot.replaceChildren(editor.element);
    form.hidden = true;
    editorSlot.hidden = false;
    heading.textContent = 'Edit screenshot';
    dialog.scrollTop = 0;
    editor.focusTarget.focus();
  }

  function leaveEditor() {
    editorSlot.hidden = true;
    editorSlot.replaceChildren();
    form.hidden = false;
    heading.textContent = label;
    attachButton.focus();
  }

  async function capture() {
    say('');
    let base;
    host.hidden = true;
    dialog.close();
    try { base = await captureFrame(); } catch (e) {
      say(e && e.name === 'NotAllowedError' ? 'Screen capture was cancelled or is not allowed here. You can attach an image instead.' : 'Screen capture did not work. You can attach an image instead.', true);
    }
    host.hidden = false;
    if (!host.isConnected) return;
    dialog.showModal();
    if (base) edit(base); else attachButton.focus();
  }

  async function attach() {
    const [picked] = file.files;
    file.value = '';
    if (!picked) return;
    say('');
    try { edit(await readImage(picked)); } catch { say('That file could not be read as an image.', true); }
  }

  function zipOf(r) {
    return Promise.all(shots.map(async (s) => ({ name: s.name, data: new Uint8Array(await s.blob.arrayBuffer()) })))
      .then((images) => zip([{ name: 'report.md', data: toMarkdown(r) }, { name: 'report.json', data: toJSON(r) }, ...images]));
  }

  async function save(blobOrPromise, extension) {
    try {
      const url = URL.createObjectURL(await blobOrPromise);
      const link = h('a', { href: url, download: `bug-report-${new Date(created).toISOString().slice(0, 19).replace(/[T:]/g, '-')}.${extension}`, hidden: true });
      root.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say('Saved to your downloads.');
    } catch { say('The file could not be saved.', true); }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(output.value);
      say('Copied.');
    } catch {
      output.focus();
      output.select();
      const ok = document.execCommand('copy');
      say(ok ? 'Copied.' : 'Copying is blocked here. The text is selected, so you can copy it by hand.', !ok);
    }
  }

  function openGithub() {
    if (format.value !== 'github') {
      format.value = 'github';
      refresh();
      output.focus();
      say('Check the issue text above, then continue to GitHub.');
      return;
    }
    window.open(githubIssue(report(), repo).url, '_blank', 'noopener');
    say('GitHub opened in a new tab. Nothing is posted until you submit it there.');
  }

  async function send() {
    const r = report();
    sendButton.disabled = true;
    say('Sending…');
    try {
      await onSubmit({
        report: r, markdown: toMarkdown(r), json: toJSON(r),
        screenshots: shots.map(({ name, width, height, blob }) => ({ name, width, height, blob })),
        zip: () => zipOf(r),
      });
      reset();
      say('Sent. Thank you.');
    } catch { say('Sending failed. Your report is still here, and you can save or copy it.', true); }
    sendButton.disabled = false;
  }

  function reset() {
    title.value = description.value = '';
    shots = [];
    renderShots();
    refresh();
  }

  function open() {
    if (dialog.open || !host.isConnected) return;
    // A fixed snapshot, so nothing new slips in while the reporter is reading it.
    created = Date.now();
    env = environment(window, masker);
    events = recorder.snapshot();
    say('');
    renderItems();
    refresh();
    dialog.showModal();
    if (editorSlot.hidden) title.focus();
  }

  function close() { dialog.close(); }

  return { open, close };
}
