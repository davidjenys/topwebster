import { readdirSync, readFileSync } from 'node:fs';
import { pool } from './db.js';

// Migrace z db/migrations/NNN_*.sql, každá právě jednou, v transakci, pod advisory lockem
// (bezpečné i při souběžném startu dvou instancí). Spouští se při startu API (free plán nemá pre-deploy krok).
const DIR = new URL('../../db/migrations/', import.meta.url);
const LOCK = 727_001;

export async function migrate(log = console.log): Promise<string[]> {
  const files = readdirSync(DIR).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
  const c = await pool.connect();
  const applied: string[] = [];
  try {
    await c.query('SELECT pg_advisory_lock($1)', [LOCK]);
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      await c.query('BEGIN');
      try {
        await c.query(readFileSync(new URL(f, DIR), 'utf8'));
        await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
        await c.query('COMMIT');
        applied.push(f);
        log(`[migrate] ${f}`);
      } catch (e) {
        await c.query('ROLLBACK');
        throw new Error(`migrace ${f} selhala: ${(e as Error).message}`);
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock($1)', [LOCK]).catch(() => undefined);
    c.release();
  }
  return applied;
}
