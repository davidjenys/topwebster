import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { pool } from './lib/db.js';
import { chat } from './routes/chat.js';
import { pub } from './routes/public.js';
import { webhooks } from './routes/webhooks.js';
import { admin } from './routes/admin.js';
import { clientIp, hashIp, rateLimit } from './lib/security.js';

export function createApp() {
  const app = new Hono();
  const origins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  app.use('*', secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], formAction: ["'self'"], baseUri: ["'none'"] },
    strictTransportSecurity: 'max-age=63072000; includeSubDomains',
    // Web (jiný origin) volá /health v režimu no-cors kvůli probuzení; CORP same-origin by ho blokoval.
    crossOriginResourcePolicy: 'cross-site'
  }));
  // Velikost těla: veřejné endpointy 32 kB, admin (smlouvy, reporty) 512 kB.
  const tooLarge = (c: { json: (b: unknown, s: 413) => Response }) => c.json({ error: 'too_large' }, 413);
  app.use('/admin/*', bodyLimit({ maxSize: 512 * 1024, onError: tooLarge }));
  app.use('*', async (c, next) => (c.req.path.startsWith('/admin/') ? next() : bodyLimit({ maxSize: 32 * 1024, onError: tooLarge })(c, next)));
  app.use('/chat/*', cors({ origin: origins, allowMethods: ['POST'], allowHeaders: ['Content-Type'], maxAge: 600 }));
  app.use('/chat/*', cors({ origin: origins, allowMethods: ['GET', 'POST'], allowHeaders: ['Content-Type'], maxAge: 600 }));
  app.use('/chat', cors({ origin: origins, allowMethods: ['POST'], allowHeaders: ['Content-Type'], maxAge: 600 }));
  app.use('/public/*', cors({ origin: origins, allowMethods: ['GET', 'POST'], allowHeaders: ['Content-Type'], maxAge: 600 }));

  // Probouzení API z webu a uptime monitor. Záměrně bez dotazu do DB: Neon Free se po 5 min uspí
  // a častý dotaz by ho držel vzhůru (limit 100 CU-hodin/měsíc). Hloubková kontrola: /health/db.
  app.get('/health', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ ok: true });
  });
  app.get('/health/db', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!rateLimit(`health-db:${hashIp(clientIp(c))}`, 60, 10 * 60_000)) return c.json({ error: 'rate_limited' }, 429);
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

  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((err, c) => {
    if (err instanceof ZodError) return c.json({ error: 'bad_request', fields: err.issues.map((i) => i.path.join('.')) }, 400);
    if (err instanceof HTTPException) return err.getResponse();
    if (err instanceof SyntaxError) return c.json({ error: 'bad_json' }, 400);
    console.error('[api]', c.req.method, c.req.path, err.message); // bez osobních údajů a stack trace navenek
    return c.json({ error: 'internal' }, 500);
  });
  return app;
}
