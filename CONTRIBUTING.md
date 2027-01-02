# Contributing to MaskedBug

Thanks for wanting to help. MaskedBug is open source under the [MIT licence](LICENSE), and contributions are accepted under the same licence.

Bug reports, masking patterns that miss something, accessibility problems and documentation fixes are all welcome. For a larger change, please open an issue first so we can agree on the approach before you spend time on it.

## What you need

- Node.js 24 and npm
- Git
- About 1 GB of disk space for the three test browsers that Playwright downloads

## Local setup

```bash
git clone https://github.com/ragnar-lothbrok/maskedbug.git
cd maskedbug
npm ci
npx playwright install chromium firefox webkit
npm test
```

On Linux, `npx playwright install --with-deps chromium firefox webkit` also installs the system libraries the browsers need.

To look at the demo and the docs while you work:

```bash
npm run serve
```

Then open `http://127.0.0.1:4178/` for the demo and `http://127.0.0.1:4178/docs/` for the docs. The demo loads `dist/maskedbug.min.js`, so run `npm run build` after changing anything in `src`.

## Tests

| Command | What it runs |
| --- | --- |
| `npm run test:unit` | Node tests in `test/*.test.js`: masking rules, the recorder, report building, the zip writer, and checks that the docs match the code |
| `npm run test:browser` | Playwright tests in `test/*.spec.js`, in Chromium, Firefox and WebKit, against the built file |
| `npm test` | Builds, then runs both |

The browser tests start their own local server on port 4178. Set `PORT` to use another one. To run one browser or one test:

```bash
npx playwright test --project=firefox
npx playwright test -g "blackouts"
```

There is no lint or type-check step.

## Code layout

- `src/mask.js` holds every masking rule. `src/recorder.js` collects events and passes all text through the masker before keeping it.
- `src/report.js` turns a snapshot into the report object, Markdown, JSON and the issue links. It masks once more.
- `src/widget.js` is the dialog, `src/editor.js` the screenshot editor, `src/styles.js` the CSS, and `src/strings.js` every text they show. New text for the dialog goes there with a name, never straight into the code, and gets a row in the table in `docs/reference.html`.
- `src/index.js` exports `init`. `src/script.js` is the script-tag entry that reads data attributes.
- `test/widget.spec.js` and `test/features.spec.js` are the browser tests for the widget, with shared helpers in `test/helpers.js`. `test/site.spec.js` tests the demo page and the docs.
- The look of the widget is in `src/styles.js`. The look of the demo page and docs is in `docs/style.css`, with the demo page's own parts in `docs/demo.css` and `docs/demo.js`. Each has its colours in one place, and a test checks their contrast.
- `test/fixture.html` is the page the browser tests load. `test/sample.js` is the example report shown in the README and docs.
- `docs/` is a static site with no build step. `docs/report.schema.json` describes the report format.
- `docs/diagrams/*.drawio.svg` are the pictures in the README. Open one in [draw.io](https://app.diagrams.net) or its desktop app, change it, and save it as an editable SVG under the same name. There is no separate source file.

## Conventions

**Code**

- Plain JavaScript modules. No runtime dependencies, and please do not add one.
- Two spaces, single quotes, semicolons. Follow the file you are in.
- Comments say why, not what.
- Text from the page goes into the dialog as text, never as HTML. No inline styles, so that the widget works under a strict Content Security Policy.
- Recording must never break the host page. Wrapped functions return what the original returns and throw what it throws.

**Privacy rules that a change must keep**

- Nothing is stored unmasked. New kinds of recorded data go through the masker before they are kept, and again in `buildReport`.
- Never read request or response bodies, headers, cookies, storage, typed values or key presses.
- No network requests from the widget itself.
- If you change what is collected or masked, update the "What is collected" section of the README and the docs pages in the same change.

**Built files**

`dist/` is committed so that people can copy one file. Run `npm run build` and commit the result together with the source change. CI fails if they differ. The files must stay plain ASCII, and a test checks this.

**Versions**

The version lives in `package.json` and is stamped into the built files. Use `npm version <new version> --no-git-tag-version`, then build.

**Commits**

One short sentence in the imperative that says what changed, such as "Prefer visible text over aria-label". No prefixes or ticket numbers. Keep unrelated changes in separate commits.

## Proposing a change

1. Fork the repository and create a branch from `main` with a descriptive name, such as `mask-iban-numbers`.
2. Make the change, with a test that fails without it. For a masking rule, add a row to the table in `test/mask.test.js`, and a line to "leaves ordinary text alone" if there is a risk of hiding harmless text.
3. Run `npm test`. All three browsers must pass.
4. Update the README and `docs/` if behaviour, settings or the report format changed. `test/docs.test.js` will tell you about some of what you missed.
5. Open a pull request that says what the problem was and how you checked the fix.

A reviewer looks at:

- whether private data could reach a report, the page or the network in a new way
- whether the host page still behaves the same with the widget loaded, and after `destroy()`
- keyboard and screen reader use of anything new in the dialog
- the size of `dist/maskedbug.min.js`, which the build prints
- tests, and wording of anything the reporter reads

## Sample data

Use invented data only, in code, tests, issues, screenshots and pull requests.

- Never include real personal data, such as a real person's name, email address, phone number or card number. Use made-up names and reserved example domains.
- Never include secrets, keys, tokens or `.env` files, even expired ones. Tests that need something token-shaped should make it up.
- If you report a masking miss, change the private value before posting it and keep its shape. "A 12-character code with two dashes was not masked" is enough.

## Reporting a security or privacy problem

If you find a way for private data to get past the masking in a way that is not a plain pattern miss, or a way for the widget to harm the page it runs on, please use GitHub's private "Report a vulnerability" option on the repository if it is available, and an ordinary issue without the details if it is not.
