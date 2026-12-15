import { createAccessAuth, SESSION_SECONDS } from '../src/server/auth.ts';

Deno.test('signed login survives two minutes, instance restart, and eight hours minus one second', () => {
  const originalNow = Date.now;
  let now = 1_800_000_000_000;
  Date.now = () => now;
  try {
    const token = createAccessAuth('duration-test-only').issue();
    for (const elapsed of [60_000, 120_000, 180_000, SESSION_SECONDS * 1000 - 1000]) {
      now = 1_800_000_000_000 + elapsed;
      if (!createAccessAuth('duration-test-only').valid(token)) {
        throw new Error(`Session expired after ${elapsed}ms`);
      }
    }
    now = 1_800_000_000_000 + SESSION_SECONDS * 1000;
    if (createAccessAuth('duration-test-only').valid(token)) throw new Error('Expired session accepted');
  } finally {
    Date.now = originalNow;
  }
});
