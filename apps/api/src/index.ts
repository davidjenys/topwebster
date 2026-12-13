import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { pool } from './lib/db.js';
import { chat } from './routes/chat.js';
import { pub } from './routes/public.js';
import { webhooks } from './routes/webhooks.js';
import { admin } from './routes/admin.js';

const app = new Hono();
const origins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

app.use('*', secureHeaders({ contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }));
app.use('*', bodyLimit({ maxSize: 64 * 1024 }));
app.use('/chat/*', cors({ origin: origins, allowMethods: ['POST'], maxAge: 600 }));
app.use('/public/*', cors({ origin: origins, allowMethods: ['GET', 'POST'], maxAge: 600 }));

// Probouzení free instance z webu (ADR 0002) a uptime monitor. Neprozrazuje nic citlivého.
app.get('/health', async (c) => {
  try {
    await pool.query('SELECT 1');
    return c.json({ ok: true });
  } catch {
    return c.json({ ok: false }, 503);
  }
});

app.route('/chat', chat);
app.route('/public', pub);
app.route('/webhooks', webhooks);
app.route('/admin', admin);

app.onError((err, c) => {
  console.error('[api]', err.message); // bez osobních údajů a stack trace navenek
  return c.json({ error: 'internal' }, 500);
});

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port });
console.log(`BestWeby API on :${port}`);
