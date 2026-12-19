/**
 * Reference dodaných webů na webu TopWebster.
 * Zveřejní se jen tehdy, když je web spuštěný (G2 schválil majitel) a klient dal souhlas. Pořadí: webové systémy,
 * firemní weby, vizitky; uvnitř skupiny od nejnovějšího spuštění.
 */
import { q } from '../lib/db.js';
import { notifyWebRefresh } from '../lib/dispatch.js';

export const PKG_ORDER = ['system', 'firemni', 'vizitka'] as const;
export type Pkg = (typeof PKG_ORDER)[number];
/** Stavy po spuštění webu (G2). */
export const LAUNCHED_STATES = ['LAUNCHED', 'FINAL_INVOICED', 'PAID', 'REVIEW_REQUESTED', 'SUPPORT', 'CLOSED'];

export type PublicReference = { url: string; title: string; summary: Record<string, string>; pkg: Pkg; launchedAt: string };

export async function publicReferences(): Promise<PublicReference[]> {
  return q<PublicReference>(
    `SELECT r.url, r.title, r.summary, r.pkg, to_char(r.launched_at, 'YYYY-MM-DD') AS "launchedAt"
     FROM site_references r JOIN orders o ON o.id = r.order_id
     WHERE r.published_at IS NOT NULL AND r.withdrawn_at IS NULL AND o.reference_consent_at IS NOT NULL
       AND o.status = ANY($1)
     ORDER BY array_position($2::text[], r.pkg), r.launched_at DESC, r.order_id DESC`,
    [LAUNCHED_STATES, PKG_ORDER]
  );
}

/** Zveřejní koncept, pokud jsou splněné podmínky (souhlas, spuštěný web). Vrací nový stav. */
export async function publishIfAllowed(orderId: string): Promise<'published' | 'awaiting_consent' | 'not_launched' | 'withdrawn' | 'missing'> {
  const r = await q<{ consent: string | null; status: string; published_at: string | null; withdrawn_at: string | null }>(
    `SELECT o.reference_consent_at AS consent, o.status, r.published_at, r.withdrawn_at
     FROM site_references r JOIN orders o ON o.id = r.order_id WHERE r.order_id = $1`,
    [orderId]
  );
  const row = r[0];
  if (!row) return 'missing';
  if (row.withdrawn_at) return 'withdrawn';
  if (!LAUNCHED_STATES.includes(row.status)) return 'not_launched';
  if (!row.consent) return 'awaiting_consent';
  if (!row.published_at) {
    await q('UPDATE site_references SET published_at = now(), updated_at = now() WHERE order_id = $1', [orderId]);
    notifyWebRefresh(`reference ${orderId}`);
  }
  return 'published';
}

export async function withdrawReference(orderId: string): Promise<boolean> {
  const r = await q<{ was: string | null }>(
    `UPDATE site_references SET withdrawn_at = now(), updated_at = now() WHERE order_id = $1 AND withdrawn_at IS NULL
     RETURNING published_at AS was`,
    [orderId]
  );
  await q('UPDATE orders SET reference_consent_at = NULL WHERE id = $1', [orderId]);
  if (r[0]?.was) notifyWebRefresh(`stažení reference ${orderId}`);
  return r.length > 0;
}
