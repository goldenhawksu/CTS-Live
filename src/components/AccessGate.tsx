import React, { useEffect, useRef, useState, type ReactNode } from 'react';

export function LoginPanel({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <main className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 p-6">
    <form className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-8 space-y-5" onSubmit={async (event) => {
      event.preventDefault();
      setBusy(true); setError('');
      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
        if (!response.ok) throw new Error(response.status === 503 ? '服务尚未配置访问密码，请联系管理员。' : response.status === 429 ? '尝试次数过多，请稍后重试。' : '访问密码不正确，请重试。');
        setPassword(''); onAuthenticated();
      } catch (err) { setError(err instanceof Error ? err.message : '登录失败，请稍后重试。'); }
      finally { setBusy(false); }
    }}>
      <h1 className="text-2xl font-semibold">CTS-静听</h1>
      <p className="text-sm text-slate-400">请输入访问密码以继续。上游 API 密钥可在登录后的设置中自定义。</p>
      <label className="block" htmlFor="access-password">访问密码</label>
      <input id="access-password" type="password" autoComplete="current-password" required autoFocus
        className="w-full rounded-lg border border-slate-600 bg-slate-950 p-3" value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 p-3 disabled:opacity-50">{busy ? '登录中…' : '登录'}</button>
    </form>
  </main>;
}

export default function AccessGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'login' | 'authenticated'>('loading');
  const [logoutError, setLogoutError] = useState('');
  const [connectionError, setConnectionError] = useState(false);
  const [sessionVersion, setSessionVersion] = useState(0);
  const generation = useRef(0);
  const retry = useRef<() => void>(() => {});
  useEffect(() => {
    const currentGeneration = generation.current;
    let alive = true;
    let inFlight = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      if (!alive || inFlight) return;
      clearTimeout(timer);
      inFlight = true;
      let delay = 60_000;
      controller = new AbortController();
      const requestController = controller;

      try {
        // Race as well as abort so even an unresponsive transport releases the slot.
        const response = await Promise.race([
          fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store', signal: requestController.signal }),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => {
              requestController.abort();
              reject(new Error('Session check timed out'));
            }, 10_000);
          }),
        ]);
        if (!alive || generation.current !== currentGeneration) return;
        if (response.ok || response.status === 401) {
          setState(response.ok ? 'authenticated' : 'login');
          setConnectionError(false);
          failures = 0;
        } else throw new Error('Session check unavailable');
      } catch {
        if (!alive || generation.current !== currentGeneration) return;
        setConnectionError(true);
        delay = Math.min(5_000 * 2 ** Math.min(failures++, 3), 30_000);
      } finally {
        clearTimeout(timeout);
        inFlight = false;
        if (alive && generation.current === currentGeneration) timer = setTimeout(() => { void check(); }, delay);
      }
    };
    retry.current = () => { void check(); };
    // A successful login is already verified; restart monitoring after its normal interval.
    if (sessionVersion === 0) void check();
    else timer = setTimeout(() => { void check(); }, 60_000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(timeout);
      controller?.abort();
    };
  }, [sessionVersion]);
  if (state === 'loading') return <main role="status" className="p-8">{connectionError ? <>连接暂时中断，无法验证访问权限，正在重试… <button onClick={() => retry.current()}>立即重试</button></> : '正在验证访问权限…'}</main>;
  if (state === 'login') return <LoginPanel onAuthenticated={() => {
    // Invalidate synchronously, before effect cleanup, to close the login/check race.
    generation.current++;
    setSessionVersion(version => version + 1);
    setConnectionError(false);
    setState('authenticated');
  }} />;
  return <>
    <div className="fixed bottom-3 right-3 z-50 flex gap-2">
      {connectionError && <span role="status" className="rounded-lg bg-slate-900 p-2 text-sm text-amber-200">连接暂时中断，正在重试验证… <button onClick={() => retry.current()}>立即重试</button></span>}
      {logoutError && <span role="alert" className="bg-slate-900 text-red-300 p-2">{logoutError}</span>}
      <button className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white shadow" onClick={async () => {
        try {
          const response = await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
          if (!response.ok && response.status !== 401) throw new Error('退出失败，请重试');
          window.location.reload(); // Unmount sessions and release microphone/camera.
        } catch { setLogoutError('退出失败，请重试'); }
      }}>退出登录</button>
    </div>
    {children}
  </>;
}
