const FIELDS = 'input,textarea,select';
const QUIET = ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'image', 'hidden'];
const PAD = 3;
const MOST = 1000;

/** The part of a text that masking changes, from the first to the last difference. Null when nothing changes. */
export function changedPart(text, masked) {
  if (text === masked) return null;
  let from = 0;
  while (from < text.length && text[from] === masked[from]) from++;
  let end = text.length;
  let other = masked.length;
  while (end > from && other > from && text[end - 1] === masked[other - 1]) { end--; other--; }
  // Masking can also only add a mark, as after an empty "token=". Then there is nothing to cover.
  return end > from ? [from, end] : null;
}

/**
 * Boxes, in window coordinates, around what looks private on the visible part of the page: elements marked
 * private, text the masking rules would change, passwords, and fields holding such text.
 */
export function privateBoxes(win, masker, selector) {
  const boxes = [];
  const { innerWidth: width, innerHeight: height } = win;
  const add = (rects) => {
    for (const r of rects) {
      const x1 = Math.max(0, r.left - PAD); const y1 = Math.max(0, r.top - PAD);
      const x2 = Math.min(width, r.right + PAD); const y2 = Math.min(height, r.bottom + PAD);
      if (r.width > 0 && r.height > 0 && x2 > x1 && y2 > y1 && boxes.length < MOST) boxes.push({ x1, y1, x2, y2 });
    }
  };
  const seen = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const text = (node) => {
    const part = node.data.trim() && changedPart(node.data, masker.text(node.data, Infinity));
    if (!part || !seen(node.parentElement || node.getRootNode().host)) return;
    const range = node.ownerDocument.createRange();
    range.setStart(node, part[0]);
    range.setEnd(node, part[1]);
    add(range.getClientRects());
  };
  // The element, and anything inside it that sticks out, such as an open menu.
  const whole = (el) => {
    const box = el.getBoundingClientRect();
    const out = (r) => r.left < box.left || r.top < box.top || r.right > box.right || r.bottom > box.bottom;
    add([box, ...[...el.querySelectorAll('*')].map((child) => child.getBoundingClientRect()).filter(out)]);
  };
  (function walk(parent) {
    for (const node of parent.childNodes) {
      if (node.nodeType === 3) text(node);
      else if (node.nodeType === 1) {
        if (node.matches(selector)) { if (seen(node)) whole(node); continue; }
        if (node.matches('script,style,noscript,template,head')) continue;
        if (node.matches(FIELDS)) {
          const value = QUIET.includes(node.type) ? '' : node.matches('select') ? node.selectedOptions[0]?.text || '' : node.value || node.placeholder;
          if (value && seen(node) && (node.type === 'password' || masker.text(value, Infinity) !== value)) add([node.getBoundingClientRect()]);
          continue;
        }
        if (node.shadowRoot) walk(node.shadowRoot);
        walk(node);
      }
    }
  })(win.document.body);
  return boxes;
}
