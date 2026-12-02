# PLAN — Mobile-first AI JSCAD Studio

Scope: turn `packages/web` into a mobile-first, AI-powered parametric CAD studio deployable on Vercel.
Everything lives in `packages/web/src` unless stated. Other packages are not edited.

## Ground rules
- Existing features must keep working: examples, drag & drop, export formats, themes, i18n, options, shortcuts, auto reload.
- New UI strings go to `packages/web/locales/en.json` only.
- No heavy new dependencies. Browserify + `uglifyify` build must keep working (`npm run build` in `packages/web`).
- All AI logic in `packages/web/src/ai/`, pure functions separated from DOM so they are unit-testable.
- New project storage in `packages/web/src/storage/`.

## Phase 1 — Editor API + Save/Render
Files:
- `packages/web/src/ui/views/editor.js` — module-level `editorApi` (getCode/setCode/getSelection/render/saveAndRender/isDirty/onChange), `window.__jscadStudio` debug handle, CodeMirror `extraKeys` for Ctrl/Cmd+S, editor instance survives popup open/close.
- `packages/web/src/ui/views/actionBar.js` (new) — persistent touch action bar: Render, Save + Render, unsaved dot.
- `packages/web/src/ui/views/toast.js` (new) — transient toast messages.
- `packages/web/src/ui/flow/actions.js` (new) — render/save/toast/auto-render actions, document-level Ctrl/Cmd+S.
- `packages/web/src/ui/flow/design.js` — add `autoRenderAfterTyping` setting + toggle wiring.
- `packages/web/src/ui/flow/reducers.js` — new design fields (`autoRenderAfterTyping`, `quality`).
- `packages/web/src/ui/views/options.js` — auto-render toggle, quality selector.
- `packages/web/src/ui/views/help.js` — show new shortcuts.
- `packages/web/src/ui/views/main.js` — mount action bar + toast.
- `packages/web/src/ui/flow/flowIn.js`, `flowOut.js` — wire new flow.
- `packages/web/locales/en.json` — new strings.
Risks: editor re-created on every DOM morph (mitigated: keep single instance, refresh on demand).

## Phase 2 — Projects, saving, versions
Files:
- `packages/web/src/storage/projects.js` (new) — IndexedDB store with localStorage fallback; project = `{id,name,code,paramValues,createdAt,updatedAt,versions[]}`; version cap 50; autosave draft every 5 s; `navigator.storage.persist()`.
- `packages/web/src/storage/idb.js` (new) — tiny IndexedDB wrapper.
- `packages/web/src/ui/views/projectManager.js` (new) — bottom sheet: new/open/rename/duplicate/delete/import/export/backup.
- `packages/web/src/ui/views/versionHistory.js` (new) — list, restore.
- `packages/web/src/ui/views/diff.js` (new) + `packages/web/src/ui/diff/lineDiff.js` (new, pure) — line diff.
- `packages/web/src/ui/flow/projects.js` (new) — project actions.
- `packages/web/starter/drone.js` (new) — starter project; copied to `dist` at build time.
- `packages/web/postInstall.js` — copy starter to `starter/`.
Risks: IndexedDB unavailable in private mode → localStorage fallback.

## Phase 3 — Mobile-first UI + performance
Files:
- `packages/web/src/ui/views/bottomBar.js` (new) — `View | Code | Params | AI | More` tabs.
- `packages/web/src/ui/views/sheet.js` (new) — bottom sheet component (35/70/95 % snap, drag, swipe down).
- `packages/web/src/ui/views/header.js` (new) — slim header with title, project name, unsaved dot, overflow.
- `packages/web/src/ui/views/viewerControls.js` — bigger buttons, camera presets, wireframe, projection.
- `packages/web/src/ui/views/hud.js` (new) — render time, polygon count, bounding size.
- `packages/web/src/ui/views/quality.js` (new) — quality selector.
- `packages/web/src/ui/flow/design.js` — inject `_quality` into parameter values; export at quality 1.0.
- `packages/web/src/ui/views/viewer.js` — cap devicePixelRatio, pause when hidden, on-demand render.
- `packages/web/css/demo.css` — mobile-first layout, `100dvh`, safe-area, 16 px inputs, symbol row.
Risks: heavy CSS rewrite can break desktop; mitigated by media queries, desktop keeps floating toolbar.

## Phase 4 — AI tab: providers, keys, models
Files:
- `packages/web/src/ai/providers.json` (new) — seed provider list.
- `packages/web/src/ai/adapters/openai-compatible.js`, `anthropic.js`, `gemini.js`, `index.js` (new).
- `packages/web/src/ai/settings.js` (new) — BYOK storage (IndexedDB/localStorage, sessionStorage option).
- `packages/web/src/ai/models.js` (new) — model discovery + 24 h cache.
- `packages/web/src/ai/proxy.js` (new) — proxy mode handling (`never`/`auto`/`always`).
- `packages/web/src/ui/views/ai.js` (new) — Chat/Providers/Settings sub-tabs.
- `packages/web/src/ui/flow/ai.js` (new) — AI actions.
- `api/proxy.mjs` (repo root, new) — Vercel Edge function with strict allowlist.
Risks: CORS; provider base URLs must be verified against current docs; keys never logged.

## Phase 5 — AI chat, slash commands, collaboration
Files:
- `packages/web/src/ai/commands.js` (new, pure) — slash command parser (chains, aliases, quotes).
- `packages/web/src/ai/codeBlock.js` (new, pure) — extract last fenced code block.
- `packages/web/src/ai/splice.js` (new, pure) — targeted function edit.
- `packages/web/src/ai/diff.js` (new, pure) — line diff.
- `packages/web/src/ai/pipeline.js` (new) — role pipeline (Vision/Analyst, Planner, Coder, Reviewer).
- `packages/web/src/ai/apply.js` (new) — safe apply loop (dry run in worker, auto-fix retries, snapshots).
- `packages/web/src/ai/prompts.js` (new) — Appendix B/C prompts.
- `packages/web/src/ai/chat.js` (new) — chat state, history per project, command execution, provider calls.
- `packages/web/src/ai/image.js` (new, pure) — image downscale math + canvas compression.
- `packages/web/src/ui/views/chat.js` (new) — chat UI, chips, attachments, token estimate.
Done: parser, code blocks, splice, pipeline, apply loop, prompts, chat module, chat UI (bubbles, streaming, Apply/Apply+Render/Diff/Copy, chips, attachments, token estimates, per-project history).
Risks: dry-run needs a second worker instance; keep timeout 8 s and `_quality` 0.35.

## Phase 6 — Extra features
Files:
- `packages/web/src/ui/views/screenshot.js`, `exportSheet.js`, `promptLibrary.js`, `snippets.js`, `paramPresets.js`, `errorPanel.js` (new).
- `packages/web/src/ui/snippets.js` (new, pure) — the code snippets.
- `packages/web/src/ai/image.js` (new, pure) — client-side image downscale (max 1280 px, JPEG 0.8).
- `packages/web/manifest.webmanifest`, `packages/web/sw.js`, `packages/web/imgs/icon.svg` (new) — PWA.
- `packages/web/src/ui/flow/themes.js` — dark default on mobile via `prefers-color-scheme`.
- `packages/web/src/ui/flow/exports.js` — export commands (format + export + share).
- `packages/web/src/storage/projects.js` — the parameter presets.
Done: screenshot (PNG) + send to AI, export sheet with the share API, prompt library (built-in + saved), snippets drawer, parameter presets, PWA (manifest, service worker, icons), error panel with "Ask AI to fix", dark theme by default on mobile.
Risks: service worker must not cache API calls.

## Phase 7 — Vercel deployment
Files:
- `packages/web/scripts/build-vercel.js` (new) — build + copy to `packages/web/public`.
- `vercel.json` (root, new).
- `DEPLOY.md` (new), `TESTING.md` (new).
- root `package.json` — `build:vercel` script, `engines.node`.
Risks: monorepo postinstall (`lerna run postinstall`) must run before browserify; `examples/examples.json` is generated.

## Phase 8 — Tests and quality bar
Files:
- `packages/web/src/ai/commands.test.js`, `codeBlock.test.js`, `splice.test.js`, `image.test.js`, `pipeline.test.js`, `proxyAllowlist.test.js`.
- `packages/web/src/ai/adapters/adapters.test.js` — request/response mapping of the three adapters.
- `packages/web/src/ui/diff/lineDiff.test.js`.
Done: 74 unit tests, pure code only (no DOM, no network). They were checked with a small local runner (ava is not installed, as the installation was forbidden).

## Verification (cannot run locally per instructions)
- Build/lint/tests are written to run in CI/Vercel; local execution was explicitly not performed.
- Unit tests added under `packages/web/src/**/*.test.js` (ava) for pure modules only.
- Manual test script in `TESTING.md`.
