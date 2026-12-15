# CTS-静听 — Deno Deploy

Express serves the Vite-built React UI, HTTP APIs and `/ws/live` through Deno's
Node compatibility layer. Deploy as a **dynamic** application, not a static site.

## GitHub-linked deployment (new Deno Deploy)

Link `goldenhawksu/CTS-Live` at https://console.deno.com/ and configure:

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
| Environment | `NODE_ENV=production` in Production and preview contexts |
| Access control | Set `ACCESS_PASSWORD` as a server-side secret |
| Built-in upstream | Set `GEMINI_API_KEY` as a server-side secret |

The runtime executes `server.ts` directly, not `deno task start`; the production
environment variable is therefore required. Keep `dist` in the build artifact,
not in git. No password or API key belongs in source, a `VITE_*` variable, or the
frontend build. Set runtime secrets in both Production and preview contexts if
both should work. Configure the access password before enabling a shared key.

The custom upstream/key UI remains available. For optional BYOK-only operation,
omit `GEMINI_API_KEY`; users then enable custom upstream and enter their own
HTTPS Gemini-compatible Base URL and key. Keys entered there are sent to this
application's backend, so users must trust its operator.

## Login-session resilience

Login uses a signed, HttpOnly cookie with an eight-hour lifetime. The browser
checks the session every minute; only an explicit HTTP 401 returns an already
logged-in user to the login form. Network failures, HTTP 429, and temporary server
errors leave the current workspace mounted and show a Chinese connection notice
with manual retry. Checks time out after ten seconds and retry after 5, 10, 20,
and then at most 30 seconds. This does not extend expired credentials or bypass
server-side API/WebSocket authentication. A transport failure can still interrupt
upstream audio; it must not be confused with logging out.

## Local verification

Verified runtime: Deno 2.9.6. The hosted build should also use a current Deno
runtime: Vite 8.4.1 cannot build on Deno 2.5.6 because `node:util.parseEnv` is
missing. Do not assume a successful build on a newer local runtime proves an
older hosted runtime is compatible.

```sh
deno install --allow-scripts --frozen --minimum-dependency-age=0
deno task build
deno task test
deno check server.ts
deno run -A npm:typescript@^7.0.2/tsc --noEmit
deno task start
```

`start` sets `NODE_ENV=production`; `PORT` overrides the default 3000. Tests use
isolated production child processes without a real upstream key and shut them
down afterward. Build first. Deno tests are type-checked by `deno test`, separately
from the application `tsconfig.json`.

The frozen `deno.lock` pins dependency resolution; `nodeModulesDir: auto` enables
automatic npm installation. The Vite task uses the same locked specifier as
`package.json`. For intentional dependency updates only, use
`deno install --frozen=false --allow-scripts --minimum-dependency-age=0`, then
review the lockfile. The age override permits recently published dependencies;
it is not a substitute for review. Never commit `node_modules`, `dist`, or `.env`.

## Acceptance checklist

- Inspect the actual successful revision and Production domain after GitHub push.
- Open HTTPS: title and UI show CTS-静听, with a password gate before API use.
- Verify unauthenticated API and WebSocket requests are rejected.
- Sign in, verify built assets and health, then open `/ws/live` over WSS.
- Invalid JSON returns a protocol error; stop acknowledges `user_stopped`.
- Verify the default Gemini model connects with the server key, then test audio
  with microphone permission on an HTTPS-capable browser. Model/key availability
  is upstream-dependent; credential-free tests alone do not verify speech.

Official references: https://docs.deno.com/deploy/getting_started/ and
https://docs.deno.com/deploy/reference/builds/ .
