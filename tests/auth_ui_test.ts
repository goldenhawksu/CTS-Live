/// <reference lib="deno.ns" />
/// <reference lib="dom" />
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoginPanel } from '../src/components/AccessGate.tsx';

Deno.test('login form requests access password separately from upstream credentials', () => {
  const html = renderToStaticMarkup(React.createElement(LoginPanel, { onAuthenticated() {} }));
  if (!html.includes('type="password"') || !html.includes('访问密码') || !html.includes('autoComplete="current-password"')) {
    throw new Error('Login must provide an accessible access-password form');
  }
  if (html.includes('apiKey') || html.includes('localStorage')) throw new Error('Login must not store upstream credentials');
});

Deno.test('app branding uses CTS-静听', async () => {
  const source = await Deno.readTextFile(new URL('../src/App.tsx', import.meta.url));
  if (source.includes('CTS声境') || source.includes('声境 Live')) throw new Error('Old app branding remains');
});
