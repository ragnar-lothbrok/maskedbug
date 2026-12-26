import { h } from './dom.js';

const MAX_SIDE = 2560;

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

export function drawShape(ctx, { tool, x1, y1, x2, y2 }) {
  const unit = Math.max(3, Math.round(Math.max(ctx.canvas.width, ctx.canvas.height) / 300));
  const left = Math.floor(Math.min(x1, x2));
  const top = Math.floor(Math.min(y1, y2));
  const width = Math.ceil(Math.max(x1, x2)) - left;
  const height = Math.ceil(Math.max(y1, y2)) - top;
  ctx.save();
  if (tool === 'blackout') {
    // Whole pixels and solid black: nothing underneath shows through at the edges.
    ctx.fillStyle = '#000';
    ctx.fillRect(left, top, width, height);
  } else {
    ctx.strokeStyle = ctx.fillStyle = '#e5231b';
    ctx.lineWidth = unit;
    ctx.lineJoin = ctx.lineCap = 'round';
    if (tool === 'box') ctx.strokeRect(left, top, width, height);
    else {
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

/** Returns a new canvas in which the shapes are part of the pixels. */
export function flatten(base, shapes) {
  const out = toCanvas(base, base.width, base.height);
  const ctx = out.getContext('2d');
  for (const shape of shapes) drawShape(ctx, shape);
  return out;
}

export function createEditor({ base, onDone, onCancel, announce }) {
  const shapes = [];
  let tool = 'blackout';
  let draft = null;
  let cursor = null;
  const canvas = h('canvas', {
    class: 'stage', tabindex: '0', role: 'application',
    'aria-label': 'Screenshot. Drag to draw, or use the arrow keys to move the marker, Enter to start a shape and Enter again to finish it.',
  });
  canvas.width = base.width;
  canvas.height = base.height;
  const ctx = canvas.getContext('2d');

  function paint() {
    ctx.drawImage(base, 0, 0);
    for (const s of shapes) drawShape(ctx, s);
    if (draft) drawShape(ctx, draft);
    if (cursor) {
      const r = canvas.width / (canvas.getBoundingClientRect().width || canvas.width);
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
  }

  function finish() {
    if (draft && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 3) {
      shapes.push(draft);
      announce(`${draft.tool} added`);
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
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    cursor = null;
    const p = at(e);
    draft = { tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!draft || cursor) return;
    const p = at(e);
    draft.x2 = p.x; draft.y2 = p.y;
    paint();
  });
  canvas.addEventListener('pointerup', () => { if (!cursor) finish(); });
  canvas.addEventListener('pointercancel', () => { draft = null; paint(); });
  canvas.addEventListener('blur', () => { cursor = null; draft = null; paint(); });
  canvas.addEventListener('keydown', (e) => {
    const step = Math.round(canvas.width / (e.shiftKey ? 12 : 60));
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!move && e.key !== 'Enter' && e.key !== ' ' && !(e.key === 'Escape' && draft)) return;
    e.preventDefault();
    if (e.key === 'Escape') { draft = null; announce('Shape cancelled'); paint(); return; }
    cursor ||= { x: Math.round(canvas.width / 2), y: Math.round(canvas.height / 2) };
    if (move) {
      cursor.x = Math.min(canvas.width, Math.max(0, cursor.x + move[0]));
      cursor.y = Math.min(canvas.height, Math.max(0, cursor.y + move[1]));
      if (draft) { draft.x2 = cursor.x; draft.y2 = cursor.y; }
      announce(`${Math.round(cursor.x / canvas.width * 100)}% across, ${Math.round(cursor.y / canvas.height * 100)}% down`);
    } else if (draft) { finish(); return; } else {
      draft = { tool, x1: cursor.x, y1: cursor.y, x2: cursor.x, y2: cursor.y };
      announce(`${tool} started. Move with the arrow keys, then press Enter.`);
    }
    paint();
  });

  const tools = [['blackout', 'Black out'], ['arrow', 'Arrow'], ['box', 'Box']].map(([name, label]) =>
    h('button', {
      type: 'button', 'aria-pressed': String(name === tool), onclick() {
        tool = name;
        for (const b of tools) b.setAttribute('aria-pressed', String(b === this));
      },
    }, label));
  const undoButton = h('button', { type: 'button', onclick() { shapes.pop(); announce('Last shape removed'); paint(); if (this.disabled) canvas.focus(); } }, 'Undo');
  paint();

  return {
    focusTarget: tools[0],
    element: h('div', { class: 'editor' },
      h('p', { class: 'hint' }, 'Cover anything private with Black out before you continue. It replaces those pixels for good.'),
      h('div', { class: 'row', role: 'group', 'aria-label': 'Drawing tools' }, ...tools, undoButton),
      h('div', { class: 'stage-wrap' }, canvas),
      h('div', { class: 'row end' },
        h('button', { type: 'button', onclick: onCancel }, 'Discard image'),
        h('button', { type: 'button', class: 'primary', onclick: () => onDone(flatten(base, shapes)) }, 'Use this image'))),
  };
}

/** One frame through the browser's own capture prompt. */
export async function captureFrame() {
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
    return toCanvas(video, video.videoWidth, video.videoHeight);
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}

export async function readImage(file) {
  const bitmap = await createImageBitmap(file);
  try { return toCanvas(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}
