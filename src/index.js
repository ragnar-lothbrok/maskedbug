import { createMasker } from './mask.js';
import { createRecorder } from './recorder.js';
import { createStore } from './store.js';
import { createWidget } from './widget.js';
import { createTrackers } from './report.js';

const KEY = Symbol.for('maskedbug');

/** Start recording and add the button. Calling it again returns the running instance. */
export function init(options = {}) {
  if (window[KEY]) return window[KEY];
  // Throws on a wrong setting, before anything on the page is touched.
  const trackers = createTrackers({
    repo: options.repo, gitlab: options.gitlab, gitlabHost: options.gitlabHost, gitea: options.gitea, giteaHost: options.giteaHost,
    issueUrl: options.issueUrl, issueLabel: options.issueLabel,
  });
  if (options.privateSelector) document.querySelector(options.privateSelector); // throws early on a bad selector

  const masker = createMasker({ patterns: options.patterns });
  const host = document.createElement('div');
  host.setAttribute('data-maskedbug', '');
  if (options.position) host.dataset.position = options.position;
  if (options.theme) host.dataset.theme = options.theme;
  const recorder = createRecorder(window, masker, {
    slowMs: options.slowMs, keepMinutes: options.keepMinutes, privateSelector: options.privateSelector, frames: options.frames,
    ignore: (el) => el === host, store: options.keepOnReload ? createStore(window, masker) : null,
  });
  const widget = createWidget({ masker, recorder, options, host, trackers });

  // Recording starts right away; the button waits for the body.
  const mount = () => document.body.append(host);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });

  const instance = {
    open: widget.open,
    close: widget.close,
    destroy() {
      if (window[KEY] !== instance) return;
      document.removeEventListener('DOMContentLoaded', mount);
      widget.close();
      host.remove();
      recorder.stop();
      delete window[KEY];
    },
  };
  Object.defineProperty(window, KEY, { value: instance, configurable: true });
  return instance;
}
