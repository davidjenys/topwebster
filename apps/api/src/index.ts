import './env.js';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { checkConfig, isProd, missingIntegrations } from './config.js';
import { migrate } from './lib/migrate.js';
import { pool } from './lib/db.js';

const problems = checkConfig();
if (problems.length) {
  console.error('[config] ' + problems.join('; '));
  if (isProd()) process.exit(1);
}
const missing = missingIntegrations();
if (missing.length) console.warn('[config] vypnuté integrace: ' + missing.join(', '));

// Produkce: migrace běží v CI před nasazením (role vlastníka). Lokálně a v testech volitelně při startu.
if (process.env.MIGRATE_ON_START === 'true') await migrate();

const port = Number(process.env.PORT ?? 8787);
const server = serve({ fetch: createApp().fetch, port });
console.log(`API on :${port}`);

const shutdown = () => {
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
