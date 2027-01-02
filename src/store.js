const KEY = 'maskedbug';
const WORDS = { console: ['level', 'message'], error: ['message', 'stack'], request: ['method', 'url', 'status'], click: ['target'] };

/**
 * Carries masked entries over to the next page of the same tab, when the site asks for it.
 * They are in session storage only while one page closes and the next one opens.
 */
export function createStore(win, masker) {
  const storage = () => win.sessionStorage; // reading it can throw when storage is blocked

  return {
    save(records) {
      try {
        if (records.length) storage().setItem(KEY, JSON.stringify(records));
        else storage().removeItem(KEY);
      } catch { /* blocked or full: the history just does not carry over */ }
    },
    /** Reads what the last page left and erases it. Other scripts can write here too, so nothing is trusted. */
    take() {
      try {
        const saved = storage().getItem(KEY);
        storage().removeItem(KEY);
        const list = JSON.parse(saved);
        return Array.isArray(list) ? list.slice(-200).map(clean).filter(Boolean) : [];
      } catch { return []; }
    },
    clear() { try { storage().removeItem(KEY); } catch { /* blocked */ } },
  };

  function clean(entry) {
    if (!entry || typeof entry !== 'object' || !Object.hasOwn(WORDS, entry.type) || !Number.isFinite(entry.time) || entry.time > Date.now()) return null;
    const out = { time: entry.time, type: entry.type };
    for (const name of WORDS[entry.type]) {
      const value = entry[name];
      if (name === 'status' && Number.isInteger(value)) out.status = value;
      else if (typeof value === 'string') out[name] = masker.text(value, 1600);
      else if (name !== 'stack') return null;
    }
    if (entry.type === 'request') {
      if (!Number.isFinite(entry.ms)) return null;
      out.ms = entry.ms;
      if (typeof out.status === 'string' && !['failed', 'aborted', 'timed out', 'opaque'].includes(out.status)) return null;
    }
    if (entry.type === 'console' && !['log', 'info', 'warn', 'error', 'debug'].includes(out.level)) return null;
    return out;
  }
}
