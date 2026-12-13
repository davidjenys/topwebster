import { Hono } from 'hono';
import { z } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import { q } from '../lib/db.js';
import { AGENT_STATES, STATES, type State } from '../pipeline.js';
import { transition } from '../services/orders.js';
import { raise } from '../lib/alerts.js';
import { sign, sha256 } from '../lib/security.js';
import { quote, autoApproveG1 } from '../pricing.js';
import { sendMail } from '../lib/mail.js';
import { createInvoice, sendInvoiceEmail, upsertSubject } from '../lib/fakturoid.js';
import { withRetry } from '../lib/alerts.js';

export const admin = new Hono();

// Přístup jen s ADMIN_TOKEN (agenti v GitHub Actions). Porovnání v konstantním čase.
admin.use('*', async (c, next) => {
  const expected = Buffer.from(process.env.ADMIN_TOKEN ?? '');
  const got = Buffer.from((c.req.header('authorization') ?? '').replace(/^Bearer /, ''));
  if (!expected.length || expected.length !== got.length || !timingSafeEqual(expected, got)) return c.json({ error: 'unauthorized' }, 401);
  await next();
});

admin.get('/orders', async (c) => {
  const needs = c.req.query('needs_action') === 'true';
  const rows = await q(
    `SELECT o.id, o.status, o.package, o.lang, o.deadline, o.updated_at, cl.country
     FROM orders o JOIN clients cl ON cl.id = o.client_id
     WHERE ($1::boolean IS FALSE OR (o.needs_action AND o.status = ANY($2)))
     ORDER BY o.deadline NULLS LAST, o.created_at LIMIT 50`,
    [needs, AGENT_STATES]
  );
  return c.json(rows);
});

admin.post('/orders/:id/transition', async (c) => {
  const b = z.object({ to: z.enum(STATES), actor: z.string().max(60), note: z.string().max(500).optional() }).parse(await c.req.json());
  try {
    await transition(c.req.param('id'), b.to as State, b.actor, b.note);
    return c.json({ ok: true });
  } catch (e) {
    return c.json({ error: String((e as Error).message) }, 409);
  }
});

admin.post('/gates', async (c) => {
  const b = z.object({
    orderId: z.string().optional(),
    gate: z.enum(['G1', 'G2', 'G3', 'G4', 'G5']),
    summary: z.string().max(800),
    recommendation: z.string().max(800),
    risks: z.string().max(800).optional()
  }).parse(await c.req.json());
  const [g] = await q<{ id: string }>('INSERT INTO gates (order_id, gate, summary, recommendation, risks) VALUES ($1,$2,$3,$4,$5) RETURNING id', [b.orderId ?? null, b.gate, b.summary, b.recommendation, b.risks ?? null]);
  const base = `${process.env.PUBLIC_API_URL ?? 'https://api.bestweby.cz'}/public/gates/`;
  const link = (d: string) => base + sign({ gateId: g.id, decision: d });
  if (process.env.OWNER_EMAIL) {
    await sendMail({
      to: process.env.OWNER_EMAIL,
      subject: `[${b.gate}] Rozhodnutí: ${b.orderId ?? 'provoz'}`,
      text: `${b.summary}\n\nDoporučení: ${b.recommendation}\nRizika: ${b.risks ?? '-'}\n\nSchválit: ${link('approve')}\nUpravit: ${link('modify')}\nZamítnout: ${link('reject')}`
    });
  }
  if (b.orderId) await q('UPDATE orders SET needs_action = false WHERE id = $1', [b.orderId]);
  return c.json({ id: g.id });
});

admin.post('/orders/:id/invoice', async (c) => {
  const id = c.req.param('id');
  const { kind } = z.object({ kind: z.enum(['deposit', 'final']) }).parse(await c.req.json());
  const [o] = await q<{ price_eur: string; lang: string; email: string; name: string; company: string | null; ico: string | null; country: string; billing: Record<string, string> }>(
    `SELECT o.price_eur, o.lang, cl.email, cl.name, cl.company, cl.ico, cl.country, cl.billing FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = $1`, [id]
  );
  if (!o?.price_eur) return c.json({ error: 'no_price' }, 409);
  const EU = ['AT','BE','BG','CY','DE','DK','EE','ES','FI','FR','GR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK'];
  const dic = (o.billing?.vat_no ?? '').toString();
  // ADR 0006: EU B2B jen s DIČ (ověřuje financial agent ve VIES) v režimu reverse charge; jinak brána G4.
  if (o.country !== 'CZ' && !(EU.includes(o.country) && dic)) return c.json({ error: 'gate_G4_vat_required' }, 409);
  const reverseCharge = o.country !== 'CZ';
  const existing = await q('SELECT external_id FROM invoices WHERE order_id = $1 AND kind = $2', [id, kind]);
  if (existing.length) return c.json({ ok: true, duplicate: true });
  const amount = Math.round(Number(o.price_eur) / 2);
  const subjectId = await withRetry(`fakt-subj-${id}`, 'Fakturoid: založení odběratele', () => upsertSubject({
    name: o.company ?? o.name, email: o.email, registration_no: o.ico ?? undefined, country: o.country, vat_no: dic || undefined, ...o.billing
  }), 'Zkontrolovat přihlašovací údaje Fakturoidu a fakturační údaje klienta.');
  const inv = await withRetry(`fakt-inv-${id}-${kind}`, 'Fakturoid: vystavení faktury', () => createInvoice({
    subjectId, orderId: id, currency: 'EUR', lang: o.lang, proforma: kind === 'deposit', note: reverseCharge ? 'Daň odvede zákazník / Reverse charge (čl. 196 směrnice 2006/112/ES)' : 'Nejsem plátce DPH.',
    lines: [{ name: `${kind === 'deposit' ? 'Záloha 50 %' : 'Doplatek 50 %'} · web na míru · ${id}`, quantity: 1, unit_price: amount }]
  }), 'Obnovit FAKTUROID_CLIENT_SECRET v Render env a zopakovat POST /admin/orders/<ID>/invoice.');
  await q('INSERT INTO invoices (order_id, kind, external_id, number, amount, due_date) VALUES ($1,$2,$3,$4,$5,$6)', [id, kind, String(inv.id), inv.number, amount, inv.due_on]);
  await sendInvoiceEmail(inv.id).catch(() => raise({ sev: 3, key: `inv-mail-${id}`, title: `Faktura ${inv.number} vystavena, ale e-mail se neodeslal`, remedy: 'Odeslat ručně z Fakturoidu.' }));
  await transition(id, kind === 'deposit' ? 'DEPOSIT_INVOICED' : 'FINAL_INVOICED', 'agent:financial-specialist');
  return c.json({ ok: true, number: inv.number });
});

/** Nabídka + smlouva: spočítá cenu z ceníku, vytvoří záznam smlouvy a podepsaný odkaz k přijetí (ADR 0005). */
admin.post('/orders/:id/quote', async (c) => {
  const id = c.req.param('id');
  const b = z.object({ pkg: z.enum(['vizitka', 'firemni', 'system']), pages: z.number().int().min(1).max(100), langs: z.number().int().min(1).max(25), rush: z.boolean().default(false), contractMarkdown: z.string().max(100_000) }).parse(await c.req.json());
  const [o] = await q<{ country: string; lang: string }>('SELECT cl.country, o.lang FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = $1', [id]);
  if (!o) return c.json({ error: 'not_found' }, 404);
  const qt = quote({ pkg: b.pkg, pages: b.pages, langs: b.langs, rush: b.rush });
  await q('UPDATE orders SET package = $2, quote = $3, price_eur = $4 WHERE id = $1', [id, b.pkg, JSON.stringify(qt), qt.totalEur]);
  const [ct] = await q<{ id: string }>(
    "INSERT INTO contracts (order_id, pdf_sha256, pdf_url, token_hash, expires_at) VALUES ($1,$2,$3,'pending', now() + interval '14 days') RETURNING id",
    [id, sha256(b.contractMarkdown), `contracts/${id}.md`] // PDF render: viz OQ, dočasně uložený Markdown s hashem
  );
  const token = sign({ orderId: id, contractId: ct.id }, 14 * 24 * 3600);
  await q('UPDATE contracts SET token_hash = $2 WHERE id = $1', [ct.id, sha256(token)]);
  const auto = autoApproveG1(qt, o.country);
  if (auto) await q("INSERT INTO gates (order_id, gate, summary, recommendation, decision, decided_note, decided_at) VALUES ($1,'G1','Standardní nabídka','auto','approve','auto-schváleno dle ADR 0008', now())", [id]);
  return c.json({ quote: qt, autoApproved: auto, acceptUrl: `${process.env.PUBLIC_WEB_URL ?? 'https://bestweby.cz'}/${o.lang}/nabidka/#${token}` });
});

/** Retence osobních údajů (ADR 0004, 0009): chaty bez zakázky po 90 dnech. */
admin.post('/retention', async (c) => {
  const r = await q('DELETE FROM chat_sessions WHERE order_id IS NULL AND expires_at < now() RETURNING id');
  return c.json({ deletedChats: r.length });
});

admin.post('/alerts', async (c) => {
  const b = z.object({
    sev: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), key: z.string().max(120), title: z.string().max(200),
    impact: z.string().max(500).optional(), cause: z.string().max(500).optional(), remedy: z.string().max(1000).optional(),
    done: z.string().max(500).optional(), waitingFor: z.string().max(300).optional()
  }).parse(await c.req.json());
  await raise(b);
  return c.json({ ok: true });
});

admin.get('/metrics', async (c) => {
  const [orders, gates, invoices, alerts, usage] = await Promise.all([
    q("SELECT status, count(*)::int AS n FROM orders GROUP BY status"),
    q("SELECT gate, order_id, summary, created_at FROM gates WHERE decision IS NULL ORDER BY created_at"),
    q("SELECT status, count(*)::int AS n, coalesce(sum(amount),0)::float AS eur FROM invoices GROUP BY status"),
    q("SELECT sev, title, remedy, created_at FROM alerts WHERE resolved_at IS NULL AND created_at > now() - interval '7 days' ORDER BY sev, created_at DESC"),
    q("SELECT month, cost_eur::float, input_tokens, output_tokens FROM usage_ledger WHERE month = to_char(now(), 'YYYY-MM')")
  ]);
  return c.json({ orders, openGates: gates, invoices, alerts, usage, budgetEur: Number(process.env.CLAUDE_MONTHLY_BUDGET_EUR ?? 20) });
});

admin.post('/reports', async (c) => {
  const b = z.object({ kind: z.enum(['daily', 'weekly']), subject: z.string().max(200), text: z.string().max(50_000), html: z.string().max(200_000).optional() }).parse(await c.req.json());
  if (process.env.OWNER_EMAIL) await sendMail({ to: process.env.OWNER_EMAIL, subject: b.subject, text: b.text, html: b.html });
  return c.json({ ok: true });
});
