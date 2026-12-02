# DEPLOY

The studio is a static application (HTML + CSS + one JavaScript bundle) with one
optional serverless function: the proxy for the AI providers.

Everything is built by `npm run build:vercel`, at the root of the repository.

## What the build does

`packages/web/scripts/build-vercel.js`:

1. copies the examples (`packages/web/examples/` + `examples/examples.json`) when
   they are missing — the application imports `examples/examples.json` at build
   time, so this step is mandatory;
2. runs `npm run build` in `packages/web` (browserify + uglifyify) which writes
   `dist/jscad-web.min.js`;
3. assembles `packages/web/public` with:
   `index.html`, `demo.html`, `css/`, `dist/`, `fonts/`, `imgs/`, `locales/`,
   `data/`, `examples/`, `starter/`, `manifest.webmanifest` and `sw.js`.

## Vercel: import the repository

| Setting | Value |
|---|---|
| Framework Preset | **Other** |
| Root Directory | *(leave empty — the repository root)* |
| Install Command | `npm install` |
| Build Command | `npm run build:vercel` |
| Output Directory | `packages/web/public` |
| Node.js Version | **24.x** (also set in `package.json`, `engines`) |

Everything is also written in `vercel.json`, so the settings above are the
defaults: only the Root Directory has to be checked in the dashboard.

### Why the root directory

`api/proxy.mjs` is an Edge Function at the root of the repository. Vercel only
serves the functions of the root directory, so the repository root must be the
project root.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `PROXY_EXTRA_HOSTS` | no | Comma separated list of extra hosts which the proxy may call, for a custom provider. Example: `my-provider.example.com` |

No API key is needed on the server: the keys of the providers stay in the
browser. The proxy only forwards the request.

## The proxy

`api/proxy.mjs` is an Edge Function (`export const config = { runtime: 'edge' }`).

- the target URL is sent in the `x-target-url` header;
- only `https` is allowed;
- the private and local addresses are blocked (`localhost`, `127.0.0.0/8`,
  `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`,
   `.local`, `.internal`);
- the host must be one of the hosts of `packages/web/src/ai/providers.json`, or
  one of `PROXY_EXTRA_HOSTS`;
- the body is limited to 10 MB and the request to 120 s;
- nothing is logged and nothing is stored.

### Test the proxy

```bash
# a host which is not allowed : 403
curl -i -X POST https://<your-deployment>/api/proxy \
  -H 'x-target-url: https://example.com/v1/chat/completions' \
  -H 'content-type: application/json' \
  -d '{}'

# a private address : 403
curl -i -X POST https://<your-deployment>/api/proxy \
  -H 'x-target-url: http://127.0.0.1:8080/' \
  -d '{}'

# an allowed host : the answer of the provider (401 without a valid key)
curl -i -X POST https://<your-deployment>/api/proxy \
  -H 'x-target-url: https://generativelanguage.googleapis.com/v1beta/models' \
  -H 'x-goog-api-key: <your key>' \
  -d '{}'
```

The same checks are unit tested (`api/allowlist.test.js`), without a network.

## The diagnostics of the studio

The application displays its own errors: every uncaught error, every rejected
promise and every failure of a view is shown on the screen, with a button to
copy the report. The errors are also collected in `window.__JSCAD_ERRORS__`.

Two options are available in the address bar:

| Option | Effect |
|---|---|
| `?debug=1` | the console of the browser is opened (eruda, from the CDN) and every error is displayed, even after the application is ready |
| `?safe=1` | the service worker and the caches are removed, and the saved projects are ignored for this session (nothing is deleted) |

Use `?safe=1` when the application shows a blank page: the most common cause is
an old version of the application, kept in the cache of the browser.

## The smoke test

The smoke test loads the application in a real browser (Chromium), in the
conditions which used to show a blank page : a small screen and a dark theme.
It checks that the application is displayed, that the text of the panels is
readable (the contrast is computed) and that no error was reported.

```bash
npm install --no-save playwright
npx playwright install chromium
npm run build:vercel
npx serve packages/web/public -l 3000 &
npm run test:smoke -- --url http://localhost:3000 --screenshot smoke-test.png
```

The test is also run by the GitHub workflow (`.github/workflows/node.yml`), in
the `smoke` job.

## Locally

The instructions of the project forbid installing or running anything locally,
so the build was **not** executed here. To reproduce it on a machine with Node
24.x and npm:

```bash
npm install                 # the postinstall copies the examples
npm run build:vercel        # the static output lands in packages/web/public
npx serve packages/web/public
```

Then open `http://localhost:3000`. The proxy can be tested with `vercel dev`
(if the Vercel CLI is installed) or with the unit tests of the allowlist.
