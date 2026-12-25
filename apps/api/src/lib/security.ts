import { createHmac, createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import type { Context } from 'hono';

const secret = () => {
  const s = process.env.SIGNING_SECRET;
  if (!s || s.length < 32) throw new Error('SIGNING_SECRET missing or too short');
  return s;
};

export const sha256 = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');

/** IP pro limity: u IPv6 celá síť /64 (jeden zákazník jich má 2^64 a střídáním adres by limit obešel). */
export function rateKeyIp(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = ip.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${full.slice(0, 4).map((h) => parseInt(h, 16).toString(16)).join(':')}::/64`;
}
export const hashIp = (ip: string) => sha256(`${rateKeyIp(ip)}:${secret()}`).slice(0, 16);

/** Porovnání řetězců v konstantním čase (délka se neprozrazuje přes hash). */
export function safeEqual(a: string, b: string): boolean {
  const x = createHash('sha256').update(a).digest();
  const y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y) && a.length === b.length;
}

/**
 * Typy podepsaných odkazů. Typ je součástí podpisu, takže odkaz z brány nejde použít jako odkaz k nabídce a naopak.
 * gate  = rozhodnutí majitele (72 h), quote = přijetí nabídky klientem (14 dní).
 */
export type TokenType = 'gate' | 'quote';

/** Podepsaný odkaz. Formát: base64url(payload).sig */
export function sign(typ: TokenType, payload: Record<string, unknown>, ttlSec = 72 * 3600): string {
  const body = Buffer.from(JSON.stringify({ ...payload, typ, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString('base64url');
  const sig = createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verify<T = Record<string, unknown>>(typ: TokenType, token: string | undefined): T | null {
  if (!token || token.length > 2048) return null;
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const expected = createHmac('sha256', secret()).update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(Buffer.from(body, 'base64url').toString());
  } catch {
    return null;
  }
  if (!data || data.typ !== typ) return null;
  if (typeof data.exp !== 'number' || data.exp < Date.now() / 1000) return null;
  return data as T;
}

export const otp = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * IP klienta, jen pro rate limit a záznam o uzavření smlouvy, nikdy pro autorizaci.
 * CLIENT_IP_SOURCE:
 *  - "xff-right" (Cloud Run): Google Front End připojí skutečnou IP na konec X-Forwarded-For; začátek může podvrhnout klient.
 *  - název hlavičky (výchozí cf-connecting-ip): hlavička nastavená důvěryhodnou proxy; záloha první položka XFF.
 */
export function clientIp(c: Context): string {
  const source = (process.env.CLIENT_IP_SOURCE ?? 'cf-connecting-ip').toLowerCase();
  const xff = (c.req.header('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter((s) => isIP(s));
  if (source === 'xff-right') return xff.at(-1) ?? 'unknown';
  const direct = c.req.header(source)?.trim();
  if (direct && isIP(direct)) return direct;
  return xff[0] ?? 'unknown';
}

/** Jednoduchý in-memory rate limit (free instance = jedna instance, stačí). */
const buckets = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { n: 1, reset: now + windowMs });
    return true;
  }
  b.n += 1;
  return b.n <= max;
}
export const resetRateLimits = () => buckets.clear();

/** HMAC-SHA256 podpis webhooku (hex, volitelně s prefixem sha256=). */
export function verifyWebhookHmac(raw: string, header: string | undefined, secretValue: string | undefined): boolean {
  if (!header || !secretValue) return false;
  const expected = createHmac('sha256', secretValue).update(raw).digest('hex');
  return safeEqual(header.replace(/^sha256=/, ''), expected);
}

/** Escapování pro jednoduché HTML stránky API (brány). */
export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
