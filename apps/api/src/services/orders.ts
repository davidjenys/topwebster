import { z } from 'zod';
import type pg from 'pg';
import { tx, nextOrderId } from '../lib/db.js';
import { canTransition, GATED, AGENT_STATES, type State } from '../pipeline.js';
import { sendMail } from '../lib/mail.js';
import { brand, replyTo } from '../config.js';
import { notifyPipeline } from '../lib/dispatch.js';

export const Intake = z.object({
  kind: z.enum(['presentation', 'system', 'eshop', 'other']),
  purpose: z.string().trim().min(1).max(500),
  pages: z.number().int().min(1).max(100).optional(),
  languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(25).optional(),
  assets: z.string().max(300).optional(),
  deadline: z.string().max(60).optional(),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  company: z.string().max(160).optional(),
  ico: z.string().max(20).optional(),
  country: z.string().regex(/^[A-Z]{2}$/),
  consent: z.literal(true)
});
export type IntakeData = z.infer<typeof Intake>;

const CONFIRM: Record<string, (id: string, name: string) => { subject: string; text: string }> = {
  cs: (id, name) => ({
    subject: `[${id}] Děkujeme za poptávku`,
    text: `Dobrý den, ${name},\n\npoptávku jsme přijali pod číslem ${id}. Nabídku s pevnou cenou pošleme do 24 hodin.\n\nTým ${brand()} · ${replyTo()}\n(Zprávu připravil automat, poptávku kontroluje člověk.)`
  }),
  sk: (id, name) => ({
    subject: `[${id}] Ďakujeme za dopyt`,
    text: `Dobrý deň, ${name},\n\ndopyt sme prijali pod číslom ${id}. Ponuku s pevnou cenou pošleme do 24 hodín.\n\nTím ${brand()} · ${replyTo()}\n(Správu pripravil automat, dopyt kontroluje človek.)`
  }),
  en: (id, name) => ({
    subject: `[${id}] Thank you for your enquiry`,
    text: `Hello ${name},\n\nwe have received your enquiry under number ${id}. We will send you a fixed-price quote within 24 hours.\n\nThe ${brand()} team · ${replyTo()}\n(This message was sent automatically; every enquiry is reviewed by a person.)`
  })
};

export async function createLead(raw: unknown, lang: string, source: 'chat' | 'form') {
  const data = Intake.parse(raw);
  const orderId = await tx(async (c) => {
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
    return id;
  });
  const m = (CONFIRM[lang] ?? CONFIRM.en)(orderId, data.name);
  await sendMail({ to: data.email, ...m }).catch((e) => console.warn('[mail] potvrzení poptávky:', (e as Error).message));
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
