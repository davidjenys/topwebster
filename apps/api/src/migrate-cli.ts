// Migrace v CI před nasazením: MIGRATE_DATABASE_URL = role vlastníka (DDL). Runtime API ji nikdy nedostane.
import { makePool } from './lib/db.js';
import { migrate } from './lib/migrate.js';

const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error('MIGRATE_DATABASE_URL chybí');
  process.exit(1);
}
const pool = makePool(url, 1);
try {
  const applied = await migrate(console.log, pool);
  console.log(applied.length ? `použito: ${applied.join(', ')}` : 'schéma je aktuální');
} finally {
  await pool.end();
}
process.exit(0);
