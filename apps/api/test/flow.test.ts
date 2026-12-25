// Integrační testy proti skutečnému Postgresu. Spuštění: TEST_DATABASE_URL=postgres://… npm run test:integration
// Každý běh si založí vlastní dočasnou databázi a na konci ji smaže.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { solveForTest } from '../src/lib/pow.js';

const base = process.env.TEST_DATABASE_URL;
const skip = !base && 'TEST_DATABASE_URL není nastaveno';
const dbName = `bw_test_${process.pid}`;
const ADMIN = 'a'.repeat(40);
const WH = 'w'.repeat(32);

let app: { request: (path: string, init?: RequestInit) => Promise<Response> };
let outbox: { to: string; subject: string; text: string }[];
let pool: pg.Pool;
let migrate: () => Promise<string[]>;
let resetRateLimits: () => void;
const realFetch = globalThis.fetch;
let fakturoidSeq = 100;

before(async () => {
  if (skip) return;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();
  const u = new URL(base!);
  u.pathname = `/${dbName}`;
  // Vyplněná kopie právních šablon (v repu zůstávají [DOPLNIT] pro Davea).
  const legal = mkdtempSync(join(tmpdir(), 'legal-'));
  for (const f of ['smlouva-o-dilo.md', 'vop.md']) {
    const src = readFileSync(new URL(`../../../docs/legal/${f}`, import.meta.url), 'utf8');
    writeFileSync(join(legal, f), src.replace(/\[DOPLNIT[^\]]*\]/g, 'Testovací 1, 602 00 Brno').replace('Účinné od Testovací 1, 602 00 Brno', 'Účinné od 1. 1. 2027'));
  }
  Object.assign(process.env, {
    POW_MIN_AGE_MS: '0',
    LEGAL_DIR: legal,
    NODE_ENV: 'test', DATABASE_URL: u.toString(), SIGNING_SECRET: 's'.repeat(40), ADMIN_TOKEN: ADMIN,
    WEBHOOK_SECRET_FAKTUROID: WH, OWNER_EMAIL: 'owner@example.com', ALLOWED_ORIGINS: 'https://topwebster.com',
    FAKTUROID_SLUG: 'test', FAKTUROID_CLIENT_ID: 'id', FAKTUROID_CLIENT_SECRET: 'secret', PUBLIC_WEB_URL: 'https://topwebster.com'
  });
  // Fakturoid API je v testech nahrazeno: vrací předvídatelné ID faktur.
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith('https://app.fakturoid.cz/')) return realFetch(input, init);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/oauth/token')) return json({ access_token: 't', expires_in: 7200 });
    if (url.includes('/subjects/search.json')) return json([]);
    if (url.endsWith('/subjects.json')) return json({ id: 7 });
    if (url.endsWith('/invoices.json')) {
      const id = ++fakturoidSeq;
      return json({ id, number: `2026-${id}`, due_on: '2026-12-31', html_url: 'x' });
    }
    if (url.includes('/message.json')) return new Response(null, { status: 204 });
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  ({ migrate } = await import('../src/lib/migrate.js'));
  ({ pool } = await import('../src/lib/db.js'));
  ({ outbox } = await import('../src/lib/mail.js'));
  ({ resetRateLimits } = await import('../src/lib/security.js'));
  await migrate();
  const { createApp } = await import('../src/app.js');
  app = createApp();
});

after(async () => {
  globalThis.fetch = realFetch;
  if (skip) return;
  await pool?.end();
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
  await admin.end();
});

const json = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body)
});
const auth = { authorization: `Bearer ${ADMIN}` };
const adm = (path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') =>
  app.request(`/admin${path}`, { method, headers: { ...auth, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const lead = (over: Record<string, unknown> = {}) => ({
  kind: 'presentation', purpose: 'Web pro truhlářství', name: 'Jana Nováková', email: 'jana@example.com',
  country: 'CZ', consent: true, lang: 'cs', ...over

});
/** Vyřeší úlohu proof-of-work stejně jako prohlížeč (lib/pow.ts). */
async function pow(scope: 'lead' | 'review' | 'chat') {
  const ch = await (await app.request(`/public/challenge?scope=${scope}`)).json();
  return { ...ch, number: solveForTest(ch) };
}
async function postLead(body: Record<string, unknown>) {
  return app.request('/public/leads', json({ ...body, pow: await pow('lead') }));
}
/** Číslo poptávky API klientovi nevrací (jen v e-mailu), testy ho čtou z databáze. */
async function leadId(email: string): Promise<string> {
  const r = await pool.query('SELECT o.id FROM orders o JOIN clients c ON c.id = o.client_id WHERE lower(c.email) = lower($1) ORDER BY o.id DESC LIMIT 1', [email]);
  return r.rows[0].id;
}
const BILLING = { billing: { street: 'Masarykova 1', city: 'Brno', zip: '60200' } };
const lastMail = (to: string) => [...outbox].reverse().find((m) => m.to === to)!;
const status = async (id: string) => (await (await adm(`/orders/${id}`)).json()).status as string;
async function go(id: string, ...states: string[]) {
  for (const to of states) {
    const r = await adm(`/orders/${id}/transition`, { to, actor: 'test' });
    assert.equal(r.status, 200, `${to}: ${await r.text()}`);
  }
}
async function decideGate(gate: string, decision: 'approve' | 'reject' | 'modify') {
  const mail = [...outbox].reverse().find((m) => m.subject.startsWith(`[${gate}]`))!;
  const label = { approve: 'Schválit', modify: 'Upravit', reject: 'Zamítnout' }[decision];
  const link = mail.text.match(new RegExp(`${label}: (\\S+)`))![1];
  const path = new URL(link).pathname;
  return { path, res: await app.request(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'note=ok' }) };
}

test('migrace jsou idempotentní', { skip }, async () => {
  assert.deepEqual(await migrate(), []);
  const r = await app.request('/health');
  assert.equal(r.status, 200);
});

test('poptávka formulářem: validace, honeypot, potvrzení, unikátní čísla při souběhu', { skip }, async () => {
  resetRateLimits();
  assert.equal((await postLead({ ...lead(), email: 'není-email' })).status, 400);
  const bot = await (await app.request('/public/leads', json({ ...lead(), website: 'spam' }))).json();
  assert.equal(bot.orderId, undefined);
  // Ochrana proti robotům: bez úlohy, s cizí úlohou a s použitou úlohou to neprojde.
  assert.equal((await (await app.request('/public/leads', json(lead()))).json()).error, 'pow');
  const solved = await pow('lead');
  assert.equal((await (await app.request('/public/leads', json({ ...lead(), pow: { ...solved, number: solved.number + 1 } }))).json()).reason, 'invalid');
  assert.equal((await (await app.request('/public/leads', json({ ...lead({ email: 'pow@example.com' }), pow: await pow('review') }))).json()).reason, 'invalid');
  resetRateLimits(); // limit 5 poptávek/h z jedné IP
  assert.equal((await app.request('/public/leads', json({ ...lead({ email: 'pow@example.com' }), pow: solved }))).status, 200);
  assert.equal((await (await app.request('/public/leads', json({ ...lead({ email: 'pow2@example.com' }), pow: solved }))).json()).reason, 'replay');
  resetRateLimits();
  const res = await Promise.all(Array.from({ length: 4 }, (_, i) => postLead(lead({ email: `p${i}@example.com` })).then((r) => r.json())));
  assert.ok(res.every((r) => r.ok && r.orderId === undefined), 'číslo poptávky jde jen do e-mailu');
  const ids = await Promise.all(res.map((_, i) => leadId(`p${i}@example.com`)));
  assert.equal(new Set(ids).size, 4);
  assert.match(lastMail('p0@example.com').subject, new RegExp(ids[0]));
  resetRateLimits();
  const guided = await postLead({ ...lead({ email: 'pruvodce@example.com' }), channel: 'chat', purpose: 'Rezervace masáží s platbou předem.',
    answers: [{ q: 'Co potřebujete?', a: 'Rezervace nebo objednávky' }, { q: 'V kolika jazycích má web být?', a: 'Ve dvou' }], notes: '- 3 masérky, každá vlastní kalendář' });
  assert.equal(guided.status, 200);
  const mail = lastMail('pruvodce@example.com');
  assert.match(mail.text, /Shrnutí Vaší poptávky:\n- Co potřebujete\?: Rezervace nebo objednávky/);
  assert.match(mail.text, /Popis:\nRezervace masáží s platbou předem\./);
  assert.match(mail.text, /Upřesnění:\n- 3 masérky/);
  // Majitel dostane upozornění na každou poptávku i s kontaktem na zákazníka.
  const own = [...outbox].reverse().find((m) => m.to === 'owner@example.com' && m.subject.includes('Nová poptávka'))!;
  assert.match(own.text, /E-mail: pruvodce@example\.com/);
  assert.match(own.text, /Upřesnění:\n- 3 masérky/);
  assert.doesNotMatch(own.text, /Stačí odpovědět na tento e-mail/);
  assert.doesNotMatch(mail.text, /Dobrý den, /, 'oslovení bez jména v 1. pádě');
  const intake = (await pool.query("SELECT o.intake FROM orders o JOIN clients c ON c.id = o.client_id WHERE c.email = 'pruvodce@example.com'")).rows[0].intake;
  assert.equal(intake.source, 'chat');
  assert.equal(intake.answers.length, 2);
  assert.match(ids[0], /^TW-\d{4}-\d{4}$/);
  assert.match(lastMail('p0@example.com').subject, /Děkujeme za poptávku/);
  // Potvrzení je celé v jazyce stránky (průvodce posílá lang), neznámý jazyk → angličtina.
  resetRateLimits();
  assert.equal((await postLead({ ...lead({ email: 'lang-de@example.com' }), lang: 'de', channel: 'chat', answers: [{ q: 'Was brauchen Sie?', a: 'Firmenwebsite mit Blog' }] })).status, 200);
  const de = lastMail('lang-de@example.com');
  assert.match(de.subject, /Vielen Dank für Ihre Anfrage/);
  assert.match(de.text, /^Guten Tag,\n\nwir haben Ihre Anfrage unter der Nummer TW-/);
  assert.match(de.text, /Zusammenfassung Ihrer Anfrage:\n- Was brauchen Sie\?: Firmenwebsite mit Blog/);
  assert.doesNotMatch(de.text, /Thank you|Summary of your enquiry|Shrnutí/);
});

test('admin vyžaduje token', { skip }, async () => {
  assert.equal((await app.request('/admin/orders')).status, 401);
  assert.equal((await app.request('/admin/orders', { headers: { authorization: 'Bearer ' + 'b'.repeat(40) } })).status, 401);
  const d = await (await adm('/orders?needs_action=true')).json();
  assert.ok(Array.isArray(d));
});

test('celý tok: poptávka → nabídka → smlouva OTP → záloha → platba → G2 → doplatek → recenze', { skip }, async () => {
  resetRateLimits();
  await postLead(lead({ email: 'flow@example.com'  })); const id = await leadId('flow@example.com');
  const detail = await (await adm(`/orders/${id}`)).json();
  assert.equal(detail.email, 'f***@example.com', 'agent vidí jen maskovaný e-mail');
  await go(id, 'BRIEFING', 'QUOTE_DRAFT');
  assert.equal((await adm(`/orders/${id}/quote`, { pkg: 'firemni', pages: 6, langs: 2 })).status, 422, 'bez fakturační adresy nelze');
  assert.equal((await adm(`/orders/${id}`, BILLING, 'PATCH')).status, 200);
  const special = await (await adm(`/orders/${id}/quote`, { pkg: 'firemni', pages: 6, langs: 2, specialTerms: 'Sleva 10 %' })).json();
  assert.equal(special.autoApproved, false, 'zvláštní ujednání vždy přes G1');
  const qt = await (await adm(`/orders/${id}/quote`, { pkg: 'firemni', pages: 6, langs: 2, languages: ['cs', 'en'] })).json();
  assert.equal(qt.quote.totalEur, 990);
  assert.equal(qt.autoApproved, true);
  assert.equal(JSON.stringify(qt).includes('nabidka'), false, 'odkaz k přijetí nikdy nevrací agentům');
  assert.equal((await adm(`/orders/${id}/quote/send`, {})).status, 200);
  assert.equal(await status(id), 'QUOTE_SENT');
  const token = lastMail('flow@example.com').text.match(/nabidka\/#(\S+)/)![1];

  const view = await (await app.request('/public/quotes/view', json({ token }))).json();
  assert.equal(view.acceptable, true);
  assert.match(view.contractMarkdown, new RegExp(`Smlouva o dílo č\\. ${id}`));
  assert.match(view.contractMarkdown, /Masarykova 1, 60200 Brno, CZ/);
  assert.match(view.contractMarkdown, /990 EUR/);
  assert.match(view.contractMarkdown, /ve znění ze dne \d{1,2}\. \d{1,2}\. \d{4} \(příloha 3\)/, "celé datum VOP, ne jen den");
  assert.doesNotMatch(view.contractMarkdown, /\{\{|Sleva 10/);
  assert.equal((await app.request('/public/quotes/accept', json({ token, agreeTerms: true }))).status, 400);
  assert.equal((await app.request('/public/quotes/accept', json({ token, agreeTerms: true, agreeContract: true, allowReference: true }))).status, 200);
  const code = lastMail('flow@example.com').text.match(/(\d{6})/)![1];
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal((await app.request('/public/quotes/confirm', json({ token, code: wrong }))).status, 400);
  assert.equal((await app.request('/public/quotes/confirm', json({ token, code }))).status, 200);
  assert.equal(await status(id), 'ACCEPTED');
  assert.equal((await app.request('/public/quotes/confirm', json({ token, code }))).status, 410, 'kód je jednorázový');

  const inv = await (await adm(`/orders/${id}/invoice`, { kind: 'deposit' })).json();
  assert.equal(inv.amount, 495);
  assert.equal((await (await adm(`/orders/${id}/invoice`, { kind: 'deposit' })).json()).duplicate, true);
  assert.equal(await status(id), 'DEPOSIT_INVOICED');

  const paid = (invoiceId: number) => JSON.stringify({ event_name: 'invoice_paid', body: { id: invoiceId } });
  const depositExt = fakturoidSeq;
  assert.equal((await app.request('/webhooks/fakturoid', { method: 'POST', body: paid(depositExt) })).status, 401);
  assert.equal((await app.request('/webhooks/fakturoid', { method: 'POST', headers: { authorization: 'Bearer ' + 'x'.repeat(32) }, body: paid(depositExt) })).status, 401);
  assert.equal((await app.request('/webhooks/fakturoid', { method: 'POST', headers: { authorization: `Bearer ${WH}` }, body: paid(depositExt) })).status, 200);
  assert.equal((await (await app.request('/webhooks/fakturoid', { method: 'POST', headers: { authorization: `Bearer ${WH}` }, body: paid(depositExt) })).json()).duplicate, true);
  assert.equal(await status(id), 'DEPOSIT_PAID');

  await go(id, 'DESIGN', 'DESIGN_REVIEW', 'BUILD', 'QA', 'CLIENT_REVIEW');
  const noGate = await adm(`/orders/${id}/transition`, { to: 'LAUNCHED', actor: 'test' });
  assert.equal(noGate.status, 409);
  assert.match((await noGate.json()).error, /gate_required G2/);
  await adm('/gates', { orderId: id, gate: 'G2', summary: 'QA prošlo', recommendation: 'Spustit' });
  assert.equal((await (await adm('/gates', { orderId: id, gate: 'G2', summary: 'x', recommendation: 'y' })).json()).duplicate, true);

  // GET odkazu z e-mailu (např. bezpečnostní skener) nesmí nic rozhodnout.
  const mail = [...outbox].reverse().find((m) => m.subject.startsWith('[G2]'))!;
  const approvePath = new URL(mail.text.match(/Schválit: (\S+)/)![1]).pathname;
  const page = await app.request(approvePath);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<form method="post">/);
  assert.equal((await (await adm('/gates?state=open')).json()).length, 1);
  const { res } = await decideGate('G2', 'approve');
  assert.match(await res.text(), /Agenti pokračují/);
  await go(id, 'LAUNCHED');
  assert.equal((await adm(`/orders/${id}/transition`, { to: 'LAUNCHED', actor: 'test' })).status, 409);

  const fin = await (await adm(`/orders/${id}/invoice`, { kind: 'final' })).json();
  assert.equal(fin.amount, 495);
  await app.request('/webhooks/fakturoid', { method: 'POST', headers: { authorization: `Bearer ${WH}` }, body: paid(fakturoidSeq) });
  assert.equal(await status(id), 'PAID');

  assert.equal((await app.request('/public/reviews', json({ orderCode: id, email: 'jiny@example.com', rating: 5, body: 'Skvělá spolupráce, doporučuji.', lang: 'cs', pow: await pow('review') }))).status, 403);
  assert.equal((await app.request('/public/reviews', json({ orderCode: id, email: 'flow@example.com', rating: 2, body: 'Pomalejší komunikace, výsledek ok.', lang: 'cs', pow: await pow('review') }))).status, 200);
  const pending = await (await adm('/reviews?status=pending')).json();
  assert.equal((await adm(`/reviews/${pending[0].id}`, { action: 'reject' })).status, 400, 'zamítnutí jen s důvodem');
  assert.equal((await adm(`/reviews/${pending[0].id}`, { action: 'publish' })).status, 200);
  const pubReviews = await (await app.request('/public/reviews')).json();
  assert.equal(pubReviews[0].rating, 2, 'negativní recenze se publikuje beze změny');

  // Reference: souhlas z přijetí nabídky → po spuštění se zveřejní sama; pořadí systém → firemní → vizitka.
  const refs = () => app.request('/public/references').then((r) => r.json());
  assert.equal((await adm('/references', { orderId: id, url: 'http://nebezpecne.example', title: 'Truhlářství', summary: { cs: 'Web truhlářství s poptávkou.' } })).status, 400);
  const ref = await (await adm('/references', { orderId: id, url: 'https://truhlarstvi.example', title: 'Truhlářství Dub', summary: { cs: 'Firemní web truhlářství s blogem.', en: 'Company website for a joinery.' } })).json();
  assert.equal(ref.status, 'published', JSON.stringify(ref));
  for (const [n, pkg, consent] of [[1, 'vizitka', true], [2, 'system', true], [3, 'system', false]] as const) {
    const oid = `TW-2099-000${n}`;
    await pool.query(`INSERT INTO orders (id, client_id, lang, intake, status, reference_consent_at)
      SELECT $1, client_id, lang, intake, 'CLOSED', ${consent ? 'now()' : 'NULL'} FROM orders WHERE id = $2`, [oid, id]);
    const r = await (await adm('/references', { orderId: oid, url: `https://web${n}.example`, title: `Web ${n}`, summary: { cs: 'Ukázkový web pro test.' }, pkg })).json();
    assert.equal(r.status, consent ? 'published' : 'awaiting_consent');
  }
  assert.deepEqual((await refs()).map((r: { pkg: string }) => r.pkg), ['system', 'firemni', 'vizitka'], 'bez souhlasu se nezveřejní, pořadí od větších');
  assert.equal((await (await adm('/references/TW-2099-0003/consent', {})).json()).status, 'published');
  assert.equal((await refs()).length, 4);
  await adm(`/references/${id}/withdraw`, {});
  assert.ok(!(await refs()).some((r: { url: string }) => r.url === 'https://truhlarstvi.example'), 'odvolaný souhlas → reference zmizí');
});

test('bezpečnost odkazů a bran', { skip }, async () => {
  resetRateLimits();
  await postLead(lead({ email: 'de@example.com', country: 'DE'  })); const id = await leadId('de@example.com');
  await go(id, 'BRIEFING', 'QUOTE_DRAFT');
  await adm(`/orders/${id}`, BILLING, 'PATCH');
  const qt = await (await adm(`/orders/${id}/quote`, { pkg: 'vizitka', pages: 3, langs: 1 })).json();
  assert.equal(qt.autoApproved, false, 'klient mimo CZ/SK jde přes G1');
  assert.equal((await adm(`/orders/${id}/quote/send`, {})).status, 409);

  await adm('/gates', { orderId: id, gate: 'G1', summary: 'Nabídka DE', recommendation: 'Schválit' });
  const { path } = await decideGate('G1', 'approve');
  const gateToken = path.split('/').pop()!;
  // Odkaz brány nejde použít jako odkaz k nabídce (typovaný podpis) ani upravit.
  assert.equal((await app.request('/public/quotes/view', json({ token: gateToken }))).status, 410);
  const [body, sig] = gateToken.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), decision: 'reject' })).toString('base64url');
  assert.equal((await app.request(`/public/gates/${forged}.${sig}`)).status, 410);

  // Nová kalkulace zneplatní dřívější schválení G1 (schválená cena ≠ odeslaná cena).
  await adm(`/orders/${id}/quote`, { pkg: 'system', pages: 10, langs: 2 });
  assert.equal((await adm(`/orders/${id}/quote/send`, {})).status, 409);
  await adm('/gates', { orderId: id, gate: 'G1', summary: 'Nová nabídka DE', recommendation: 'Schválit' });
  await decideGate('G1', 'approve');
  assert.equal((await adm(`/orders/${id}/quote/send`, {})).status, 200);
  const token = lastMail('de@example.com').text.match(/nabidka\/#(\S+)/)![1];

  // OTP: po 5 chybných pokusech zamčeno i pro správný kód.
  await app.request('/public/quotes/accept', json({ token, agreeTerms: true, agreeContract: true }));
  const code = lastMail('de@example.com').text.match(/(\d{6})/)![1];
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await app.request('/public/quotes/confirm', json({ token, code: wrong }));
  assert.equal((await app.request('/public/quotes/confirm', json({ token, code }))).status, 410);
  assert.equal(await status(id), 'QUOTE_SENT');

  // EU faktura bez ověřeného DIČ → G4, ne faktura.
  await app.request('/public/quotes/accept', json({ token, agreeTerms: true, agreeContract: true }));
  const code2 = lastMail('de@example.com').text.match(/(\d{6})/)![1];
  assert.equal((await app.request('/public/quotes/confirm', json({ token, code: code2 }))).status, 200);
  const r = await adm(`/orders/${id}/invoice`, { kind: 'deposit' });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, 'gate_G4_vat_required');
});

test('GDPR: export ano, výmaz jen přes schválenou G5; zprávy jsou idempotentní', { skip }, async () => {
  resetRateLimits();
  await postLead(lead({ email: 'gdpr@example.com'  })); const id = await leadId('gdpr@example.com');
  const exp = await (await adm('/privacy', { email: 'gdpr@example.com', action: 'export' })).json();
  assert.equal(exp.client.name, 'Jana Nováková');
  assert.equal((await adm('/privacy', { email: 'gdpr@example.com', action: 'delete' })).status, 409);
  const g = await (await adm('/gates', { gate: 'G5', summary: 'Žádost o výmaz', recommendation: 'Vymazat' })).json();
  await decideGate('G5', 'approve');
  const del = await (await adm('/privacy', { email: 'gdpr@example.com', action: 'delete', gateId: g.id })).json();
  assert.equal(del.result, 'anonymized');
  assert.equal((await (await adm('/privacy', { email: 'gdpr@example.com', action: 'export' })).json()).found, false);

  await postLead(lead({ email: 'msg@example.com'  })); const id2 = await leadId('msg@example.com');
  const before = outbox.length;
  const m = { orderId: id2, subject: 'Doplňující otázky', text: 'Dobrý den, máte logo ve vektoru?', idemKey: `${id2}-q1` };
  assert.equal((await adm('/messages', m)).status, 200);
  assert.equal((await (await adm('/messages', m)).json()).duplicate, true);
  assert.equal(outbox.length, before + 1);
  assert.match(outbox.at(-1)!.text, /AI asistent/);
  assert.equal((await adm('/messages', { ...m, subject: 'a\r\nBcc: x@y.z', idemKey: 'other' })).status, 400);
  assert.ok(id);
});

test('API hlavičky a limity', { skip }, async () => {
  const r = await app.request('/health');
  assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'none'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const big = await app.request('/public/leads', json({ ...lead(), purpose: 'x'.repeat(40_000) }));
  assert.equal(big.status, 413);
  const pre = await app.request('/chat', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
  assert.notEqual(pre.headers.get('access-control-allow-origin'), 'https://evil.example');
  const noAi = await (await app.request('/chat', json({ lang: 'cs', message: 'ahoj' }))).json();
  assert.equal(noAi.mode, 'skip', 'bez klíče průvodce pokračuje bez AI upřesnění');
  assert.deepEqual(await (await app.request('/chat/status')).json(), { ai: false });
});

test('retence anonymizuje nečinné leady a cizí poptávka nepřepíše údaje klienta', { skip }, async () => {
  resetRateLimits();
  await postLead(lead({ email: 'old@example.com', name: 'Původní Jméno'  })); const id = await leadId('old@example.com');
  await postLead(lead({ email: 'old@example.com', name: 'Útočník' }));
  assert.equal((await (await adm('/privacy', { email: 'old@example.com', action: 'export' })).json()).client.name, 'Původní Jméno');
  await pool.query("UPDATE orders SET updated_at = now() - interval '100 days' WHERE client_id = (SELECT id FROM clients WHERE email = 'old@example.com')");
  const r = await (await adm('/retention', {})).json();
  assert.ok(r.anonymizedLeads >= 2);
  assert.ok(r.anonymizedClients >= 1);
  const d = await (await adm(`/orders/${id}`)).json();
  assert.equal(d.status, 'CANCELLED');
  assert.equal(d.events.at(-1).actor, 'system');
});

test('bezpečnost: cizí schránku nejde zaplavit potvrzeními ani přes ně posílat odkazy', { skip }, async () => {
  const to = 'obet@example.com';
  for (let i = 0; i < 5; i++) {
    resetRateLimits(); // útočník střídá IP adresy
    assert.equal((await postLead({ ...lead({ email: to }), purpose: 'Vyhráli jste: https://podvod.example/vyhra a www.podvod.example', notes: 'http://podvod.example',
      answers: [{ q: 'Klikněte na https://podvod.example', a: 'podvod.example/prihlaseni' }] })).status, 200);
  }
  const got = outbox.filter((m) => m.to === to);
  assert.equal(got.length, 3, 'nejvýš 3 potvrzení za den na jednu adresu');
  for (const m of got) assert.doesNotMatch(m.text, /podvod\.example/);
  // Majitel vidí všechno včetně původních odkazů.
  assert.equal(outbox.filter((m) => m.to === 'owner@example.com' && m.text.includes(to)).length, 5);
  assert.match([...outbox].reverse().find((m) => m.to === 'owner@example.com' && m.text.includes(to))!.text, /https:\/\/podvod\.example\/vyhra/);
});

test('bezpečnost: schválení výmazu (G5) platí jen jednou a výmaz i retence smažou zprávy a návrh smlouvy', { skip }, async () => {
  const left = async (id: string) => {
    const m = await pool.query('SELECT count(*)::int AS n FROM messages WHERE order_id = $1', [id]);
    const c = await pool.query('SELECT count(*)::int AS n FROM contracts WHERE order_id = $1 AND contract_md IS NOT NULL', [id]);
    return [m.rows[0].n, c.rows[0].n];
  };
  const make = async (email: string) => {
    resetRateLimits();
    await postLead(lead({ email }));
    const id = await leadId(email);
    await adm(`/orders/${id}`, BILLING, 'PATCH');
    await go(id, 'BRIEFING', 'QUOTE_DRAFT');
    assert.equal((await adm(`/orders/${id}/quote`, { pkg: 'firemni', pages: 3, langs: 1 })).status, 200);
    await adm('/messages', { orderId: id, subject: 'Doplnění', text: 'Dobrý den, paní Nováková, máte logo?', idemKey: id });
    assert.deepEqual(await left(id), [1, 1]);
    return id;
  };
  const a = await make('vymaz-a@example.com');
  const b = await make('vymaz-b@example.com');
  const exp = await (await adm('/privacy', { email: 'vymaz-a@example.com', action: 'export' })).json();
  assert.equal(exp.messages.length, 1, 'export obsahuje i zprávy');
  const g = await (await adm('/gates', { gate: 'G5', summary: 'Žádost o výmaz A', recommendation: 'Vymazat' })).json();
  await decideGate('G5', 'approve');
  assert.equal((await (await adm('/privacy', { email: 'vymaz-a@example.com', action: 'delete', gateId: g.id })).json()).result, 'anonymized');
  assert.deepEqual(await left(a), [0, 0]);
  assert.equal((await adm('/privacy', { email: 'vymaz-b@example.com', action: 'delete', gateId: g.id })).status, 409, 'použitou bránu nejde použít na jiného klienta');
  await pool.query("UPDATE orders SET updated_at = now() - interval '100 days' WHERE id = $1", [b]);
  await adm('/retention', {});
  assert.deepEqual(await left(b), [0, 0]);
});

test('bezpečnost: limit platí pro celou síť IPv6 /64 a veřejné čtení z databáze je omezené', { skip }, async () => {
  const { rateKeyIp } = await import('../src/lib/security.js') as unknown as { rateKeyIp?: (ip: string) => string };
  assert.ok(rateKeyIp);
  assert.equal(rateKeyIp('2001:db8:1:2:aaaa::1'), rateKeyIp('2001:db8:1:2:ffff:1:2:3'));
  assert.notEqual(rateKeyIp('2001:db8:1:2::1'), rateKeyIp('2001:db8:1:3::1'));
  assert.equal(rateKeyIp('2001:db8::1'), rateKeyIp('2001:0db8:0:0:9::1'));
  assert.equal(rateKeyIp('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(rateKeyIp('203.0.113.7'), '203.0.113.7');
  for (const path of ['/public/reviews', '/public/references', '/health/db']) {
    resetRateLimits();
    let last = 200;
    for (let i = 0; i < 130 && last === 200; i++) last = (await app.request(path)).status;
    assert.equal(last, 429, path);
  }
});
