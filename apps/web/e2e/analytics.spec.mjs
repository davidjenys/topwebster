// Měření a heatmapa se souhlasem (docs/analytics.md). Sestavení s testovacími ID běží na vedlejším portu; třetí strany jsou podvržené.
import { test as base, expect, isPhone, box, overflowX } from './base.mjs';
import { readdirSync } from 'node:fs';
const LANGS = readdirSync(new URL('../src/i18n/strings/', import.meta.url)).map((f) => f.slice(0, 2));
const THIRD = /googletagmanager|google-analytics|clarity\.ms|bing\.com/;
const test = base.extend({
  baseURL: `http://localhost:${Number(process.env.E2E_PORT || 4330) + 1}`,
  third: async ({ context }, use) => {
    const seen = [];
    await context.route((u) => THIRD.test(u.hostname), (r) => { seen.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); });
    await use(seen);
  }
});
const bar = (page) => page.locator('#consent');

test('ANA-01 bez souhlasu se nic nenačte a odmítnutí platí i po obnovení', async ({ page, third }) => {
  await page.goto('/cs/');
  await expect(bar(page)).toBeVisible();
  await page.locator('[data-consent="no"]').click();
  await expect(bar(page)).toBeHidden();
  await page.reload();
  await expect(bar(page)).toBeHidden();
  await page.locator('#bw-chat-toggle').click();
  expect(third).toEqual([]);
  expect(await page.evaluate(() => [typeof window.gtag, typeof window.clarity])).toEqual(['undefined', 'undefined']);
});

test('ANA-02 po souhlasu se načte Google Analytics i Clarity, bez reklamních funkcí', async ({ page, third }) => {
  await page.goto('/cs/');
  await page.locator('[data-consent="yes"]').click();
  await expect.poll(() => third.length).toBe(2);
  expect(third.some((u) => u.includes('gtag/js?id=G-TEST123'))).toBe(true);
  expect(third.some((u) => u.includes('clarity.ms/tag/testclarity'))).toBe(true);
  const q = await page.evaluate(() => JSON.stringify([window.dataLayer.map((a) => [...a]), window.clarity.q.map((a) => [...a])]));
  expect(q).toContain('"ad_storage":"denied"');
  expect(q).toContain('"allow_google_signals":false');
  expect(q).toContain('"analytics_Storage":"granted"');
  await page.reload();
  await expect.poll(() => third.length).toBe(4); // volba se pamatuje
});

test('ANA-03 souhlas jde v patičce odvolat a cookies měření zmizí', async ({ page, third }) => {
  await page.goto('/cs/');
  await page.locator('[data-consent="yes"]').click();
  await expect.poll(() => third.length).toBe(2);
  await page.evaluate(() => { document.cookie = '_ga=x; Path=/'; document.cookie = '_clck=x; Path=/'; document.cookie = 'lang=cs; Path=/'; });
  await page.locator('#consent-open').click();
  await expect(bar(page)).toBeVisible();
  await Promise.all([page.waitForEvent('load'), page.locator('[data-consent="no"]').click()]);
  const cookies = await page.evaluate(() => document.cookie);
  expect(cookies).not.toMatch(/_ga|_clck/);
  expect(cookies).toContain('lang=cs');
  expect(await page.evaluate(() => typeof window.gtag)).toBe('undefined');
});

test('ANA-04 odeslaná poptávka se započítá bez osobních údajů a formulář i asistent jsou v záznamu skryté', async ({ page, third }) => {
  await page.goto('/cs/');
  await page.locator('[data-consent="yes"]').click();
  const f = page.locator('#lead-form');
  await f.locator('[name=purpose]').fill('Tajný popis zakázky');
  await f.locator('[name=name]').fill('Jana Testovací');
  await f.locator('[name=email]').fill('jana@example.com');
  await f.locator('[name=country]').selectOption('CZ');
  await f.locator('[name=consent]').check();
  await f.locator('button[type=submit]').click();
  await expect(page.locator('#lead-status')).toHaveClass(/ok/);
  const q = await page.evaluate(() => JSON.stringify([window.dataLayer.map((a) => [...a]), window.clarity.q.map((a) => [...a])]));
  expect(q).toContain('"generate_lead",{"method":"form"}');
  expect(q).not.toMatch(/Tajný|Jana|jana@/);
  await expect(f).toHaveAttribute('data-clarity-mask', 'true');
  await expect(page.locator('#bw-chat-panel')).toHaveAttribute('data-clarity-mask', 'true');
  expect(third.length).toBe(2);
});

test('ANA-05 stránka s nabídkou a smlouvou se neměří ani po souhlasu', async ({ page, third }) => {
  await page.goto('/cs/');
  await page.evaluate(() => localStorage.setItem('consent', JSON.stringify({ ok: true, at: Date.now() })));
  await page.goto('/cs/nabidka/#tajny-odkaz');
  await expect(page.locator('#consent')).toHaveCount(0);
  await expect(page.locator('script[src*="consent"]')).toHaveCount(0);
  expect(third).toEqual([]);
});

test('ANA-06 lišta se vejde ve všech jazycích a obě tlačítka jsou stejně velká', async ({ page }, info) => {
  test.setTimeout(90_000);
  const bad = [];
  await page.setViewportSize(isPhone(info) ? { width: 320, height: 568 } : { width: 1280, height: 720 });
  for (const l of LANGS) {
    await page.goto(`/${l}/`);
    await expect(bar(page)).toBeVisible();
    const b = await box(bar(page));
    const [no, yes] = [await box(page.locator('[data-consent="no"]')), await box(page.locator('[data-consent="yes"]'))];
    const cut = await page.locator('.consent-btns .btn').evaluateAll((x) => x.some((e) => e.scrollWidth > e.clientWidth + 1));
    if (cut || Math.abs(no.width - yes.width) > 1 || Math.abs(no.height - yes.height) > 1 || b.top < 120 || await overflowX(page)) bad.push(`${l}: ${JSON.stringify(b)}`);
  }
  expect(bad).toEqual([]);
});

test('ANA-07 právní texty odpovídají tomu, jestli se měří', async ({ page }) => {
  const port = Number(process.env.E2E_PORT || 4330);
  await page.goto('/cs/cookies/');
  await expect(page.locator('.legal')).toContainText('Měření jen s Vaším souhlasem');
  await expect(page.locator('.legal')).not.toContainText('Návštěvnost neměříme');
  await expect(page.locator('.legal')).not.toContainText('[[');
  await page.goto('/cs/ochrana-udaju/');
  await expect(page.locator('.legal')).toContainText('Microsoft Ireland Operations');
  // Druhé sestavení (bez ID nebo s ostrými ID) musí mluvit pravdu o sobě.
  await page.goto(`http://localhost:${port}/cs/cookies/`);
  const on = await page.locator('#consent').count() > 0;
  await expect(page.locator('.legal')).toContainText(on ? 'Měření jen s Vaším souhlasem' : 'Návštěvnost neměříme');
  await expect(page.locator('.legal')).not.toContainText('[[');
});
