import { Hono } from 'hono';
import { q } from '../lib/db.js';
import { safeEqual, verifyWebhookHmac } from '../lib/security.js';
import { transition } from '../services/orders.js';
import { raise } from '../lib/alerts.js';

export const webhooks = new Hono();

/**
 * Fakturoid webhook (uhrazení faktury). Autentizace jedním ze způsobů (vše v konstantním čase):
 *  1) hlavička Authorization: Bearer <WEBHOOK_SECRET_FAKTUROID> (nastavíš v Fakturoidu jako „auth header“),
 *  2) HMAC podpis těla v X-Signature,
 *  3) tajný segment v URL /webhooks/fakturoid/<WEBHOOK_SECRET_FAKTUROID> (záloha, URL se může dostat do logů).
 * Stav faktury bereme jen jako signál; párování přes external_id, idempotence přes webhook_events.
 */
webhooks.post('/fakturoid/:secret?', async (c) => {
  const secret = process.env.WEBHOOK_SECRET_FAKTUROID;
  if (!secret || secret.length < 24) return c.json({ error: 'not_configured' }, 503);
  const raw = await c.req.text();
  const auth = (c.req.header('authorization') ?? '').replace(/^Bearer /, '');
  const ok =
    (auth && safeEqual(auth, secret)) ||
    verifyWebhookHmac(raw, c.req.header('x-signature'), secret) ||
    (c.req.param('secret') ? safeEqual(c.req.param('secret')!, secret) : false);
  if (!ok) return c.json({ error: 'unauthorized' }, 401);

  let ev: { event_name?: string; invoice_id?: number; body?: { id?: number; status?: string } };
  try {
    ev = JSON.parse(raw);
  } catch {
    return c.json({ error: 'bad_request' }, 400);
  }
  const invoiceId = ev.invoice_id ?? ev.body?.id;
  const name = String(ev.event_name ?? '');
  const fresh = await q("INSERT INTO webhook_events (provider, event_id) VALUES ('fakturoid', $1) ON CONFLICT DO NOTHING RETURNING 1", [`${name}:${invoiceId}`]);
  if (!fresh.length) return c.json({ ok: true, duplicate: true });

  if (/^(invoice|proforma)_paid$/.test(name) && invoiceId) {
    const inv = await q<{ order_id: string; kind: 'deposit' | 'final' }>(
      "UPDATE invoices SET status = 'paid', paid_at = now() WHERE external_id = $1 AND status <> 'paid' RETURNING order_id, kind",
      [String(invoiceId)]
    );
    if (inv.length) {
      try {
        await transition(inv[0].order_id, inv[0].kind === 'deposit' ? 'DEPOSIT_PAID' : 'PAID', 'system', 'platba přijata (Fakturoid)');
      } catch (e) {
        await raise({ sev: 2, key: `pay-transition-${inv[0].order_id}`, title: `Platba ${inv[0].order_id} přijata, ale stav nešlo posunout`, cause: String((e as Error).message), remedy: 'Zkontrolovat stav zakázky v /admin/orders a posunout ručně.' });
      }
    }
  }
  return c.json({ ok: true });
});
