import { h } from './dom.js';
import css from './styles.js';
import { environment } from './environment.js';
import { createEditor, captureFrame, readImage } from './editor.js';
import { buildReport, readContext, toMarkdown, toJSON, issueLink, formatEvent } from './report.js';
import { createText } from './strings.js';
import { zip } from './zip.js';

let copies = 0;

/** Masked marks are drawn as strips of tape, so the reader sees at a glance what was covered. The text stays the same. */
const MARK = /(\[(?:email|number|token|hidden|id|ip|key|private(?: element)?)\])/;
const taped = (line) => line.split(MARK).map((part, i) => (i % 2 ? h('span', { class: 'tape' }, part) : part));

export function createWidget({ masker, recorder, options, host, tracker }) {
  const { onSubmit, submitLabel, label, button = true, text, context } = options;
  // `label` and `submitLabel` are the older, shorter way to set these two.
  const t = createText({ ...text, ...(label && { button: String(label) }), ...(submitLabel && { send: String(submitLabel) }) });
  const named = tracker && { tracker: tracker.name, place: tracker.place };
  const root = host.attachShadow({ mode: 'open' });
  try {
    // Works under a strict style-src, where a <style> element would be blocked.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
  } catch { root.append(h('style', {}, css)); }

  const uid = `maskedbug-${++copies}`;
  let env = [];
  let extra = [];
  let events = [];
  const removed = new Set();
  let shots = [];
  let shotNumber = 0;
  let created = Date.now();

  const live = h('div', { class: 'sr', role: 'status' });
  const announce = (text) => { live.textContent = text; };
  const status = h('p', { class: 'status', role: 'status' });
  const say = (text, bad = false) => { status.textContent = text; status.className = `status${bad ? ' bad' : ''}`; };

  const launcher = h('button', { type: 'button', class: 'launch', 'aria-haspopup': 'dialog', onclick: () => open() }, t('button'));
  const title = h('input', { type: 'text', maxlength: '200', autocomplete: 'off', oninput: refresh });
  const description = h('textarea', { rows: '4', oninput: refresh });
  const file = h('input', { type: 'file', accept: 'image/*', class: 'sr', tabindex: '-1', 'aria-hidden': 'true', onchange: attach });
  const shotList = h('div', { class: 'shots' });
  const items = h('ul', { 'aria-label': t('details'), tabindex: '-1' });
  const restore = h('button', { type: 'button', onclick() { removed.clear(); renderItems(); refresh(); items.focus(); } }, t('restore'));
  const format = h('select', { onchange: refresh },
    h('option', { value: 'markdown' }, t('markdown')), h('option', { value: 'json' }, t('json')),
    tracker && h('option', { value: 'issue' }, t('issueOption', named)));
  const output = h('textarea', { class: 'out', readonly: true, rows: '10', 'aria-label': t('previewText') });
  const note = h('p', { class: 'hint' });
  const canCapture = Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  const captureButton = h('button', { type: 'button', onclick: capture }, t('capture'));
  const attachButton = h('button', { type: 'button', onclick: () => file.click() }, t('attach'));
  const issueButton = tracker && h('button', { type: 'button', onclick: openIssue }, t('issueButton', named));
  const sendButton = onSubmit && h('button', { type: 'button', class: 'primary', onclick: send }, t('send'));

  const copyButton = h('button', { type: 'button', onclick: copy }, t('copy'));
  // One main way out: the site's own, else the tracker, else the clipboard.
  (sendButton || issueButton || copyButton).classList.add('primary');
  const form = h('main', {},
    h('label', {}, t('title'), title),
    h('label', {}, t('description'), description),
    h('section', {},
      h('h3', {}, t('screenshots')),
      h('p', { class: 'hint' }, t('screenshotsHint')),
      h('div', { class: 'row' }, canCapture && captureButton, attachButton, file),
      shotList),
    h('section', {},
      h('div', { class: 'row between' }, h('h3', {}, t('details')), restore),
      h('p', { class: 'hint' }, t('detailsHint')),
      items),
    h('section', {},
      h('label', {}, t('preview'), format),
      output, note),
    h('section', {},
      h('div', { class: 'row' },
        sendButton,
        copyButton,
        h('button', { type: 'button', onclick: () => save(new Blob([toMarkdown(report())], { type: 'text/markdown' }), 'md') }, t('saveMarkdown')),
        h('button', { type: 'button', onclick: () => save(new Blob([toJSON(report())], { type: 'application/json' }), 'json') }, t('saveJson')),
        h('button', { type: 'button', onclick: async () => save(zipOf(report()), 'zip') }, t('saveZip')),
        issueButton),
      status));
  const editorSlot = h('main', { hidden: true });
  const heading = h('h2', { id: `${uid}-title` }, t('button'));
  const dialog = h('dialog', { 'aria-labelledby': `${uid}-title` },
    h('header', {}, heading, h('button', { type: 'button', onclick: () => close() }, t('close'))), form, editorSlot, live);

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
      context: extra.filter(([key]) => isKept(`site:${key}`)),
      events: events.filter((e) => isKept(e.id)),
      screenshots: shots,
    }, masker);
  }

  function refresh() {
    const r = report();
    note.textContent = '';
    const asIssue = format.value === 'issue';
    if (asIssue) {
      const issue = issueLink(r, tracker);
      output.value = `${issue.title}\n\n${issue.body}`;
      note.textContent = [
        t('issuePublic', named),
        issue.omitted && t('issueOmitted', { n: issue.omitted }),
        issue.shortened && t('issueShortened'),
        r.screenshots.length && t('issueImages'),
      ].filter(Boolean).join(' ');
    } else {
      output.value = format.value === 'json' ? toJSON(r) : toMarkdown(r);
      if (r.screenshots.length) note.textContent = t(onSubmit ? 'shotsInZipAndSend' : 'shotsInZip');
    }
    if (issueButton) issueButton.textContent = t(asIssue ? 'issueContinue' : 'issueButton', named);
  }

  function renderItems() {
    const rows = [
      ...events.map((e) => [e.id, formatEvent(e)]),
      ...extra.map(([key, value]) => [`site:${key}`, `${key}: ${value}`]),
      ...env.map(([key, value]) => [`env:${key}`, `${key}: ${value}`]),
    ].filter(([key]) => isKept(key));
    items.replaceChildren(...rows.map(([key, line]) => h('li', {},
      h('span', {}, ...taped(line)),
      h('button', {
        type: 'button', 'aria-label': t('removeItem', { item: line.slice(0, 80) }), onclick() {
          const index = [...items.children].indexOf(this.parentNode);
          removed.add(key);
          renderItems();
          refresh();
          const next = items.children[Math.min(index, items.children.length - 1)];
          (next && next.querySelector('button') || restore).focus();
          announce(t('removed'));
        },
      }, t('remove')))));
    if (!rows.length) items.append(h('li', {}, h('span', {}, t('nothing'))));
    restore.hidden = !removed.size;
  }

  function renderShots() {
    shotList.replaceChildren(...shots.map((shot) => {
      shot.canvas.setAttribute('role', 'img');
      shot.canvas.setAttribute('aria-label', shot.name);
      return h('div', {}, shot.canvas, h('button', {
        type: 'button', 'aria-label': t('removeItem', { item: shot.name }), onclick() {
          shots = shots.filter((s) => s !== shot);
          renderShots();
          refresh();
          attachButton.focus();
        },
      }, t('remove')));
    }));
  }

  function edit(base) {
    const editor = createEditor({
      base, announce, t,
      mask: (value, limit) => masker.text(value, limit),
      onCancel: leaveEditor,
      async onDone(canvas) {
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) { leaveEditor(); say(t('imageUnsaved'), true); return; }
        // Only the flattened picture is kept; the original is dropped here.
        shots = [...shots, { name: `screenshot-${++shotNumber}.png`, width: canvas.width, height: canvas.height, canvas, blob }];
        renderShots();
        refresh();
        leaveEditor();
      },
    });
    editorSlot.replaceChildren(editor.element);
    form.hidden = true;
    editorSlot.hidden = false;
    heading.textContent = t('editTitle');
    dialog.scrollTop = 0;
    editor.focusTarget.focus();
  }

  function leaveEditor() {
    editorSlot.hidden = true;
    editorSlot.replaceChildren();
    form.hidden = false;
    heading.textContent = t('button');
    attachButton.focus();
  }

  async function capture() {
    say('');
    let base;
    host.hidden = true;
    dialog.close();
    try { base = await captureFrame(); } catch (e) {
      say(t(e && e.name === 'NotAllowedError' ? 'captureDenied' : 'captureFailed'), true);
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
    try { edit(await readImage(picked)); } catch { say(t('imageUnreadable'), true); }
  }

  function zipOf(r, pictures = shots) {
    return Promise.all(pictures.map(async (s) => ({ name: s.name, data: new Uint8Array(await s.blob.arrayBuffer()) })))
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
      say(t('saved'));
    } catch { say(t('saveFailed'), true); }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(output.value);
      say(t('copied'));
    } catch {
      output.focus();
      output.select();
      const ok = document.execCommand('copy');
      say(t(ok ? 'copied' : 'copyBlocked'), !ok);
    }
  }

  function openIssue() {
    // First press shows the exact issue text; the second one opens the tracker.
    if (format.value !== 'issue') {
      format.value = 'issue';
      refresh();
      output.focus();
      say(t('issueCheck', named));
      return;
    }
    window.open(issueLink(report(), tracker).url, '_blank', 'noopener');
    say(t('issueOpened', named));
  }

  async function send() {
    const r = report();
    // What is being sent now; the reporter can go on typing while it is on its way.
    const sent = { title: title.value, description: description.value, shots };
    sendButton.disabled = true;
    say(t('sending'));
    try {
      await onSubmit({
        report: r, markdown: toMarkdown(r), json: toJSON(r),
        screenshots: sent.shots.map(({ name, width, height, blob }) => ({ name, width, height, blob })),
        zip: () => zipOf(r, sent.shots),
      });
      clear(sent);
      say(t('sent'));
    } catch { say(t('sendFailed'), true); }
    sendButton.disabled = false;
  }

  /** Empties the draft, except for anything added or changed since it was sent. */
  function clear(sent) {
    if (title.value === sent.title) title.value = '';
    if (description.value === sent.description) description.value = '';
    shots = shots.filter((s) => !sent.shots.includes(s));
    renderShots();
    refresh();
  }

  function open() {
    if (dialog.open || !host.isConnected) return;
    // A fixed snapshot, so nothing new slips in while the reporter is reading it.
    created = Date.now();
    env = environment(window, masker);
    extra = context ? readContext(context, masker) : [];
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
