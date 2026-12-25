import { readFileSync, readdirSync } from 'node:fs';
import { test, expect, isPhone, box, jump, overflowX } from './base.mjs';

const pricing = JSON.parse(readFileSync(new URL('../../api/src/pricing.data.json', import.meta.url), 'utf8'));
const LANGS = readdirSync(new URL('../src/i18n/strings/', import.meta.url)).map((f) => f.slice(0, -5));
const DOCS = ['ochrana-udaju', 'cookies', 'obchodni-podminky', 'provozovatel', 'zasady-recenzi', 'ai-asistent'];
const digits = (s) => s.replace(/\D/g, '');

test('WEB-01 cena a termín v úvodu odpovídají ceníku', async ({ page }) => {
  await page.goto('/cs/');
  const hero = page.locator('.hero-sub');
  await expect(hero.locator('[data-eur]')).toHaveCount(1);
  expect(await hero.locator('[data-eur]').textContent()).toBe(await page.locator('.price .amount [data-eur]').first().textContent());
  const weeks = Object.values(pricing.packages).flatMap((p) => p.weeks);
  expect((await hero.textContent()).replace(/\u2060/g, '')).toContain(`${Math.min(...weeks)}–${Math.max(...weeks)} týdnů`);
});

test('WEB-02 strojový překlad je označený v jazyce stránky, čeština štítek nemá', async ({ page }) => {
  await page.goto('/de/');
  await expect(page.locator('footer')).toContainText('Maschinelle Übersetzung');
  await page.goto('/cs/');
  await expect(page.locator('footer')).not.toContainText(/strojový překlad/i);
});

test('WEB-03 ukázka „Člověk“ zobrazuje obrázek kuchyně', async ({ page }) => {
  await page.goto('/cs/');
  const img = page.locator('.mini-photo');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((e) => e.naturalWidth)).toBeGreaterThan(0);
});

test('WEB-04 kontrola kvality: Výkon, Funkčnost, SEO bez bodů a bez zmínky o testech', async ({ page }) => {
  await page.goto('/cs/');
  const q = page.locator('.t-quality');
  await expect(q.locator('.scores li')).toHaveText([/Výkon/, /Funkčnost/, /SEO/]);
  await expect(q).not.toContainText(/\d|autom|test/i);
});

test('WEB-05 ikony webu mají verzi v adrese a existují', async ({ page, request }) => {
  await page.goto('/cs/');
  const hrefs = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((l) => l.map((e) => e.getAttribute('href')));
  expect(hrefs.length).toBeGreaterThanOrEqual(3);
  for (const h of hrefs) { expect(h).toMatch(/\?v=\d+$/); expect((await request.get(h)).status(), h).toBe(200); }
});

for (const [locale, sign] of [['cs-CZ', 'Kč'], ['pl-PL', 'PLN'], ['de-DE', '€']]) {
  test.describe(`měna ${locale}`, () => {
    test.use({ locale });
    test(`WEB-06 cena v měně podle jazyka prohlížeče bez přepínače (${locale})`, async ({ page }) => {
      await page.goto('/cs/');
      await expect(page.locator('.price .amount').first()).toContainText(sign);
      await expect(page.locator('#cenik select')).toHaveCount(0);
    });
  });
}

test('WEB-07 poptávkový formulář je zarovnaný', async ({ page }, info) => {
  await page.goto('/cs/');
  const f = page.locator('#lead-form');
  const left = (await box(f.locator('textarea'))).left;
  const legend = await f.locator('legend').evaluate((e) => e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft));
  expect(Math.abs(legend - left), 'popisek „Co potřebujete?“').toBeLessThanOrEqual(1);
  expect(Math.abs((await box(f.locator('.check input'))).left - left), 'políčko souhlasu').toBeLessThanOrEqual(1);
  const chips = await f.locator('.chip').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().width)));
  if (isPhone(info)) expect(new Set(chips).size, 'volby mají na mobilu stejnou šířku').toBe(1);
  else {
    const h = await box(page.locator('#lead-h')); const fb = await box(f); const card = await box(page.locator('#poptavka'));
    expect(fb.left, 'formulář je vpravo od nadpisu').toBeGreaterThanOrEqual(h.right);
    expect(Math.abs((card.right - fb.right) - (h.left - card.left)), 'stejné okraje karty').toBeLessThanOrEqual(1);
  }
});

test('WEB-08 srovnávací tabulka: souvislý sloupec a odsazená poznámka', async ({ page }) => {
  await page.goto('/cs/');
  const cols = await page.locator('.compare tbody tr').evaluateAll((l) => l.map((r) => r.children.length));
  expect(new Set(cols)).toEqual(new Set([4]));
  expect((await box(page.locator('.price-note'))).top - (await box(page.locator('.compare'))).bottom).toBeGreaterThanOrEqual(12);
});

test('WEB-09 čára procesu končí u posledního kroku', async ({ page }, info) => {
  await page.goto('/cs/');
  const last = await box(page.locator('.thread li .knot').last());
  if (isPhone(info)) {
    const end = await page.locator('.thread').evaluate((ol) => {
      const lines = [];
      const add = (el, pseudo) => { const c = getComputedStyle(el, pseudo); if (c.content === 'none' || c.position !== 'absolute') return; const r = el.getBoundingClientRect(); lines.push(r.top + parseFloat(c.top) + parseFloat(c.height)); };
      add(ol, '::before'); ol.querySelectorAll('li').forEach((li) => add(li, '::before'));
      return { count: lines.length, max: Math.max(...lines) };
    });
    expect(end.count).toBe(4);
    expect(end.max).toBeLessThanOrEqual(last.bottom);
    expect(end.max).toBeGreaterThanOrEqual(last.top - 2);
  } else {
    const end = await page.locator('.thread').evaluate((ol) => { const c = getComputedStyle(ol, '::before'); return ol.getBoundingClientRect().left + parseFloat(c.left) + parseFloat(c.width); });
    expect(end).toBeLessThanOrEqual(last.right);
    expect(end).toBeGreaterThanOrEqual(last.left);
  }
});

test('WEB-10 patička lícuje s obsahem', async ({ page }) => {
  await page.goto('/cs/');
  const f = await box(page.locator('footer')); const c = await box(page.locator('#cenik'));
  expect(Math.abs(f.left - c.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(f.right - c.right)).toBeLessThanOrEqual(1);
  const text = await page.locator('footer a, footer p').evaluateAll((l) => Math.min(...l.map((e) => e.getBoundingClientRect().left)));
  expect(Math.abs(text - (await box(page.locator('#cenik h2'))).left), 'text patičky začíná pod nadpisem').toBeLessThanOrEqual(1);
});

test('WEB-11 v rohu přilepeného záhlaví tabulky neprosvítá text', async ({ page }, info) => {
  await page.goto('/cs/');
  const cell = page.locator(isPhone(info) ? '.compare thead th:nth-child(2)' : '.compare thead td'); // první viditelná buňka
  await jump(page.locator('.compare'), -400);
  await expect(cell).not.toHaveCSS('border-top-left-radius', '0px');
  await jump(page.locator('.compare'), 300);
  await expect(cell).toHaveCSS('border-top-left-radius', '0px');
  await expect(page.locator('.compare thead th').last()).toHaveCSS('border-top-right-radius', '0px');
});

test('WEB-12 hodnocení: prázdné hvězdy, výběr 1–5 vyplní i vybranou', async ({ page }, info) => {
  await page.goto('/cs/');
  await page.locator('.review-form summary').click();
  const filled = () => page.locator('.star-pick label svg').evaluateAll((l) => l.reverse().map((s) => (/rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(s).fill) ? '0' : '1')).join(''));
  await expect(page.locator('input[name=rating]:checked')).toHaveCount(0);
  await expect.poll(filled).toBe('00000');
  for (const n of [5, 1, 4, 2, 3]) {
    const star = page.locator(`label[for=rating-${n}]`);
    if (isPhone(info)) await star.tap(); else await star.click(); // myš zůstává nad hvězdou, právě to dřív selhávalo
    await expect.poll(filled, `klepnutí na ${n}`).toBe('1'.repeat(n) + '0'.repeat(5 - n));
    await expect(page.locator('input[name=rating]:checked')).toHaveValue(String(n));
  }
});

test('WEB-13 žádná stránka se nedá posouvat do strany a obsah nepřetéká z karty', async ({ page }, info) => {
  test.setTimeout(180_000);
  const bad = []; // všechny nálezy najednou, ne jen první
  for (const width of isPhone(info) ? [320, 360, 390] : [1280]) {
    await page.setViewportSize({ width, height: 740 });
    for (const path of [...DOCS.map((d) => `/cs/${d}/`), ...LANGS.map((l) => `/${l}/`)]) {
      await page.goto(path);
      const over = await overflowX(page);
      if (over > 0) bad.push(`${path} při ${width} px: stránka přetéká o ${over} px`);
      const out = await page.evaluate(() => {
        const card = document.querySelector('.legal');
        if (!card) return [];
        const right = card.getBoundingClientRect().right;
        return [...card.querySelectorAll('p, li, h1, h2, td, th')].filter((e) => !e.closest('thead') || getComputedStyle(e.closest('thead')).position !== 'absolute').filter((e) => e.getBoundingClientRect().right > right).map((e) => e.textContent.slice(0, 40));
      });
      if (out.length) bad.push(`${path} při ${width} px: z karty vyčnívá ${out.join(' | ')}`);
    }
  }
  expect(bad).toEqual([]);
});

test('WEB-14 právní tabulky mají na mobilu u každé hodnoty název sloupce', async ({ page }, info) => {
  test.skip(!isPhone(info), 'jen mobil');
  for (const d of ['ochrana-udaju', 'cookies']) {
    await page.goto(`/cs/${d}/`);
    const cells = await page.locator('.legal td').evaluateAll((l) => l.map((e) => ({ label: e.dataset.label, shown: getComputedStyle(e, '::before').content, display: getComputedStyle(e).display })));
    expect(cells.length).toBeGreaterThan(3);
    for (const c of cells) { expect(c.label).toBeTruthy(); expect(c.shown).toContain(c.label); expect(c.display).toBe('block'); }
  }
});

test('WEB-15 pole mají písmo aspoň 16 px (iPhone nepřibližuje) a zoom prsty zůstává povolený', async ({ page }) => {
  await page.goto('/cs/');
  const sizes = await page.locator('input:not([type=radio]):not([type=checkbox]), textarea, select').evaluateAll((l) => l.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  await expect(page.locator('html')).toHaveCSS('touch-action', 'manipulation');
  expect(await page.locator('meta[name=viewport]').getAttribute('content')).not.toMatch(/user-scalable|maximum-scale/);
});

test('WEB-16 formulář odešle poptávku s jazykem stránky', async ({ page, api }) => {
  await page.goto('/de/');
  const f = page.locator('#lead-form');
  await f.locator('textarea').fill('Tischlerei, Website mit Galerie.');
  await f.locator('[name=name]').fill('E2E Test');
  await f.locator('[name=email]').fill('e2e@example.com');
  await f.locator('[name=consent]').check();
  await f.locator('button[type=submit]').click();
  await expect(page.locator('#lead-status')).toHaveClass('ok', { timeout: 10_000 });
  expect(api.leads).toHaveLength(1);
  expect(api.leads[0]).toMatchObject({ lang: 'de', email: 'e2e@example.com', consent: true });
});

test('WEB-17 žádné slovo na webu se nedělí ani nepřesahuje buňku tabulky', async ({ page }, info) => {
  test.setTimeout(180_000);
  const bad = [];
  for (const width of isPhone(info) ? [320, 360, 393] : [768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    for (const path of [...DOCS.map((d) => `/cs/${d}/`), ...LANGS.map((l) => `/${l}/`)]) {
      await page.goto(path);
      const found = await page.evaluate(() => {
        const out = new Set();
        // Dělení slov umí každý prohlížeč jinak (iPhone česky dělí, Chrome na Linuxu ne), proto se hlídá i samotné nastavení.
        for (const e of document.querySelectorAll('body, body *')) if (getComputedStyle(e).hyphens === 'auto' || getComputedStyle(e).webkitHyphens === 'auto') out.add(`zapnuté dělení: ${e.tagName}`);
        if (document.body.textContent.includes('\u00AD')) out.add('měkký rozdělovník v textu');
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
          const e = n.parentElement;
          if (!e.getClientRects().length || e.closest('script, style, pre, code, .sr-only') || /https?:|@/.test(e.textContent)) continue; // adresy se zalomit smějí
          // V hlavním nadpisu se nesmí zalomit ani za spojovníkem („MI-t“).
          const word = e.closest('h1') ? /[\p{L}\p{M}\p{N}\u2060-]{2,}/gu : /(?<![\p{L}\p{N}-])\p{L}\u2060?-\u2060?\p{L}+|\p{L}+\u2060?-\u2060?\p{L}(?!\p{L})|[\p{L}\p{M}\p{N}]{2,}/gu; // i „e-shop“
          for (const m of n.textContent.matchAll(word)) {
            const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
            const parts = [...r.getClientRects()].filter((q) => q.width > 0);
            if (new Set(parts.map((q) => Math.round(q.top))).size > 1) out.add(`rozdělené: ${m[0]}`);
            const cell = e.closest('.compare th, .compare td');
            if (cell && parts.length) { const c = cell.getBoundingClientRect(); const w = r.getBoundingClientRect(); if (w.right > c.right + 1 || w.left < c.left - 1) out.add(`přesahuje buňku: ${m[0]}`); }
          }
        }
        return [...out];
      });
      if (found.length) bad.push(`${path} při ${width} px: ${found.join(', ')}`);
    }
  }
  expect(bad).toEqual([]);
});

test('WEB-18 každý jazyk má písmo webu, ne náhradní systémové', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'použité písmo umí prozradit jen Chromium');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const bad = [];
  for (const l of LANGS) {
    await page.goto(`/${l}/`);
    await page.evaluate(() => document.fonts.ready);
    for (const selector of ['.hero h1', '.hero-sub', '#cenik h2']) {
      const system = async () => {
        const { root } = await cdp.send('DOM.getDocument');
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        return (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.filter((f) => !f.isCustomFont).map((f) => f.familyName);
      };
      await page.locator(selector).scrollIntoViewIfNeeded();
      try { await expect.poll(async () => (await system()).length, { timeout: 3000 }).toBe(0); } catch { bad.push(`${l} ${selector}: ${(await system()).join(', ')}`); }
    }
  }
  expect(bad).toEqual([]);
});

test('WEB-19 ve výběru jazyků je vidět všech 25 jazyků bez posouvání', async ({ page }, info) => {
  for (const [width, height] of isPhone(info) ? [[320, 568], [360, 640], [375, 550], [390, 660], [393, 660], [430, 740], [844, 390], [667, 330]] : [[1280, 720], [1024, 600], [768, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/sl/'); // aktuální jazyk je tučně, slovinština je nejdelší
    await page.locator('.lang summary').click();
    const links = page.locator('.lang ul a');
    await expect(links).toHaveCount(LANGS.length);
    const cut = await links.evaluateAll((list) => {
      const box = list[0].closest('ul').getBoundingClientRect();
      return list.filter((a) => {
        const r = a.getBoundingClientRect(); const t = document.createRange(); t.selectNodeContents(a); const w = t.getBoundingClientRect();
        return r.bottom > Math.min(box.bottom, innerHeight) + 1 || r.top < box.top - 1 || box.left < 0 || w.right > r.right + 1 || w.height > r.height + 1;
      }).map((a) => a.textContent.trim());
    });
    expect(cut, `nevejde se při ${width} × ${height}`).toEqual([]);
  }
});

test('WEB-20 ukázka je na konci stránky a při přepnutí záložky nemění výšku', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // bez automatického střídání, záložky přepíná test
  const bad = [];
  for (const width of isPhone(info) ? [320, 393] : [768, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    for (const l of LANGS) {
      await page.goto(`/${l}/`);
      const seen = [];
      for (const id of ['human', 'google', 'ai']) {
        await page.locator(`#tab-${id}`).click();
        await expect(page.locator(`#pane-${id}`)).toBeVisible();
        await expect(page.locator('.demo-pane:visible')).toHaveCount(1);
        seen.push(await page.evaluate(() => `${Math.round(document.getElementById('demo').offsetHeight)}/${document.documentElement.scrollHeight}`));
      }
      if (new Set(seen).size > 1) bad.push(`${l} při ${width} px: ${seen.join(', ')}`);
    }
  }
  expect(bad).toEqual([]);
  const order = await page.locator('main section[id]').evaluateAll((x) => x.map((e) => e.id));
  expect(order.slice(-2)).toEqual(['ukazka', 'poptavka']);
});
