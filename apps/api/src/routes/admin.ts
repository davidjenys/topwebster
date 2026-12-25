import { Hono } from 'hono';
import { z } from 'zod';
import { q, tx } from '../lib/db.js';
import { STATES, type State } from '../pipeline.js';
import { transition } from '../services/orders.js';
import { raise, withRetry } from '../lib/alerts.js';
import { clientIp, hashIp, rateLimit, safeEqual, sha256, sign } from '../lib/security.js';
import { quote, autoApproveG1, PACKAGES } from '../pricing.js';
import { sendMail } from '../lib/mail.js';
import { createInvoice, sendInvoiceEmail, upsertSubject } from '../lib/fakturoid.js';
import { apiUrl, brand, missingIntegrations, webUrl } from '../config.js';
import { renderContract } from '../lib/contract.js';
import { date, eur, greeting, mailLang, signature, weeks } from '../lib/mailText.js';
import { LAUNCHED_STATES, PKG_ORDER, publishIfAllowed, withdrawReference } from '../services/references.js';

export const admin = new Hono();

// Přístup jen s ADMIN_TOKEN (agenti v GitHub Actions). Porovnání v konstantním čase, omezení neúspěšných pokusů.
admin.use('*', async (c, next) => {
  const ipH = hashIp(clientIp(c));
  const expected = process.env.ADMIN_TOKEN ?? '';
  const got = (c.req.header('authorization') ?? '').replace(/^Bearer /, '');
  if (expected.length < 32 || !safeEqual(got, expected)) {
    if (!rateLimit(`admin-fail:${ipH}`, 10, 15 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
});

const maskEmail = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_, a, b, d) => `${a}${'*'.repeat(Math.min(b.length, 6))}${d}`);
const EU = ['AT', 'BE', 'BG', 'CY', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'];

/* ------------------------------ Zakázky ------------------------------ */

admin.get('/orders', async (c) => {
  const needs = c.req.query('needs_action') === 'true';
  const status = c.req.query('status');
  if (status && !STATES.includes(status as State)) return c.json({ error: 'bad_status' }, 400);
  const rows = await q(
    `SELECT o.id, o.status, o.package, o.lang, o.deadline, o.price_eur, o.updated_at, o.needs_action, cl.country,
            (SELECT count(*)::int FROM gates g WHERE g.order_id = o.id AND g.decision IS NOT NULL AND g.consumed_at IS NULL) AS decided_gates
     FROM orders o JOIN clients cl ON cl.id = o.client_id
     WHERE ($1::boolean IS FALSE OR o.needs_action) AND ($2::text IS NULL OR o.status = $2)
     ORDER BY o.deadline NULLS LAST, o.created_at LIMIT 50`,
    [needs, status ?? null]
  );
  return c.json(rows);
});

/** Detail pro agenty. E-mail klienta je maskovaný: zprávy jdou přes /admin/messages, agent adresu nepotřebuje. */
admin.get('/orders/:id', async (c) => {
  const id = c.req.param('id');
  const [o] = await q<Record<string, unknown> & { email: string }>(
    `SELECT o.*, cl.email, cl.name, cl.company, cl.ico, cl.dic, cl.country, cl.billing
     FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = $1`, [id]
  );
  if (!o) return c.json({ error: 'not_found' }, 404);
  const [events, gates, invoices, contracts, messages] = await Promise.all([
    q('SELECT from_state, to_state, actor, note, created_at FROM order_events WHERE order_id = $1 ORDER BY id', [id]),
    q('SELECT id, gate, summary, decision, decided_note, decided_at, consumed_at, created_at FROM gates WHERE order_id = $1 ORDER BY created_at', [id]),
    q('SELECT id, kind, number, amount, status, due_date, paid_at, reminders_sent FROM invoices WHERE order_id = $1', [id]),
    q('SELECT id, version, pdf_sha256, accepted_at, expires_at, superseded_at FROM contracts WHERE order_id = $1 ORDER BY version', [id]),
    q('SELECT kind, subject, created_at FROM messages WHERE order_id = $1 ORDER BY id', [id])
  ]);
  return c.json({ ...o, email: maskEmail(o.email), events, gates, invoices, contracts, messages });
});

admin.patch('/orders/:id', async (c) => {
  const b = z.object({
    needsAction: z.boolean().optional(),
    deadline: z.iso.date().nullable().optional(),
    tokenBudget: z.number().int().min(0).max(50_000_000).optional(),
    tokensUsedAdd: z.number().int().min(0).max(50_000_000).optional(),
    billing: z.object({
      street: z.string().max(160), city: z.string().max(80), zip: z.string().max(16),
      vat_no: z.string().regex(/^[A-Z]{2}[0-9A-Z+*.]{2,13}$/).optional(), vat_verified_at: z.iso.datetime().optional()
    }).optional()
  }).parse(await c.req.json());
  const id = c.req.param('id');
  const r = await q<{ token_budget: number | null; tokens_used: number }>(
    `UPDATE orders SET needs_action = COALESCE($2, needs_action), deadline = CASE WHEN $3::boolean THEN $4::date ELSE deadline END,
       token_budget = COALESCE($5, token_budget), tokens_used = tokens_used + COALESCE($6, 0), updated_at = now()
     WHERE id = $1 RETURNING token_budget, tokens_used`,
    [id, b.needsAction ?? null, b.deadline !== undefined, b.deadline ?? null, b.tokenBudget ?? null, b.tokensUsedAdd ?? null]
  );
  if (!r.length) return c.json({ error: 'not_found' }, 404);
  if (b.billing) await q('UPDATE clients SET billing = $2, dic = $3 FROM orders o WHERE o.client_id = clients.id AND o.id = $1', [id, JSON.stringify(b.billing), b.billing.vat_no ?? null]);
  const { token_budget: budget, tokens_used: used } = r[0];
  const overBudget = budget ? used > budget * 1.5 : false;
  if (overBudget) await raise({ sev: 3, key: `tokens-${id}`, title: `Zakázka ${id} přečerpala 150 % rozpočtu tokenů`, remedy: 'Orchestrátor otevře G5; rozhodnout o pokračování.' });
  return c.json({ ok: true, tokensUsed: used, overBudget });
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

/**
 * Nabídka + smlouva: cena jen z ceníku, smlouvu skládá API ze šablony (agent dodá jen data). Uloží přesný text a jeho hash
 * (ADR 0005). Předchozí návrh se zneplatní. Zvláštní ujednání nebo nestandardní rozsah = vždy G1.
 */
admin.post('/orders/:id/quote', async (c) => {
  const id = c.req.param('id');
  const b = z.object({
    pkg: z.enum(['vizitka', 'firemni', 'system']), pages: z.number().int().min(1).max(100), langs: z.number().int().min(1).max(25),
    languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(25).optional(),
    rush: z.boolean().default(false), deadline: z.iso.date().optional(), specialTerms: z.string().max(2000).optional()
  }).parse(await c.req.json());
  const [o] = await q<{ country: string; status: State; name: string; email: string; company: string | null; ico: string | null; billing: Record<string, string> }>(
    'SELECT cl.country, o.status, cl.name, cl.email, cl.company, cl.ico, cl.billing FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = $1', [id]
  );
  if (!o) return c.json({ error: 'not_found' }, 404);
  if (o.status !== 'QUOTE_DRAFT') return c.json({ error: `wrong_state ${o.status}` }, 409);
  if (!o.billing?.street || !o.billing?.city || !o.billing?.zip) return c.json({ error: 'billing_required', hint: 'PATCH /admin/orders/:id {billing:{street,city,zip}}' }, 422);
  const qt = quote({ pkg: b.pkg, pages: b.pages, langs: b.langs, rush: b.rush });
  let contractMd: string;
  try {
    contractMd = renderContract({
      orderId: id, client: { name: o.name, email: o.email, company: o.company, ico: o.ico, country: o.country, billing: o.billing },
      pkg: b.pkg, languages: b.languages ?? [], weeks: qt.weeks, deadline: b.deadline, totalEur: qt.totalEur, reverseCharge: o.country !== 'CZ', specialTerms: b.specialTerms
    });
  } catch (e) {
    return c.json({ error: String((e as Error).message) }, 422);
  }
  if (/\[DOPLNIT/.test(contractMd)) return c.json({ error: 'contract_has_placeholders', hint: 'Doplnit údaje v docs/legal (npm run legal:check)' }, 422);
  const auto = autoApproveG1(qt, o.country) && !b.specialTerms?.trim();
  await tx(async (cl) => {
    await cl.query('UPDATE orders SET package = $2, quote = $3, price_eur = $4, updated_at = now() WHERE id = $1', [id, b.pkg, JSON.stringify(qt), qt.totalEur]);
    const v = await cl.query<{ v: number }>(
      'UPDATE contracts SET superseded_at = now() WHERE order_id = $1 AND superseded_at IS NULL AND accepted_at IS NULL RETURNING version AS v', [id]
    );
    const version = Math.max(0, ...v.rows.map((r) => r.v)) + 1;
    // Schválení G1 patří ke konkrétní nabídce: nová kalkulace zneplatní dřívější nespotřebované schválení.
    await cl.query("UPDATE gates SET consumed_at = now(), decided_note = coalesce(decided_note,'') || ' [zneplatněno novou nabídkou]' WHERE order_id = $1 AND gate = 'G1' AND consumed_at IS NULL AND decision IS NOT NULL", [id]);
    await cl.query(
      `INSERT INTO contracts (order_id, version, pdf_sha256, pdf_url, contract_md, token_hash, expires_at)
       VALUES ($1,$2,$3,$4,$5,'unsent', now() + interval '14 days')`,
      [id, version, sha256(contractMd), `contracts/${id}-v${version}.md`, contractMd]
    );
    if (auto) {
      await cl.query(
        `INSERT INTO gates (order_id, gate, summary, recommendation, decision, decided_note, decided_at)
         VALUES ($1,'G1',$2,'auto','approve','auto-schváleno dle ADR 0008 / OQ-08', now())`,
        [id, `Standardní nabídka ${qt.totalEur} € (${PACKAGES[b.pkg].name}), klient ${o.country}`]
      );
    }
  });
  return c.json({ quote: qt, autoApproved: auto, next: auto ? 'POST /admin/orders/:id/quote/send' : 'POST /admin/gates (G1)' });
});

/**
 * Odeslání nabídky klientovi: vyžaduje schválenou G1, posune stav na QUOTE_SENT a pošle e-mail s odkazem.
 * Odkaz (token) vzniká jen tady a odchází jen klientovi; v DB je pouze jeho hash.
 */
admin.post('/orders/:id/quote/send', async (c) => {
  const id = c.req.param('id');
  const b = z.object({ intro: z.string().max(1500).optional() }).parse(await c.req.json().catch(() => ({})));
  const [ct] = await q<{ id: string; lang: string; email: string; name: string; quote: { totalEur: number; weeks: [number, number] } }>(
    `SELECT ct.id, o.lang, cl.email, cl.name, o.quote FROM contracts ct JOIN orders o ON o.id = ct.order_id JOIN clients cl ON cl.id = o.client_id
     WHERE ct.order_id = $1 AND ct.superseded_at IS NULL AND ct.accepted_at IS NULL AND ct.expires_at > now()`, [id]
  );
  if (!ct) return c.json({ error: 'no_active_quote' }, 409);
  const token = sign('quote', { orderId: id, contractId: ct.id }, 14 * 24 * 3600);
  try {
    await tx(async (cl) => {
      await transition(id, 'QUOTE_SENT', 'agent:sales-manager', 'nabídka odeslána', cl);
      await cl.query('UPDATE contracts SET token_hash = $2 WHERE id = $1', [ct.id, sha256(token)]);
    });
  } catch (e) {
    return c.json({ error: String((e as Error).message) }, 409);
  }
  const url = `${webUrl()}/${ct.lang}/nabidka/#${token}`;
  const l = mailLang(ct.lang);
  const intro = b.intro ? b.intro + '\n\n' : '';
  const price = eur(Number(ct.quote.totalEur), l);
  const term = weeks(ct.quote.weeks[0], ct.quote.weeks[1], l);
  const body = {
    cs: `posíláme nabídku k zakázce ${id}: ${price} (konečná cena), dodání za ${term}.\n\nNabídku, smlouvu a obchodní podmínky si prohlédnete a potvrdíte zde (odkaz platí 14 dní):\n${url}`,
    sk: `posielame ponuku k zákazke ${id}: ${price} (konečná cena), dodanie za ${term}.\n\nPonuku, zmluvu a obchodné podmienky si pozriete a potvrdíte tu (odkaz platí 14 dní):\n${url}`,
    en: `here is our quote for order ${id}: ${price} (final price), delivery in ${term}.\n\nYou can review and accept the quote, contract and terms here (the link is valid for 14 days):\n${url}`
  }[l];
  const text = `${greeting(l, ct.name)}\n\n${intro}${body}\n\n${signature(l, 'ai')}`;
  const subject = { cs: `[${id}] Nabídka a smlouva k potvrzení`, sk: `[${id}] Ponuka a zmluva na potvrdenie`, en: `[${id}] Your quote and contract` }[l];
  await sendMail({ to: ct.email, subject, text });
  await q("INSERT INTO messages (order_id, kind, subject, body) VALUES ($1,'transactional',$2,$3)", [id, subject, text.replace(url, '[odkaz k přijetí]')]);
  return c.json({ ok: true });
});

/** Faktury: záloha 50 % a doplatek (= cena − záloha). Idempotentní (UNIQUE order_id+kind). */
admin.post('/orders/:id/invoice', async (c) => {
  const id = c.req.param('id');
  const { kind } = z.object({ kind: z.enum(['deposit', 'final']) }).parse(await c.req.json());
  const [o] = await q<{ price_eur: string; status: State; lang: string; email: string; name: string; company: string | null; ico: string | null; country: string; billing: Record<string, string> }>(
    `SELECT o.price_eur, o.status, o.lang, cl.email, cl.name, cl.company, cl.ico, cl.country, cl.billing FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = $1`, [id]
  );
  if (!o?.price_eur) return c.json({ error: 'no_price' }, 409);
  const needState = kind === 'deposit' ? 'ACCEPTED' : 'LAUNCHED';
  const existing = await q('SELECT number FROM invoices WHERE order_id = $1 AND kind = $2', [id, kind]);
  if (existing.length) return c.json({ ok: true, duplicate: true, number: existing[0].number });
  if (o.status !== needState) return c.json({ error: `wrong_state ${o.status}` }, 409);
  const dic = String(o.billing?.vat_no ?? '');
  // ADR 0006: mimo CZ jen B2B v EU s DIČ ověřeným ve VIES (reverse charge); jinak brána G4.
  if (o.country !== 'CZ' && !(EU.includes(o.country) && dic && o.billing?.vat_verified_at)) return c.json({ error: 'gate_G4_vat_required' }, 409);
  const reverseCharge = o.country !== 'CZ';
  const price = Number(o.price_eur);
  const deposit = Math.round(price / 2);
  const amount = kind === 'deposit' ? deposit : price - deposit;
  const subjectId = await withRetry(`fakt-subj-${id}`, 'Fakturoid: založení odběratele', () => upsertSubject({
    name: o.company ?? o.name, email: o.email, registration_no: o.ico ?? undefined, country: o.country, vat_no: dic || undefined,
    street: o.billing?.street, city: o.billing?.city, zip: o.billing?.zip
  }), 'Zkontrolovat přihlašovací údaje Fakturoidu a fakturační údaje klienta.');
  const inv = await withRetry(`fakt-inv-${id}-${kind}`, 'Fakturoid: vystavení faktury', () => createInvoice({
    subjectId, orderId: id, currency: 'EUR', lang: o.lang, proforma: kind === 'deposit',
    note: reverseCharge ? 'Daň odvede zákazník / Reverse charge (čl. 196 směrnice 2006/112/ES)' : 'Nejsem plátce DPH.',
    lines: [{ name: `${kind === 'deposit' ? 'Záloha 50 %' : 'Doplatek'} · web na míru · ${id}`, quantity: 1, unit_price: amount }]
  }), 'Obnovit FAKTUROID_CLIENT_SECRET v Render env a zopakovat POST /admin/orders/<ID>/invoice.');
  await tx(async (cl) => {
    await cl.query('INSERT INTO invoices (order_id, kind, external_id, number, amount, due_date) VALUES ($1,$2,$3,$4,$5,$6)', [id, kind, String(inv.id), inv.number, amount, inv.due_on]);
    await transition(id, kind === 'deposit' ? 'DEPOSIT_INVOICED' : 'FINAL_INVOICED', 'agent:financial-specialist', `faktura ${inv.number}`, cl);
  });
  await sendInvoiceEmail(inv.id).catch(() => raise({ sev: 3, key: `inv-mail-${id}`, title: `Faktura ${inv.number} vystavena, ale e-mail se neodeslal`, remedy: 'Odeslat ručně z Fakturoidu.' }));
  return c.json({ ok: true, number: inv.number, amount });
});

/* ------------------------------ Faktury ------------------------------ */

admin.get('/invoices', async (c) => {
  const status = c.req.query('status') ?? 'open';
  const rows = await q(
    `SELECT i.id, i.order_id, i.kind, i.number, i.amount::float, i.status, i.due_date, i.reminders_sent, i.last_reminder_at,
            GREATEST(0, current_date - i.due_date) AS days_overdue
     FROM invoices i WHERE i.status = $1 ORDER BY i.due_date NULLS LAST LIMIT 100`, [status]
  );
  return c.json(rows);
});

/** Upomínka v jazyce klienta. Max. 3 a nejdřív po 6 dnech od předchozí; po 21 dnech po splatnosti doporučí G4. */
admin.post('/invoices/:id/remind', async (c) => {
  const [i] = await q<{ order_id: string; number: string; amount: string; due_date: string; reminders_sent: number; last_reminder_at: string | null; email: string; name: string; lang: string; overdue: number }>(
    `SELECT i.order_id, i.number, i.amount, i.due_date, i.reminders_sent, i.last_reminder_at, cl.email, cl.name, o.lang,
            current_date - i.due_date AS overdue
     FROM invoices i JOIN orders o ON o.id = i.order_id JOIN clients cl ON cl.id = o.client_id WHERE i.id = $1 AND i.status = 'open'`,
    [c.req.param('id')]
  );
  if (!i) return c.json({ error: 'not_found_or_paid' }, 404);
  if (i.overdue < 1) return c.json({ error: 'not_overdue' }, 409);
  if (i.reminders_sent >= 3) return c.json({ error: 'max_reminders', recommend: 'G4' }, 409);
  if (i.last_reminder_at && Date.now() - new Date(i.last_reminder_at).getTime() < 6 * 86_400_000) return c.json({ error: 'too_soon' }, 409);
  const l = mailLang(i.lang);
  const amount = eur(Number(i.amount), l);
  const due = date(i.due_date, l);
  const subject = { cs: `[${i.order_id}] Připomínka platby faktury ${i.number}`, sk: `[${i.order_id}] Pripomienka platby faktúry ${i.number}`, en: `[${i.order_id}] Payment reminder for invoice ${i.number}` }[l];
  const body = {
    cs: `dovolujeme si připomenout fakturu ${i.number} na ${amount} se splatností ${due}. Pokud jste ji už zaplatili, děkujeme a tuto zprávu prosím ignorujte.`,
    sk: `dovoľujeme si pripomenúť faktúru ${i.number} na ${amount} so splatnosťou ${due}. Ak ste ju už zaplatili, ďakujeme a túto správu prosím ignorujte.`,
    en: `this is a friendly reminder of invoice ${i.number} for ${amount}, due on ${due}. If you have already paid, thank you and please ignore this message.`
  }[l];
  const text = `${greeting(l, i.name)}\n\n${body}\n\n${signature(l)}`;
  await sendMail({ to: i.email, subject, text });
  await q('UPDATE invoices SET reminders_sent = reminders_sent + 1, last_reminder_at = now() WHERE id = $1', [c.req.param('id')]);
  await q("INSERT INTO messages (order_id, kind, subject, body) VALUES ($1,'reminder',$2,$3)", [i.order_id, subject, text]);
  return c.json({ ok: true, remindersSent: i.reminders_sent + 1, recommend: i.overdue > 21 ? 'G4' : undefined });
});

/* ------------------------------ Komunikace ------------------------------ */

/** Zpráva klientovi. API doplní adresu, podpis a označení AI; uloží kopii. idemKey brání dvojímu odeslání při opakování běhu. */
admin.post('/messages', async (c) => {
  const b = z.object({
    orderId: z.string().regex(/^TW-\d{4}-\d{4}$/),
    kind: z.enum(['transactional', 'review_request']).default('transactional'),
    subject: z.string().min(3).max(150).refine((s) => !/[\r\n]/.test(s)),
    text: z.string().min(10).max(10_000),
    idemKey: z.string().max(120).optional()
  }).parse(await c.req.json());
  const [o] = await q<{ email: string; lang: string; anonymized_at: string | null }>(
    'SELECT cl.email, o.lang, cl.anonymized_at FROM orders o JOIN clients cl ON cl.id = o.client_id WHERE o.id = $1', [b.orderId]
  );
  if (!o || o.anonymized_at) return c.json({ error: 'not_found' }, 404);
  const footer = `\n\n${signature(mailLang(o.lang), 'ai')}`;
  const subject = `[${b.orderId}] ${b.subject}`;
  const ins = await q<{ id: string }>(
    'INSERT INTO messages (order_id, kind, subject, body, idem_key) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (idem_key) DO NOTHING RETURNING id',
    [b.orderId, b.kind, subject, b.text + footer, b.idemKey ?? null]
  );
  if (!ins.length) return c.json({ ok: true, duplicate: true });
  await sendMail({ to: o.email, subject, text: b.text + footer });
  return c.json({ ok: true });
});

/* ------------------------------ Brány ------------------------------ */

admin.post('/gates', async (c) => {
  const b = z.object({
    orderId: z.string().optional(),
    gate: z.enum(['G1', 'G2', 'G3', 'G4', 'G5']),
    summary: z.string().max(800),
    recommendation: z.string().max(800),
    risks: z.string().max(800).optional()
  }).parse(await c.req.json());
  // Nezakládat duplicitní otevřenou bránu (orchestrátor běží opakovaně).
  const open = await q<{ id: string }>('SELECT id FROM gates WHERE order_id IS NOT DISTINCT FROM $1 AND gate = $2 AND decision IS NULL', [b.orderId ?? null, b.gate]);
  if (open.length) return c.json({ id: open[0].id, duplicate: true });
  const [g] = await q<{ id: string }>('INSERT INTO gates (order_id, gate, summary, recommendation, risks) VALUES ($1,$2,$3,$4,$5) RETURNING id', [b.orderId ?? null, b.gate, b.summary, b.recommendation, b.risks ?? null]);
  const link = (d: string) => `${apiUrl()}/public/gates/${sign('gate', { gateId: g.id, decision: d })}`;
  if (process.env.OWNER_EMAIL) {
    await sendMail({
      to: process.env.OWNER_EMAIL,
      subject: `[${b.gate}] Rozhodnutí: ${b.orderId ?? 'provoz'}`,
      text: `${b.summary}\n\nDoporučení: ${b.recommendation}\nRizika: ${b.risks ?? '-'}\n\nSchválit: ${link('approve')}\nUpravit: ${link('modify')}\nZamítnout: ${link('reject')}\n\n(Odkazy platí 72 h; po otevření rozhodnutí potvrdíte tlačítkem.)`
    });
  } else {
    await raise({ sev: 3, key: 'no-owner-email', title: 'Brána vytvořena, ale OWNER_EMAIL není nastaven', remedy: 'Nastavit OWNER_EMAIL v Render env.' });
  }
  if (b.orderId) await q('UPDATE orders SET needs_action = false WHERE id = $1', [b.orderId]);
  return c.json({ id: g.id });
});

admin.get('/gates', async (c) => {
  const state = c.req.query('state') ?? 'open';
  const where = state === 'decided' ? 'decision IS NOT NULL AND consumed_at IS NULL' : state === 'expired' ? 'decision IS NULL AND expires_at < now()' : 'decision IS NULL';
  return c.json(await q(`SELECT id, order_id, gate, summary, decision, decided_note, decided_at, created_at, expires_at FROM gates WHERE ${where} ORDER BY created_at LIMIT 100`));
});

/** Převzetí rozhodnutí brány, která nevede k přechodu stavu (G4 upomínky, G5, zamítnutí). */
admin.post('/gates/:id/consume', async (c) => {
  const r = await q('UPDATE gates SET consumed_at = now() WHERE id = $1 AND decision IS NOT NULL AND consumed_at IS NULL RETURNING id', [c.req.param('id')]);
  return r.length ? c.json({ ok: true }) : c.json({ error: 'not_decided_or_consumed' }, 409);
});

/* ------------------------------ Recenze ------------------------------ */

admin.get('/reviews', async (c) => {
  return c.json(await q('SELECT id, order_id, rating, body, display_name, lang, status, created_at FROM reviews WHERE status = $1 ORDER BY created_at', [c.req.query('status') ?? 'pending']));
});

/** Moderace dle ADR 0007: zamítnout jen spam/vulgarity/osobní údaje třetích osob, negativní hodnocení se nemaže. Text se nikdy neupravuje. */
admin.post('/reviews/:id', async (c) => {
  const b = z.object({
    action: z.enum(['publish', 'reject', 'reply']),
    reason: z.enum(['spam', 'vulgarity', 'third_party_personal_data']).optional(),
    reply: z.string().max(1500).optional()
  }).parse(await c.req.json());
  if (b.action === 'reject' && !b.reason) return c.json({ error: 'reason_required' }, 400);
  const sql = b.action === 'publish'
    ? "UPDATE reviews SET status = 'published', published_at = now() WHERE id = $1 AND status = 'pending' RETURNING id"
    : b.action === 'reject'
      ? "UPDATE reviews SET status = 'rejected', reject_reason = $2 WHERE id = $1 AND status = 'pending' RETURNING id"
      : 'UPDATE reviews SET reply = $2 WHERE id = $1 RETURNING id';
  const r = await q(sql, b.action === 'publish' ? [c.req.param('id')] : [c.req.param('id'), b.action === 'reject' ? b.reason : b.reply]);
  return r.length ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
});

/* ------------------------------ GDPR ------------------------------ */

/**
 * Export nebo výmaz údajů subjektu. Výmaz je vždy přes schválenou G5 (ADR 0008).
 * Smlouvy a faktury se ze zákona uchovávají 10 let: u takového klienta se anonymizuje vše ostatní (chat, poptávka).
 */
admin.post('/privacy', async (c) => {
  const b = z.object({ email: z.email(), action: z.enum(['export', 'delete']), gateId: z.uuid().optional() }).parse(await c.req.json());
  const email = b.email.toLowerCase();
  const [cl] = await q<{ id: string }>('SELECT id FROM clients WHERE email = $1', [email]);
  if (!cl) return c.json({ found: false });
  if (b.action === 'export') {
    const [client, orders, chats, reviews, messages] = await Promise.all([
      q('SELECT email, name, company, ico, dic, country, lang, billing, consent_at, created_at FROM clients WHERE id = $1', [cl.id]),
      q('SELECT id, status, package, intake, quote, price_eur, created_at FROM orders WHERE client_id = $1', [cl.id]),
      q('SELECT s.created_at, s.messages FROM chat_sessions s JOIN orders o ON o.id = s.order_id WHERE o.client_id = $1', [cl.id]),
      q('SELECT r.rating, r.body, r.created_at FROM reviews r JOIN orders o ON o.id = r.order_id WHERE o.client_id = $1', [cl.id]),
      q('SELECT m.kind, m.subject, m.body, m.created_at FROM messages m JOIN orders o ON o.id = m.order_id WHERE o.client_id = $1 ORDER BY m.id', [cl.id])
    ]);
    return c.json({ found: true, client: client[0], orders, chats, reviews, messages });
  }
  const result = await tx(async (t) => {
    // Schválení se spotřebuje ve stejné transakci: jedna brána = jeden výmaz, nejde ji použít na jiného klienta.
    const gate = b.gateId ? await t.query("UPDATE gates SET consumed_at = now() WHERE id = $1 AND gate = 'G5' AND decision = 'approve' AND consumed_at IS NULL RETURNING id", [b.gateId]) : null;
    if (!gate?.rows.length) return null;
    const legal = await t.query(
      `SELECT 1 FROM orders o WHERE o.client_id = $1 AND (EXISTS (SELECT 1 FROM invoices i WHERE i.order_id = o.id)
         OR EXISTS (SELECT 1 FROM contracts ct WHERE ct.order_id = o.id AND ct.accepted_at IS NOT NULL))`, [cl.id]
    );
    await t.query('DELETE FROM chat_sessions WHERE order_id IN (SELECT id FROM orders WHERE client_id = $1)', [cl.id]);
    await t.query("UPDATE orders SET intake = jsonb_build_object('anonymized', true) WHERE client_id = $1", [cl.id]);
    await t.query('UPDATE reviews SET display_name = NULL WHERE order_id IN (SELECT id FROM orders WHERE client_id = $1)', [cl.id]);
    await t.query('UPDATE site_references SET withdrawn_at = now() WHERE withdrawn_at IS NULL AND order_id IN (SELECT id FROM orders WHERE client_id = $1)', [cl.id]);
    await t.query('UPDATE orders SET reference_consent_at = NULL WHERE client_id = $1', [cl.id]);
    await t.query('UPDATE contracts SET contract_md = NULL WHERE accepted_at IS NULL AND order_id IN (SELECT id FROM orders WHERE client_id = $1)', [cl.id]);
    if (legal.rows.length) return 'restricted_legal_retention';
    await t.query('DELETE FROM messages WHERE order_id IN (SELECT id FROM orders WHERE client_id = $1)', [cl.id]);
    await t.query(
      `UPDATE clients SET email = 'anon-' || id || '@invalid', name = NULL, company = NULL, ico = NULL, dic = NULL,
         billing = '{}'::jsonb, anonymized_at = now() WHERE id = $1`, [cl.id]
    );
    return 'anonymized';
  });
  if (!result) return c.json({ error: 'gate_G5_required' }, 409);
  return c.json({ found: true, result });
});

/** Retence (ADR 0004, 0009): chaty bez zakázky po 90 dnech; leady bez smlouvy nečinné 90 dní se anonymizují. */
admin.post('/retention', async (c) => {
  const chats = await q('DELETE FROM chat_sessions WHERE order_id IS NULL AND expires_at < now() RETURNING id');
  const leads = await q<{ id: string }>(
    `WITH old AS (
       SELECT id, status FROM orders
       WHERE status IN ('NEW_LEAD','BRIEFING','QUOTE_DRAFT','QUOTE_SENT','ON_HOLD','CANCELLED') AND updated_at < now() - interval '90 days'
         AND NOT (intake ? 'anonymized')
         AND NOT EXISTS (SELECT 1 FROM contracts ct WHERE ct.order_id = orders.id AND ct.accepted_at IS NOT NULL)
       FOR UPDATE
     ), upd AS (
       UPDATE orders o SET intake = jsonb_build_object('anonymized', true), status = 'CANCELLED', needs_action = false, updated_at = now()
       FROM old WHERE o.id = old.id RETURNING o.id, old.status AS from_state
     ), ev AS (
       INSERT INTO order_events (order_id, from_state, to_state, actor, note)
       SELECT id, from_state, 'CANCELLED', 'system', 'retence: nečinný lead 90 dní, údaje anonymizovány' FROM upd
     )
     SELECT id FROM upd`
  );
  const ids = leads.map((l) => l.id);
  await q('DELETE FROM chat_sessions WHERE order_id = ANY($1)', [ids]);
  await q('DELETE FROM messages WHERE order_id = ANY($1)', [ids]);
  await q('UPDATE contracts SET contract_md = NULL WHERE accepted_at IS NULL AND order_id = ANY($1)', [ids]); // návrh smlouvy obsahuje jméno a adresu
  const clients = await q(
    `UPDATE clients SET email = 'anon-' || id || '@invalid', name = NULL, company = NULL, ico = NULL, dic = NULL, billing = '{}'::jsonb, anonymized_at = now()
     WHERE anonymized_at IS NULL AND NOT EXISTS (
       SELECT 1 FROM orders o WHERE o.client_id = clients.id AND NOT (o.intake ? 'anonymized')
     ) AND EXISTS (SELECT 1 FROM orders o WHERE o.client_id = clients.id)
       AND NOT EXISTS (SELECT 1 FROM orders o JOIN invoices i ON i.order_id = o.id WHERE o.client_id = clients.id)
     RETURNING id`
  );
  return c.json({ deletedChats: chats.length, anonymizedLeads: leads.length, anonymizedClients: clients.length });
});

/* ------------------------------ Provoz ------------------------------ */

admin.post('/alerts', async (c) => {
  const b = z.object({
    sev: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), key: z.string().max(120), title: z.string().max(200),
    impact: z.string().max(500).optional(), cause: z.string().max(500).optional(), remedy: z.string().max(1000).optional(),
    done: z.string().max(500).optional(), waitingFor: z.string().max(300).optional()
  }).parse(await c.req.json());
  await raise(b);
  return c.json({ ok: true });
});

admin.post('/alerts/:id/resolve', async (c) => {
  const r = await q('UPDATE alerts SET resolved_at = now() WHERE id = $1 AND resolved_at IS NULL RETURNING id', [c.req.param('id')]);
  return r.length ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
});

admin.get('/metrics', async (c) => {
  const period = ({ '24h': '24 hours', '7d': '7 days', '30d': '30 days' } as Record<string, string>)[c.req.query('period') ?? '24h'] ?? '24 hours';
  const [orders, events, gates, invoices, alerts, usage, auto] = await Promise.all([
    q('SELECT status, count(*)::int AS n FROM orders GROUP BY status'),
    q(`SELECT to_state, count(*)::int AS n FROM order_events WHERE created_at > now() - $1::interval AND to_state IS NOT NULL GROUP BY to_state`, [period]),
    q('SELECT id, gate, order_id, summary, created_at, expires_at FROM gates WHERE decision IS NULL ORDER BY created_at'),
    q('SELECT status, count(*)::int AS n, coalesce(sum(amount),0)::float AS eur FROM invoices GROUP BY status'),
    q("SELECT id, sev, title, remedy, created_at FROM alerts WHERE resolved_at IS NULL AND created_at > now() - interval '7 days' ORDER BY sev, created_at DESC"),
    q("SELECT month, cost_eur::float, input_tokens, output_tokens FROM usage_ledger WHERE month = to_char(now(), 'YYYY-MM')"),
    q(`SELECT count(*) FILTER (WHERE recommendation = 'auto')::int AS auto, count(*)::int AS total FROM gates WHERE gate IN ('G1','G2') AND created_at > now() - $1::interval`, [period])
  ]);
  return c.json({ period, orders, events, openGates: gates, invoices, alerts, usage, autoApproval: auto[0], budgetEur: Number(process.env.CLAUDE_MONTHLY_BUDGET_EUR ?? 20), missingIntegrations: missingIntegrations() });
});

admin.post('/reports', async (c) => {
  const b = z.object({ kind: z.enum(['daily', 'weekly']), subject: z.string().max(200).refine((s) => !/[\r\n]/.test(s)), text: z.string().max(50_000), html: z.string().max(200_000).optional() }).parse(await c.req.json());
  if (!process.env.OWNER_EMAIL) return c.json({ error: 'owner_email_missing' }, 409);
  await sendMail({ to: process.env.OWNER_EMAIL, subject: b.subject, text: b.text, html: b.html });
  return c.json({ ok: true });
});

/**
 * Reference dodaného webu (docs/pipeline.md, krok po LAUNCHED). Agent založí koncept s adresou a krátkým popisem
 * v jazycích webu; zveřejní se sám, jakmile je souhlas klienta. Popis jen podle spec.md, nic nevymýšlet.
 */
const RefBody = z.object({
  orderId: z.string().regex(/^TW-\d{4}-\d{4}$/),
  url: z.url().max(300).refine((u) => u.startsWith('https://'), 'https_only'),
  title: z.string().trim().min(2).max(80),
  summary: z.record(z.string().regex(/^[a-z]{2}$/), z.string().trim().min(10).max(300)),
  pkg: z.enum(PKG_ORDER).optional()
});
admin.post('/references', async (c) => {
  const b = RefBody.safeParse(await c.req.json().catch(() => null));
  if (!b.success) return c.json({ error: 'bad_request', fields: b.error.issues.map((i) => i.path.join('.')) }, 400);
  const o = await q<{ status: string; pkg: string | null }>("SELECT status, package AS pkg FROM orders WHERE id = $1", [b.data.orderId]);
  if (!o[0]) return c.json({ error: 'not_found' }, 404);
  if (!LAUNCHED_STATES.includes(o[0].status)) return c.json({ error: 'not_launched' }, 409);
  const pkg = b.data.pkg ?? o[0].pkg;
  if (!pkg || !(PKG_ORDER as readonly string[]).includes(pkg)) return c.json({ error: 'pkg_required' }, 400);
  await q(
    `INSERT INTO site_references (order_id, url, title, summary, pkg) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (order_id) DO UPDATE SET url = EXCLUDED.url, title = EXCLUDED.title, summary = EXCLUDED.summary,
       pkg = EXCLUDED.pkg, updated_at = now()`,
    [b.data.orderId, b.data.url, b.data.title, JSON.stringify(b.data.summary), pkg]
  );
  return c.json({ ok: true, status: await publishIfAllowed(b.data.orderId) });
});

/** Souhlas klienta dodatečně (např. odpověď na předávací e-mail) nebo jeho odvolání. */
admin.post('/references/:orderId/:action{consent|withdraw}', async (c) => {
  const orderId = c.req.param('orderId');
  if (!/^TW-\d{4}-\d{4}$/.test(orderId)) return c.json({ error: 'bad_request' }, 400);
  if (c.req.param('action') === 'withdraw') return c.json({ ok: await withdrawReference(orderId) });
  const r = await q('UPDATE orders SET reference_consent_at = now() WHERE id = $1 RETURNING id', [orderId]);
  if (!r.length) return c.json({ error: 'not_found' }, 404);
  await q('UPDATE site_references SET withdrawn_at = NULL, published_at = NULL WHERE order_id = $1 AND withdrawn_at IS NOT NULL', [orderId]);
  return c.json({ ok: true, status: await publishIfAllowed(orderId) });
});

admin.get('/references', async (c) =>
  c.json(await q(
    `SELECT r.order_id, r.url, r.title, r.pkg, r.launched_at, r.published_at, r.withdrawn_at, o.reference_consent_at, o.status
     FROM site_references r JOIN orders o ON o.id = r.order_id ORDER BY r.created_at DESC`
  ))
);
