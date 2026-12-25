import { Hono } from 'hono';
import { z } from 'zod';
import { isIP } from 'node:net';
import { q, tx } from '../lib/db.js';
import { createLead, transition } from '../services/orders.js';
import { clientIp, esc, hashIp, otp, rateLimit, safeEqual, sha256, verify } from '../lib/security.js';
import { sendMail } from '../lib/mail.js';
import { brand } from '../config.js';
import { notifyPipeline } from '../lib/dispatch.js';
import { getFx } from '../lib/fx.js';
import { mailLang, signature } from '../lib/mailText.js';
import { publicReferences } from '../services/references.js';
import { createChallenge, verifySolution, POW_SCOPES, type PowScope } from '../lib/pow.js';

export const pub = new Hono();

const Lang = z.string().regex(/^[a-z]{2}$/);
type QuoteToken = { orderId: string; contractId: string };

/** Úloha proof-of-work pro formuláře (ochrana proti robotům, lib/pow.ts). */
pub.get('/challenge', (c) => {
  const scope = c.req.query('scope') as PowScope;
  if (!POW_SCOPES.includes(scope)) return c.json({ error: 'bad_request' }, 400);
  if (!rateLimit(`pow:${hashIp(clientIp(c))}`, 30, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  c.header('Cache-Control', 'no-store');
  return c.json(createChallenge(scope));
});

/** Zveřejněné reference (web je stahuje při sestavení, viz apps/web/scripts/references-update.mjs). */
pub.get('/references', async (c) => {
  if (!rateLimit(`read:${hashIp(clientIp(c))}`, 120, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  c.header('Cache-Control', 'public, max-age=300');
  return c.json(await publicReferences());
});

/** Kurzy ECB pro ceník v místní měně (veřejná data, sdílená mezipaměť). */
pub.get('/fx', async (c) => {
  if (!rateLimit(`fx:${hashIp(clientIp(c))}`, 120, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const fx = await getFx();
  if (!fx) return c.json({ error: 'unavailable' }, 503);
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json(fx);
});

/** Formulářová poptávka (fallback bez AI). */
pub.post('/leads', async (c) => {
  const ip = hashIp(clientIp(c));
  if (!rateLimit(`lead:${ip}`, 5, 60 * 60_000) || !rateLimit('lead:global', 200, 60 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return c.json({ error: 'bad_request' }, 400);
  if (body.website) return c.json({ ok: true }); // honeypot: bot dostane „úspěch“, nic se neuloží
  const pow = verifySolution(body.pow, 'lead');
  if (pow !== 'ok') return c.json({ error: 'pow', reason: pow }, 400);
  const lang = Lang.safeParse(body.lang).success ? String(body.lang) : 'en';
  try {
    // Číslo poptávky se vrací jen v potvrzovacím e-mailu: po sobě jdoucí čísla by prozradila počet poptávek.
    const { orderId } = await createLead(body, lang, body.channel === 'chat' ? 'chat' : 'form');
    // Upřesnění z chatu patří k zakázce (export a výmaz údajů, doba uchování podle zakázky).
    if (typeof body.chatSession === 'string' && /^[0-9a-f-]{36}$/.test(body.chatSession)) {
      await q('UPDATE chat_sessions SET order_id = $2 WHERE id = $1 AND order_id IS NULL', [body.chatSession, orderId]);
    }
    return c.json({ ok: true });
  } catch (e) {
    if (e instanceof z.ZodError) return c.json({ error: 'bad_request', fields: e.issues.map((i) => i.path.join('.')) }, 400);
    throw e;
  }
});

/** Najde platnou (nepřepsanou) smlouvu k odkazu. Odkaz musí být ten poslední vydaný (token_hash). */
async function contractFor(token: string) {
  const t = verify<QuoteToken>('quote', token);
  if (!t) return null;
  const rows = await q<{
    id: string; order_id: string; contract_md: string | null; pdf_sha256: string; accepted_at: string | null; expires_at: string;
    status: string; lang: string; quote: unknown; name: string; email: string;
  }>(
    `SELECT ct.id, ct.order_id, ct.contract_md, ct.pdf_sha256, ct.accepted_at, ct.expires_at, o.status, o.lang, o.quote, cl.name, cl.email
     FROM contracts ct JOIN orders o ON o.id = ct.order_id JOIN clients cl ON cl.id = o.client_id
     WHERE ct.id = $1 AND ct.order_id = $2 AND ct.token_hash = $3 AND ct.superseded_at IS NULL`,
    [t.contractId, t.orderId, sha256(token)]
  );
  return rows[0] ?? null;
}

/** Detail nabídky pro stránku /{lang}/nabidka/#token (token je ve fragmentu, neodchází v Referer ani do logů webu). */
pub.post('/quotes/view', async (c) => {
  if (!rateLimit(`qview:${hashIp(clientIp(c))}`, 60, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const { token } = ((await c.req.json().catch(() => ({}))) ?? {}) as { token?: string };
  const ct = await contractFor(String(token ?? ''));
  if (!ct) return c.json({ error: 'invalid_or_expired' }, 410);
  c.header('Cache-Control', 'no-store');
  return c.json({
    orderId: ct.order_id,
    lang: ct.lang,
    clientName: ct.name,
    quote: ct.quote,
    contractMarkdown: ct.contract_md,
    contractSha256: ct.pdf_sha256,
    expiresAt: ct.expires_at,
    accepted: Boolean(ct.accepted_at),
    acceptable: !ct.accepted_at && ct.status === 'QUOTE_SENT' && new Date(ct.expires_at) > new Date()
  });
});

/** Přijetí nabídky, krok 1: klient souhlasí s VOP + smlouvou → pošleme OTP (ADR 0005). */
pub.post('/quotes/accept', async (c) => {
  const ipH = hashIp(clientIp(c));
  if (!rateLimit(`otp-ip:${ipH}`, 10, 60 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const body = z.object({ token: z.string().max(2048), agreeTerms: z.literal(true), agreeContract: z.literal(true), allowReference: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'consent_required' }, 400);
  const ct = await contractFor(body.data.token);
  if (!ct) return c.json({ error: 'invalid_or_expired' }, 410);
  if (ct.accepted_at) return c.json({ error: 'already_accepted' }, 409);
  if (ct.status !== 'QUOTE_SENT') return c.json({ error: 'not_acceptable' }, 409);
  const code = otp();
  // Max. 5 kódů na smlouvu: brání zahlcení schránky klienta a hrubé síle přes opakované vydávání kódů.
  const rows = await q(
    `UPDATE contracts SET otp_hash = $2, otp_expires = now() + interval '15 minutes', otp_attempts = 0, otp_sends = otp_sends + 1,
       reference_opt_in = $3
     WHERE id = $1 AND accepted_at IS NULL AND expires_at > now() AND otp_sends < 5 RETURNING id`,
    [ct.id, sha256(code), body.data.allowReference === true]
  );
  if (!rows.length) return c.json({ error: 'too_many_codes' }, 429);
  const l = mailLang(ct.lang);
  await sendMail({
    to: ct.email,
    subject: { cs: `[${ct.order_id}] Potvrzovací kód ke smlouvě`, sk: `[${ct.order_id}] Potvrdzovací kód k zmluve`, en: `[${ct.order_id}] Your contract confirmation code` }[l],
    text: {
      cs: `Váš kód pro potvrzení smlouvy: ${code}\nPlatí 15 minut. Pokud jste o něj nežádali, tento e-mail ignorujte.`,
      sk: `Váš kód na potvrdenie zmluvy: ${code}\nPlatí 15 minút. Ak ste oň nežiadali, tento e-mail ignorujte.`,
      en: `Your code to confirm the contract: ${code}\nValid for 15 minutes. If you did not request it, please ignore this e-mail.`
    }[l] + `\n\n${signature(l)}`
  });
  return c.json({ ok: true });
});

/** Přijetí nabídky, krok 2: ověření OTP = uzavření smlouvy (jednoduchý el. podpis). Atomicky se stavem zakázky. */
pub.post('/quotes/confirm', async (c) => {
  if (!rateLimit(`otp-confirm:${hashIp(clientIp(c))}`, 20, 60 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const body = z.object({ token: z.string().max(2048), code: z.string().regex(/^\d{6}$/) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: 'wrong_code' }, 400);
  const ct = await contractFor(body.data.token);
  if (!ct) return c.json({ error: 'invalid_or_expired' }, 410);
  const ipRaw = clientIp(c);
  const result = await tx(async (cl) => {
    const r = await cl.query<{ otp_hash: string | null; otp_attempts: number }>(
      `UPDATE contracts SET otp_attempts = otp_attempts + 1
       WHERE id = $1 AND otp_expires > now() AND accepted_at IS NULL RETURNING otp_hash, otp_attempts`,
      [ct.id]
    );
    if (!r.rows.length || r.rows[0].otp_attempts > 5 || !r.rows[0].otp_hash) return 'expired_or_locked' as const;
    if (!safeEqual(sha256(body.data.code), r.rows[0].otp_hash)) return 'wrong_code' as const;
    await cl.query('UPDATE contracts SET accepted_at = now(), accepted_ip = $2, accepted_ua = $3, otp_hash = NULL WHERE id = $1', [
      ct.id,
      isIP(ipRaw) ? ipRaw : null,
      c.req.header('user-agent')?.slice(0, 300) ?? null
    ]);
    // Dobrovolný souhlas s uvedením hotového webu v referencích (zaškrtnutý u přijetí nabídky).
    await cl.query('UPDATE orders SET reference_consent_at = now() WHERE id = $1 AND (SELECT reference_opt_in FROM contracts WHERE id = $2)', [ct.order_id, ct.id]);
    await transition(ct.order_id, 'ACCEPTED', 'client', `smlouva přijata (OTP), sha256 ${ct.pdf_sha256.slice(0, 12)}…`, cl);
    return 'ok' as const;
  });
  if (result !== 'ok') return c.json({ error: result }, result === 'wrong_code' ? 400 : 410);
  notifyPipeline(ct.order_id, 'ACCEPTED');
  return c.json({ ok: true });
});

/** Recenze: jen s kódem zakázky ve stavu PAID+ (ADR 0007). */
pub.post('/reviews', async (c) => {
  if (!rateLimit(`review:${hashIp(clientIp(c))}`, 5, 60 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const raw = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const pow = verifySolution(raw?.pow, 'review');
  if (pow !== 'ok') return c.json({ error: 'pow', reason: pow }, 400);
  const b = z.object({
    orderCode: z.string().regex(/^TW-\d{4}-\d{4}$/),
    email: z.email().max(254),
    rating: z.number().int().min(1).max(5),
    body: z.string().trim().min(10).max(2000),
    displayName: z.string().trim().max(80).optional(),
    lang: Lang
  }).safeParse(raw);
  if (!b.success) return c.json({ error: 'bad_request' }, 400);
  const ok = await q(
    `SELECT 1 FROM orders o JOIN clients cl ON cl.id = o.client_id
     WHERE o.id = $1 AND lower(cl.email) = lower($2) AND o.status IN ('PAID','REVIEW_REQUESTED','SUPPORT','CLOSED')`,
    [b.data.orderCode, b.data.email]
  );
  // Stejná odpověď pro neexistující kód i jiný e-mail: nejde zjišťovat, které zakázky existují.
  if (!ok.length) return c.json({ error: 'not_verified' }, 403);
  await q(
    'INSERT INTO reviews (order_id, rating, body, display_name, lang) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (order_id) DO NOTHING',
    [b.data.orderCode, b.data.rating, b.data.body, b.data.displayName || null, b.data.lang]
  );
  return c.json({ ok: true, status: 'pending' });
});

pub.get('/reviews', async (c) => {
  if (!rateLimit(`read:${hashIp(clientIp(c))}`, 120, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
  const rows = await q(
    `SELECT r.rating, r.body, r.display_name, r.lang, r.reply, r.published_at, o.package
     FROM reviews r JOIN orders o ON o.id = r.order_id WHERE r.status = 'published' ORDER BY r.published_at DESC LIMIT 50`
  );
  c.header('Cache-Control', 'public, max-age=300');
  return c.json(rows);
});

/* ---------- Brány: rozhodnutí majitele jedním klikem (ADR 0008) ----------
 * GET jen zobrazí shrnutí a tlačítko. Rozhoduje až POST: bezpečnostní skenery odkazů v e-mailu (Outlook, Gmail)
 * otevírají odkazy automaticky a nesmí tím nic schválit. */
const page = (title: string, body: string) =>
  `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<meta name="robots" content="noindex"><title>${esc(title)}</title></head><body>${body}</body></html>`;
const LABEL = { approve: 'Schválit', modify: 'Upravit (vrátit agentům s poznámkou)', reject: 'Zamítnout' } as const;
type GateToken = { gateId: string; decision: keyof typeof LABEL };

function noStore(c: { header: (k: string, v: string) => void }) {
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
}

pub.get('/gates/:token', async (c) => {
  noStore(c);
  const t = verify<GateToken>('gate', c.req.param('token'));
  if (!t || !(t.decision in LABEL)) return c.html(page('Neplatný odkaz', '<p>Odkaz vypršel nebo je neplatný.</p>'), 410);
  const [g] = await q<{ gate: string; order_id: string | null; summary: string; recommendation: string; risks: string | null; decision: string | null }>(
    'SELECT gate, order_id, summary, recommendation, risks, decision FROM gates WHERE id = $1', [t.gateId]
  );
  if (!g) return c.html(page('Neplatný odkaz', '<p>Brána neexistuje.</p>'), 404);
  if (g.decision) return c.html(page('Rozhodnuto', `<p>Brána už byla rozhodnuta: <b>${esc(g.decision)}</b>.</p>`));
  return c.html(page(`${g.gate} ${g.order_id ?? ''}`,
    `<h1>${esc(g.gate)} · ${esc(g.order_id ?? 'provoz')}</h1>` +
    `<h2>Shrnutí</h2><p>${esc(g.summary).replace(/\n/g, '<br>')}</p>` +
    `<h2>Doporučení agenta</h2><p>${esc(g.recommendation).replace(/\n/g, '<br>')}</p>` +
    `<h2>Rizika</h2><p>${esc(g.risks ?? '-').replace(/\n/g, '<br>')}</p>` +
    `<form method="post"><p><label>Poznámka (volitelně)<br><textarea name="note" rows="3" cols="50" maxlength="800"></textarea></label></p>` +
    `<p><button type="submit">${esc(LABEL[t.decision])}</button></p></form>`));
});

pub.post('/gates/:token', async (c) => {
  noStore(c);
  const t = verify<GateToken>('gate', c.req.param('token'));
  if (!t || !(t.decision in LABEL)) return c.html(page('Neplatný odkaz', '<p>Odkaz vypršel nebo je neplatný.</p>'), 410);
  const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
  const note = typeof form.note === 'string' ? form.note.slice(0, 800) : null;
  const r = await q<{ order_id: string | null }>(
    'UPDATE gates SET decision = $2, decided_note = $3, decided_at = now() WHERE id = $1 AND decision IS NULL RETURNING order_id',
    [t.gateId, t.decision, note]
  );
  if (!r.length) return c.html(page('Rozhodnuto', '<p>Brána už byla rozhodnuta.</p>'));
  if (r[0].order_id) {
    await q("UPDATE orders SET needs_action = true WHERE id = $1", [r[0].order_id]);
    await q("INSERT INTO order_events (order_id, actor, note) VALUES ($1, 'owner', $2)", [r[0].order_id, `brána: ${t.decision}${note ? ` – ${note}` : ''}`]);
    notifyPipeline(r[0].order_id, 'GATE');
  }
  return c.html(page('Rozhodnuto', `<p>Rozhodnuto: <b>${esc(LABEL[t.decision])}</b>. Agenti pokračují.</p>`));
});
