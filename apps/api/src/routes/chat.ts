import { Hono } from 'hono';
import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import { q } from '../lib/db.js';
import { chatTurn, budgetLeft } from '../lib/claude.js';
import { clientIp, hashIp, rateLimit } from '../lib/security.js';
import { raise } from '../lib/alerts.js';
import { createLead } from '../services/orders.js';
import { verifySolution } from '../lib/pow.js';

export const chat = new Hono();

const Body = z.object({
  sessionId: z.uuid().optional(),
  lang: z.string().regex(/^[a-z]{2}$/),
  message: z.string().trim().min(1).max(2000),
  quick: z.array(z.string().max(80)).max(5).optional(), // odpovědi z lokálních rychlých voleb (ADR 0004)
  pow: z.unknown().optional() // proof-of-work při založení konverzace (lib/pow.ts)
});

const textOf = (m: Anthropic.Message) => m.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();

chat.post('/', async (c) => {
  const ipH = hashIp(clientIp(c));
  if (!rateLimit(`chat:${ipH}`, 20, 10 * 60_000) || !rateLimit('chat:global', 600, 60 * 60_000)) return c.json({ error: 'rate_limited', mode: 'form' }, 429);

  const parsed = Body.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400);
  const { lang, message, quick } = parsed.data;
  if (!process.env.ANTHROPIC_API_KEY || (await budgetLeft()) <= 0) return c.json({ mode: 'form' }); // frontend přepne na formulář

  let sessionId = parsed.data.sessionId;
  let history: Anthropic.MessageParam[] | null = null;
  // Nová konverzace stojí tokeny Claude: robot musí nejdřív vyřešit úlohu proof-of-work.
  if (!sessionId) {
    const pow = verifySolution(parsed.data.pow, 'chat');
    if (pow !== 'ok') return c.json({ error: 'pow', reason: pow }, 400);
  }
  if (sessionId) {
    if (!rateLimit(`chat-s:${sessionId}`, 30, 10 * 60_000)) return c.json({ error: 'rate_limited', mode: 'form' }, 429);
    const s = await q<{ messages: Anthropic.MessageParam[]; order_id: string | null }>('SELECT messages, order_id FROM chat_sessions WHERE id = $1 AND expires_at > now()', [sessionId]);
    if (s[0]?.order_id) return c.json({ sessionId, reply: null, done: true });
    history = s[0]?.messages ?? null;
  }
  if (!history) {
    const s = await q<{ id: string }>('INSERT INTO chat_sessions (lang, ip_hash) VALUES ($1, $2) RETURNING id', [lang, ipH]);
    sessionId = s[0].id;
    history = [];
    if (quick?.length) history.push({ role: 'user', content: `Rychlé volby z widgetu: ${quick.join(' | ')}` }, { role: 'assistant', content: 'Děkuji, rozumím.' });
  }
  if (history.length > 40) return c.json({ error: 'too_long', mode: 'form' }, 400);
  history.push({ role: 'user', content: message });

  try {
    let res = await chatTurn(history);
    history.push({ role: 'assistant', content: res.content });
    let orderId: string | undefined;
    // Max. 2 pokusy o submit_brief: neplatná data vrátíme modelu jako chybu, ať doplní chybějící údaj.
    for (let i = 0; i < 2; i++) {
      const tool = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'submit_brief');
      if (!tool) break;
      let result: Anthropic.ToolResultBlockParam;
      try {
        orderId = (await createLead(tool.input, lang, 'chat')).orderId;
        result = { type: 'tool_result', tool_use_id: tool.id, content: 'OK, poptávka je uložená. Klient dostal e-mailem potvrzení s číslem poptávky; číslo v chatu neuváděj ani si ho nevymýšlej.' };
      } catch (e) {
        const fields = e instanceof z.ZodError ? e.issues.map((x) => x.path.join('.')).join(', ') : 'neznámá chyba';
        result = { type: 'tool_result', tool_use_id: tool.id, is_error: true, content: `Neplatné nebo chybějící údaje: ${fields}. Zeptej se uživatele.` };
      }
      history.push({ role: 'user', content: [result] });
      res = await chatTurn(history);
      history.push({ role: 'assistant', content: res.content });
      if (orderId) break;
    }
    await q('UPDATE chat_sessions SET messages = $2, order_id = COALESCE($3, order_id) WHERE id = $1', [sessionId, JSON.stringify(history), orderId ?? null]);
    // Odpověď je čistý text, frontend ji vkládá přes textContent, nikdy jako HTML.
    return c.json({ sessionId, reply: textOf(res), done: Boolean(orderId) });
  } catch (e) {
    await raise({ sev: 3, key: 'chat-error', title: 'Chatbot: chyba volání modelu', cause: String((e as Error).message).slice(0, 300), remedy: 'Zkontrolovat ANTHROPIC_API_KEY a status Anthropic; chat mezitím nabízí formulář.' });
    return c.json({ mode: 'form' }, 503);
  }
});
