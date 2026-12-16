// Fakturoid API v3 (OAuth 2 client credentials). Endpointy ověř proti aktuální dokumentaci Fakturoidu před nasazením.
const BASE = 'https://app.fakturoid.cz/api/v3';
let token: { value: string; exp: number } | null = null;

async function auth(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.value;
  const id = process.env.FAKTUROID_CLIENT_ID;
  const secret = process.env.FAKTUROID_CLIENT_SECRET;
  if (!id || !secret) throw new Error('Fakturoid není nakonfigurován');
  const res = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/json',
      'User-Agent': process.env.FAKTUROID_USER_AGENT ?? 'TopWebster API'
    },
    body: JSON.stringify({ grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) throw new Error(`fakturoid auth ${res.status}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return token.value;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const slug = process.env.FAKTUROID_SLUG;
  const res = await fetch(`${BASE}/accounts/${slug}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await auth()}`,
      'Content-Type': 'application/json',
      'User-Agent': process.env.FAKTUROID_USER_AGENT ?? 'TopWebster API',
      ...(init.headers ?? {})
    },
    signal: AbortSignal.timeout(15_000)
  });
  if (!res.ok) throw new Error(`fakturoid ${path.split('?')[0]} ${res.status}`);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface Subject { name: string; email: string; street?: string; city?: string; zip?: string; country?: string; registration_no?: string; vat_no?: string }

export async function upsertSubject(s: Subject): Promise<number> {
  const found = await call<Array<{ id: number }>>(`/subjects/search.json?query=${encodeURIComponent(s.email)}`);
  if (found.length) return found[0].id;
  const created = await call<{ id: number }>('/subjects.json', { method: 'POST', body: JSON.stringify(s) });
  return created.id;
}

export async function createInvoice(p: {
  subjectId: number; orderId: string; currency: 'EUR' | 'CZK'; lang: string; lines: { name: string; quantity: number; unit_price: number }[]; proforma: boolean; note?: string;
}): Promise<{ id: number; number: string; due_on: string; html_url: string }> {
  return call('/invoices.json', {
    method: 'POST',
    body: JSON.stringify({
      subject_id: p.subjectId,
      document_type: p.proforma ? 'proforma' : 'invoice',
      variable_symbol: p.orderId.replace(/\D/g, ''),
      order_number: p.orderId,
      currency: p.currency,
      language: ['cs', 'sk', 'en', 'de'].includes(p.lang) ? p.lang : 'en',
      due: 14,
      note: p.note,
      lines: p.lines
    })
  });
}

export async function sendInvoiceEmail(invoiceId: number): Promise<void> {
  await call(`/invoices/${invoiceId}/message.json`, { method: 'POST', body: JSON.stringify({ deliver: true }) });
}
