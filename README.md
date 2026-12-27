# MaskedBug

A "Report a bug" button for your website. It masks private-looking data, shows the reporter everything before it is shared, and needs no server.

**[Try the demo](https://ragnar-lothbrok.github.io/maskedbug/)** · [Run it locally](#run-it-locally) · [Documentation](docs/index.html) · [Contributing](CONTRIBUTING.md)

Someone hits a problem, presses the button, and gets a report with recent errors, failed requests and clicks already filled in. They can remove any line, black out parts of a screenshot, then copy the report, save it, open a prefilled GitHub issue, or send it to an address you choose.

## Who it is for

- Small sites, documentation sites and open source projects that want useful bug reports from visitors without running a backend or paying for a hosted service.
- Teams that cannot send visitor data to a third party. Nothing leaves the browser unless the visitor saves, copies or sends it.

It is not a triage inbox, and it does not record video or replay sessions.

## Features

- Keeps the last five minutes of console messages, uncaught errors, failed or slow requests and clicks, in memory only.
- Masks email addresses, tokens, passwords, long ids and long numbers before anything is stored. You can add your own patterns and mark elements as private.
- Shows the reporter the exact text that will be shared. They can remove any line.
- Screenshots through the browser's own capture prompt or an attached image, with arrows, boxes and blackouts. Blackouts replace the pixels.
- Exports as Markdown, JSON or a zip, copies to the clipboard, or opens a prefilled GitHub issue. An optional callback hands the report to your own code.
- One file with no dependencies. It runs in a shadow root, works with the keyboard and screen readers, and puts the page's `console`, `fetch` and `XMLHttpRequest` back when removed.

## Requirements

- **To use it:** a current version of Chrome, Edge, Firefox or Safari. Screen capture also needs HTTPS and a desktop browser. No server, account or build step.
- **To work on it:** Node.js 24 and npm. The tests have only been run on Node 24.

## Run it locally

You need Git, and Node.js 24 with npm. The tests also need about 1 GB of disk space for three test browsers. No database, account or configuration file is involved.

1. Get the code.

   ```bash
   git clone https://github.com/ragnar-lothbrok/maskedbug.git
   cd maskedbug
   ```

   You are now in the project folder.
2. Install the two development tools, the bundler and the test runner.

   ```bash
   npm ci
   ```

   It finishes with a line like "found 0 vulnerabilities".
3. Start the local server.

   ```bash
   npm run serve
   ```

   It prints `http://127.0.0.1:4178/` and keeps running.
4. Open `http://127.0.0.1:4178/` in a browser. You should see the demo page with a "Report a bug" button in the bottom right corner. Press the buttons under "Make something go wrong", then open the reporter to see what was kept. The documentation is at `http://127.0.0.1:4178/docs/`. There is no sign-in.
5. If you change anything in `src`, rebuild and reload the page. The demo uses the built file, which is already in the repository, so you only need this after a change.

   ```bash
   npm run build
   ```

   It prints the size of the two files in `dist`.

If port 4178 is taken, pick another one:

```bash
PORT=4310 npm run serve
```

**Run the tests.** Download the three test browsers once, then run everything:

```bash
npx playwright install chromium firefox webkit
npm test
```

`npm test` builds, runs the unit tests, which end with `fail 0`, and then the browser tests, which end with a line such as `34 passed`. Two browser tests are skipped outside Chromium. The browser tests start and stop their own server.

**Stop it.** Press Ctrl+C in the terminal where the server is running. Nothing else is left running, and nothing is stored outside the project folder except the test browsers that Playwright downloaded.

## Quick start

Download [`dist/maskedbug.min.js`](dist/maskedbug.min.js), put it on your site, and add this early in `<head>` so that it catches errors during page load:

```html
<script src="/maskedbug.min.js" data-repo="your-name/your-repo"></script>
```

`data-repo` turns on the "GitHub issue" button. Leave it out if you do not want that.

The file is about 30 KB, or 13 KB gzipped, with no dependencies.

### Send reports to your own endpoint

The widget makes no network requests itself. Pass `onSubmit` and it adds a Send button:

```html
<script src="/maskedbug.min.js" data-manual></script>
<script>
  MaskedBug.init({
    async onSubmit({ json, screenshots }) {
      const form = new FormData();
      form.append('report', json);
      for (const shot of screenshots) form.append('screenshots', shot.blob, shot.name);
      const response = await fetch('/bug-reports', { method: 'POST', body: form });
      if (!response.ok) throw new Error('Not saved');
    },
  });
</script>
```

If the callback throws, the reporter is told and keeps the draft. It receives `report` (an object), `json`, `markdown`, `screenshots` (`name`, `width`, `height`, `blob`) and `zip()`, all after masking and removals. Treat a report as untrusted input on your server, as you would any form.

## What a report looks like

An invented example. The shop's own code had logged this line:

```js
console.warn('Discount failed', { email: 'meera@example.com', card: '4111 1111 1111 1111', items: 3 });
```

The reporter wrote two sentences, attached a screenshot, and removed a few browser details they did not want to share. This is the Markdown they saved:

````markdown
# Discount code breaks the basket

I added a discount code and pressed Pay. The total went blank.
My account is [email].

## Environment

- Page: `https://shop.example/basket?customer=[hidden]&step=[hidden]`
- Browser: `Firefox 146 on Windows`
- Window: `1440 x 810`

## What happened before the report (times in UTC)

```text
09:41:08 click: button#apply "Apply code"
09:41:09 request: POST https://shop.example/api/discount?code=[hidden]&token=[hidden] -> 500 (412 ms)
09:41:09 console.warn: Discount failed {email: "[email]", card: "[number]", items: 3}
09:41:14 click: button#pay "Pay"
09:41:14 error: TypeError: total is undefined (https://shop.example/basket.js:88:17)
```

## Screenshots

- screenshot-1.png (1440 x 810), saved separately
````

JSON has the same content as fields. The zip holds `report.md`, `report.json` and the images.

## Settings

Use data attributes for automatic start, or `data-manual` and `MaskedBug.init({...})`. There is also an ES module at `dist/maskedbug.esm.js` that exports `init`.

| `init` option | Data attribute | Default | What it does |
| --- | --- | --- | --- |
| `repo` | `data-repo` | none | `owner/name` for GitHub issues |
| `patterns` | `data-mask` (one regex, ignores case) | none | More text to mask: a regex, a string regex, or `{ pattern, replace }` |
| `privateSelector` | `data-private` | none | CSS selector for private elements, on top of `[data-private]` |
| `label` | `data-label` | Report a bug | Button and dialog text |
| `position` | `data-position` | bottom right | `bottom-left` moves the button |
| `theme` | `data-theme` | follows the system | `light` or `dark` |
| `slowMs` | `data-slow-ms` | 3000 | Successful requests at least this slow are kept |
| `keepMinutes` | `data-keep-minutes` | 5 | How long entries are kept |
| `button` | | `true` | `false` hides the button, so you can call `open()` from your own |
| `onSubmit`, `submitLabel` | | none, Send | Your own delivery |

`init` returns `{ open, close, destroy }`. Calling it again returns the same instance. `destroy()` removes the widget and puts back the original `console`, `fetch` and `XMLHttpRequest`. If another script wrapped one of them later, that wrapper is left in place and MaskedBug's part only passes calls through.

### Mark something as private

```html
<div data-private>Account: Asha Rao</div>
```

A click inside is recorded only as `[private element]`. This does **not** hide the element in screenshots, or text from it that your own code logs.

## What is collected

Kept in memory in the page, for five minutes, and gone when the page closes:

| Kind | What is kept | At most |
| --- | --- | --- |
| Console | `log`, `info`, `warn`, `error` and `debug` text, including the contents of logged objects up to three levels deep | 30 |
| Errors | Uncaught errors, unhandled rejections and files that failed to load, with up to eight stack lines | 20 |
| Requests | `fetch` and `XMLHttpRequest` calls that failed or were slow: method, address, status, time. For `fetch`, the time runs until the response headers arrive | 20 |
| Clicks | What was clicked: element type, `id`, and for some controls their text, as described below | 20 |

**Text from clicked controls.** This covers buttons, links, `<summary>`, `<label>`, and elements with the role `button`, `link`, `tab`, `menuitem`, `checkbox` or `switch`.

- The text inside the control is kept, up to about 120 characters. That includes text hidden from sight but present in the page, such as wording for screen readers.
- If there is no text, as with an icon button, its `aria-label` is kept instead. **An `aria-label` can say something the page does not show, such as a person's name.**
- Both go through the masking rules, including your own `patterns`. Names are not masked, so put `data-private` on controls that contain one. If only part of a control is private, that part is left out and the `aria-label` is not used.
- The text of a `<label>` or a custom checkbox can show which choice someone clicked.
- For form fields, custom dropdown options and anything else, only the element type and `id` are kept.

When the dialog opens it also notes the page address and title, browser name and major version, operating system, screen and window size, language, time zone, and whether the browser is online.

**Not collected:** request or response bodies and headers, cookies, browser storage, typed values, values chosen in a dropdown, key presses, and query values in page and request addresses (parameter names are kept).

Your own code can still log any of these. If it does, they are treated as console text, and only the masking below stands in the way.

### What is masked

Email addresses; passwords, tokens and keys written as `name: value`; bearer tokens, JWTs and common key formats; authorization and cookie lines; private keys; logins and query values in links; UUIDs, long hex ids and long random strings; and any run of nine or more digits, such as cards and phone numbers. Text the reporter types is masked the same way.

Masking runs when something is recorded, so the original is not kept, and again when a report is built.

## Limits

- **Masking uses patterns and can miss things.** Names, street addresses, short codes and unusual formats will get through. It also hides harmless things, such as a long order number. The review step is there for this reason, so please do not switch to sending reports without it.
- **Pictures are not masked.** The reporter has to black out private parts. Blackouts replace the pixels in the saved image, and the original is dropped.
- **Screen capture depends on the browser.** It needs HTTPS and is missing on most phones. Attaching an image works everywhere.
- **GitHub links are short.** Long reports lose their oldest entries first, and the dialog says how many. Images cannot be put in a link. Issues in a public repo are public.
- DevTools shows MaskedBug as the source line of console messages while it is running. Adding its file to the ignore list fixes that.
- Work done inside web workers and iframes is not recorded.
- Nothing survives a page reload, so a bug that navigates away loses its history.
- There is no session replay or video.
- The interface is in English only.

A `Content-Security-Policy` needs only to allow the script itself: no inline styles, HTML strings or remote files are used.

## Compared with other tools

Masking by default is not new, and neither is working without a server. What MaskedBug puts together is a ready-made dialog for your site's own visitors, where they read the report and remove lines before sharing it. I looked at these open source projects in December 2026:

- **[BugPin](https://github.com/aranticlabs/bugpin)** is a fuller tool, with a visitor widget, an admin console, screen recording and integrations. It also redacts by default. It runs on a server you host, and in its widget code (commit `a37b453`) I found no step where the reporter reads or removes the collected technical details before sending.
- **[Ko-dingman1/bugcapsule](https://github.com/Ko-dingman1/bugcapsule)** is the closest in approach: a library you add to your site that masks by default and needs no server. It is aimed at developers. You trigger captures from code and inspect the file with a command line tool, and it can also include browser storage and, if you opt in, response bodies. At commit `2cc57cd` it has no dialog for visitors and no screenshots.
- **[OpenJam](https://github.com/SaintPepsi/openjam)** is a Chrome extension with session replay, so the person reporting has to install it.

If you need a triage inbox, video or replay, use one of those.

## Documentation

The [`docs`](docs/index.html) folder holds a small static site: an overview, a reference for the embed snippet, settings and JavaScript API, and the report format with a [JSON Schema](docs/report.schema.json). MaskedBug has no HTTP API, so there is no API specification beyond that.

## Development

[Run it locally](#run-it-locally) has the set-up steps. To run the parts on their own:

```bash
npm run build          # writes dist/ and prints the sizes
npm run test:unit      # masking, report, zip and docs checks, in Node
npm run test:browser   # the widget in Chromium, Firefox and WebKit
```

`PORT` also applies to the browser tests: `PORT=4310 npm run test:browser`.

There is no separate lint or type-check step. The code is plain JavaScript.

The tests check masking in each output, that wrapped functions behave as before and are restored, that blackouts change the exported pixels, and that the documentation matches the code. `dist` is committed, and CI fails if it does not match the source. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to propose a change.

### Project layout

| Path | What is in it |
| --- | --- |
| `src/mask.js` | The masking rules |
| `src/recorder.js` | Wrapping of `console`, `fetch` and `XMLHttpRequest`, error and click listeners |
| `src/report.js` | Builds the report, Markdown, JSON and the GitHub link |
| `src/widget.js`, `src/editor.js`, `src/styles.js` | The dialog, the screenshot editor and their styles |
| `src/zip.js`, `src/environment.js`, `src/dom.js` | Zip writer, browser details, a small element helper |
| `src/index.js`, `src/script.js` | `init`, and the script-tag entry that reads data attributes |
| `dist/` | The built files you put on a site |
| `index.html` | The demo page that GitHub Pages serves |
| `docs/` | The documentation site |
| `test/` | Unit tests (`*.test.js`), browser tests (`*.spec.js`) and their fixtures |
| `build.mjs`, `serve.mjs` | The build script and the local server for the demo and tests |

### What the tests stand in for

- **Screen capture.** The browser's own "choose what to share" prompt cannot be driven by a test, so the tests replace it with a made-up video stream. Try "Capture screen" by hand after changing that code.
- **GitHub.** No issue is ever opened. The tests check the link that would be opened.
- **Your endpoint.** `onSubmit` is called with a test function. `serve.mjs` is only a local file server with a few fixed test responses, not something to deploy.
- **Clipboard.** Reading the clipboard back is checked in Chromium only, because the other browsers do not let a test do that.

## Licence

[MIT](LICENSE)
