/// <reference lib="deno.ns" />
import { WebSocket } from 'ws';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function nextMessage(ws: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, 5000);
    ws.addEventListener('message', (event) => {
      clearTimeout(timeout);
      resolve(JSON.parse(String(event.data)));
    }, { once: true });
  });
}

Deno.test('Deno production HTTP and WebSocket smoke test (no upstream credentials)', async (t) => {
  const port = 3108;
  const origin = `http://127.0.0.1:${port}`;
  const child = new Deno.Command(Deno.execPath(), {
    args: ['run', '-A', 'server.ts'],
    cwd: new URL('../', import.meta.url),
    clearEnv: true,
    env: { NODE_ENV: 'production', PORT: String(port), GEMINI_API_KEY: '', ACCESS_PASSWORD: 'smoke-test-only', DOTENV_CONFIG_PATH: '/dev/null' },
    stdout: 'null',
    stderr: 'inherit',
  }).spawn();
  let ws: WebSocket | undefined;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        const response = await fetch(`${origin}/api/health`);
        await response.arrayBuffer();
        if (response.status === 401) { ready = true; break; }
      } catch { /* Wait for the real production listener. */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert(ready, 'Production server did not start');

    const login = await fetch(origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'smoke-test-only' }) });
    await login.arrayBuffer();
    assert(login.ok, 'Expected test login');
    const cookie = login.headers.get('set-cookie')!.split(';')[0];

    await t.step('health reports no default key', async () => {
      const response = await fetch(`${origin}/api/health`, { headers: { Cookie: cookie } });
      const body = await response.json();
      assert(response.status === 200 && body.ok === true, 'Expected healthy server');
      assert(body.hasApiKey === false, 'Must not use a real upstream key');
    });
    await t.step('serves built HTML and JS assets, including SPA fallback', async () => {
      const response = await fetch(origin);
      const html = await response.text();
      assert(response.status === 200 && html.includes('<div id="root">'), 'Expected built app HTML');
      const script = html.match(/src="([^"]+\.js)"/);
      assert(script, 'Expected a built JavaScript asset');
      const asset = await fetch(new URL(script[1], origin));
      assert(asset.status === 200 && (await asset.text()).length > 0, 'Expected built JavaScript');
      const fallback = await fetch(`${origin}/client-route`);
      assert(fallback.status === 200 && await fallback.text() === html, 'Expected SPA fallback');
    });
    await t.step('model discovery without key returns a controlled error', async () => {
      const response = await fetch(`${origin}/api/upstream/models`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}',
      });
      const body = await response.json();
      assert(response.status === 400 && body.error.includes('GEMINI_API_KEY'), 'Expected missing-key response');
    });
    await t.step('upgrades the real ws endpoint', async () => {
      ws = new WebSocket(`ws://127.0.0.1:${port}/ws/live`, { headers: { Cookie: cookie, Origin: origin } });
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('WebSocket handshake timed out')), 5000);
        ws!.onopen = () => { clearTimeout(timeout); resolve(); };
        ws!.onerror = () => { clearTimeout(timeout); reject(new Error('WebSocket handshake failed')); };
      });
    });
    await t.step('invalid JSON returns a protocol error without closing the socket', async () => {
      const message = nextMessage(ws!);
      ws!.send('{');
      const body = await message;
      assert(body.type === 'error' && body.message === '无效的消息格式。', 'Expected JSON validation error');
      assert(ws!.readyState === WebSocket.OPEN, 'Socket should remain open');
    });
    await t.step('start without key returns a controlled error', async () => {
      const message = nextMessage(ws!);
      ws!.send(JSON.stringify({ type: 'start', config: { sessionType: 'chat' } }));
      const body = await message;
      assert(body.type === 'error' && String(body.message).includes('GEMINI_API_KEY'), 'Expected missing-key error');
    });
    await t.step('stop and repeated stop acknowledge closure without an upstream session', async () => {
      for (let i = 0; i < 2; i++) {
        const message = nextMessage(ws!);
        ws!.send(JSON.stringify({ type: 'stop' }));
        const body = await message;
        assert(body.type === 'closed' && body.reason === 'user_stopped', 'Expected stop acknowledgement');
      }
    });
    await t.step('custom BYOK configuration rejects an empty key locally', async () => {
      const message = nextMessage(ws!);
      ws!.send(JSON.stringify({ type: 'start', config: { upstream: {
        useCustom: true, baseUrl: 'https://generativelanguage.googleapis.com', apiKey: '',
      } } }));
      const body = await message;
      assert(body.type === 'error' && String(body.message).includes('API Key'), 'Expected custom-key validation');
    });
  } finally {
    if (ws && ws.readyState !== WebSocket.CLOSED) {
      const closed = new Promise<void>((resolve) => ws!.addEventListener('close', () => resolve(), { once: true }));
      ws.close();
      await closed;
    }
    try {
      child.kill('SIGTERM');
    } catch (error) {
      if (!(error instanceof TypeError)) throw error; // Already exited during startup.
    }
    await child.status;
  }
});
