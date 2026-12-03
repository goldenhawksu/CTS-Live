import React, { useEffect, useState, type ReactNode } from 'react';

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
  useEffect(() => {
    let alive = true;
    const check = () => fetch('/api/auth/session', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => { if (alive) setState(response.ok ? 'authenticated' : 'login'); })
      .catch(() => { if (alive) setState('login'); });
    void check();
    const timer = setInterval(check, 60_000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  if (state === 'loading') return <main role="status" className="p-8">正在验证访问权限…</main>;
  if (state === 'login') return <LoginPanel onAuthenticated={() => setState('authenticated')} />;
  return <>
    <div className="fixed bottom-3 right-3 z-50 flex gap-2">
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
