import pg from 'pg';

// Bez parametrů z URL (sslmode, channel_binding): TLS nastavujeme explicitně, aby se nemíchaly dvě konfigurace.
const clean = (u?: string) => (u ? u.split('?')[0] : u);
const url = clean(process.env.DATABASE_URL);
function needsTls(u?: string): boolean {
  if (!u || process.env.DATABASE_SSL === 'off') return false;
  try {
    const host = new URL(u).hostname;
    return host.includes('.') && host !== '127.0.0.1';
  } catch {
    return false;
  }
}
/** Pool pro danou URL. Vzdálená DB (Neon) vždy přes ověřené TLS; lokální Postgres bez TLS. */
export function makePool(connectionString = url, max = 4): pg.Pool {
  connectionString = clean(connectionString);
  return new pg.Pool({
    connectionString,
    max, // Cloud Run má max. 1 instanci; Neon Free 0,25 CU unese ~100 spojení
    ssl: needsTls(connectionString) ? { rejectUnauthorized: true } : undefined,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000 // probuzení uspané DB Neon trvá stovky ms, rezerva na síť
  });
}
export const pool = makePool();

export async function q<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query<T>(text, params);
  return r.rows;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

/** Atomické číslo zakázky TW-RRRR-NNNN (migrace 002). Volat uvnitř transakce. */
export async function nextOrderId(c: pg.PoolClient | pg.Pool = pool): Promise<string> {
  const year = new Date().getUTCFullYear();
  const r = await c.query<{ n: number }>(
    'INSERT INTO order_counters (year, n) VALUES ($1, 1) ON CONFLICT (year) DO UPDATE SET n = order_counters.n + 1 RETURNING n',
    [year]
  );
  return `TW-${year}-${String(r.rows[0].n).padStart(4, '0')}`;
}
