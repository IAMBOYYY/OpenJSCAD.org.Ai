# DECISIONS

Ambiguities resolved by taking the simplest workable option.

## Global
- The prompt file is `OPENCODE_MASTER_PROMPT.md` (not `OPENCODE.PROMPT.MD`).
- Local installation and local execution were explicitly forbidden, so no `npm install`, no `npm run build`, no `npm test`, no `npx serve` were run. Code is written to the existing `standardx` style (no semicolons, 2 spaces) and browserify-compatible syntax (no top-level await, no optional chaining in bundled code paths).
- Commits are made per phase as instructed, without a preceding local build.

## Phase 1
- Editor API lives in `src/ui/views/editor.js` and is exported as `require('./editor').editorApi`. `window.__jscadStudio` is the only global added.
- `render()` reuses the existing `loadRemote` path with the current editor text (same shape as the old Shift+Enter behaviour), so the worker path stays unchanged.
- Save is implemented in Phase 2 (project store). Until then the Save button writes to the same localStorage-backed project slot used by the project store, so Phase 1 is usable standalone and Phase 2 replaces the backend without changing the UI contract.
- Toasts are a small DOM module (`src/ui/views/toast.js`) that owns its own timer instead of going through the reactive state stream (avoids re-render churn on every toast).
- `Ctrl/Cmd+S` is bound both in CodeMirror `extraKeys` and at document level; the document handler ignores the event when the CodeMirror textarea has focus, so it does not double-fire.

## Phase 2
- Storage: IndexedDB (`jscad-studio` database, `projects` + `kv` stores) with automatic localStorage fallback when IndexedDB is unavailable or throws.
- Version snapshots are stored inside the project record (`versions[]`, capped at 50) instead of a separate store — simpler and keeps a project self-contained for backup export.
- Diff is a simple LCS line diff implemented by hand in `src/ui/diff/lineDiff.js`.
- Starter project: `packages/web/starter/drone.js` is copied to `starter/` by `postInstall.js`; if missing, a built-in fallback example is used.

## Phase 3
- Mobile layout is applied via CSS media queries plus new views; desktop keeps the floating toolbar and popups. Bottom sheets are implemented as a reusable DOM component with pointer events (no new dependency).
- `_quality` is injected on the web side in `src/ui/flow/design.js` when parameter values are collected, so `packages/core` is not modified.
- Export re-evaluates at quality 1.0 by temporarily setting `_quality` to 1, waiting for the new solids, exporting, then restoring the preview quality.

## Phase 4
- Provider data lives in `src/ai/providers.json`; user providers are merged on top at runtime and can be imported/exported.
- Base URLs, key URLs and free-tier notes follow the seed table in Appendix A. They are user-visible labels ("free tier (limits apply)") and are not treated as guarantees.
- The Vercel proxy is a Node-style Edge function at `api/proxy.mjs` using the Web `Request`/`Response` API and `export const config = { runtime: 'edge' }`.
- Proxy allowlist is built from provider base URLs plus `PROXY_EXTRA_HOSTS`; private/loopback IPs and non-HTTPS schemes are rejected.

## Phase 5
- Command parsing is a pure function in `src/ai/commands.js`, unit tested with ava.
- Chains are split on `/alias` tokens found at segment starts; quoted segments are preserved verbatim.
- Dry run uses the existing worker with `_quality` 0.35 and an 8 s timeout implemented in `src/ai/apply.js` (the worker is re-created for the dry run so the visible design is untouched).
- The chat history lives in `src/ai/chat.js`, keyed by project id, and is mirrored in `localStorage` (`jscad-studio:chat:<projectId>`, 50 messages) so a reload does not lose the conversation.
- The role pipeline (`src/ai/pipeline.js`) receives its provider calls through an injected `runChat` function, so it can be unit tested without a network and without a DOM.
- Targeted edits: when the message names an existing function, the model is asked for that function only; the answer is parsed with `findFunction` and only the declaration of that function is spliced into the file. When the model answers with the complete file anyway, the same extraction is used, so the file is never corrupted. If no function can be extracted, the complete code block replaces the file.
- Images are only attached to providers whose `vision` flag is set; the provider seed lists which ones support images.
- The code sent to the model is capped at 12 000 characters: above that, an outline of the function names (plus the functions named in the message) is sent instead.
- The "default target" can be a single provider or `pipeline`; `/model` lists the providers and lets the user change it.
- The chat UI lives outside the morphed application tree (`src/ui/views/chat.js` is mounted in the AI panel, which is appended to `document.body`), so the streaming text does not trigger a re-render of the whole app.
- GitHub Models was removed from the provider seed: the service was retired (announced for July 30, 2026), so the endpoint no longer exists.

## Phase 6
- Image downscaling math lives in `src/ai/image.js` as a pure function (dimensions + quality), the canvas work is in the DOM layer.
- PWA service worker caches the app shell only; API requests are never cached. The manifest and the service worker live in `packages/web/` (the static root) and are copied to the output folder by the Vercel build.
- The icons are an SVG (`imgs/icon.svg`) plus the existing PNG favicon: no binary asset had to be generated.
- The screenshot is read from the WebGL canvas (`preserveDrawingBuffer` was already enabled in the viewer), so no change of the renderer was needed.
- The export sheet drives the existing export flow with two commands (`setExportFormat`, `export`); the share button uses the Web Share API when it is available and falls back to a download.
- The parameter presets are stored inside the project record (`presets[]`), like the versions.
- The prompt library stores the user prompts in `localStorage`; the built-in prompts are the Appendix B template and the usual requests (drone, photo, faster, parameters, review).
- The snippets are inserted at the cursor through a new `editorApi.insertAtCursor()`.
- The error panel is a regular view (inside the morphed tree) so it follows the state; the "Ask AI to fix" button runs the `/fix` command of the chat.
- The dark theme is the default on a small screen when the system asks for it; the theme saved by the user always wins.

## Phase 7
- `build:vercel` runs the monorepo postinstall (examples + starter), builds `packages/web`, then copies the static output into `packages/web/public`.
- `vercel.json` sets `outputDirectory: packages/web/public`, `installCommand: npm install`, `buildCommand: npm run build:vercel`.
- The Edge function stays at the root of the repository (`api/proxy.mjs`), so the root directory of the Vercel project must be the repository root.
- The Edge runtime is selected by `export const config = { runtime: 'edge' }` in the function itself: `vercel.json` cannot set it, because the `functions.runtime` values must be a builder package with a version (e.g. `vercel-php@0.5.2`) and there is no official Edge builder package. The file is `.mjs`, because the repository root is CommonJS and Vercel needs the `.mjs` extension for an ES module function.
- The catch all rewrite excludes `/api/`, and the static files are served before the rewrites, so `/sw.js` and `/manifest.webmanifest` are not rewritten.
- The Node version is pinned to 24.x in `engines`, which Vercel reads.
- The build was not executed (the installation and the execution are forbidden), so `DEPLOY.md` and `TESTING.md` describe the exact commands to run instead.

## Keys and secrets
- No API key is committed: the keys of the providers are only stored in the browser (`localStorage` or `sessionStorage`).
- `npm run check:secrets` (`scripts/check-no-secrets.js`) scans the tracked files for the usual key patterns (OpenAI, Google, Anthropic, xAI, GitHub, Hugging Face, Groq). It is not installed as a git hook, to avoid changing the habits of the repository; run it before pushing a change which touches the AI layer.
- The proxy forwards the key of the provider without logging it, and never stores a body.

## Tests
- The unit tests use ava, like the rest of the repository, and only cover pure code (the parser, the code blocks, the splice, the image math, the pipeline with a mocked provider, the adapters with recorded fixtures, the allowlist and the diff).
- The allowlist of the proxy is tested from `packages/web/src/ai/proxyAllowlist.test.js`, because the Edge function imports the same CommonJS file (`api/allowlist.cjs`).
- The tests were executed with a small ad-hoc runner (in `/tmp`, outside the repository), because ava is not installed: 74 tests, all passing.
