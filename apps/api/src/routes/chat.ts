import { Hono } from 'hono';
import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import { q } from '../lib/db.js';
import { chatTurn, budgetLeft } from '../lib/claude.js';
import { hashIp, rateLimit } from '../lib/security.js';
import { raise } from '../lib/alerts.js';
import { createLead } from '../services/orders.js';

export const chat = new Hono();

const Body = z.object({
  sessionId: z.string().uuid().optional(),
  lang: z.string().regex(/^[a-z]{2}$/),
  message: z.string().min(1).max(2000),
  quick: z.array(z.string().max(80)).max(5).optional() // odpovědi z lokálních rychlých voleb (ADR 0004)
});

chat.post('/', async (c) => {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const ipH = hashIp(ip);
  if (!rateLimit(`chat:${ipH}`, 20, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);

  const parsed = Body.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400);
  const { lang, message, quick } = parsed.data;

  if ((await budgetLeft()) <= 0) return c.json({ mode: 'form' }); // frontend přepne na formulář

  let sessionId = parsed.data.sessionId;
  let history: Anthropic.MessageParam[] = [];
  if (sessionId) {
    const s = await q<{ messages: Anthropic.MessageParam[] }>('SELECT messages FROM chat_sessions WHERE id = $1 AND expires_at > now()', [sessionId]);
    history = s[0]?.messages ?? [];
  } else {
    const s = await q<{ id: string }>('INSERT INTO chat_sessions (lang, ip_hash) VALUES ($1, $2) RETURNING id', [lang, ipH]);
    sessionId = s[0].id;
    if (quick?.length) history.push({ role: 'user', content: `Rychlé volby z widgetu: ${quick.join(' | ')}` }, { role: 'assistant', content: 'Děkuji, rozumím.' });
  }
  if (history.length > 40) return c.json({ error: 'too_long', mode: 'form' }, 400);
  history.push({ role: 'user', content: message });

  try {
    const res = await chatTurn(history);
    let reply = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n');
    const tool = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'submit_brief');
    let orderId: string | undefined;
    history.push({ role: 'assistant', content: res.content });

    if (tool) {
      const lead = await createLead(tool.input as Record<string, unknown>, lang, 'chat');
      orderId = lead.orderId;
      history.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: tool.id, content: `OK, zakázka ${orderId}` }] });
      const follow = await chatTurn(history);
      reply = follow.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n');
      history.push({ role: 'assistant', content: follow.content });
      await q('UPDATE chat_sessions SET order_id = $2 WHERE id = $1', [sessionId, orderId]);
    }
    await q('UPDATE chat_sessions SET messages = $2 WHERE id = $1', [sessionId, JSON.stringify(history)]);
    // Odpověď je čistý text, frontend ji vkládá přes textContent, nikdy jako HTML.
    return c.json({ sessionId, reply, orderId });
  } catch (e) {
    await raise({ sev: 3, key: 'chat-error', title: 'Chatbot: chyba volání modelu', cause: String((e as Error).message), remedy: 'Zkontrolovat ANTHROPIC_API_KEY a status Anthropic; chat mezitím nabízí formulář.' });
    return c.json({ mode: 'form' }, 503);
  }
});
