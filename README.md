# CTS-Live — Deno Deploy

The existing Express HTTP server and `ws` WebSocket endpoint run under Deno's
Node compatibility layer. The React UI is built with Vite and served from `dist`.
This is a **dynamic application**, not a static-only Vite deployment.

## Local verification

With Deno 2.9.6 (the locally verified build runtime):

```sh
deno install --allow-scripts --frozen --minimum-dependency-age=0
deno task build
deno task test
deno check server.ts
# Optional full application TypeScript check:
deno run -A npm:typescript@^7.0.2/tsc --noEmit
# Start the production server; Ctrl-C to stop:
deno task start
```

`start` sets `NODE_ENV=production`; the default port is 3000 (`PORT` overrides
it). Tests start an isolated production child process on port 3108, clear its
environment/default key, and stop it afterward. Run the build before the tests.
The Deno tests are checked by `deno test`, separately from the application
`tsconfig.json`.

`deno.lock` pins the dependency graph; the config enables frozen-lockfile
checking and automatic `node_modules` installation. The Vite task deliberately
uses the same version range as `package.json`, so it resolves through the locked
specifier rather than an unpinned `npm:vite` wildcard. For intentional dependency
updates only, run `deno install --frozen=false --allow-scripts
--minimum-dependency-age=0` and review the resulting lockfile before committing.
`--minimum-dependency-age=0` permits the recently published Google SDK; it is not
a replacement for reviewing dependencies. Do not commit `node_modules`, `dist`,
or `.env` files; the existing `.gitignore` excludes them.

### Deno 2.5 compatibility caveat

The production HTTP server and all eight HTTP/WebSocket regression steps were
also verified locally on Deno **2.5.6**. However, the locked Vite **8.4.1** build
fails on that version because its `node:util` does not export `parseEnv`.
The same build succeeds on Deno **2.9.6**. Use a build runtime with that API;
check the actual Deploy build logs/runtime rather than assuming an older
runtime mentioned in documentation is sufficient. This repository does not
shim Node APIs or downgrade the Vite/plugin dependency stack. A successful local
build on 2.9.6 alone does not prove the hosted build will succeed.

## GitHub-linked deployment (new Deno Deploy)

Use [console.deno.com](https://console.deno.com/) and link the GitHub repository
`goldenhawksu/CTS-Live`. Configure the app as follows:

| Setting | Value |
| --- | --- |
| App directory | Repository root |
| Framework preset | No Preset |
| Install command | `deno install --allow-scripts --frozen --minimum-dependency-age=0` |
| Build command | `deno task build` |
| Runtime | Dynamic |
| Entrypoint | `server.ts` |
| Runtime arguments | Empty |
| Runtime working directory | Repository root/default |
| Environment variable | `NODE_ENV=production` in Production and Development/preview contexts |
| Default upstream key | Do **not** set `GEMINI_API_KEY` for BYOK deployment |

Deploy executes the entrypoint directly, not `deno task start`, so setting
`NODE_ENV=production` in the runtime contexts is essential. Otherwise the server
tries to load Vite's development middleware. Keep `dist` in the build artifact,
not in git. The Express server serves the UI and `/api/*`; `ws` handles
`/ws/live`. Do not select static-only `dist` hosting: that would omit the API and
WebSocket backend.

After the linked build succeeds, inspect its actual production URL and verify:

- `/api/health` returns `ok: true` and `hasApiKey: false`.
- `/` and its bundled assets load, and a client-side route serves the SPA.
- A real WebSocket connection to `wss://<your-domain>/ws/live` upgrades;
  invalid JSON receives an error, and `{"type":"stop"}` receives
  `{"type":"closed","reason":"user_stopped"}`.

Consult the current [Deploy setup](https://docs.deno.com/deploy/getting_started/)
and [build configuration](https://docs.deno.com/deploy/reference/builds/)
documentation if dashboard labels change.

## BYOK operation and verification limits

The custom upstream/key UI is unchanged. With no server default key, users must
enable the custom upstream option, enter an HTTPS Gemini-compatible Base URL
(for Google, `https://generativelanguage.googleapis.com`), and provide their own
API key. The server validates and proxies their requests; no key is embedded in
the frontend build by this adaptation. Only use this with a service/operator
you trust: a key entered in the UI is sent to this application's backend.

There is no added login or application access control. Missing/invalid local
configuration returns an error instead of using a shared server key. The
credential-free tests verify HTTP serving, protocol validation and stop flows;
they **do not** verify any default model's availability, upstream Live/audio,
microphone capture, or translation. Those need separate HTTPS browser and
upstream-key acceptance testing.
