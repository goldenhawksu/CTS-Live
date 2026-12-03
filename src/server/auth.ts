import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

const COOKIE = 'cts_session';
export const SESSION_SECONDS = 8 * 60 * 60;

export function createAccessAuth(password: string, version = '') {
  const key = createHash('sha256').update(`cts-access-session\0${password}\0${version}`).digest();
  const sign = (value: string) => createHmac('sha256', key).update(value).digest('base64url');
  const matches = (a: string, b: string) => {
    const left = createHash('sha256').update(a).digest();
    const right = createHash('sha256').update(b).digest();
    return timingSafeEqual(left, right);
  };
  return {
    configured: Boolean(password),
    checkPassword: (input: unknown) => Boolean(password) && typeof input === 'string' && matches(input, password),
    issue() {
      const payload = `${Date.now() + SESSION_SECONDS * 1000}.${randomBytes(24).toString('base64url')}`;
      return `${payload}.${sign(payload)}`;
    },
    token(req: IncomingMessage): string {
      return req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
    },
    valid(token: string): boolean {
      if (!password || token.length > 256) return false;
      const parts = token.split('.');
      if (parts.length !== 3 || !/^\d+$/.test(parts[0])) return false;
      const expires = Number(parts[0]);
      return expires > Date.now() && expires <= Date.now() + SESSION_SECONDS * 1000 &&
        matches(parts[2], sign(`${parts[0]}.${parts[1]}`));
    },
  };
}

export function sameOrigin(req: IncomingMessage): boolean {
  if (!req.headers.origin) return true; // Non-browser clients do not send Origin.
  try {
    const origin = new URL(req.headers.origin);
    const protocol = (('encrypted' in req.socket && req.socket.encrypted) || req.headers['x-forwarded-proto'] === 'https' || process.env.DENO_DEPLOY === 'true') ? 'https:' : 'http:';
    return origin.protocol === protocol && origin.host === req.headers.host;
  } catch { return false; }
}

export function sessionCookie(req: IncomingMessage, token: string): string {
  // Deno Deploy terminates TLS before forwarding the request.
  const secure = ('encrypted' in req.socket && req.socket.encrypted) || req.headers['x-forwarded-proto'] === 'https' || process.env.DENO_DEPLOY === 'true';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? SESSION_SECONDS : 0}${secure ? '; Secure' : ''}`;
}
