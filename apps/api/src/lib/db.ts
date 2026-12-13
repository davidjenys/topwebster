import pg from 'pg';

const url = process.env.DATABASE_URL;
export const pool = new pg.Pool({
  connectionString: url,
  max: 4, // sdílená instance s Pokerprize staging: držet málo spojení (ADR 0002)
  ssl: url && !url.includes('localhost') ? { rejectUnauthorized: true } : undefined,
  idleTimeoutMillis: 10_000
});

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

export async function nextOrderId(): Promise<string> {
  const year = new Date().getFullYear();
  const rows = await q<{ n: string }>("SELECT count(*)::text AS n FROM orders WHERE id LIKE $1", [`BW-${year}-%`]);
  return `BW-${year}-${String(Number(rows[0].n) + 1).padStart(4, '0')}`;
}
