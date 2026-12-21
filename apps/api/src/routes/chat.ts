/**
 * Chat na webu (ADR 0004). Otázky průvodce poptávkou, shrnutí i odeslání běží v prohlížeči (public/chat.js)
 * a fungují i bez AI. Tady je jen volitelné upřesnění popisu modelem Claude: nejvýš 3 otázky, pak poznámky.
 * Poptávku chat sám nezakládá; odešle ji klient ze shrnutí přes POST /public/leads.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type Anthropic from '@anthropic-ai/sdk';
import { q } from '../lib/db.js';
import { clarifyTurn, budgetLeft } from '../lib/claude.js';
import { clientIp, hashIp, rateLimit } from '../lib/security.js';
import { raise } from '../lib/alerts.js';
import { verifySolution } from '../lib/pow.js';

export const chat = new Hono();
const MAX_QUESTIONS = 3;

// Klíč z Secret Manageru (topwebster-anthropic-key); zástupná hodnota NOT_SET znamená „AI vypnutá“.
const aiReady = async () => /^sk-ant-/.test(process.env.ANTHROPIC_API_KEY ?? '') && (await budgetLeft()) > 0;

/** Prohlížeč se zeptá předem, ať zbytečně neřeší úlohu proti robotům, když AI neběží. */
chat.get('/status', async (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json({ ai: await aiReady() });
});

const Body = z.object({
  sessionId: z.uuid().optional(),
  lang: z.string().regex(/^[a-z]{2}$/),
  message: z.string().trim().min(1).max(1000).optional(),
  // První zpráva: odpovědi z průvodce (bez kontaktních údajů) a popis webu.
  context: z.object({
    answers: z.array(z.object({ q: z.string().max(120), a: z.string().max(300) })).max(16),
    details: z.string().trim().min(1).max(2000)
  }).optional(),
  pow: z.unknown().optional()
});

const textOf = (m: Anthropic.Message) => m.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n').trim();
const finishOf = (m: Anthropic.Message) => m.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === 'finish');
const notesOf = (t: Anthropic.ToolUseBlock) => String((t.input as { notes?: unknown }).notes ?? '').trim().slice(0, 1200);

chat.post('/', async (c) => {
  const ipH = hashIp(clientIp(c));
  if (!rateLimit(`chat:${ipH}`, 20, 10 * 60_000) || !rateLimit('chat:global', 600, 60 * 60_000)) return c.json({ error: 'rate_limited', mode: 'skip' }, 429);
  const parsed = Body.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400);
  const { lang, message, context } = parsed.data;
  if (!(await aiReady())) return c.json({ mode: 'skip' }); // průvodce pokračuje bez upřesnění

  let sessionId = parsed.data.sessionId;
  let history: Anthropic.MessageParam[];
  if (!sessionId) {
    // Nová konverzace stojí tokeny Claude: robot musí nejdřív vyřešit úlohu proof-of-work.
    const pow = verifySolution(parsed.data.pow, 'chat');
    if (pow !== 'ok') return c.json({ error: 'pow', reason: pow }, 400);
    if (!context) return c.json({ error: 'bad_request' }, 400);
    const s = await q<{ id: string }>('INSERT INTO chat_sessions (lang, ip_hash) VALUES ($1, $2) RETURNING id', [lang, ipH]);
    sessionId = s[0].id;
    const brief = context.answers.map((x) => `- ${x.q}: ${x.a}`).join('\n');
    history = [{ role: 'user', content: `Jazyk klienta: ${lang}\nOdpovědi z průvodce:\n${brief}\n\nPopis od klienta:\n${context.details}` }];
  } else {
    if (!rateLimit(`chat-s:${sessionId}`, 10, 10 * 60_000)) return c.json({ error: 'rate_limited', mode: 'skip' }, 429);
    if (!message) return c.json({ error: 'bad_request' }, 400);
    const s = await q<{ messages: Anthropic.MessageParam[] }>('SELECT messages FROM chat_sessions WHERE id = $1 AND expires_at > now() AND order_id IS NULL', [sessionId]);
    if (!s[0]) return c.json({ mode: 'skip' });
    history = s[0].messages;
    history.push({ role: 'user', content: message });
  }

  try {
    const asked = history.filter((m) => m.role === 'assistant').length;
    let res = await clarifyTurn(history, asked >= MAX_QUESTIONS);
    // Model po finish může chtít ještě psát; stačí nám poznámky.
    const tool = finishOf(res);
    history.push({ role: 'assistant', content: res.content });
    if (tool) {
      history.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: tool.id, content: 'OK' }] });
      await q('UPDATE chat_sessions SET messages = $2 WHERE id = $1', [sessionId, JSON.stringify(history)]);
      return c.json({ sessionId, done: true, notes: notesOf(tool) });
    }
    const reply = textOf(res);
    await q('UPDATE chat_sessions SET messages = $2 WHERE id = $1', [sessionId, JSON.stringify(history)]);
    if (!reply) return c.json({ sessionId, done: true, notes: '' });
    // Odpověď je čistý text, frontend ji vkládá přes textContent, nikdy jako HTML.
    return c.json({ sessionId, reply, done: false });
  } catch (e) {
    await raise({ sev: 3, key: 'chat-error', title: 'Chatbot: chyba volání modelu', cause: String((e as Error).message).slice(0, 300), remedy: 'Zkontrolovat ANTHROPIC_API_KEY a status Anthropic; průvodce mezitím pokračuje bez upřesnění.' });
    return c.json({ mode: 'skip' }, 503);
  }
});
