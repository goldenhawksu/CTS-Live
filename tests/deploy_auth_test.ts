/// <reference lib="deno.ns" />
import { sameOrigin, sessionCookie } from '../src/server/auth.ts';
import type { IncomingMessage } from 'node:http';
Deno.test('Deploy TLS termination uses HTTPS without forwarded-proto', () => {
  const previous = Deno.env.get('DENO_DEPLOY');
  Deno.env.set('DENO_DEPLOY', 'true');
  try {
    const req = { headers: { host: 'cts-live.asu.deno.net', origin: 'https://cts-live.asu.deno.net' }, socket: {} } as IncomingMessage;
    if (!sameOrigin(req)) throw new Error('Deploy same-origin HTTPS login must be accepted');
    if (!sessionCookie(req, 'test').includes('; Secure')) throw new Error('Deploy cookie must be Secure');
    req.headers.origin = 'http://cts-live.asu.deno.net';
    if (sameOrigin(req)) throw new Error('HTTP scheme must not match Deploy HTTPS');
  } finally {
    if (previous === undefined) Deno.env.delete('DENO_DEPLOY'); else Deno.env.set('DENO_DEPLOY', previous);
  }
});
