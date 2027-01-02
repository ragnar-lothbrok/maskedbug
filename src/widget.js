import { h } from './dom.js';
import css from './styles.js';
import { privateBoxes } from './cover.js';
import { privateList } from './recorder.js';
import { environment } from './environment.js';
import { createEditor, captureFrame, readImage } from './editor.js';
import { buildReport, readContext, toMarkdown, toJSON, issueLink, formatEvent } from './report.js';
import { createText, languageOf } from './strings.js';
import { zip } from './zip.js';

let copies = 0;

/** Masked marks are drawn as strips of tape, so the reader sees at a glance what was covered. The text stays the same. */
const MARK = /(\[(?:email|number|token|hidden|id|ip|key|private(?: element)?)\])/;
const taped = (line) => line.split(MARK).map((part, i) => (i % 2 ? h('span', { class: 'tape' }, part) : part));

const named = (tracker) => ({ tracker: tracker.name, place: tracker.place });
const imagesIn = (data) => [...(data ? data.files : [])].filter((f) => f.type.startsWith('image/'));

export function createWidget({ masker, recorder, options, host, trackers }) {
  const { onSubmit, submitLabel, label, button = true, text, lang, context, privateSelector } = options;
  const words = lang && languageOf(lang);
  // For screen readers, which would otherwise read the dialog in the language of the page.
  if (words || !text) host.lang = words ? lang : 'en';
  // `label` and `submitLabel` are the older, shorter way to set these two.
  const t = createText({ ...words, ...text, ...(label && { button: String(label) }), ...(submitLabel && { send: String(submitLabel) }) });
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
  let waiting = [];
  let created = Date.now();

  const live = h('div', { class: 'sr', role: 'status' });
  const announce = (text) => { live.textContent = text; };
  const status = h('p', { class: 'status', role: 'status' });
  const say = (text, bad = false) => { status.textContent = text; status.className = `status${bad ? ' bad' : ''}`; };

  const launcher = h('button', { type: 'button', class: 'launch', 'aria-haspopup': 'dialog', onclick: () => open() }, t('button'));
  const title = h('input', { type: 'text', maxlength: '200', autocomplete: 'off', oninput: refresh });
  const description = h('textarea', { rows: '4', oninput: refresh });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'sr', tabindex: '-1', 'aria-hidden': 'true', onchange: attach });
  const shotList = h('div', { class: 'shots' });
  const items = h('ul', { 'aria-label': t('details'), tabindex: '-1' });
  const restore = h('button', { type: 'button', onclick() { removed.clear(); renderItems(); refresh(); items.focus(); } }, t('restore'));
  const format = h('select', { onchange: refresh },
    h('option', { value: 'markdown' }, t('markdown')), h('option', { value: 'json' }, t('json')),
    ...trackers.map((tracker, i) => h('option', { value: `issue${i}` }, t('issueOption', named(tracker)))));
  const chosen = () => trackers[format.value.slice(5)];
  const output = h('textarea', { class: 'out', readonly: true, rows: '10', 'aria-label': t('previewText') });
  const note = h('p', { class: 'hint' });
  const canCapture = Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  const captureButton = h('button', { type: 'button', onclick: capture }, t('capture'));
  const attachButton = h('button', { type: 'button', onclick: () => file.click() }, t('attach'));
  const issueButtons = trackers.map((tracker, i) => h('button', { type: 'button', onclick: () => openIssue(i) }, t('issueButton', named(tracker))));
  const sendButton = onSubmit && h('button', { type: 'button', class: 'primary', onclick: send }, t('send'));

  const copyButton = h('button', { type: 'button', onclick: copy }, t('copy'));
  // One main way out: the site's own, else the tracker, else the clipboard.
  (sendButton || issueButtons[0] || copyButton).classList.add('primary');
  const form = h('main', {},
    h('label', {}, t('title'), title),
    h('label', {}, t('description'), description),
    h('section', {},
      h('h3', {}, t('screenshots')),
      h('p', { class: 'hint' }, t('screenshotsHint')),
      h('div', { class: 'row' }, canCapture && captureButton, attachButton, file),
      h('p', { class: 'hint' }, t('attachHint')),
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
        ...issueButtons),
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
  dialog.addEventListener('paste', (e) => {
    const images = imagesIn(e.clipboardData);
    // Copied text can come with a picture of itself; the text wins.
    if (!images.length || e.clipboardData.types.includes('text/plain')) return;
    e.preventDefault();
    take(images);
  });
  // Without this, dropping a file would make the browser leave the page.
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    dialog.addEventListener(type, (e) => {
      if (!e.dataTransfer || !e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      dialog.classList.toggle('drop', type === 'dragenter' || type === 'dragover');
      if (type !== 'drop') return;
      const images = imagesIn(e.dataTransfer);
      if (images.length) take(images); else say(t('imageUnreadable'), true);
    });
  }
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
    const tracker = chosen();
    if (tracker) {
      const issue = issueLink(r, tracker);
      output.value = `${issue.title}\n\n${issue.body}`;
      note.textContent = [
        t('issuePublic', named(tracker)),
        issue.omitted && t('issueOmitted', { n: issue.omitted }),
        issue.shortened && t('issueShortened'),
        r.screenshots.length && t('issueImages'),
      ].filter(Boolean).join(' ');
    } else {
      output.value = format.value === 'json' ? toJSON(r) : toMarkdown(r);
      if (r.screenshots.length) note.textContent = t(onSubmit ? 'shotsInZipAndSend' : 'shotsInZip');
    }
    issueButtons.forEach((b, i) => { b.textContent = t(trackers[i] === tracker ? 'issueContinue' : 'issueButton', named(trackers[i])); });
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

  function edit(base, covers) {
    const editor = createEditor({
      base, covers, announce, t,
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
    if (covers && covers.length) announce(t('covered', { n: covers.length }));
  }

  function leaveEditor() {
    editorSlot.hidden = true;
    editorSlot.replaceChildren();
    form.hidden = false;
    heading.textContent = t('button');
    attachButton.focus();
    nextImage();
  }

  async function capture() {
    say('');
    let frame;
    host.hidden = true;
    dialog.close();
    try { frame = await captureFrame(() => privateBoxes(window, masker, privateList(privateSelector))); } catch (e) {
      say(t(e && e.name === 'NotAllowedError' ? 'captureDenied' : 'captureFailed'), true);
    }
    host.hidden = false;
    if (!host.isConnected) return;
    dialog.showModal();
    if (frame) edit(frame.picture, frame.covers); else attachButton.focus();
  }

  function attach() {
    const picked = [...file.files];
    file.value = '';
    take(picked);
  }

  /** Images are edited one after the other, so each one is looked at before it is kept. */
  function take(images) {
    if (!images.length) return;
    say('');
    const idle = !waiting.length && editorSlot.hidden;
    waiting.push(...images);
    if (idle) nextImage();
  }

  async function nextImage() {
    const [next] = waiting;
    if (!next || !editorSlot.hidden) return;
    let base;
    try { base = await readImage(next); } catch { /* said below */ }
    waiting.shift();
    if (base) edit(base);
    else { say(t('imageUnreadable'), true); nextImage(); }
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

  function openIssue(i) {
    const tracker = trackers[i];
    // First press shows the exact issue text; the second one opens the tracker.
    if (chosen() !== tracker) {
      format.value = `issue${i}`;
      refresh();
      output.focus();
      say(t('issueCheck', named(tracker)));
      return;
    }
    window.open(issueLink(report(), tracker).url, '_blank', 'noopener');
    say(t('issueOpened', named(tracker)));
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
