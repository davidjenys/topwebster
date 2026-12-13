import { Hono } from 'hono';
import { z } from 'zod';
import { q } from '../lib/db.js';
import { createLead, transition } from '../services/orders.js';
import { hashIp, otp, rateLimit, sha256, verify } from '../lib/security.js';
import { sendMail } from '../lib/mail.js';

export const pub = new Hono();

/** Formulářová poptávka (fallback bez AI). */
pub.post('/leads', async (c) => {
  const ip = hashIp(c.req.header('x-forwarded-for') ?? 'x');
  if (!rateLimit(`lead:${ip}`, 5, 60 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const body = await c.req.json().catch(() => null);
  if (!body || body.website) return c.json({ ok: true }); // honeypot
  try {
    const { orderId } = await createLead(body, String(body.lang ?? 'en').slice(0, 2), 'form');
    return c.json({ ok: true, orderId });
  } catch {
    return c.json({ error: 'bad_request' }, 400);
  }
});

/** Přijetí nabídky, krok 1: klient souhlasí s VOP + smlouvou → pošleme OTP (ADR 0005). */
pub.post('/quotes/:token/accept', async (c) => {
  const t = verify<{ orderId: string; contractId: string }>(c.req.param('token'));
  if (!t) return c.json({ error: 'invalid_or_expired' }, 410);
  const body = z.object({ agreeTerms: z.literal(true), agreeContract: z.literal(true) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'consent_required' }, 400);
  const code = otp();
  const rows = await q<{ email: string }>(
    `UPDATE contracts SET otp_hash = $2, otp_expires = now() + interval '15 minutes', otp_attempts = 0
     WHERE id = $1 AND accepted_at IS NULL AND expires_at > now()
     RETURNING (SELECT email FROM clients cl JOIN orders o ON o.client_id = cl.id WHERE o.id = $3) AS email`,
    [t.contractId, sha256(code), t.orderId]
  );
  if (!rows.length) return c.json({ error: 'not_found' }, 404);
  await sendMail({ to: rows[0].email, subject: `[${t.orderId}] Potvrzovací kód: ${code}`, text: `Váš kód pro potvrzení smlouvy: ${code}\nPlatí 15 minut. Pokud jste o něj nežádali, e-mail ignorujte.` });
  return c.json({ ok: true });
});

/** Přijetí nabídky, krok 2: ověření OTP = uzavření smlouvy (jednoduchý el. podpis). */
pub.post('/quotes/:token/confirm', async (c) => {
  const t = verify<{ orderId: string; contractId: string }>(c.req.param('token'));
  if (!t) return c.json({ error: 'invalid_or_expired' }, 410);
  const { code } = (await c.req.json().catch(() => ({}))) as { code?: string };
  const r = await q<{ otp_hash: string; otp_attempts: number }>(
    'UPDATE contracts SET otp_attempts = otp_attempts + 1 WHERE id = $1 AND otp_expires > now() AND accepted_at IS NULL RETURNING otp_hash, otp_attempts',
    [t.contractId]
  );
  if (!r.length || r[0].otp_attempts > 5) return c.json({ error: 'expired_or_locked' }, 410);
  if (sha256(String(code ?? '')) !== r[0].otp_hash) return c.json({ error: 'wrong_code' }, 400);
  await q('UPDATE contracts SET accepted_at = now(), accepted_ip = $2, accepted_ua = $3 WHERE id = $1', [
    t.contractId,
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    c.req.header('user-agent')?.slice(0, 300) ?? null
  ]);
  await transition(t.orderId, 'ACCEPTED', 'client', 'smlouva přijata (OTP)');
  return c.json({ ok: true });
});

/** Recenze: jen s kódem zakázky ve stavu PAID+ (ADR 0007). */
pub.post('/reviews', async (c) => {
  const b = z.object({
    orderCode: z.string().regex(/^BW-\d{4}-\d{4}$/),
    email: z.string().email(),
    rating: z.number().int().min(1).max(5),
    body: z.string().min(10).max(2000),
    displayName: z.string().max(80).optional(),
    lang: z.string().regex(/^[a-z]{2}$/)
  }).safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'bad_request' }, 400);
  const ok = await q(
    `SELECT 1 FROM orders o JOIN clients cl ON cl.id = o.client_id
     WHERE o.id = $1 AND lower(cl.email) = lower($2) AND o.status IN ('PAID','REVIEW_REQUESTED','SUPPORT','CLOSED')`,
    [b.data.orderCode, b.data.email]
  );
  if (!ok.length) return c.json({ error: 'not_verified' }, 403);
  await q(
    'INSERT INTO reviews (order_id, rating, body, display_name, lang) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (order_id) DO NOTHING',
    [b.data.orderCode, b.data.rating, b.data.body, b.data.displayName ?? null, b.data.lang]
  );
  return c.json({ ok: true, status: 'pending' });
});

pub.get('/reviews', async (c) => {
  const rows = await q(
    `SELECT r.rating, r.body, r.display_name, r.lang, r.reply, r.published_at, o.package
     FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'published' ORDER BY r.published_at DESC LIMIT 50`
  );
  c.header('Cache-Control', 'public, max-age=300');
  return c.json(rows);
});

/** Rozhodnutí brány jedním klikem z e-mailu (ADR 0008). */
pub.get('/gates/:token', async (c) => {
  const t = verify<{ gateId: string; decision: 'approve' | 'modify' | 'reject' }>(c.req.param('token'));
  if (!t) return c.text('Odkaz vypršel nebo je neplatný.', 410);
  const r = await q('UPDATE gates SET decision = $2, decided_at = now() WHERE id = $1 AND decision IS NULL RETURNING id', [t.gateId, t.decision]);
  return c.text(r.length ? `Rozhodnuto: ${t.decision}. Agenti pokračují.` : 'Brána už byla rozhodnuta.');
});
