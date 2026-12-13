import { z } from 'zod';
import { q, tx, nextOrderId } from '../lib/db.js';
import { canTransition, GATED, type State } from '../pipeline.js';
import { sendMail } from '../lib/mail.js';

export const Intake = z.object({
  kind: z.enum(['presentation', 'system', 'eshop', 'other']),
  purpose: z.string().max(500),
  pages: z.number().int().min(1).max(100).optional(),
  languages: z.array(z.string().regex(/^[a-z]{2}$/)).max(25).optional(),
  assets: z.string().max(300).optional(),
  deadline: z.string().max(60).optional(),
  name: z.string().max(120),
  email: z.string().email(),
  company: z.string().max(160).optional(),
  ico: z.string().max(20).optional(),
  country: z.string().regex(/^[A-Z]{2}$/),
  consent: z.literal(true)
});

export async function createLead(raw: Record<string, unknown>, lang: string, source: 'chat' | 'form') {
  const data = Intake.parse(raw);
  const orderId = await nextOrderId();
  await tx(async (c) => {
    const cl = await c.query<{ id: string }>(
      `INSERT INTO clients (email, name, company, ico, country, lang, consent_at) VALUES ($1,$2,$3,$4,$5,$6, now())
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, company = COALESCE(EXCLUDED.company, clients.company) RETURNING id`,
      [data.email.toLowerCase(), data.name, data.company ?? null, data.ico ?? null, data.country, lang]
    );
    await c.query('INSERT INTO orders (id, client_id, lang, intake) VALUES ($1,$2,$3,$4)', [orderId, cl.rows[0].id, lang, JSON.stringify({ ...data, source })]);
    await c.query("INSERT INTO order_events (order_id, to_state, actor, note) VALUES ($1,'NEW_LEAD','client',$2)", [orderId, `poptávka přes ${source}`]);
  });
  // Okamžité potvrzení (sales-manager agent pak pošle personalizované pokračování).
  await sendMail({
    to: data.email,
    subject: `[${orderId}] Děkujeme za poptávku · Thank you`,
    text: `Dobrý den, ${data.name},\n\npoptávku jsme přijali pod číslem ${orderId}. Nabídku s pevnou cenou pošleme do 24 hodin.\n\nTým BestWeby · info@bestweby.cz\n(Zprávu připravil automat, poptávku kontroluje člověk.)`
  }).catch(() => undefined);
  return { orderId };
}

export async function transition(orderId: string, to: State, actor: string, note?: string): Promise<void> {
  await tx(async (c) => {
    const r = await c.query<{ status: State }>('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!r.rows.length) throw new Error('order_not_found');
    const from = r.rows[0].status;
    if (!canTransition(from, to)) throw new Error(`invalid_transition ${from}→${to}`);
    const gate = GATED[to];
    if (gate) {
      const g = await c.query("SELECT 1 FROM gates WHERE order_id = $1 AND gate = $2 AND decision = 'approve'", [orderId, gate]);
      if (!g.rows.length) throw new Error(`gate_required ${gate}`);
    }
    await c.query('UPDATE orders SET status = $2, updated_at = now(), needs_action = true WHERE id = $1', [orderId, to]);
    await c.query('INSERT INTO order_events (order_id, from_state, to_state, actor, note) VALUES ($1,$2,$3,$4,$5)', [orderId, from, to, actor, note ?? null]);
  });
}
