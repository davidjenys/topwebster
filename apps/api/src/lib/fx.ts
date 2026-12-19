/** Denní referenční kurzy ECB (1 EUR = x) pro zobrazení cen v místní měně na webu. */
const ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const TTL_MS = 6 * 60 * 60_000;

export type Fx = { date: string; rates: Record<string, number> };
let cache: { at: number; fx: Fx } | null = null;

export function parseEcb(xml: string): Fx {
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const rates: Record<string, number> = {};
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]] = Number(m[2]);
  if (!date || Object.keys(rates).length < 10) throw new Error('ecb_format');
  return { date, rates };
}

/** Kurzy z mezipaměti; při chybě ECB vrátí poslední známé (i prošlé), jinak null. */
export async function getFx(now = Date.now(), fetchFn: typeof fetch = fetch): Promise<Fx | null> {
  if (cache && now - cache.at < TTL_MS) return cache.fx;
  try {
    const res = await fetchFn(ECB_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`ecb_http_${res.status}`);
    cache = { at: now, fx: parseEcb(await res.text()) };
  } catch {
    if (cache) cache.at = now - TTL_MS + 10 * 60_000; // další pokus nejdřív za 10 min
  }
  return cache?.fx ?? null;
}

export function _resetFxCache() { cache = null; }
