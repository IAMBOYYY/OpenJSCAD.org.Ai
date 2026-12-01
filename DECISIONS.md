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
- The Vercel proxy is a Node-style Edge function at `api/proxy.js` using the Web `Request`/`Response` API and `export const config = { runtime: 'edge' }`.
- Proxy allowlist is built from provider base URLs plus `PROXY_EXTRA_HOSTS`; private/loopback IPs and non-HTTPS schemes are rejected.

## Phase 5
- Command parsing is a pure function in `src/ai/commands.js`, unit tested with ava.
- Chains are split on `/alias` tokens found at segment starts; quoted segments are preserved verbatim.
- Dry run uses the existing worker with `_quality` 0.35 and an 8 s timeout implemented in `src/ai/apply.js` (the worker is re-created for the dry run so the visible design is untouched).

## Phase 6
- Image downscaling math lives in `src/ai/image.js` as a pure function (dimensions + quality), the canvas work is in the DOM layer.
- PWA service worker caches the app shell only; API requests are never cached.

## Phase 7
- `build:vercel` runs the monorepo postinstall (examples + starter), builds `packages/web`, then copies the static output into `packages/web/public`.
- `vercel.json` sets `outputDirectory: packages/web/public`, `installCommand: npm install`, `buildCommand: npm run build:vercel`.
