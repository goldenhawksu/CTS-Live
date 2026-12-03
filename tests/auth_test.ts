/// <reference lib="deno.ns" />
import { WebSocket as NodeWebSocket } from 'ws';

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

async function withServer(password: string, run: (origin: string) => Promise<void>) {
  const port = password ? 3119 : 3120;
  const origin = `http://127.0.0.1:${port}`;
  const child = new Deno.Command(Deno.execPath(), {
    args: ['run', '-A', 'server.ts'], cwd: new URL('../', import.meta.url),
    clearEnv: true, env: { NODE_ENV: 'production', PORT: String(port), ACCESS_PASSWORD: password, GEMINI_API_KEY: '', DOTENV_CONFIG_PATH: '/dev/null' },
    stdout: 'null', stderr: 'inherit',
  }).spawn();
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        const response = await fetch(origin);
        await response.arrayBuffer();
        ready = true; break;
      } catch { await new Promise((r) => setTimeout(r, 100)); }
    }
    assert(ready, 'Server did not start');
    await run(origin);
  } finally {
    try { child.kill('SIGTERM'); } catch { /* Already stopped. */ }
    await child.status;
  }
}

Deno.test('access password rejects anonymous API requests', () => withServer('test-only-password', async (origin) => {
  const response = await fetch(`${origin}/api/upstream/models`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  await response.arrayBuffer();
  assert(response.status === 401, `Expected authentication before upstream access, got ${response.status}`);
}));

async function login(origin: string, password = 'test-only-password') {
  return fetch(origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ password }) });
}

Deno.test('login issues an HttpOnly signed session accepted by protected API', () => withServer('test-only-password', async (origin) => {
  const invalid = await login(origin, 'wrong');
  await invalid.arrayBuffer();
  assert(invalid.status === 401, 'Wrong password must be rejected');
  const response = await login(origin);
  await response.arrayBuffer();
  assert(response.status === 200, 'Correct password must log in');
  const cookie = response.headers.get('set-cookie') || '';
  assert(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict'), 'Cookie must be protected');
  assert(!cookie.includes('test-only-password'), 'Password must not be stored in cookie');
  const health = await fetch(origin + '/api/health', { headers: { Cookie: cookie.split(';')[0] } });
  await health.arrayBuffer();
  assert(health.status === 200, 'Session must authorize API');
}));

function wsStatus(origin: string, cookie = '', requestOrigin = origin): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new NodeWebSocket(origin.replace('http:', 'ws:') + '/ws/live', { headers: { Cookie: cookie, Origin: requestOrigin } });
    ws.on('unexpected-response', (_request, response) => { response.resume(); resolve(response.statusCode || 0); });
    ws.on('open', () => { ws.close(); });
    ws.on('close', () => resolve(101));
    ws.on('error', reject);
  });
}

Deno.test('WebSocket upgrade requires a session and same origin', () => withServer('test-only-password', async (origin) => {
  assert(await wsStatus(origin) === 401, 'Anonymous WebSocket must be rejected before upgrade');
  const response = await login(origin); await response.arrayBuffer();
  const cookie = response.headers.get('set-cookie')!.split(';')[0];
  assert(await wsStatus(origin, cookie, 'https://evil.example') === 403, 'Cross-origin WebSocket must be rejected');
  assert(await wsStatus(origin, cookie, origin.replace('http:', 'https:')) === 403, 'Different origin scheme must be rejected');
  assert(await wsStatus(origin, cookie) === 101, 'Authenticated WebSocket must upgrade');
}));

Deno.test('missing access password fails closed', () => withServer('', async (origin) => {
  const response = await login(origin); await response.arrayBuffer();
  assert(response.status === 503, 'Missing password must disable API');
  assert(await wsStatus(origin) === 503, 'Missing password must disable WebSocket');
}));

Deno.test('logout clears the cookie and HTTPS cookies are Secure', () => withServer('test-only-password', async (origin) => {
  const response = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' }, body: JSON.stringify({ password: 'test-only-password' }) });
  await response.arrayBuffer();
  const cookie = response.headers.get('set-cookie') || '';
  assert(cookie.includes('; Secure'), 'HTTPS session must be Secure');
  const logout = await fetch(origin + '/api/auth/logout', { method: 'POST', headers: { Cookie: cookie.split(';')[0] } });
  await logout.arrayBuffer();
  assert(logout.status === 200 && logout.headers.get('set-cookie')?.includes('Max-Age=0'), 'Logout must expire browser cookie');
}));

Deno.test('session signatures survive instances but reject tampering, expiry and password rotation', async () => {
  const { createAccessAuth } = await import('../src/server/auth.ts');
  const first = createAccessAuth('test-only-password');
  const token = first.issue();
  assert(createAccessAuth('test-only-password').valid(token), 'Sessions must work across instances');
  assert(!first.valid(token + 'tampered'), 'Tampering must fail');
  assert(!first.valid('1.' + token.split('.').slice(1).join('.')), 'Expired session must fail');
  assert(!createAccessAuth('new-test-password').valid(token), 'Password rotation must invalidate old sessions');
  assert(!createAccessAuth('test-only-password', '2').valid(token), 'Version rotation must invalidate old sessions');
});
