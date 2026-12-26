// The invented report shown in the README. A test keeps the two the same.
import { createMasker } from '../src/mask.js';
import { describeArgs } from '../src/recorder.js';
import { buildReport } from '../src/report.js';

export function sampleReport() {
  const masker = createMasker();
  const at = (seconds) => Date.UTC(2026, 0, 15, 9, 41, seconds);
  return buildReport({
    title: 'Discount code breaks the basket',
    description: 'I added a discount code and pressed Pay. The total went blank.\nMy account is meera@example.com.',
    created: at(30),
    environment: [
      ['Page', masker.url('https://shop.example/basket?customer=8841&step=2')],
      ['Browser', 'Firefox 146 on Windows'],
      ['Window', '1440 x 810'],
    ],
    events: [
      { id: 1, time: at(8), type: 'click', target: 'button#apply "Apply code"' },
      { id: 2, time: at(9), type: 'request', method: 'POST', url: masker.url('https://shop.example/api/discount?code=SPRING&token=abc123'), status: 500, ms: 412 },
      { id: 3, time: at(9), type: 'console', level: 'warn', message: masker.text(describeArgs(['Discount failed', { email: 'meera@example.com', card: '4111 1111 1111 1111', items: 3 }])) },
      { id: 4, time: at(14), type: 'click', target: 'button#pay "Pay"' },
      { id: 5, time: at(14), type: 'error', message: 'TypeError: total is undefined (https://shop.example/basket.js:88:17)' },
    ],
    screenshots: [{ name: 'screenshot-1.png', width: 1440, height: 810 }],
  }, masker);
}
