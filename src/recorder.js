import { isSecretName } from './mask.js';

const CONSOLE = ['log', 'info', 'warn', 'error', 'debug'];
const LIMITS = { console: 30, error: 20, request: 20, click: 20 };
const CLICKABLE = 'button,a,summary,label,input,select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch]';
const TYPED = 'input,textarea,select,[contenteditable]:not([contenteditable=false])';

/** Describe a console argument without running page code (getters are skipped). */
export function describe(value, depth = 0) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function') return '[function]';
    return typeof value === 'string' && depth ? JSON.stringify(value.slice(0, 5000)) : String(value).slice(0, 5000);
  }
  if (typeof Node !== 'undefined' && value instanceof Node) return `<${value.nodeName.toLowerCase()}>`;
  if (value instanceof Error) return value.stack && value.stack.includes(value.message) ? value.stack : `${value.name}: ${value.message}\n${value.stack || ''}`;
  if (value instanceof Date) return isNaN(value) ? 'Invalid Date' : value.toISOString();
  if (typeof URL !== 'undefined' && value instanceof URL) return value.href;
  const isArray = Array.isArray(value);
  const tag = Object.prototype.toString.call(value).slice(8, -1);
  if (!isArray && tag !== 'Object') return `[${tag}]`;
  if (depth > 2) return isArray ? '[…]' : '{…}';
  const keys = Object.keys(value);
  const parts = keys.slice(0, 20).map((key) => {
    const d = Object.getOwnPropertyDescriptor(value, key);
    const shown = !d || !('value' in d) ? '[getter]' : isSecretName(key) ? '[hidden]' : describe(d.value, depth + 1);
    return isArray ? shown : `${key}: ${shown}`;
  });
  if (keys.length > 20) parts.push('…');
  return isArray ? `[${parts.join(', ')}]` : `{${parts.join(', ')}}`;
}

export function describeArgs(args) {
  const list = [...args];
  if (typeof list[0] === 'string' && list[0].includes('%c')) {
    // Drop styling: each %c uses up one argument.
    const styles = list[0].split('%c').length - 1;
    list[0] = list[0].replaceAll('%c', '');
    list.splice(1, styles);
  }
  return list.map((arg, i) => {
    const before = list[i - 1];
    // console.log('password', value) has no "=" for the patterns to find.
    if (typeof before === 'string' && isSecretName(before.trim().split(/\s+/).pop() || '')) return '[hidden]';
    return describe(arg);
  }).join(' ');
}

export function createRecorder(win, masker, { slowMs = 3000, keepMinutes = 5, privateSelector = '', ignore = () => false } = {}) {
  const doc = win.document;
  const privates = ['[data-private]', privateSelector].filter(Boolean).join(',');
  let records = [];
  let nextId = 1;
  let active = true;
  let busy = false;
  const undo = [];

  function prune() {
    const oldest = Date.now() - keepMinutes * 60000;
    const count = {};
    records = records.reverse().filter((r) => {
      count[r.type] = (count[r.type] || 0) + 1;
      return r.time >= oldest && count[r.type] <= LIMITS[r.type];
    }).reverse();
  }

  // Recording must never break the page, or record itself.
  function add(make) {
    if (!active || busy) return;
    busy = true;
    try {
      const record = make();
      if (record) {
        records.push({ id: nextId++, time: Date.now(), ...record });
        prune();
      }
    } catch { /* skip this one */ } finally { busy = false; }
  }

  function wrap(target, name, apply) {
    const before = Object.getOwnPropertyDescriptor(target, name);
    const original = target[name];
    if (typeof original !== 'function') return;
    // A Proxy keeps the function's name, length and extra properties.
    const proxy = new Proxy(original, { apply: (fn, self, args) => (active ? apply(fn, self, args) : Reflect.apply(fn, self, args)) });
    try { target[name] = proxy; } catch { return; }
    if (target[name] !== proxy) return;
    undo.push(() => {
      // If something else wrapped it after us, leave that alone: ours is now a pass-through.
      if (target[name] !== proxy) return;
      if (before) Object.defineProperty(target, name, before);
      else delete target[name];
    });
  }

  function listen(target, type, fn) {
    target.addEventListener(type, fn, true);
    undo.push(() => target.removeEventListener(type, fn, true));
  }

  for (const level of CONSOLE) {
    wrap(win.console, level, (fn, self, args) => {
      add(() => ({ type: 'console', level, message: masker.text(describeArgs(args)) }));
      return Reflect.apply(fn, self, args);
    });
  }

  function request(method, url, started, outcome) {
    const ms = Math.round(win.performance.now() - started);
    const failed = outcome !== 'opaque' && (typeof outcome === 'string' || outcome >= 400);
    if (!failed && ms < slowMs) return;
    add(() => ({ type: 'request', method: masker.text(method, 20).toUpperCase(), url: masker.url(url, doc.baseURI), status: outcome, ms }));
  }

  wrap(win, 'fetch', (fn, self, args) => {
    let method = 'GET';
    let url = '[unknown]';
    try {
      const [input, init] = args;
      const isRequest = win.Request && input instanceof win.Request;
      url = isRequest ? input.url : typeof input === 'string' || input instanceof win.URL ? String(input) : url;
      method = String((init && init.method) || (isRequest && input.method) || 'GET');
    } catch { /* let fetch report it */ }
    const started = win.performance.now();
    const result = Reflect.apply(fn, self, args);
    if (!(result instanceof win.Promise)) return result;
    // Returning the derived promise keeps unhandled rejections visible to the page.
    return result.then(
      (response) => {
        const opaque = response.type === 'opaque' || response.type === 'opaqueredirect';
        request(method, url, started, opaque ? 'opaque' : response.status);
        return response;
      },
      (error) => {
        request(method, url, started, error && error.name === 'AbortError' ? 'aborted' : 'failed');
        throw error;
      },
    );
  });

  if (win.XMLHttpRequest) {
    const calls = new WeakMap();
    const proto = win.XMLHttpRequest.prototype;
    wrap(proto, 'open', (fn, self, args) => {
      const result = Reflect.apply(fn, self, args);
      try { calls.set(self, { method: String(args[0]), url: String(args[1]) }); } catch { /* ignore */ }
      return result;
    });
    wrap(proto, 'send', (fn, self, args) => {
      const call = calls.get(self);
      if (call) {
        const started = win.performance.now();
        let problem = 'failed';
        const note = (e) => { problem = e.type === 'abort' ? 'aborted' : 'timed out'; };
        const done = () => {
          for (const t of ['abort', 'timeout']) self.removeEventListener(t, note);
          self.removeEventListener('loadend', done);
          request(call.method, call.url, started, self.status || problem);
        };
        for (const t of ['abort', 'timeout']) self.addEventListener(t, note);
        self.addEventListener('loadend', done);
      }
      return Reflect.apply(fn, self, args);
    });
  }

  listen(win, 'error', (event) => add(() => {
    const el = event.target;
    if (el && el !== win && el.nodeName) {
      if (ignore(el)) return null;
      const src = el.currentSrc || el.src || el.href;
      return { type: 'error', message: `Could not load <${el.nodeName.toLowerCase()}> ${src ? masker.url(src, doc.baseURI) : ''}`.trim() };
    }
    const at = event.filename ? ` (${masker.url(event.filename, doc.baseURI)}:${event.lineno}:${event.colno})` : '';
    return { type: 'error', message: masker.text(event.message) + at, stack: stackOf(event.error) };
  }));

  listen(win, 'unhandledrejection', (event) => add(() => {
    const reason = event.reason;
    const isError = reason instanceof Error || (reason && typeof reason.message === 'string');
    return { type: 'error', message: `Unhandled rejection: ${masker.text(isError ? `${reason.name || 'Error'}: ${reason.message}` : describe(reason))}`, stack: stackOf(reason) };
  }));

  function stackOf(error) {
    if (!error || typeof error.stack !== 'string') return undefined;
    const frames = error.stack.split('\n').filter((line) => /^\s*at |@.*:\d+:\d+$/.test(line)).slice(0, 8).map((s) => s.trim());
    return frames.length ? masker.text(frames.join('\n'), 1500) : undefined;
  }

  // Text inside a control, without anything typed or marked private. The aria-label can
  // hold something the page does not show, so it is only used when there is no text.
  function labelOf(el) {
    if (el.matches(TYPED)) return '';
    let out = '';
    (function walk(node) {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) out += child.data;
        else if (child.nodeType === 1 && !child.matches(`${TYPED},${privates},script,style`)) walk(child);
      }
    })(el);
    out = out.replace(/\s+/g, ' ').trim();
    return out || (el.querySelector(privates) ? '' : (el.getAttribute('aria-label') || '').trim());
  }

  listen(win, 'click', (event) => add(() => {
    const path = event.composedPath();
    const elements = path.filter((n) => n.nodeType === 1);
    if (!elements.length || elements.some(ignore)) return null;
    // Checked on the whole path, so a private host also covers its shadow tree.
    if (elements.some((n) => n.matches(privates))) return { type: 'click', target: '[private element]' };
    const editable = elements.find((n) => n.matches(TYPED));
    const el = editable || elements.find((n) => n.matches(CLICKABLE)) || elements[0];
    const tag = el.nodeName.toLowerCase();
    const type = tag === 'input' ? `[type=${el.type}]` : '';
    const id = el.id ? `#${el.id}` : '';
    const label = el.matches(CLICKABLE) ? labelOf(el) : '';
    return { type: 'click', target: masker.text(`${tag}${type}${id}${label ? ` "${label}"` : ''}`, 120) };
  }));

  return {
    snapshot() { prune(); return records.map((r) => ({ ...r })); },
    stop() {
      active = false;
      while (undo.length) undo.pop()();
      records = [];
    },
  };
}
