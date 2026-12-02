# MASTER PROMPT — Mobile-first AI JSCAD Studio (fork of OpenJSCAD.org)

You are working inside my fork of the OpenJSCAD.org monorepo. Goal: turn the web app in `packages/web` into a **mobile-first, AI-powered parametric CAD studio** that I deploy on **Vercel**. I use a phone, so every feature must work with touch, a small screen and a weak GPU.

Read this whole file first. Then:
1. Explore the repo and write `PLAN.md` (files you will touch, risks, order).
2. Implement **phase by phase** (Section 2 to 8). After each phase: run the build, fix errors, then `git commit -m "phase N: ..."`.
3. Do not stop to ask questions. If something is ambiguous, pick the simplest option, write the decision in `DECISIONS.md`, and continue.
4. At the end, print a checklist of what works and what is untested.

---

## 0. Verified facts about this repo (do not re-discover, but do confirm)

- npm workspaces + lerna monorepo. The app is `packages/web` (`@jscad/web`). Other packages (`core`, `modeling`, `regl-renderer`...) should NOT be edited unless unavoidable. Prefer hooks inside `packages/web/src`.
- Bundler: **browserify** (`npm run build` in `packages/web` -> `dist/jscad-web.min.js`, uses `uglifyify`). Entry: `src/index.js`. Page: `demo.html` + `css/demo.css` + `css/style.css`.
- Architecture: reactive streams (`most`), `nanohtml` templates, side effects in `src/sideEffects/*` (sources/sinks), flows in `src/ui/flow/*` (`flowIn.js`, `flowOut.js`, `design.js`, `reducers.js`, `tools.js`, `shortcuts.js`...), views in `src/ui/views/*` (`main.js`, `toolbar.js`, `editor.js`, `options.js`, `io.js`, `designParameters.js`, `viewer.js`...).
- Editor = CodeMirror 5 inside a popup `#editor` (`src/ui/views/editor.js`). The wrapper has `onkeydown/onkeyup = e.stopPropagation()`, so global shortcuts never reach it: any shortcut for the editor must be added in CodeMirror `extraKeys`.
- Today the editor only renders on **Shift+Enter**, which does `editorCallbackToStream.callback({ type: 'read', id: 'loadRemote', data: fileTree })` with a single fake file `/changes.js`. There is **no save at all** (no button, no Ctrl+S).
- Geometry is evaluated in a web worker (`@jscad/core` `evaluation.rebuildGeometryWorker`). Params reach `main(params)` via `getParameterValuesFromUIControls` (see `src/ui/flow/design.js`). Settings persist through `src/sideEffects/localStorage`.
- `src/ui/views/examples.js` requires `packages/web/examples/examples.json`, which is **generated** by `postInstall.js` (copies `packages/examples`, folder is gitignored). The Vercel build MUST run it before browserify.
- `demo.html` has a `beforeunload` handler that always prompts. Remove it (awful on mobile); replace with a prompt only when there are unsaved changes.
- `src/index.js` auto-clicks `#example1-1` after 200 ms. Replace with: load last opened project, else the starter project (Section 3).
- `viewer.js` multiplies canvas size by `window.devicePixelRatio` (heavy on phones).
- The repo uses `standardx` lint style (no semicolons, 2 spaces). Tests use `ava` (`src/**/*.test.js`).

Constraints:
- Keep ALL existing features working: examples menu, drag and drop, export formats, themes, i18n, options, shortcuts, auto reload.
- Add new UI strings to `locales/en.json` only (other languages fall back to English).
- No heavy new dependencies. If `uglifyify` fails on modern syntax (async, `?.`, `??`, spread), replace it with `terser`/`esbuild` minify but keep `npm run build` and the output filename.
- All new AI code lives in `packages/web/src/ai/` (pure functions separated from DOM so they are unit-testable).

---

## 1. Editor API (small refactor that every later phase uses)

In `editor.js` expose a module-level API (no globals on `window` except a debug handle `window.__jscadStudio`):

~~~js
editorApi = {
  getCode(), setCode(code, {silent}), getSelection(),
  render(),            // evaluate current editor code only. NO save.
  saveAndRender(),     // persist project, then render
  isDirty(), onChange(cb)
}
~~~

`render()` reuses the existing `loadRemote` path with the editor text. Make sure the editor instance survives popup open/close and that `setCode` also refreshes CodeMirror.

---

## 2. PHASE 1 — Save and Render buttons

1. A persistent **action bar** with big touch buttons (min 44x44 px):
   - **Render** (play icon): evaluates the current code only. Does NOT save.
   - **Save + Render** (disk icon): saves the project (Section 3), then renders.
   - A small **unsaved dot** on the Save button when `isDirty()`.
2. Keyboard: `Shift+Enter` = Render (keep). `Ctrl/Cmd+S` = Save + Render, with `preventDefault` (bind in CodeMirror `extraKeys` AND at document level when editor is not focused). Show both shortcuts in the Help popup.
3. Toast feedback: "Saved", "Rendered in 1.2 s", "Error: ..." (errors also go to the existing status area).
4. Keep the existing "auto reload" checkbox; add an **Auto-render after typing stops (1.5 s)** toggle in Options, default OFF (battery and lag on mobile).
5. Remove the text "Press shift + enter to render!" from the editor and replace with the buttons.

---

## 3. PHASE 2 — Projects, saving, versions

Storage: IndexedDB (fallback to localStorage). Wrap in `src/storage/projects.js`.

- Project = `{ id, name, code, paramValues, createdAt, updatedAt, versions[] }`.
- **Project manager** (bottom sheet): new, open, rename, duplicate, delete, import `.js`, export `.js`, export/import all as `.json` backup.
- **Starter project**: if I put a file at `packages/web/starter/drone.js`, load it as the default first project (copy it into `dist` at build time). If the file is missing, use a small parametric example.
- **Version history**: on every Save and before every AI apply, push a snapshot (cap 50, label such as "manual save" / "before AI: <prompt>"). UI: list, diff view (simple line diff, implement by hand, no big lib), restore, Undo/Redo for AI applies.
- Autosave a draft every 5 s to a separate key so a crash or tab kill never loses work. On start, if a draft is newer than the saved version, offer "Restore draft".
- Use `navigator.storage.persist()` and tell the user if storage is not persistent.

---

## 4. PHASE 3 — Mobile-first UI and performance

### 4.1 Layout (target width 360 px, portrait first)
- Replace the floating toolbar with a **bottom tab bar**: `View | Code | Params | AI | More`. Only one main panel at a time; viewer is always the base layer.
- Panels are **bottom sheets** (drag handle, snap at 35% / 70% / 95% height, swipe down to close). `Code` can also be fullscreen.
- Use `100dvh`, `env(safe-area-inset-*)`, `touch-action` correctly, `overscroll-behavior: contain`, and `font-size >= 16px` on every input/textarea (stops iOS zoom).
- Header: slim (title + project name + unsaved dot + overflow menu). Move load project, export, themes, language into `More`.
- Landscape and desktop: sheets become a resizable side panel; keep desktop usable.
- Code editor on mobile: larger font (setting 12 to 20 px), line wrapping toggle, a **symbol row** above the keyboard (`{ } ( ) [ ] ; , . = => " ' + - * / < >` and Undo/Redo/Tab), `autocapitalize=off autocorrect=off spellcheck=false`.
- Parameters panel: sliders large enough to drag; number input beside each slider; collapsible groups; "Reset to defaults"; "Apply" button when instant update is off.
- Viewer controls: bigger buttons, one-finger rotate, two-finger pan/zoom (already in `most-gestures`, verify), double tap = fit to view. Buttons: fit, top/front/side, wireframe, grid/axes, perspective/ortho.

### 4.2 Resolution / Quality (so it doesn't lag)
JSCAD primitives take a `segments` option, so quality must be controllable from outside the script:

1. Add a **Quality selector** in the action bar or Options: `Draft (0.35) | Medium (0.6) | High (1.0) | Custom slider (0.2 to 1.5)`. Persist it. Default on touch devices: Draft.
2. Inject a reserved param `_quality` (number) into the object passed to `main(params)` (do it on the web side before the message reaches the worker, e.g. in `design.js` where parameter values are collected; if you must touch `packages/core/src/code-evaluation/rebuildGeometryCli.js` (it calls `rootModule.main(parameters.parameterValues)`), confirm with `npm ls @jscad/core` that the workspace copy is the one actually bundled). Hide `_quality` from the parameters UI.
3. Scripts should scale segments like `const seg = Math.max(8, Math.round(32 * (params._quality ?? 1)))`. All AI-generated code must follow this rule (see Appendix B). Existing scripts with a `resolution` param keep working.
4. **Export always re-evaluates at quality 1.0** (or a chosen "Export quality") before producing STL/OBJ/etc., then restores the preview quality.
5. Show last render time and triangle/polygon count in a tiny HUD. If render time exceeds 4 s on Draft, show a hint: "Lower quality or reduce boolean ops".
6. Viewer performance: cap `devicePixelRatio` to 1.5 on mobile (setting "Sharp rendering" to use full ratio), pause rendering when the tab is hidden, render on demand (not a constant loop) if the renderer allows it, optional "Low-power mode" (no shadows/antialias).
7. Worker: show a **Cancel render** button while evaluating; keep the existing timeout option (`solidsTimeOut`) and expose it as "Max render time".

---

## 5. PHASE 4 — AI tab: providers, keys, models

New bottom tab **AI** with 3 sub-tabs: `Chat | Providers | Settings`.

### 5.1 Provider system (data-driven)
`src/ai/providers.json` (seed list in Appendix A) + user-defined custom providers. Each provider:

~~~json
{
  "id": "gemini", "name": "Google Gemini", "adapter": "gemini",
  "baseUrl": "https://generativelanguage.googleapis.com/v1beta",
  "keyUrl": "https://aistudio.google.com/apikey",
  "free": "free tier", "vision": true, "proxy": "auto",
  "aliases": ["gemini", "g", "google"]
}
~~~

Three adapters in `src/ai/adapters/`, all with the same interface
`chat({ model, messages, images, system, temperature, signal, onToken }) -> { text, usage }` (streaming via SSE/ReadableStream, with non-stream fallback):
- `openai-compatible` (OpenAI, OpenRouter, NVIDIA NIM, xAI Grok, Groq, Cerebras, Mistral, DeepSeek, Together, GitHub Models, Hugging Face router, SambaNova, custom endpoints incl. Ollama/LM Studio). Images as `image_url` data URIs.
- `anthropic` (`/v1/messages`, headers `x-api-key`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true` for direct calls; images as base64 blocks).
- `gemini` (`:streamGenerateContent`, images as `inlineData`, system as `systemInstruction`).

Requirements:
- **Models are fetched live** from each provider's models endpoint ("Refresh models" button), cached 24 h, searchable, with badges: `FREE` (e.g. OpenRouter `pricing.prompt == 0` or `:free` suffix; provider-level free tier flag), `VISION`, context size if provided. The user can also type any model id manually.
- **"Add custom provider"** form: name, base URL, adapter type, API key, model id, extra headers. This is how I add any new provider without code changes. Also **import/export providers.json**.
- Per provider: enable switch, API key field (password type, show/hide, paste button), "Test connection" (tiny request), default model, "Get a key" link to `keyUrl`, last test status.
- Before hardcoding any base URL, header or "free" claim, **verify it against the provider's current official docs** (use web search / Context7 if available). Free tiers change; label them "free tier (limits apply)" and never promise they are free.

### 5.2 Keys and privacy (BYOK, no backend storage)
- Keys are stored only in the browser (IndexedDB/localStorage). Option "Remember keys" ON/OFF (OFF = sessionStorage). Never log keys, never put them in URLs, never send them anywhere except the chosen provider (or via the proxy below).
- Settings: "Export encrypted backup" (WebCrypto AES-GCM with a passphrase) is a nice to have; "Clear all keys" button is required.
- Show a one-time notice: "Keys stay in your browser. With the proxy enabled, requests pass through your own Vercel function without being stored."

### 5.3 Vercel proxy (needed because many APIs block browser CORS)
Create `api/proxy.mjs` at the **repo root** (Vercel Edge function; verify the current Vercel Edge/streaming syntax in the docs). Behavior:
- Client sends `POST /api/proxy` with headers `x-target-url` (full provider URL) and the provider's own auth headers; body is forwarded as-is; response is **streamed back** unchanged.
- **Strict allowlist** of hostnames built from `providers.json` (+ a `PROXY_EXTRA_HOSTS` env var for custom hosts). Reject everything else with 403 (prevents SSRF and open proxy abuse). Block private IP ranges and `localhost`. Only allow `https`.
- Strip cookies/forwarding headers, no logging of bodies or auth headers, size limit, 60 s+ timeout, CORS only for own origin.
- Provider `proxy` setting: `"never"`, `"auto"` (try direct, on network/CORS failure retry via proxy), `"always"` (NVIDIA NIM defaults to always). Global toggle "Always use proxy".
- Local/LAN endpoints (Ollama etc.) must go direct from the browser (they cannot be reached from Vercel); show a note about mixed-content (https page to http LAN).
- Compress images client-side (max 1280 px longest side, JPEG q 0.8) to stay under serverless body limits.

---

## 6. PHASE 5 — AI chat, slash commands, multi-AI collaboration

### 6.1 Chat UI (mobile)
- Message list with provider badge + model name on every bubble, streaming text, copy button, "Retry", "Stop" (AbortController).
- Input bar: textarea (auto-grow), **attach image** (camera or gallery, multiple), send, and a horizontal **chip row** that appears when typing `/` (autocomplete of commands + provider aliases; tap to insert).
- Code blocks in replies show buttons: **Apply**, **Apply + Render**, **Diff**, **Copy**.
- Chat history stored per project; "Clear chat". Show approximate token count per message (chars/4 estimate) and a running session estimate.

### 6.2 Slash commands (parser in `src/ai/commands.js`, with unit tests)
~~~
/gemini <text>            run on that provider (default model)
/gemini:2.5-flash <text>  explicit model id (match by prefix, ask if ambiguous)
/nvidia /grok /claude /gpt /router /groq /mistral /deepseek ...   from provider aliases
/gemini <text> /nvidia <text>   CHAIN: segments run in order; each later segment automatically
                                receives the previous segment's output plus the original attachments
/all <text>               send in parallel to all favorite providers; show answers side by side; tap one to apply
/pipeline <text>          run the role pipeline (6.3)
/fix                      send current code + last error to the Fixer role
/undo  /redo  /clear
/render  /save            same as the buttons
/quality draft|medium|high|0.5
/param name=value         set a parameter without AI
/model                    show/choose default models
/help                     list commands
~~~
Rules: text without a slash goes to the **default target** (a single provider or the pipeline, user-selectable in Settings). Aliases are editable per provider. Unknown `/x` shows a friendly error with suggestions. Parser must handle quoted text, multi-line input and newlines inside segments.

### 6.3 Role pipeline (AIs working together)
Roles, each mapped to any provider+model in Settings (presets provided):
1. **Vision/Analyst** — gets the uploaded image(s) + my text. Output: a structured **design brief** (Appendix C): parts, proportions, relative dimensions (relative to overall length), symmetry, colors, what is hidden/uncertain.
2. **Planner** (optional) — turns the brief into a parameter list + function breakdown.
3. **Coder** — writes the JSCAD script from brief + plan using the system prompt in Appendix B.
4. **Reviewer/Fixer** — gets code + error output (and a render screenshot if the model has vision) and returns a fixed script.

Example (what I want to do): upload a drone photo, then `/gemini analyze this image and describe how to model it /nvidia write the JSCAD code from that analysis`. Equivalent one-liner: `/pipeline make this drone faster looking, more slender`.

### 6.4 Safe apply loop
1. Extract the last fenced code block from the reply.
2. **Dry run** the code in the existing worker (evaluate with default params, 8 s timeout, `_quality` 0.35). Catch syntax/runtime errors and empty geometry.
3. If it fails and "Auto-fix" is ON: send `{code, error}` to the Fixer role, max **2 retries**, then show the error to me.
4. On success: snapshot the version ("before AI: ..."), show Diff, and Apply (auto-apply optional toggle) then render.
5. **Targeted edits**: if my message names a function (`/gemini rewrite makeWing: thinner and more swept`), ask the model to return only that function and splice it into the file (match by function name); fall back to full-file replace.
6. Context sent to models: current code (if > ~12k chars, send an outline of function names + only the relevant functions), current parameter definitions and values, last error, and the screenshot only when the model supports vision.

### 6.5 AI settings
Temperature, max tokens, system-prompt override (default = Appendix B), "include current code" toggle, "auto-fix", "auto-apply", "stream", "default target", role mapping, favorites list for `/all`.

---

## 7. PHASE 6 — Extra features (do all, keep each small)

- **Viewer screenshot** button (PNG) + "Send screenshot to AI" (for visual review by the Reviewer).
- **Measure/bounding box HUD**: show X/Y/Z size in mm of the rendered model.
- **Export sheet**: STL, OBJ, AMF, 3MF, DXF, SVG, JSON using existing exporters; STL is the default; share via Web Share API when available.
- **Prompt library**: saved prompts and the Appendix B template; "Insert starter prompt: parametric drone".
- **Snippets drawer** in the Code tab: insert common JSCAD building blocks (rounded box, extrude profile, mirror, array, airfoil-like polygon).
- **Param presets**: save/load named slider sets per project ("fast", "stable").
- **PWA**: `manifest.webmanifest`, icons, service worker caching the app shell (not API calls), "Add to Home screen" friendly, works offline for editing and rendering.
- **Error panel** that shows the JSCAD error with line number and a one-tap "Ask AI to fix".
- **Theme**: keep the existing themes; add dark as the default on mobile (`prefers-color-scheme`).

---

## 8. PHASE 7 — Vercel deployment

Goal: connecting my fork to Vercel works with no manual steps.

1. Add a root script `build:vercel` that: installs/postinstalls (so `packages/web/examples/` + `examples.json` exist), runs `npm run build` in `packages/web`, copies `demo.html` to `index.html` (or make the HTML the real `index.html`), and leaves a static output folder with `index.html, css/, dist/, fonts/, imgs/, locales/, data/, examples/, starter/, manifest, sw.js`.
2. Add `vercel.json` (root): `buildCommand`, `outputDirectory` (e.g. `packages/web/public` or `packages/web`), `installCommand`, cache headers (immutable for hashed assets, no-cache for `sw.js` and `index.html`), and rewrites that keep `/api/*` working.
3. Check how the monorepo `postinstall` (`lerna run postinstall`) behaves on Vercel and make it work (Node version pinned in `package.json` `engines`).
4. Write `DEPLOY.md`: exact Vercel dashboard settings (framework: Other, root directory, build/output/install commands), env vars (`PROXY_EXTRA_HOSTS` optional), and how to test the proxy.
5. **Verify locally**: run the same build commands from a clean clone, serve the output folder (`npx serve`) and confirm the app loads, examples load, a render works, and `/api/proxy` rejects a non-allowlisted URL (use `vercel dev` if available, else unit-test the handler).

---

## 9. Quality bar and tests

- `npm run build` passes. `npm run lint` passes for files you touched (standardx).
- ava unit tests (pure code only): slash-command parser (chains, aliases, quotes, unknown commands), code-block extractor, function splice (targeted edit), proxy allowlist, provider adapters' request/response mapping (use recorded fixtures, no network), image downscale math, line diff.
- Manual test script in `TESTING.md` for a 360 px viewport: save/render buttons, quality switch, project manager, adding a custom provider, `/a ... /b ...` chain with a mocked provider, apply + undo.
- Accessibility basics: labels on all buttons, focus states, color contrast.
- Never commit API keys. Add a pre-commit grep or note in `DECISIONS.md`.

---

## Appendix A — Provider seed (`providers.json`)

Fill `baseUrl`, `keyUrl`, `adapter`, `vision`, `free`, `proxy` after verifying each in official docs today:

| id | adapter | base URL (verify) | notes |
|---|---|---|---|
| gemini | gemini | https://generativelanguage.googleapis.com/v1beta | free tier via AI Studio, vision |
| openai | openai-compatible | https://api.openai.com/v1 | paid, vision |
| anthropic | anthropic | https://api.anthropic.com/v1 | paid, vision, needs browser-access header |
| openrouter | openai-compatible | https://openrouter.ai/api/v1 | many `:free` models, 300+ models |
| nvidia | openai-compatible | https://integrate.api.nvidia.com/v1 | NIM free credits, proxy: always |
| xai | openai-compatible | https://api.x.ai/v1 | Grok |
| groq | openai-compatible | https://api.groq.com/openai/v1 | free tier, fast |
| cerebras | openai-compatible | https://api.cerebras.ai/v1 | free tier |
| mistral | openai-compatible | https://api.mistral.ai/v1 | free experiment tier |
| deepseek | openai-compatible | https://api.deepseek.com/v1 | cheap |
| together | openai-compatible | https://api.together.xyz/v1 | |
| github | openai-compatible | https://models.github.ai/inference | free with GitHub token (rate limited) |
| huggingface | openai-compatible | https://router.huggingface.co/v1 | |
| sambanova | openai-compatible | https://api.sambanova.ai/v1 | free tier |
| custom | openai-compatible | user input | Ollama, LM Studio, any new provider |

Default aliases: gemini/g, gpt/openai, claude/anthropic, nvidia/nv, grok/xai, router/or, groq, mistral, deepseek, together, gh/github, hf, cerebras, samba.

## Appendix B — System prompt for the Coder role (default, editable in Settings)

~~~text
You are an expert in JSCAD v2 (@jscad/modeling). You write ONE complete, runnable script per answer.

RULES
- Use only `require('@jscad/modeling')` (primitives, transforms, booleans, extrusions, colors, maths, measurements, geometries, utils). No external libraries, no ES module imports.
- End the file with: module.exports = { main, getParameterDefinitions }
- Units are millimetres. Orientation: long axis along X, nose to +X, Z is up.
- EVERY dimension is a parameter in getParameterDefinitions() (sliders with min/max/step/caption, checkboxes, groups). Never hardcode sizes inside part functions.
- One function per part: makeFuselage(p), makeWing(p), makeMotorPod(p), ... main(params) only assembles parts (place, mirror, colorize) and returns an array.
- Quality: scale every `segments` value with the injected `params._quality` (0.2 to 1.5, default 1): `const seg = Math.max(8, Math.round(32 * (p._quality ?? 1)))`.
- Keep boolean operations to a minimum (union of simple shapes, no subtract in loops). It must render in under 2 s on a phone at quality 0.35.
- Return colors with colorize([r,g,b], geometry) (values 0 to 1).
- Short comments for each parameter.
- If the user asks to change one part, return the complete file but keep all other functions and parameter names unchanged.
- Output format: one ```js code block with the full script, then at most 3 short bullet points. No other text.
~~~

## Appendix C — Prompt for the Vision/Analyst role

~~~text
You analyse images of objects so another AI can model them in parametric CAD (JSCAD).
Return:
1. Object summary (1 to 2 sentences).
2. Parts list. For each part: name, basic shape (revolved profile / extruded plate / box / capsule...), position relative to the overall length L (x as fraction of L, y/z offsets), size as fractions of L, symmetry (mirror Y?), color.
3. Overall proportions (length : width : height).
4. Features that are hidden or uncertain (state your assumption).
5. A suggested parameter list with sensible default values in mm for L = 900.
Be concrete and numeric. No code.
~~~
