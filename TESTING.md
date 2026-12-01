# TESTING

## What was verified, and what was not

The instructions of the project forbid installing the dependencies and running
anything locally. So:

| Check | Status |
|---|---|
| `npm install` | **not run** (forbidden) |
| `npm run build` (browserify) | **not run** (forbidden) |
| `npm run lint` (standardx) | **not run** (forbidden) — the code follows the style of the repository |
| `npm test` (ava) | **not run** (forbidden) — the tests are written, they run in CI |
| Manual test in a browser | **not run** (forbidden) |
| Syntax of every new file | checked with `node --check` |
| JSON of the locales, of `providers.json` and of the manifest | checked with `JSON.parse` |

The unit tests are pure (no DOM, no network) and can be run with:

```bash
cd packages/web && npm test
```

## Unit tests

| File | What is tested |
|---|---|
| `packages/web/src/ai/commands.test.js` | the slash command parser: aliases, chains, quotes, multi line, unknown commands, suggestions |
| `packages/web/src/ai/codeBlock.test.js` | the extraction of the fenced code blocks |
| `packages/web/src/ai/splice.test.js` | the targeted edit: finding a function and replacing it |
| `packages/web/src/ai/image.test.js` | the math of the image downscale and the token estimate |
| `packages/web/src/ai/pipeline.test.js` | the role pipeline, with a mocked provider |
| `packages/web/src/ai/adapters/adapters.test.js` | the request and the response of the three adapters (recorded fixtures, no network) |
| `packages/web/src/ai/proxyAllowlist.test.js` | the allowlist of the proxy (hosts, private addresses, https) |
| `packages/web/src/ui/diff/lineDiff.test.js` | the line diff |

The allowlist of the proxy is tested from `packages/web/src/ai/proxyAllowlist.test.js`,
because it loads `api/allowlist.cjs` (the Edge function imports the same file).

## Manual test script (360 px viewport)

Use the browser device mode, 360 × 740, and the touch simulation.

### 1. The shell

1. The application loads: the viewer, the header and the bottom bar
   (`View`, `Code`, `Params`, `AI`, `More`) are visible.
2. The starter project (a drone) is loaded and rendered.
3. The HUD shows the render time, the number of polygons and the size of the
   model.

### 2. Save and render

1. Tap **Code**, change a value in the code: the dot of the unsaved changes
   appears on the Save button.
2. Tap **Render**: the design is re-evaluated, the dot disappears.
3. Tap **Save**: a toast says *Saved*, and the version appears in the version
   history of the project.
4. Press `Ctrl+S` (or `Cmd+S`): the same as Save and render.

### 3. Quality

1. Tap **More**, change the quality to *draft*: the render is faster.
2. Set a custom quality with the slider: the value is used.
3. Export: the geometry is re-evaluated at full quality before the file is
   written (the export sheet says so).

### 4. Projects

1. Tap **Projects**: the sheet lists the projects.
2. Create a project, rename it, duplicate it, export it, delete it.
3. Open a version, compare it with the current code (the diff), restore it.
4. Close the browser and open it again: the last project is there, with its
   code and its parameters.

### 5. The AI providers

1. Tap **AI**, then **Providers**.
2. Paste a key for a provider, tap **Test connection**: the status says that
   the connection works.
3. Add a custom provider (a name, a base URL, an adapter): it appears in the
   list, and it can be used in the chat.
4. The keys are in the browser only: they are never sent to the server, except
   to the provider itself (or to the proxy, which only forwards them).

### 6. The chat

1. Type `make a drone` and tap **Send**: the answer streams in the bubble, with
   the name of the provider and of the model.
2. Type `/` : the chip row appears with the commands and the aliases. Tap a
   chip: it is inserted in the input.
3. Type `/help` : the list of the commands.
4. Type `/gemini make a small drone` : the request goes to Gemini.
5. Type `/gemini describe it /nvidia now write the code` : the chain runs the
   two providers in order, the second one receives the answer of the first one.
6. Type `/quality draft` : the quality changes. `/param length=300` : the
   parameter changes. `/render` and `/save` : the same as the buttons.
7. Attach a photo (the `+` button): the image is compressed and sent to the
   providers which support the images.
8. Tap **Send screenshot to AI** in the *More* panel: the view of the viewer is
   attached to the next request.

### 7. Apply and undo

1. Ask for a design, with *Auto apply* off: the code block shows **Apply**,
   **Apply + Render**, **Diff** and **Copy**.
2. Tap **Diff**: the difference with the current code is shown.
3. Tap **Apply + Render**: the code is replaced, the design is rendered, and a
   version named *before AI* is saved.
4. Type `/undo`: the previous code is back. `/redo` goes forward again.
5. Ask for a design which does not run (for example *write a script with a
   syntax error*): the error is shown, the fixer is called twice at most, and
   the error is displayed when the fix does not work.

### 8. The extras

1. **More → Screenshot**: a PNG of the viewer is downloaded.
2. **More → Export...**: the export sheet lists the formats; **Share** uses the
   share sheet of the phone when it is available.
3. **Code → Snippets**: a snippet is inserted at the cursor.
4. **AI → Prompts**: a prompt of the library is inserted in the input.
5. **Params → Presets**: the current values are saved under a name, and loaded
   again later.
6. An error in the script shows the error panel, with the line number and the
   **Ask AI to fix** button.
7. The application can be installed on the home screen; it works offline
   (the editor and the rendering), the AI requests need a connection.

### 9. The offline mode

1. Install the application (or open it once, with the service worker
   registered).
2. Switch the network off, reload: the application loads and the design is
   rendered.
3. The requests to the AI providers fail with a clear message (they are never
   cached).

## Accessibility

- every button has a label (text or `aria-label`);
- the touch targets are at least 44 px on mobile;
- the colors of the panels have a sufficient contrast;
- the focus is visible (the default outline of the browser is kept).
