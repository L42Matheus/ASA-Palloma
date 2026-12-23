import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'asa_session';
const SESSION_DAYS = 30;
const MAX_FAILURES = 10;
// Limite somando todos os endereços: protege senhas curtas de tentativas distribuídas.
const MAX_TOTAL_FAILURES = 40;
const WINDOW_MS = 15 * 60 * 1000;

const sha256 = (value) => createHash('sha256').update(value).digest();
const safeEqual = (a, b) => timingSafeEqual(sha256(a), sha256(b));

export function createAuth({ password, secret, secure }) {
  // A senha entra na chave: trocar a senha encerra todas as sessões abertas.
  const key = createHmac('sha256', secret).update(password).digest();
  const sign = (expires) => createHmac('sha256', key).update(String(expires)).digest('hex');
  const failures = new Map();

  const cookie = (value, maxAge) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

  return {
    isLoggedIn(request) {
      const match = (request.headers.cookie || '').match(new RegExp(`(?:^|; )${COOKIE}=(\\d+)\\.([0-9a-f]{64})`));
      return Boolean(match) && Number(match[1]) > Date.now() && safeEqual(match[2], sign(match[1]));
    },
    /** Retorna 'ok', 'wrong' ou 'blocked'. */
    attempt(client, candidate) {
      const now = Date.now();
      for (const [id, entry] of failures) if (entry.resetAt < now) failures.delete(id);
      const entry = failures.get(client) || { count: 0, resetAt: now + WINDOW_MS };
      const total = [...failures.values()].reduce((sum, { count }) => sum + count, 0);
      if (entry.count >= MAX_FAILURES || total >= MAX_TOTAL_FAILURES) return 'blocked';
      if (typeof candidate === 'string' && safeEqual(candidate, password)) {
        failures.delete(client);
        return 'ok';
      }
      entry.count += 1;
      failures.set(client, entry);
      return 'wrong';
    },
    loginCookie() {
      const expires = Date.now() + SESSION_DAYS * 86400000;
      return cookie(`${expires}.${sign(expires)}`, SESSION_DAYS * 86400);
    },
    logoutCookie: () => cookie('', 0),
  };
}
