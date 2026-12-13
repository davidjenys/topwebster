import { Hono } from 'hono';
import { q } from '../lib/db.js';
import { verifyWebhookHmac } from '../lib/security.js';
import { transition } from '../services/orders.js';
import { raise } from '../lib/alerts.js';

export const webhooks = new Hono();

/**
 * Fakturoid webhook (uhrazení faktury). Tvar události a způsob podpisu ověř v nastavení webhooků Fakturoidu;
 * pokud Fakturoid nepodepisuje, použij tajný token v URL (/webhooks/fakturoid/<WEBHOOK_SECRET_FAKTUROID>).
 */
webhooks.post('/fakturoid/:secret?', async (c) => {
  const raw = await c.req.text();
  const viaHeader = verifyWebhookHmac(raw, c.req.header('x-signature'), process.env.WEBHOOK_SECRET_FAKTUROID);
  const viaPath = !!process.env.WEBHOOK_SECRET_FAKTUROID && c.req.param('secret') === process.env.WEBHOOK_SECRET_FAKTUROID;
  if (!viaHeader && !viaPath) return c.json({ error: 'unauthorized' }, 401);

  const ev = JSON.parse(raw) as { event_name?: string; invoice_id?: number; id?: string | number };
  const eventId = String(ev.id ?? `${ev.event_name}:${ev.invoice_id}`);
  const fresh = await q("INSERT INTO webhook_events (provider, event_id) VALUES ('fakturoid', $1) ON CONFLICT DO NOTHING RETURNING 1", [eventId]);
  if (!fresh.length) return c.json({ ok: true, duplicate: true });

  if (ev.event_name === 'invoice_paid' && ev.invoice_id) {
    const inv = await q<{ order_id: string; kind: 'deposit' | 'final' }>(
      "UPDATE invoices SET status = 'paid', paid_at = now() WHERE external_id = $1 AND status <> 'paid' RETURNING order_id, kind",
      [String(ev.invoice_id)]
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
