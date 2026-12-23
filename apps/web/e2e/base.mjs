// Společný základ: API je vždy podvržené (testy nikdy nevytvoří skutečnou poptávku) a chyby stránky shodí test.
import { test as base, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
export { expect };

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
export const test = base.extend({
  api: [async ({ context, page }, use) => {
    const api = { leads: [], errors: [] };
    page.on('pageerror', (e) => api.errors.push(String(e)));
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) api.errors.push(m.text()); });
    await context.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await context.route('https://api.topwebster.com/**', (r) => {
      const req = r.request();
      const path = new URL(req.url()).pathname;
      const json = (o) => r.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(o) });
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      if (path === '/public/challenge') return json({ algorithm: 'SHA-256', salt: 'e2e', challenge: createHash('sha256').update('e2e7').digest('hex'), maxnumber: 20, signature: 'e2e' });
      if (path === '/public/leads') { api.leads.push(req.postDataJSON()); return json({ ok: true }); }
      if (path === '/chat/status') return json({ ai: false });
      if (path === '/public/reviews') return json([]);
      return json({ ok: true });
    });
    await use(api);
    expect(api.errors, 'chyby JavaScriptu nebo CSP na stránce').toEqual([]);
  }, { auto: true }]
});

export const isPhone = (info) => info.project.name !== 'pocitac';
export const box = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });
/** Skok bez plynulého posouvání. */
export const jump = (loc, dy = 0) => loc.evaluate((e, dy) => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY + dy); }, dy);
/** O kolik obsah přesahuje šířku okna (0 = nedá se posouvat do strany). */
export const overflowX = (page) => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
