/// <reference lib="deno.ns" />
/// <reference lib="dom" />
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { parseHTML } from 'npm:linkedom@0.18.12';
import AccessGate from '../src/components/AccessGate.tsx';

function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}

async function mountGate() {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  function install(key: string, value: unknown) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const { document, window } = parseHTML('<html><body><div id="root"></div></body></html>');
  install('document', document);
  install('window', window);
  install('IS_REACT_ACT_ENVIRONMENT', true);
  let now = 0, nextId = 0, mounts = 0, unmounts = 0;
  const timers = new Map<number, { at: number; fn: () => void; repeat: number }>();
  const schedule = (fn: () => void, delay = 0, repeat = 0) => {
    const id = ++nextId;
    timers.set(id, { at: now + delay, fn, repeat });
    return id;
  };
  const nativeTimeout = globalThis.setTimeout;
  const nativeClearTimeout = globalThis.clearTimeout;
  install('setTimeout', (fn: () => void, ms = 0) => ms > 0 ? schedule(fn, ms) : nativeTimeout(fn, ms));
  install('setInterval', (fn: () => void, ms = 0) => schedule(fn, ms, ms));
  install('clearTimeout', (id: number) => { if (!timers.delete(id)) nativeClearTimeout(id); });
  install('clearInterval', (id: number) => timers.delete(id));
  const requests: { url: string; signal?: AbortSignal; resolve: (r: Response) => void; reject: (e: Error) => void }[] = [];
  install('fetch', (url: string, options?: RequestInit) => new Promise<Response>((resolve, reject) => {
    requests.push({ url, signal: options?.signal ?? undefined, resolve, reject });
  }));
  function Child() {
    useEffect(() => { mounts++; return () => { unmounts++; }; }, []);
    return <div id="active-audio">active audio session</div>;
  }
  const container = document.getElementById('root')!;
  const root = createRoot(container as unknown as HTMLElement);
  await act(async () => root.render(<AccessGate><Child /></AccessGate>));
  return {
    requests, container,
    get mounts() { return mounts; }, get unmounts() { return unmounts; },
    async respond(index: number, status: number) {
      await act(async () => requests[index].resolve(new Response(null, { status })));
    },
    async reject(index: number) {
      await act(async () => requests[index].reject(new TypeError('Failed to fetch')));
    },
    async advance(ms: number) {
      const target = now + ms;
      while (true) {
        const next = [...timers.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        now = timer.at;
        timers.delete(id);
        if (timer.repeat) timers.set(id, { ...timer, at: now + timer.repeat });
        await act(async () => { timer.fn(); });
      }
      now = target;
    },
    async clickRetry() {
      const button = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('重试'));
      if (!button) throw new Error('must provide a manual retry button');
      await act(async () => button.dispatchEvent(new window.Event('click', { bubbles: true })));
    },
    async submitLogin() {
      const form = container.querySelector('form');
      if (!form) throw new Error('expected login form');
      await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
    },
    async dispose() {
      await act(async () => root.unmount());
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

Deno.test('network failure preserves the mounted authenticated audio child until a real 401', async () => {
  const h = await mountGate();
  try {
    await h.respond(0, 200);
    const child = h.container.querySelector('#active-audio');
    assert(child, 'authenticated child should mount');
    await h.advance(60_000);
    await h.reject(1);
    assert(h.container.querySelector('#active-audio') === child, 'network failure must preserve mounted audio child');
    assert(h.unmounts === 0 && h.mounts === 1, 'network failure must not remount the app');
    assert(h.container.textContent?.includes('连接'), 'show a Chinese reconnect warning');
    await h.clickRetry();
    await h.respond(2, 401);
    assert(!h.container.querySelector('#active-audio'), '401 must unmount authenticated children');
    assert(h.unmounts === 1, '401 must release child resources');
    assert(h.container.querySelector('input[type="password"]'), '401 must show login');
  } finally { await h.dispose(); }
});


Deno.test('initial unavailable session stays locked with manual retry and recovers', async () => {
  const h = await mountGate();
  try {
    await h.respond(0, 503);
    assert(!h.container.querySelector('#active-audio'), 'unverified children must stay locked');
    assert(!h.container.querySelector('input[type="password"]'), 'server errors are not invalid credentials');
    assert(h.container.textContent?.includes('连接'), 'initial failure must explain retry state');
    await h.clickRetry();
    await h.respond(1, 200);
    assert(h.mounts === 1, 'successful retry grants access');
  } finally { await h.dispose(); }
});


Deno.test('retry backoff is bounded, recovers from HTTP errors and prevents overlapping checks', async () => {
  const h = await mountGate();
  try {
    await h.respond(0, 200);
    const child = h.container.querySelector('#active-audio');
    await h.advance(60_000);
    for (const [i, status, delay] of [[1, 503, 5_000], [2, 429, 10_000], [3, 500, 20_000], [4, 403, 30_000], [5, 502, 30_000]]) {
      await h.respond(i, status);
      assert(h.container.querySelector('#active-audio') === child, 'non-401 errors must preserve audio');
      await h.advance(delay - 1);
      assert(h.requests.length === i + 1, 'retry must wait for backoff');
      await h.advance(1);
      assert(h.requests.length === i + 2, 'retry interval must be bounded between 5 and 30 seconds');
    }
    await h.clickRetry();
    await h.clickRetry();
    assert(h.requests.length === 7, 'manual retries cannot overlap an in-flight check');
    await h.respond(6, 200);
    assert(!h.container.textContent?.includes('连接暂时'), 'successful retry clears warning');
    assert(h.mounts === 1 && h.unmounts === 0, 'recovery must not remount audio');
  } finally { await h.dispose(); }
});


Deno.test('hung checks time out after ten seconds and ignore late 401 responses', async () => {
  const h = await mountGate();
  try {
    await h.respond(0, 200);
    await h.advance(60_000);
    await h.advance(10_000);
    assert(h.requests[1].signal?.aborted, 'timed-out fetch must be aborted');
    assert(h.container.textContent?.includes('连接'), 'timeout must show reconnect warning');
    assert(h.unmounts === 0, 'timeout must preserve audio');
    await h.advance(5_000);
    assert(h.requests.length === 3, 'timeout must release check slot for retry');
    await h.respond(2, 200);
    await h.respond(1, 401);
    assert(h.container.querySelector('#active-audio'), 'late timed-out 401 must not invalidate newer success');
  } finally { await h.dispose(); }
});


Deno.test('successful login supersedes an older in-flight session check', async () => {
  const h = await mountGate();
  try {
    await h.respond(0, 401);
    await h.advance(60_000);
    await h.submitLogin();
    assert(h.requests[2].url === '/api/auth/login', 'login should submit separately');
    await h.respond(2, 200);
    assert(h.container.querySelector('#active-audio'), 'successful login mounts app');
    await h.respond(1, 401);
    assert(h.container.querySelector('#active-audio'), 'pre-login 401 must not log out new session');
    assert(h.mounts === 1 && h.unmounts === 0, 'stale check cannot interrupt audio');
    assert(h.requests[1].signal?.aborted, 'login must abort stale request');
  } finally { await h.dispose(); }
});

Deno.test('unmount cancels pending session checks and timeout timers', async () => {
  const h = await mountGate();
  await h.dispose();
  assert(h.requests[0].signal?.aborted, 'unmount must abort pending check');
});
