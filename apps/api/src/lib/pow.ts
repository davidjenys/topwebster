/**
 * Ochrana formulářů proti robotům: proof-of-work ve stylu ALTCHA, bez třetích stran a bez cookies.
 * Server vydá podepsanou úlohu (najdi číslo n, pro které SHA-256(salt + n) = challenge), prohlížeč ji
 * na pozadí vyřeší (~1 s) a pošle s formulářem. Robot musí za každé odeslání zaplatit výpočetním časem.
 * Úloha platí 10 minut, jde použít jen jednou a nesmí být vyřešená dřív než za POW_MIN_AGE_MS (časová past).
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export type PowScope = 'lead' | 'review' | 'chat';
export const POW_SCOPES: PowScope[] = ['lead', 'review', 'chat'];
const MAX_NUMBER = 60_000;
const MIN_NUMBER = 5_000;
const TTL_MS = 10 * 60_000;
const minAge = () => Number(process.env.POW_MIN_AGE_MS ?? 2000);

const used = new Map<string, number>(); // challenge → expirace (jedna instance Cloud Run, viz ADR 0012)

function key(): Buffer {
  const s = process.env.SIGNING_SECRET;
  if (!s || s.length < 32) throw new Error('SIGNING_SECRET missing or too short');
  return createHmac('sha256', s).update('pow-v1').digest();
}
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (s: string) => createHmac('sha256', key()).update(s).digest('hex');

export function createChallenge(scope: PowScope, now = Date.now()) {
  const salt = `${randomBytes(12).toString('hex')}?scope=${scope}&iat=${now}&exp=${now + TTL_MS}`;
  const challenge = sha256(salt + randomInt(MIN_NUMBER, MAX_NUMBER));
  return { algorithm: 'SHA-256', challenge, maxnumber: MAX_NUMBER, salt, signature: hmac(challenge) };
}

export type PowResult = 'ok' | 'missing' | 'invalid' | 'expired' | 'replay' | 'too_fast';

export function verifySolution(payload: unknown, scope: PowScope, now = Date.now()): PowResult {
  if (!payload || typeof payload !== 'object') return 'missing';
  const p = payload as Record<string, unknown>;
  const { challenge, salt, signature } = p;
  const number = Number(p.number);
  if (typeof challenge !== 'string' || typeof salt !== 'string' || typeof signature !== 'string') return 'invalid';
  if (!/^[0-9a-f]{64}$/.test(challenge) || !/^[0-9a-f]{64}$/.test(signature) || !Number.isInteger(number) || number < 0 || number > MAX_NUMBER) return 'invalid';
  const params = new URLSearchParams(salt.split('?')[1] ?? '');
  if (params.get('scope') !== scope) return 'invalid';
  const a = Buffer.from(hmac(challenge), 'hex');
  const b = Buffer.from(signature, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return 'invalid';
  if (sha256(salt + number) !== challenge) return 'invalid';
  const exp = Number(params.get('exp'));
  const iat = Number(params.get('iat'));
  if (!(exp > now)) return 'expired';
  if (now - iat < minAge()) return 'too_fast';
  for (const [c, e] of used) if (e <= now) used.delete(c);
  if (used.has(challenge)) return 'replay';
  used.set(challenge, exp);
  return 'ok';
}

/** Jen pro testy. */
export function solveForTest(ch: { challenge: string; salt: string; maxnumber: number }) {
  for (let n = 0; n <= ch.maxnumber; n++) if (sha256(ch.salt + n) === ch.challenge) return n;
  throw new Error('unsolvable');
}
