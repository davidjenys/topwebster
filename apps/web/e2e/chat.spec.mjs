import { test, expect, isPhone, box, overflowX } from './base.mjs';

const LONG_URL = 'https://www.velmidlouhaadresasoucasnehowebubezmezer.example/kuchyne-na-miru/galerie-realizaci-2026';
const LONG_MAIL = 'jan.novak.s.velmi.dlouhou.adresou@nejdelsi-firemni-domena-na-svete.example';
const opts = (page) => page.locator('#bw-chat-opts');
const log = (page) => page.locator('#bw-chat-log');

/** Poslední bublina (otázka) musí být celá vidět nad volbami. */
async function questionVisible(page) {
  await expect.poll(() => log(page).evaluate((l) => {
    const a = l.getBoundingClientRect(), b = l.lastElementChild.getBoundingClientRect();
    return b.top >= a.top - 1 && b.bottom <= a.bottom + 1 && b.top >= 0 && b.bottom <= innerHeight;
  }), 'poslední otázka je vidět').toBe(true);
}
async function open(page, lang = 'cs') {
  await page.goto(`/${lang}/`);
  await page.locator('#bw-chat-toggle').click();
  await expect(page.locator('#bw-chat-panel')).toBeVisible();
}
async function pick(page, i) { await questionVisible(page); await opts(page).locator('> button').nth(i).click(); }
async function write(page, text) { await questionVisible(page); await opts(page).locator('input, textarea').first().fill(text); await opts(page).locator('button[type=submit]').click(); }
/** Projde průvodce až ke kontaktu: vizitka, 1–3 stránky, jeden jazyk, má web, podklady, termín, popis. */
async function toContact(page) {
  for (const i of [0, 0, 0, 0]) await pick(page, i);
  await write(page, LONG_URL);
  await pick(page, 0);
  await pick(page, 1);
  await write(page, `Truhlářství, web s ukázkami. Vzor: ${LONG_URL}`);
  await expect(page.locator('.chat-contact')).toBeVisible();
}
async function toSummary(page) {
  await toContact(page);
  await page.locator('.chat-contact [name=name]').fill('E2E Test');
  await page.locator('.chat-contact [name=email]').fill(LONG_MAIL);
  await page.locator('.chat-foot input[type=checkbox]').check();
  await page.locator('.chat-foot button').click();
  await expect(page.locator('.summary')).toBeVisible();
}

test('CHAT-01 na mobilu je přes celou obrazovku, web pod ním není vidět a jde zavřít', async ({ page }, info) => {
  await open(page);
  if (isPhone(info)) {
    const p = await box(page.locator('#bw-chat-panel')); const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    expect(p.left).toBe(0); expect(p.top).toBe(0);
    expect(Math.abs(p.width - vp.w)).toBeLessThanOrEqual(1); expect(Math.abs(p.height - vp.h)).toBeLessThanOrEqual(1);
    await expect(page.locator('main')).toHaveCSS('visibility', 'hidden');
    await expect(page.locator('body')).toHaveCSS('overflow-y', 'hidden');
  }
  await page.locator('#bw-chat-close').click();
  await expect(page.locator('#bw-chat-panel')).toBeHidden();
  await expect(page.locator('main')).toHaveCSS('visibility', 'visible');
  await expect(page.locator('#bw-chat-toggle')).toBeVisible();
});

test('CHAT-02 otázka je v každém kroku celá vidět', async ({ page }) => {
  await open(page);
  await toContact(page);
  await questionVisible(page);
});

test('CHAT-03 klepnutí na odpověď vrátí průvodce k otázce, tlačítko Zpět neexistuje', async ({ page }) => {
  await open(page);
  await pick(page, 0); await pick(page, 0); await pick(page, 0);
  await expect(opts(page).getByRole('button', { name: 'Zpět', exact: true })).toHaveCount(0);
  const question = await log(page).locator('li:not(.me)').nth(2).textContent();
  await page.locator('.me-edit').nth(1).click();
  await expect(page.locator('.me-edit')).toHaveCount(1);
  await expect(log(page).locator('li').last()).toHaveText(question);
});

test('CHAT-04 souhlas i tlačítko jsou u kontaktu vidět bez posouvání', async ({ page }) => {
  await open(page);
  await toContact(page);
  await expect(page.locator('.chat-foot input[type=checkbox]')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.chat-foot button')).toBeInViewport({ ratio: 1 });
  const sizes = await page.locator('.chat-contact input:not([type=checkbox]), .chat-contact select').evaluateAll((l) => l.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(Math.min(...sizes), 'písmo polí (zoom na iPhonu)').toBeGreaterThanOrEqual(16);
});

test('CHAT-05 shrnutí se nedá posouvat do strany ani s dlouhým odkazem a e-mailem', async ({ page }, info) => {
  if (isPhone(info)) await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  await toSummary(page);
  const r = await log(page).evaluate((l) => { const right = l.getBoundingClientRect().right; return { over: l.scrollWidth - l.clientWidth, out: [...l.querySelectorAll('.sum-row, dt, dd')].filter((e) => e.getBoundingClientRect().right > right || e.scrollWidth > e.clientWidth + 1).length }; });
  expect(r).toEqual({ over: 0, out: 0 });
  expect(await overflowX(page)).toBe(0);
});

for (const lang of ['cs', 'de']) {
  test(`CHAT-06 poptávka odchází s jazykem stránky (${lang})`, async ({ page, api }) => {
    await open(page, lang);
    await toSummary(page);
    await opts(page).locator('button').first().click();
    await expect.poll(() => api.leads.length, { timeout: 10_000 }).toBe(1);
    expect(api.leads[0]).toMatchObject({ lang, email: LONG_MAIL, consent: true, channel: 'chat' });
  });
}

const fakeKeyboard = (page) => page.addInitScript(() => {
  const vv = Object.assign(new EventTarget(), { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 });
  document.addEventListener('DOMContentLoaded', () => Object.assign(vv, { width: innerWidth, height: innerHeight })); // až po <meta viewport>
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  window.keyboard = (height, offsetTop) => { Object.assign(vv, { height, offsetTop }); vv.dispatchEvent(new Event('resize')); vv.dispatchEvent(new Event('scroll')); };
});

test('CHAT-08 při psaní kontaktu je každé pole nad klávesnicí', async ({ page }, info) => {
  test.skip(!isPhone(info), 'jen mobil');
  await fakeKeyboard(page);
  await open(page);
  await toContact(page);
  const fields = page.locator('.chat-contact input:not([type=checkbox])');
  const full = await page.evaluate(() => innerHeight);
  for (let i = 0; i < await fields.count(); i++) {
    await page.evaluate((h) => { document.activeElement.blur(); window.keyboard(h, 0); document.getElementById('bw-chat-opts').scrollTop = 0; }, full);
    await fields.nth(i).focus();
    await page.evaluate(() => window.keyboard(380, 150));
    const f = await box(fields.nth(i)); const o = await box(opts(page));
    expect(f.bottom, `pole ${i + 1} dole`).toBeLessThanOrEqual(Math.min(530, o.bottom) + 1);
    expect(f.top, `pole ${i + 1} nahoře`).toBeGreaterThanOrEqual(o.top - 1);
  }
});

test('CHAT-07 s otevřenou klávesnicí drží asistent viditelnou část a web neprosvítá', async ({ page }, info) => {
  test.skip(!isPhone(info), 'jen mobil');
  // Klávesnici v testu vyvolat nejde, proto podvrhneme visualViewport tak, jak ho hlásí iPhone.
  await fakeKeyboard(page);
  await open(page);
  for (const i of [0, 0, 0, 0]) await pick(page, i); // otázka na adresu webu, stejně jako na snímku z iPhonu
  const full = await page.evaluate(() => innerHeight);
  await page.evaluate(() => window.keyboard(380, 150));
  const p = await box(page.locator('#bw-chat-panel'));
  expect({ top: p.top, height: p.height }).toEqual({ top: 150, height: 380 });
  const input = await box(opts(page).locator('input'));
  expect(input.bottom, 'pole je nad klávesnicí').toBeLessThanOrEqual(530);
  await expect.poll(async () => { const l = await box(log(page)); const q = await box(log(page).locator('li').last()); return q.top >= l.top - 1 && q.bottom <= l.bottom + 1; }, 'otázka zůstává vidět').toBe(true);
  for (const s of ['main', 'header.top', 'footer']) await expect(page.locator(s)).toHaveCSS('visibility', 'hidden');
  await page.evaluate((h) => window.keyboard(h, 0), full);
  expect((await box(page.locator('#bw-chat-panel'))).height).toBe(full);
});
