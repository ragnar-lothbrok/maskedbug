// Entry point for the script tag build: reads options from data attributes.
import { init } from './index.js';

export { init };

const script = document.currentScript;
if (script && !script.hasAttribute('data-manual')) {
  const d = script.dataset;
  const number = (v) => (v && Number(v) > 0 ? Number(v) : undefined);
  try {
    init({
      repo: d.repo, gitlab: d.gitlab, gitlabHost: d.gitlabHost, issueUrl: d.issueUrl, issueLabel: d.issueLabel,
      label: d.label || undefined, position: d.position, theme: d.theme,
      patterns: d.mask ? [new RegExp(d.mask, 'i')] : [],
      privateSelector: d.private, slowMs: number(d.slowMs), keepMinutes: number(d.keepMinutes),
    });
  } catch (error) {
    // A wrong option must not break the page, but the site owner should see it.
    console.error(error);
  }
}
