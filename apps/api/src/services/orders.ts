import { z } from 'zod';
import type pg from 'pg';
import { tx, nextOrderId } from '../lib/db.js';
import { canTransition, GATED, AGENT_STATES, type State } from '../pipeline.js';
import { confirmText } from '../lib/confirmText.js';
import { sendMail } from '../lib/mail.js';
import { brand, replyTo } from '../config.js';
import { notifyPipeline } from '../lib/dispatch.js';

export const Intake = z.object({
  kind: z.enum(['presentation', 'system', 'eshop', 'other']),
  purpose: z.string().trim().min(1).max(2000),
  pages: z.number().int().min(1).max(100).optional(),
  languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(25).optional(),
  assets: z.string().max(300).optional(),
  deadline: z.string().max(60).optional(),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  company: z.string().max(160).optional(),
  ico: z.string().max(20).optional(),
  country: z.string().regex(/^[A-Z]{2}$/),
  consent: z.literal(true),
  // Průvodce poptávkou v chatu: odpovědi tak, jak je klient viděl (otázka → odpověď), a upřesnění od AI.
  answers: z.array(z.object({ q: z.string().trim().min(1).max(120), a: z.string().trim().min(1).max(300) })).max(16).optional(),
  notes: z.string().trim().max(1500).optional()
});
export type IntakeData = z.infer<typeof Intake>;

/** Nejvýš tolik potvrzení za 24 h na jednu adresu: poptávku může s cizím e-mailem odeslat kdokoli. */
const MAX_CONFIRMATIONS_PER_DAY = 3;
/** Text z formuláře jde na nepotvrzenou adresu, proto bez odkazů (jinak by šel zneužít k phishingu z naší domény). */
export const noLinks = (s: string) => s.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+|\bwww\.\S+|[\p{L}\d][\p{L}\d-]*(?:\.[\p{L}\d-]+)*\.[a-z]{2,}(?![\p{L}\d])(?:[/:?#]\S*)?/giu, '[…]');

/** Potvrzení poptávky celé v jazyce stránky (lib/confirmText.ts). Prostý text, délky omezuje Intake. */
function confirmation(id: string, d: IntakeData, lang: string): { subject: string; text: string } {
  const L = confirmText(lang);
  const f = (s: string) => s.replace('{id}', id).replace('{brand}', brand());
  const lines = (d.answers ?? []).map((x) => noLinks(`- ${x.q}: ${x.a}`));
  const recap = [`${L.head}:`, ...lines, '', `${L.desc}:`, noLinks(d.purpose), ...(d.notes ? ['', `${L.notes}:`, noLinks(d.notes)] : []), '', L.more].join('\n');
  return { subject: f(L.subject), text: `${L.greet}\n\n${f(L.intro)}\n\n${recap}\n\n${f(L.team)}\n(${L.auto})\n${replyTo()}` };
}

const KIND: Record<IntakeData['kind'], string> = { presentation: 'prezentační web', system: 'webový systém', eshop: 'e-shop', other: 'něco jiného' };

/** Upozornění majiteli na novou poptávku. Odpověď na e-mail jde přímo zákazníkovi. Chyba odeslání poptávku nezruší. */
async function notifyOwner(id: string, d: IntakeData, lang: string, source: 'chat' | 'form'): Promise<void> {
  const to = process.env.OWNER_EMAIL;
  if (!to) return;
  const text = [
    `Nová poptávka ${id} (${source === 'chat' ? 'chat' : 'formulář'})`, '',
    `Jméno: ${d.name}`, `E-mail: ${d.email}`, ...(d.company ? [`Firma: ${d.company}`] : []), `Země: ${d.country}, jazyk: ${lang}`, `Typ: ${KIND[d.kind]}`,
    ...(d.deadline ? [`Termín: ${d.deadline}`] : []), '',
    'Odpovědi klienta (v jeho jazyce):', ...(d.answers ?? []).map((x) => `- ${x.q}: ${x.a}`), '', 'Popis:', d.purpose, ...(d.notes ? ['', 'Upřesnění:', d.notes] : []), '',
    'Zákazníkovi jsme slíbili nabídku do 24 hodin. Odpověď na tento e-mail jde přímo jemu.'
  ].join('\n');
  await sendMail({ to, subject: `[${id}] Nová poptávka: ${KIND[d.kind]}`, text, replyTo: d.email })
    .catch((e) => console.warn('[mail] upozornění majiteli:', (e as Error).message));
}

export async function createLead(raw: unknown, lang: string, source: 'chat' | 'form') {
  const data = Intake.parse(raw);
  const { orderId, recent } = await tx(async (c) => {
    const id = await nextOrderId(c);
    const cl = await c.query<{ id: string }>(
      `INSERT INTO clients (email, name, company, ico, country, lang, consent_at) VALUES ($1,$2,$3,$4,$5,$6, now())
       ON CONFLICT (email) DO UPDATE SET
         -- Kdokoli zná cizí e-mail, nesmí přepsat existující údaje klienta (jen doplnit chybějící).
         name = COALESCE(clients.name, EXCLUDED.name), company = COALESCE(clients.company, EXCLUDED.company),
         consent_at = now(), anonymized_at = NULL RETURNING id`,
      [data.email, data.name, data.company ?? null, data.ico ?? null, data.country, lang]
    );
    await c.query('INSERT INTO orders (id, client_id, lang, intake) VALUES ($1,$2,$3,$4)', [id, cl.rows[0].id, lang, JSON.stringify({ ...data, source })]);
    await c.query("INSERT INTO order_events (order_id, to_state, actor, note) VALUES ($1,'NEW_LEAD','client',$2)", [id, `poptávka přes ${source}`]);
    const n = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM orders WHERE client_id = $1 AND created_at > now() - interval '24 hours'", [cl.rows[0].id]);
    return { orderId: id, recent: n.rows[0].n };
  });
  const m = confirmation(orderId, data, lang);
  if (recent <= MAX_CONFIRMATIONS_PER_DAY) await sendMail({ to: data.email, ...m }).catch((e) => console.warn('[mail] potvrzení poptávky:', (e as Error).message));
  await notifyOwner(orderId, data, lang, source);
  notifyPipeline(orderId, 'NEW_LEAD');
  return { orderId };
}

/**
 * Jediné místo pro změnu stavu zakázky: kontrola povoleného přechodu, schválené brány a audit do order_events.
 * Volitelně běží uvnitř existující transakce (c), aby šly spojit s dalšími zápisy (např. přijetí smlouvy).
 */
export async function transition(orderId: string, to: State, actor: string, note?: string, c?: pg.PoolClient): Promise<State> {
  const run = async (cl: pg.PoolClient) => {
    const r = await cl.query<{ status: State }>('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!r.rows.length) throw new Error('order_not_found');
    const from = r.rows[0].status;
    if (!canTransition(from, to)) throw new Error(`invalid_transition ${from}→${to}`);
    const gate = GATED[to];
    if (gate) {
      // Schválení platí jen pro jeden přechod: spotřebuje se, aby stará brána neodemkla další (např. druhé spuštění).
      const g = await cl.query(
        `UPDATE gates SET consumed_at = now() WHERE id = (
           SELECT id FROM gates WHERE order_id = $1 AND gate = $2 AND decision = 'approve' AND consumed_at IS NULL
           ORDER BY decided_at LIMIT 1 FOR UPDATE) RETURNING id`,
        [orderId, gate]
      );
      if (!g.rows.length) throw new Error(`gate_required ${gate}`);
    }
    await cl.query('UPDATE orders SET status = $2, updated_at = now(), needs_action = $3 WHERE id = $1', [orderId, to, AGENT_STATES.includes(to)]);
    await cl.query('INSERT INTO order_events (order_id, from_state, to_state, actor, note) VALUES ($1,$2,$3,$4,$5)', [orderId, from, to, actor, note ?? null]);
    return from;
  };
  const from = c ? await run(c) : await tx(run);
  if (!c) notifyPipeline(orderId, to);
  return from;
}
