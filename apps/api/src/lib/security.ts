import { createHmac, createHash, randomInt, timingSafeEqual } from 'node:crypto';

const secret = () => {
  const s = process.env.SIGNING_SECRET;
  if (!s || s.length < 32) throw new Error('SIGNING_SECRET missing or too short');
  return s;
};

export const sha256 = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
export const hashIp = (ip: string) => sha256(`${ip}:${secret()}`).slice(0, 16);

/** Podepsaný odkaz (brány, nabídky). Formát: base64url(payload).sig */
export function sign(payload: Record<string, unknown>, ttlSec = 72 * 3600): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString('base64url');
  const sig = createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verify<T = Record<string, unknown>>(token: string): T | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
  return data as T;
}

export const otp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Jednoduchý in-memory rate limit (free instance = jedna instance, stačí). */
const buckets = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  b.n += 1;
  return b.n <= max;
}

export function verifyWebhookHmac(raw: string, header: string | undefined, secretValue: string | undefined): boolean {
  if (!header || !secretValue) return false;
  const expected = createHmac('sha256', secretValue).update(raw).digest('hex');
  const a = Buffer.from(header.replace(/^sha256=/, ''));
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
