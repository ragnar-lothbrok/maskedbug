import { h } from './dom.js';

const MAX_SIDE = 2560;
const MIN_CROP = 16;
const TOOLS = ['blackout', 'arrow', 'box', 'pen', 'label', 'crop'];

/** Copy any drawable onto a fresh opaque canvas. This also drops photo metadata. */
export function toCanvas(source, width, height) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Whole-pixel rectangle of a two-point shape. */
function rect({ x1, y1, x2, y2 }) {
  const left = Math.floor(Math.min(x1, x2));
  const top = Math.floor(Math.min(y1, y2));
  return { left, top, width: Math.ceil(Math.max(x1, x2)) - left, height: Math.ceil(Math.max(y1, y2)) - top };
}

/** Where a line of text goes so that all of it is inside the picture, made smaller if it has to be. */
export function fitText(textWidth, size, x, y, width, height) {
  const edge = size * 0.3;
  const scale = Math.min(1, (width - 2 * edge) / textWidth);
  const between = (v, low, high) => Math.max(low, Math.min(v, high));
  const half = size * scale * 0.6;
  return { size: size * scale, x: between(x, edge, Math.max(edge, width - edge - textWidth * scale)), y: between(y, half, Math.max(half, height - half)) };
}

export function drawShape(ctx, shape) {
  const { tool, x1, y1, x2, y2 } = shape;
  const unit = Math.max(3, Math.round(Math.max(ctx.canvas.width, ctx.canvas.height) / 300));
  const { left, top, width, height } = rect(shape);
  ctx.save();
  if (tool === 'blackout') {
    // Whole pixels and solid black: nothing underneath shows through at the edges.
    ctx.fillStyle = '#000';
    ctx.fillRect(left, top, width, height);
  } else if (tool !== 'crop') {
    ctx.strokeStyle = ctx.fillStyle = '#e5231b';
    ctx.lineWidth = unit;
    ctx.lineJoin = ctx.lineCap = 'round';
    if (tool === 'box') ctx.strokeRect(left, top, width, height);
    else if (tool === 'pen') {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      for (const [x, y] of shape.points) ctx.lineTo(x, y);
      ctx.stroke();
    } else if (tool === 'label') {
      // White edge first, so the words can be read on any background.
      const font = (size) => `600 ${size}px system-ui, sans-serif`;
      ctx.font = font(unit * 7);
      const place = fitText(ctx.measureText(shape.text).width, unit * 7, x1, y1, ctx.canvas.width, ctx.canvas.height);
      ctx.font = font(place.size);
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = unit * 1.5;
      ctx.strokeText(shape.text, place.x, place.y);
      ctx.fillText(shape.text, place.x, place.y);
    } else {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.min(unit * 5, Math.hypot(x2 - x1, y2 - y1));
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2 - Math.cos(angle) * head * 0.7, y2 - Math.sin(angle) * head * 0.7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      for (const side of [-0.45, 0.45]) ctx.lineTo(x2 - Math.cos(angle + side) * head, y2 - Math.sin(angle + side) * head);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** The crop that counts is the last one drawn. */
const cropOf = (shapes) => shapes.filter((s) => s.tool === 'crop').pop();

/** Returns a new canvas in which the shapes are part of the pixels, cut down to the crop if there is one. */
export function flatten(base, shapes) {
  const out = toCanvas(base, base.width, base.height);
  const ctx = out.getContext('2d');
  for (const shape of shapes) drawShape(ctx, shape);
  const crop = cropOf(shapes);
  if (!crop) return out;
  const { left, top, width, height } = rect(crop);
  const cut = document.createElement('canvas');
  cut.width = width;
  cut.height = height;
  // Only the kept area is copied, so what was cropped away is not in the saved image.
  cut.getContext('2d').drawImage(out, left, top, width, height, 0, 0, width, height);
  return cut;
}

/** `covers` are blackouts to start with, in picture coordinates. They can be undone like any other shape. */
export function createEditor({ base, covers = [], onDone, onCancel, announce, t, mask }) {
  const shapes = covers.map((box) => ({ tool: 'blackout', ...box }));
  const undone = [];
  let tool = 'blackout';
  let draft = null;
  let cursor = null;
  const canvas = h('canvas', { class: 'stage', tabindex: '0', role: 'application', 'aria-label': t('canvas') });
  canvas.width = base.width;
  canvas.height = base.height;
  const ctx = canvas.getContext('2d');
  const words = h('input', { type: 'text', maxlength: '80', autocomplete: 'off' });
  const wordsRow = h('label', { hidden: true }, t('labelText'), words);

  function paint() {
    ctx.drawImage(base, 0, 0);
    const all = draft ? [...shapes, draft] : shapes;
    for (const s of all) drawShape(ctx, s);
    const crop = cropOf(all);
    const r = canvas.width / (canvas.getBoundingClientRect().width || canvas.width);
    if (crop) {
      // Shown only while editing: the saved image is simply cut to this box.
      const { left, top, width, height } = rect(crop);
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(0, 0, canvas.width, top);
      ctx.fillRect(0, top + height, canvas.width, canvas.height - top - height);
      ctx.fillRect(0, top, left, height);
      ctx.fillRect(left + width, top, canvas.width - left - width, height);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 * r;
      ctx.setLineDash([8 * r, 6 * r]);
      ctx.strokeRect(left, top, width, height);
      ctx.setLineDash([]);
    }
    if (cursor) {
      for (const [color, width] of [['#fff', 5], ['#0b57d0', 2]]) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * r;
        ctx.beginPath();
        ctx.moveTo(cursor.x - 12 * r, cursor.y); ctx.lineTo(cursor.x + 12 * r, cursor.y);
        ctx.moveTo(cursor.x, cursor.y - 12 * r); ctx.lineTo(cursor.x, cursor.y + 12 * r);
        ctx.stroke();
      }
    }
    undoButton.disabled = !shapes.length;
    redoButton.disabled = !undone.length;
  }

  function add(shape) {
    shapes.push(shape);
    undone.length = 0;
    announce(t('shapeAdded', { tool: t(shape.tool) }));
  }

  /** Safari does not focus a clicked button, and a disabled one cannot hold the focus. The keys must go on working. */
  const keepFocus = (b) => { if (b.disabled || b.getRootNode().activeElement !== b) canvas.focus(); };

  /** Moves the last shape from one list to the other: undo, or redo. */
  function step(from, to, key) {
    if (!from.length) return;
    to.push(from.pop());
    announce(t(key));
    paint();
  }

  function start(x, y) {
    if (tool !== 'label') {
      draft = { tool, x1: x, y1: y, x2: x, y2: y, ...(tool === 'pen' && { points: [] }) };
      return true;
    }
    // What the reporter types is masked like the title and description.
    const text = mask(words.value, 80).trim();
    if (!text) {
      announce(t('labelMissing'));
      words.focus();
      return false;
    }
    add({ tool, x1: x, y1: y, x2: x, y2: y, text });
    return false;
  }

  function move(x, y) {
    draft.x2 = x;
    draft.y2 = y;
    if (draft.points) draft.points.push([x, y]);
  }

  function finish() {
    if (draft) {
      const { width, height } = rect(draft);
      const big = draft.tool === 'crop' ? width >= MIN_CROP && height >= MIN_CROP
        : draft.points ? draft.points.length > 1
          : Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 3;
      if (big) add(draft);
    }
    draft = null;
    paint();
  }

  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    const clamp = (v, max) => Math.min(max, Math.max(0, v));
    return { x: clamp((e.clientX - r.left) * canvas.width / r.width, canvas.width), y: clamp((e.clientY - r.top) * canvas.height / r.height, canvas.height) };
  };
  canvas.addEventListener('pointerdown', (e) => {
    // A second finger must not disturb the shape being drawn.
    if (e.button || !e.isPrimary) return;
    cursor = null;
    const p = at(e);
    if (start(p.x, p.y)) canvas.setPointerCapture(e.pointerId);
    else { e.preventDefault(); paint(); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!draft || cursor || !e.isPrimary) return;
    const p = at(e);
    move(p.x, p.y);
    paint();
  });
  canvas.addEventListener('pointerup', (e) => { if (!cursor && e.isPrimary) finish(); });
  canvas.addEventListener('pointercancel', (e) => { if (!e.isPrimary) return; draft = null; paint(); });
  canvas.addEventListener('blur', () => { cursor = null; draft = null; paint(); });
  canvas.addEventListener('keydown', (e) => {
    const step = Math.round(canvas.width / (e.shiftKey ? 12 : 60));
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!by && e.key !== 'Enter' && e.key !== ' ' && !(e.key === 'Escape' && draft)) return;
    e.preventDefault();
    if (e.key === 'Escape') { draft = null; announce(t('shapeCancelled')); paint(); return; }
    cursor ||= { x: Math.round(canvas.width / 2), y: Math.round(canvas.height / 2) };
    if (by) {
      cursor.x = Math.min(canvas.width, Math.max(0, cursor.x + by[0]));
      cursor.y = Math.min(canvas.height, Math.max(0, cursor.y + by[1]));
      if (draft) move(cursor.x, cursor.y);
      announce(t('position', { x: Math.round(cursor.x / canvas.width * 100), y: Math.round(cursor.y / canvas.height * 100) }));
    } else if (draft) { finish(); return; } else if (start(cursor.x, cursor.y)) {
      announce(t('shapeStarted', { tool: t(tool) }));
    }
    paint();
  });

  const tools = TOOLS.map((name) =>
    h('button', {
      type: 'button', 'aria-pressed': String(name === tool), onclick() {
        tool = name;
        draft = null;
        for (const b of tools) b.setAttribute('aria-pressed', String(b === this));
        wordsRow.hidden = name !== 'label';
        if (name === 'label') words.focus();
        paint();
      },
    }, t(name)));
  const undoButton = h('button', { type: 'button', onclick() { step(shapes, undone, 'shapeRemoved'); keepFocus(this); } }, t('undo'));
  const redoButton = h('button', { type: 'button', onclick() { step(undone, shapes, 'shapeRestored'); keepFocus(this); } }, t('redo'));
  paint();

  const shortcuts = (e) => {
    // The text field keeps its own undo.
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target === words || draft) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) step(shapes, undone, 'shapeRemoved');
    else if (key === 'y' || key === 'z') step(undone, shapes, 'shapeRestored');
    else return;
    e.preventDefault();
    if (e.target !== canvas) keepFocus(e.target);
  };

  return {
    focusTarget: tools[0],
    element: h('div', { class: 'editor', onkeydown: shortcuts },
      h('p', { class: 'hint' }, t('editHint')),
      covers.length > 0 && h('p', { class: 'found' }, t('covered', { n: covers.length })),
      h('div', { class: 'row', role: 'group', 'aria-label': t('tools') }, ...tools, undoButton, redoButton),
      wordsRow,
      h('div', { class: 'stage-wrap' }, canvas),
      h('div', { class: 'row end' },
        h('button', { type: 'button', onclick: onCancel }, t('discard')),
        h('button', { type: 'button', class: 'primary', onclick: () => onDone(flatten(base, shapes)) }, t('useImage')))),
  };
}

/**
 * One frame through the browser's own capture prompt. When the browser confirms that the picture is of this
 * very tab, `findPrivate` is asked for boxes to cover, and they come back in picture coordinates.
 */
export async function captureFrame(findPrivate) {
  const handle = crypto.getRandomValues(new Uint32Array(4)).join('-');
  // Chromium only, and not inside a frame. Elsewhere there is no way to tell which tab was picked.
  try { navigator.mediaDevices.setCaptureHandleConfig({ handle, exposeOrigin: false, permittedOrigins: [location.origin] }); } catch { /* not offered */ }
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    // Give the prompt time to disappear from the picture.
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (!video.videoWidth) throw new Error('No picture');
    const [track] = stream.getVideoTracks();
    const isThisTab = track.getCaptureHandle && track.getCaptureHandle()?.handle === handle;
    const picture = toCanvas(video, video.videoWidth, video.videoHeight);
    const [x, y] = [picture.width / innerWidth, picture.height / innerHeight];
    let covers = [];
    try {
      if (isThisTab) covers = findPrivate().map((b) => ({ x1: b.x1 * x, y1: b.y1 * y, x2: b.x2 * x, y2: b.y2 * y }));
    } catch { /* an odd page: the picture is still good, and the reporter covers things by hand */ }
    return { picture, covers };
  } finally {
    for (const track of stream.getTracks()) track.stop();
    try { navigator.mediaDevices.setCaptureHandleConfig({}); } catch { /* not offered */ }
  }
}

export async function readImage(file) {
  const bitmap = await createImageBitmap(file);
  try { return toCanvas(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}
