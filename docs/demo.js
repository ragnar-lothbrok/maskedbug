// The demo page. Labels and the masking bench use the widget's own masking code, so they show what it really keeps.
import { createMasker } from '../src/mask.js';
import { describeArgs } from '../src/recorder.js';

const $ = (id) => document.getElementById(id);
const masker = createMasker();
const MARK = /(\[(?:email|number|token|hidden|id|ip|key|private(?: element)?)\])/;

/** Masked marks become strips of tape. Everything goes in as text, never as HTML. */
function tape(target, text, fresh) {
  target.replaceChildren(...text.split(MARK).map((part, i) => {
    if (i % 2 === 0) return part;
    const strip = document.createElement('span');
    strip.className = fresh ? 'tape new' : 'tape';
    strip.textContent = part;
    return strip;
  }));
  return Math.floor(text.split(MARK).length / 2);
}

const caught = new Set();
function pin(kind, text) {
  caught.add(kind);
  tape($(`caught-${kind}`), text, true);
  document.querySelector(`[data-kind=${kind}]`).classList.add('on');
  document.querySelector(`[data-part=${kind}]`).classList.add('on');
  $('count').textContent = caught.size === 5 ? 'All 5 caught. Open the reporter.' : `${caught.size} of 5 caught`;
}

function log() {
  const details = ['Order failed for jane@example.com', { card: '4111 1111 1111 1111', password: 'hunter2', items: 3 }];
  console.log(...details);
  pin('console', masker.text(describeArgs(details)));
}

$('open').onclick = () => MaskedBug.init().open();
$('log').onclick = log;
$('crash').onclick = () => {
  const message = 'Basket total is not a number for jane@example.com';
  pin('error', masker.text(message));
  throw new Error(message);
};
$('request').onclick = async () => {
  const address = 'missing.json?token=demo-secret-1&page=2';
  const { status } = await fetch(address);
  pin('request', `GET ${masker.url(address, document.baseURI)} -> ${status}`);
};
$('typed').onclick = () => pin('click', 'click: input[type=text]#typed');
$('private').onclick = () => pin('private', 'click: [private element]');

const bench = () => {
  const covered = tape($('kept'), $('raw').value.split('\n').map((line) => masker.text(line)).join('\n'));
  $('tally').textContent = `${covered} private ${covered === 1 ? 'part' : 'parts'} taped over. What you type here stays in this page.`;
};
$('raw').oninput = bench;
bench();
log(); // one real entry to start with, so the plate and the reporter are not empty

// The widget follows the colour switch too.
for (const input of document.querySelectorAll('.theme input')) {
  input.onchange = () => {
    const host = document.querySelector('[data-maskedbug]');
    const choice = input.id.slice(6);
    if (choice === 'auto') delete host.dataset.theme; else host.dataset.theme = choice;
  };
}
