# MaskedBug

MaskedBug is a free, open source bug report widget for websites: one script tag adds a "Report a bug" button. Visitors rarely say which request failed or what the console showed, and most tools that record it send the data to another company. MaskedBug fills in the recent errors, failed requests and clicks itself, masks private data such as emails, tokens and card numbers, and lets the visitor read everything before sharing. It needs no server, so it suits small sites, documentation sites, open source projects and teams that must keep visitor data in the browser.

**[Try the demo](https://ragnar-lothbrok.github.io/maskedbug/)** · [How to use it](#how-to-use-it) · [Architecture and design](#architecture-and-design) · [Run it locally](#run-it-locally) · [Documentation](docs/index.html) · [Contributing](CONTRIBUTING.md)

![The demo page: a pencil drawing of a pinned beetle with tape over its eyes, surrounded by labels for a console message, an error, a request, a click and a private part](docs/screenshots/desktop-light.png)

Someone hits a problem, presses the button, and gets a report with recent errors, failed requests and clicks already filled in. They can remove any line, black out parts of a screenshot, then copy the report, save it, open a prefilled issue on GitHub, GitLab or another tracker, or send it to an address you choose.

## Who it is for

- Small sites, documentation sites and open source projects that want useful bug reports from visitors without running a backend or paying for a hosted service.
- Teams that cannot send visitor data to a third party. Nothing leaves the browser unless the visitor saves, copies or sends it.

It is not a triage inbox, and it does not record video or replay sessions.

## Features

- Keeps the last five minutes of console messages, uncaught errors, failed or slow requests and clicks, in memory only. A site can choose to carry them over to its next page.
- Masks email addresses, tokens, passwords, long ids and long numbers before anything is stored. You can add your own patterns and mark elements as private.
- Shows the reporter the exact text that will be shared. They can remove any line.
- Screenshots through the browser's own capture prompt or an attached image, with six tools: black out, arrow, box, pen, text and crop. Blackouts replace the pixels, and cropped-away parts are not saved.
- When someone captures the page's own tab in Chrome or Edge, text the masking rules know, password fields and elements marked private are blacked out before they see the editor.
- Images can also be pasted or dropped in, several at a time.
- Exports as Markdown, JSON or a zip, copies to the clipboard, or opens a prefilled issue on GitHub, GitLab, Gitea, Forgejo or any tracker that takes a title and body in a link. An optional callback hands the report to your own code.
- Your site can add its own details, such as the app version, and replace any text in the dialog with its own wording or language.
- One file with no dependencies. It runs in a shadow root, works with the keyboard and screen readers, and puts the page's `console`, `fetch` and `XMLHttpRequest` back when removed.

## Requirements

- **To use it:** a current version of Chrome, Edge, Firefox or Safari. Screen capture also needs HTTPS and a desktop browser. No server, account or build step.
- **To work on it:** Node.js 24 and npm. The tests have only been run on Node 24.

## How to use it

### Add it to your site

1. Download [`dist/maskedbug.min.js`](dist/maskedbug.min.js) and put it with your site's other files.
2. Add this early in `<head>`, before your other scripts, so that it catches errors during page load:

   ```html
   <script src="/maskedbug.min.js" data-repo="your-name/your-repo"></script>
   ```

   `data-repo` turns on the "GitHub issue" button. Leave it out if you do not want that, or see [Issue trackers](#issue-trackers) for GitLab and others.
3. Reload a page. A "Report a bug" button is in the bottom right corner.
4. Check what it keeps. Run `console.error('Test for jane@example.com')` in the browser's console, then press the button. The line reads `Test for [email]`.
5. Put `data-private` on parts of the page that show names or other personal details. See [Mark something as private](#mark-something-as-private).
6. If your site uses its own id formats, such as customer or policy numbers, add a pattern for them. Built-in rules cannot know them:

   ```html
   <script src="/maskedbug.min.js" data-mask="CUST-\d+"></script>
   ```

The file is about 46 KB, or 19 KB gzipped, with no dependencies.

### What your visitors do

<img src="docs/dialog.png" width="440" alt="The report dialog: title, description, screenshots, and a list of collected details with a Remove button on each line">

1. Press "Report a bug" after something goes wrong.
2. Write a title and what happened.
3. Add a screenshot if it helps, by capturing the screen, or by attaching, pasting or dropping an image. Cover private parts with "Black out", then press "Use this image".
4. Read the collected details and remove anything they do not want to share.
5. Press one of the buttons at the bottom:

| Button | What happens |
| --- | --- |
| Copy text | The text in the preview box goes to the clipboard, ready for an email or chat |
| Save Markdown, Save JSON | A file with the report, without the pictures |
| Save zip | One file with the report and the screenshots |
| GitHub issue, or your tracker | The first press shows the exact issue text. The second opens the tracker in a new tab, filled in. Nothing is posted until they submit it there |
| Send | Only there if you set `onSubmit`. The report goes to your own code |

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

### Use it from your own code

Start it yourself when you need settings that cannot be written as data attributes, or your own button:

```html
<script src="/maskedbug.min.js" data-manual></script>
<button id="feedback">Something wrong?</button>
<script>
  const reporter = MaskedBug.init({ button: false, repo: 'your-name/your-repo' });
  document.querySelector('#feedback').onclick = () => reporter.open();
</script>
```

With a bundler, copy `dist/maskedbug.esm.js` into your project and import it. Call `init` once, as early as you can:

```js
import { init } from './maskedbug.esm.js';

const reporter = init({ repo: 'your-name/your-repo' });
```

`reporter.destroy()` takes everything off the page again. All settings are in the [table below](#settings).

### If something does not work

| What you see | Why, and what to do |
| --- | --- |
| No button | A setting was refused. The browser console has a line starting with `MaskedBug:` that says which one. Also check that `data-manual` is not set by mistake |
| Errors from page load are missing | The script loads too late. Put it first in `<head>`, without `defer` or `async` |
| No "Capture screen" button | The browser does not offer it: the page is not on HTTPS, or it is a phone. "Attach image" still works |
| Something private got through | Remove the line before sharing, then add a pattern or `data-private` so that it does not happen again |
| A harmless number shows as `[number]` | Long numbers are hidden on purpose, as they can be phone or card numbers |
| A new setting has no effect | `init` was called twice. The second call returns the instance that is already running |

## Architecture and design

MaskedBug is one script that runs inside the visitor's browser. It has no server and no database. The diagrams show the code in `src`. They are `.drawio.svg` files: GitHub shows them as pictures, and [draw.io](https://app.diagrams.net) opens the same files for editing.

### Architecture diagram

![Architecture: the recorder watches the page, masks text and keeps records in memory; the dialog shows a copy; a report leaves only on a button press](docs/diagrams/architecture.drawio.svg)

The script makes no network request of its own. The four boxes on the right are the only ways out, and each needs a button press in the dialog.

| Part | What it does | Code |
| --- | --- | --- |
| Entry | Reads data attributes from the script tag, or takes options through `init`. Checks the tracker setting, then starts the recorder and the dialog. Returns `open`, `close` and `destroy`. | `src/script.js`, `src/index.js` |
| Recorder | Wraps `console`, `fetch` and `XMLHttpRequest`, listens for errors, unhandled rejections and clicks. Keeps a short list of records and puts everything back on `destroy`. | `src/recorder.js` |
| Store | Only with `keepOnReload`: hands masked records to the next page through session storage, which is emptied as soon as they are read. | `src/store.js` |
| Masker | Replaces private-looking text and hides the values in address parameters. Built-in rules plus your `patterns`. | `src/mask.js` |
| Dialog | The button and the report dialog, inside a shadow root. Shows every line, lets the reporter remove lines, and holds the export buttons. | `src/widget.js`, `src/styles.js`, `src/strings.js`, `src/lang/`, `src/dom.js` |
| Screenshot editor | Takes one frame through the browser's capture prompt or reads an attached, pasted or dropped image, and draws the six tools into a canvas. Blacks out private parts first when the capture is of this very tab. | `src/editor.js`, `src/cover.js` |
| Report builder | Builds the report object, Markdown, JSON and the issue link. Reads site details from `context` and browser details. | `src/report.js`, `src/environment.js` |
| Zip writer | Packs `report.md`, `report.json` and the images into one file, without compression. | `src/zip.js` |
| Built files | The two bundles that sites use. Made by the build script and kept in the repository. | `dist/`, `build.mjs` |
| Demo and docs | Static pages served by GitHub Pages from the repository. | `index.html`, `docs/` |
| Local server | A file server for the demo and the tests, with a few fixed test responses. Not part of the product. | `serve.mjs` |

### Main flows

![Two flows: problems are noted, masked and kept in memory all the time; when the visitor presses the button they review a copy and choose how to share it](docs/diagrams/report-flow.drawio.svg)

- **Noticing a problem.** This runs the whole time the page is open. A wrapped call, such as `fetch`, goes to the browser unchanged and its result goes back to the page unchanged. A request is kept only if it failed or took at least `slowMs`. Bodies and headers are never read.
- **Making a report.** Opening the dialog takes a copy of the records and reads the browser details and your `context`. The preview box always shows the exact text that will be shared, and it is rebuilt after every change.

### Data model

There is no database. These are the structures the code works with.

![Data model: four kinds of record, and a report made of events and screenshot entries](docs/diagrams/data-model.drawio.svg)

- **Record.** What the recorder keeps. `type` is `console`, `error`, `request` or `click`, and the other fields depend on it. `time` is a number of milliseconds. `status` is the HTTP status, or one of `failed`, `aborted`, `timed out` or `opaque`. `stack` is present only when the error had one.
- **Shot.** A finished screenshot held by the dialog: the flattened canvas and its PNG.
- **Report.** What leaves the widget, in the format `maskedbug/1`. An event is a record without its `id` and with `time` as text in UTC. `environment` and `context` are label and text pairs, and `context` is present only when the site supplied details. Screenshots are listed by name and size, and the images travel next to the report. The full description is in [`docs/report.schema.json`](docs/report.schema.json).
- **Tracker.** Built once from `repo`, `gitlab` or `issueUrl`. It turns a title and body into a new-issue link.

**Where state is kept.** In memory only, inside the page:

| State | Where | How long |
| --- | --- | --- |
| Records | An array in the recorder | Five minutes by default, and at most 30 console, 20 error, 20 request and 20 click records |
| The open draft: snapshot, removed lines, title, description, screenshots | Variables in the dialog | Until the page closes. A new snapshot is taken each time the dialog opens |
| The running instance | One property on `window`, so that a second `init` returns the first | Until `destroy()` |

Nothing is written to cookies, `localStorage`, `sessionStorage`, IndexedDB or the address bar.

**Files read and written.**

| Direction | File | Format |
| --- | --- | --- |
| Read | An image the visitor attaches | Any image the browser can decode |
| Read | One frame of the screen, through the browser's capture prompt | A video frame, drawn to a canvas |
| Written | `bug-report-…md` | Markdown |
| Written | `bug-report-…json` | JSON, format `maskedbug/1` |
| Written | `bug-report-…zip` | Zip holding `report.md`, `report.json` and `screenshot-N.png` |

### Design decisions

- **No server.** The script never sends anything itself, so a site can add it without a backend and without passing visitor data to someone else.
- **Mask twice.** Text is masked when it is recorded, so the raw value is never stored, and again when the report is built, so typed text and anything missed on the way in go through the same rules.
- **Memory only, unless the site decides otherwise.** Records are gone when the page closes, so nothing is left on a shared computer. `keepOnReload` changes that for sites that need it, and holds masked entries in session storage only between two pages.
- **Never read bodies, headers or typed values.** That is where most private data sits. The recorder keeps only method, address, status and time, and hides every parameter value.
- **A fixed snapshot when the dialog opens.** The reporter reads a list that does not change under them, and what they see is what is shared.
- **Wrap with a Proxy and undo carefully.** The wrapped functions keep their name and behaviour, a failure while recording never reaches the page, and `destroy()` leaves alone anything another script wrapped later.
- **A shadow root and plain text.** The page's styles cannot break the dialog, and recorded text is never inserted as HTML.
- **Screenshots are flattened.** Blackouts and crops change the pixels of the saved PNG, and the original picture is dropped, so nothing can be uncovered later.
- **Issues through a link.** A prefilled new-issue link needs no token and no API, and the visitor still decides whether to submit. The cost is a length limit, so the oldest entries are dropped first.
- **Plain JavaScript with no dependencies.** The file on a site is exactly what is in `src`, bundled. `dist` is kept in the repository and CI fails if it differs from the source.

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
4. Open `http://127.0.0.1:4178/` in a browser. You should see the demo page with a "Report a bug" button in the bottom right corner. Press the buttons around the beetle, then open the reporter to see what was kept. The documentation is at `http://127.0.0.1:4178/docs/`. There is no sign-in.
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

`npm test` builds, runs the unit tests, which end with `fail 0`, and then the browser tests, which end with a line such as `171 passed`. Three are skipped, as one browser or another cannot run them. The browser tests start and stop their own server.

**Stop it.** Press Ctrl+C in the terminal where the server is running. Nothing else is left running, and nothing is stored outside the project folder except the test browsers that Playwright downloaded.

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
| `gitlab` | `data-gitlab` | none | `group/project` for GitLab issues |
| `gitlabHost` | `data-gitlab-host` | `https://gitlab.com` | Address of your own GitLab, starting with `https://` |
| `gitea` | `data-gitea` | none | `owner/name` for Gitea or Forgejo issues |
| `giteaHost` | `data-gitea-host` | `https://codeberg.org` | Address of the Gitea or Forgejo server |
| `issueUrl` | `data-issue-url` | none | Link template for any other tracker, with `{title}` and `{body}` |
| `issueLabel` | `data-issue-label` | the tracker's host name | Name shown on the button for `issueUrl` |
| `patterns` | `data-mask` (one regex, ignores case) | none | More text to mask: a regex, a string regex, or `{ pattern, replace }` |
| `privateSelector` | `data-private` | none | CSS selector for private elements, on top of `[data-private]` |
| `label` | `data-label` | Report a bug | Button and dialog text |
| `position` | `data-position` | bottom right | `bottom-left` moves the button |
| `theme` | `data-theme` | follows the system | `light` or `dark` |
| `slowMs` | `data-slow-ms` | 3000 | Successful requests at least this slow are kept |
| `keepMinutes` | `data-keep-minutes` | 5 | How long entries are kept |
| `frames` | `data-frames` | off | Also records what happens in iframes of your own site |
| `keepOnReload` | `data-keep-on-reload` | off | Carries the history over when the visitor reloads or moves to another page. See [History across pages](#history-across-pages) |
| `button` | | `true` | `false` hides the button, so you can call `open()` from your own |
| `onSubmit`, `submitLabel` | | none, Send | Your own delivery |
| `context` | | none | Details your site adds to each report: an object, or a function that returns one |
| `lang` | `data-lang` | English | Language of the dialog: `de`, `es`, `fr` or `hi`, once its file is loaded. See [Other languages](#other-languages) |
| `text` | | English | Your own wording for any text in the dialog |

`init` returns `{ open, close, destroy }`. Calling it again returns the same instance. `destroy()` removes the widget and puts back the original `console`, `fetch` and `XMLHttpRequest`. If another script wrapped one of them later, that wrapper is left in place and MaskedBug's part only passes calls through.

### Issue trackers

Set `repo`, `gitlab`, `gitea` or `issueUrl`. If you set more than one, the dialog shows a button for each and the reporter chooses.

```html
<script src="/maskedbug.min.js" data-gitlab="your-group/your-project"></script>
```

For a GitLab that you host, add `data-gitlab-host="https://git.example.org"`. For Codeberg use `data-gitea="your-name/your-repo"`, and for your own Gitea or Forgejo add `data-gitea-host`. For any other tracker that accepts a title and body in a link, give the link with two placeholders:

```html
<script src="/maskedbug.min.js"
  data-issue-url="https://tracker.example/new-ticket?title={title}&body={body}"
  data-issue-label="Our tracker"></script>
```

The address must start with `https://` and have `{body}` after the `?`. Plain `http://` is accepted only for servers on your own network, such as `http://git.internal`, `http://localhost:3000` or `http://192.168.0.9`. The reporter sees the exact issue text first, and nothing is posted until they submit it on the tracker. Long reports lose their oldest entries so that the link stays under 7,500 characters.

### Details from your site

```js
MaskedBug.init({
  context: () => ({ 'App version': '2.4.1', build: 981, plan: 'trial' }),
});
```

The function runs each time the dialog opens. Each entry is shown to the reporter as its own line, which they can remove, and ends up under "Details from the site" in the report. Only text, numbers and true or false are kept, at most 20 entries of about 300 characters. Values are masked like everything else, and entries with names such as `token` or `password` are hidden. Do not put anything here that identifies the visitor unless they would expect it. If the function throws or returns a promise, nothing is added.

### History across pages

By default nothing is stored, so a reload or a link to another page starts a new history. If your site loads a new page for each step, turn on `keepOnReload`:

```html
<script src="/maskedbug.min.js" data-keep-on-reload></script>
```

As a page closes, its entries are written to the browser's session storage. The next page of your site in the same tab reads them and erases them at once. They are already masked, they still expire after `keepMinutes`, and other tabs cannot see them. Two things to know before you turn it on:

- If the visitor leaves your site or closes the tab, the last entries stay in that tab's session storage until the browser drops it, which it may not do straight away if it can restore closed tabs.
- Any script on your own site can read session storage.

What the visitor typed in the dialog, and their screenshots, are never stored.

### Other languages

German, Spanish, French and Hindi texts are in separate files of 4 to 13 KB, so that other sites do not pay for them. Copy the one you need, such as [`dist/lang/de.js`](dist/lang/de.js), and load it before the widget:

```html
<script src="/lang/de.js"></script>
<script src="/maskedbug.min.js" data-lang="de"></script>
```

With a bundler, import the file before you call `init({ lang: 'de' })`. **These translations have not been checked by a native speaker yet.** Read through the dialog before you use one, and change single texts with `text`, which wins over the language file. Corrections to [`src/lang`](src/lang) are welcome.

### Your own wording

```js
MaskedBug.init({
  text: { button: 'Fehler melden', title: 'Titel', sent: 'Gesendet. Danke.' },
});
```

Every text in the dialog and the screenshot editor has a name, and the [reference](docs/reference.html#text) lists them all with their English defaults. Texts you leave out stay in English. Some contain a placeholder such as `{tracker}` or `{n}`, which you keep in your version. A name that does not exist is ignored with a console warning. The report itself, its headings and the `[email]`-style marks stay in English, so that reports look the same to whoever reads them.

### Mark something as private

```html
<div data-private>Account: Asha Rao</div>
```

A click inside is recorded only as `[private element]`. In a capture of the page's own tab in a Chromium browser, the element also starts out blacked out. In any other screenshot it is **not** hidden, and neither is text from it that your own code logs.

## What is collected

Kept in memory in the page, for five minutes, and gone when the page closes unless the site turned on [`keepOnReload`](#history-across-pages):

| Kind | What is kept | At most |
| --- | --- | --- |
| Console | `log`, `info`, `warn`, `error` and `debug` text, including the contents of logged objects up to three levels deep | 30 |
| Errors | Uncaught errors, also in web workers, unhandled rejections and files that failed to load, with up to eight stack lines | 20 |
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

Email addresses; passwords, tokens and keys written as `name: value`; bearer tokens, JWTs and common key formats; authorization and cookie lines; private keys; logins and query values in links; UUIDs, MAC addresses, long hex ids and long random strings; IP addresses; and any run of nine or more digits, such as cards and phone numbers. In ordinary sentences, a password, PIN or one-time code that contains a digit is hidden too, as in "my password is hunter2". Text the reporter types is masked the same way.

Masking runs when something is recorded, so the original is not kept, and again when a report is built.

## Limits

- **Masking uses patterns and can miss things.** Names, street addresses, short codes and unusual formats will get through. It also hides harmless things, such as a long order number. The review step is there for this reason, so please do not switch to sending reports without it.
- **Most pictures are not masked.** Only a capture of the page's own tab in Chrome, Edge and other Chromium browsers starts with private parts covered, and it can miss some: text drawn in images, canvases and frames, a private value split over several elements, and anything the masking patterns miss. Everywhere else the reporter has to black out or crop away private parts. Blackouts replace the pixels in the saved image, cropping removes what is outside the box, and the original is dropped. Text the reporter adds to a picture is masked before it is drawn, and is moved or made smaller so that it fits.
- **Screen capture depends on the browser.** It needs HTTPS and is missing on most phones. Attaching an image works everywhere.
- **Issue links are short.** Long reports lose their oldest entries first, and the dialog says how many. Images cannot be put in a link. Issues in a public project are public. The GitLab and Gitea links follow the format those projects accept but have not been tried against live servers.
- DevTools shows MaskedBug as the source line of console messages while it is running. Adding its file to the ignore list fixes that.
- Iframes of your own site are recorded only with `frames` on, and only from the moment each has loaded. Frames from other sites and sandboxed frames cannot be read. Inside web workers only uncaught errors are recorded, not console messages or requests.
- Nothing survives a page reload unless you turn on `keepOnReload`. Requests cut off by the reload itself are not recorded.
- There is no session replay or video.
- The built-in text is English. The German, Spanish, French and Hindi files have not been checked by a native speaker.

A `Content-Security-Policy` needs only to allow the script itself: no inline styles, HTML strings or remote files are used.

## Decisions made for the owner to confirm

These were chosen on the cautious side while building versions 0.2 to 0.4. Each is easy to change.

| Decision | What was chosen | The alternative |
| --- | --- | --- |
| Languages | Four language files, separate and marked as not checked by a native speaker | Have each one reviewed, or leave them out until then |
| Report language | Report headings, environment labels and marks such as `[email]` stay in English whatever `text` says | Let `text` change the report too |
| Wrong name in `text` | Ignored, with a console warning | Refuse to start |
| Which trackers | GitHub, GitLab, and Gitea or Forgejo by name, and a link template for everything else | Name more trackers |
| Tracker addresses | `https://`, and `http://` only for names and addresses that exist inside a network | `https://` only |
| GitLab link | `/-/issues/new` with `issue[title]` and `issue[description]`, which older GitLab versions also accept | The newer `/-/work_items/new` address |
| Link length | 7,500 characters for every tracker, the limit already used for GitHub | A limit per tracker |
| Site details | Text, numbers and true or false only; 20 entries; about 300 characters each; names that look secret are hidden; the reporter can remove each one | Allow nested data, or make some entries impossible to remove |
| Report format | Site details go in a new optional `context` field, and the format name stays `maskedbug/1` | Rename the format to `maskedbug/2` |
| Text on screenshots | Masked like other typed text, 80 characters at most, one colour and size | Leave it unmasked, or offer colours and sizes |
| Crop | The last crop drawn is the one used; boxes under 16 pixels are ignored | Several crops, or no lower limit |
| IP addresses | Hidden as `[ip]`, as they can point to a person. Version numbers and `127.0.0.1` stay | Keep them, which helps when debugging network problems |
| History across pages | Off unless the site sets `keepOnReload` | On for everyone, which would leave masked entries on the device |
| Version | `0.4.0`, not tagged or published | Another number |

## Compared with other tools

Masking by default is not new, and neither is working without a server. What MaskedBug puts together is a ready-made dialog for your site's own visitors, where they read the report and remove lines before sharing it. I looked at these open source projects in December 2026:

- **[BugPin](https://github.com/aranticlabs/bugpin)** is a fuller tool, with a visitor widget, an admin console, screen recording and integrations. It also redacts by default. It runs on a server you host, and in its widget code (commit `a37b453`) I found no step where the reporter reads or removes the collected technical details before sending.
- **[Ko-dingman1/bugcapsule](https://github.com/Ko-dingman1/bugcapsule)** is the closest in approach: a library you add to your site that masks by default and needs no server. It is aimed at developers. You trigger captures from code and inspect the file with a command line tool, and it can also include browser storage and, if you opt in, response bodies. At commit `2cc57cd` it has no dialog for visitors and no screenshots.
- **[OpenJam](https://github.com/SaintPepsi/openjam)** is a Chrome extension with session replay, so the person reporting has to install it.

If you need a triage inbox, video or replay, use one of those.

## Documentation

The [`docs`](docs/index.html) folder holds a small static site: an overview, a reference for the embed snippet, settings and JavaScript API, and the report format with a [JSON Schema](docs/report.schema.json). MaskedBug has no HTTP API, so there is no API specification beyond that. What changed in each version is in the [changelog](CHANGELOG.md).

## Development

[Run it locally](#run-it-locally) has the set-up steps. To run the parts on their own:

```bash
npm run build          # writes dist/ and prints the sizes
npm run test:unit      # masking, recorder, report, zip and docs checks, in Node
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
| `src/lang/` | The German, Spanish, French and Hindi texts |
| `src/cover.js` | Finds what to black out in a capture of the page's own tab |
| `src/store.js` | Carries entries over to the next page, when a site asks for it |
| `src/report.js` | Builds the report, Markdown, JSON and the issue links, and reads site details |
| `src/widget.js`, `src/editor.js`, `src/styles.js` | The dialog, the screenshot editor and their styles |
| `src/strings.js` | Every text the dialog shows, with its name |
| `src/zip.js`, `src/environment.js`, `src/dom.js` | Zip writer, browser details, a small element helper |
| `src/index.js`, `src/script.js` | `init`, and the script-tag entry that reads data attributes |
| `dist/` | The built files you put on a site |
| `index.html` | The demo page that GitHub Pages serves |
| `docs/` | The documentation site. The diagrams are in `docs/diagrams` |
| `test/` | Unit tests (`*.test.js`), browser tests (`*.spec.js`) and their fixtures |
| `build.mjs`, `serve.mjs` | The build script and the local server for the demo and tests |

### What the tests stand in for

- **Screen capture.** The browser's own "choose what to share" prompt cannot be driven by a test, so the tests replace it with a made-up video stream. Try "Capture screen" by hand after changing that code.
- **GitHub, GitLab and other trackers.** No issue is ever opened and no tracker is contacted. The tests check the link that would be opened.
- **Your endpoint.** `onSubmit` is called with a test function. `serve.mjs` is only a local file server with a few fixed test responses, not something to deploy.
- **Clipboard.** Reading the clipboard back is checked in Chromium only, because the other browsers do not let a test do that.

## Licence

[MIT](LICENSE)
