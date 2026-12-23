import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Měna podle jazyka prohlížeče bez ručního přepínače (OQ-18) a úvod slibuje jen to, co je v ceníku.
const dir = new URL('../src/i18n/strings/', import.meta.url);
const langs = readdirSync(dir).filter((f) => f.endsWith('.json'));

test('úvod: cena „od“ z ceníku, žádná „typická“ cena, kontrola kvality bez bodů', () => {
  for (const f of langs) {
    const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.ok(d['hero.sub'].includes('{from}'), `${f}: hero.sub bez {from}`);
    assert.ok(!JSON.stringify(d).includes('{typical}'), `${f}: zbytek {typical}`);
    assert.ok(!/\b95\b/.test(d['quality.text']), `${f}: body v kontrole kvality`);
  }
});

test('asistent má popisky pro úpravu odpovědi a zavření', () => {
  for (const f of langs) {
    const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.ok(d['chat.change'] && d['chat.close'], `${f}: chybí chat.change nebo chat.close`);
  }
});

test('ceník nenabízí přepínání měny', () => {
  const pricing = readFileSync(new URL('../src/components/Pricing.astro', import.meta.url), 'utf8');
  assert.ok(!pricing.includes('fx-currency'), 'přepínač měny je zpět');
});

test('čeština: vykání vždy s velkým V (web, potvrzovací e-mail, právní texty)', () => {
  const low = /(?<![\p{L}-])(vy|vás|vám|vámi|váš|vaše|vašeho|vašemu|vašem|vaším|vaši|vaší|vašich|vašim|vašimi)(?![\p{L}-])/gu;
  const mail = readFileSync(new URL('../../api/src/lib/confirmText.ts', import.meta.url), 'utf8').split('\n').find((l) => l.trim().startsWith('cs: {'));
  assert.deepEqual(mail.match(low) ?? [], [], 'potvrzovací e-mail');
  assert.deepEqual(readFileSync(new URL('cs.json', dir), 'utf8').match(low) ?? [], [], 'cs.json');
  const legal = new URL('../../../docs/legal/', import.meta.url);
  for (const f of readdirSync(legal).filter((x) => x.endsWith('.md') && x !== 'README.md')) assert.deepEqual(readFileSync(new URL(f, legal), 'utf8').match(low) ?? [], [], f);
});

test('potvrzovací e-mail existuje ve všech jazycích webu', () => {
  const src = readFileSync(new URL('../../api/src/lib/confirmText.ts', import.meta.url), 'utf8');
  for (const f of langs) assert.match(src, new RegExp(`^  ${f.slice(0, 2)}: \\{ subject:`, 'm'), f);
});

test('stránka Cookies vyjmenuje každé úložiště, které skripty zapisují', () => {
  const doc = readFileSync(new URL('../../../docs/legal/cookies.md', import.meta.url), 'utf8');
  const pub = new URL('../public/', import.meta.url);
  const used = new Set();
  for (const f of readdirSync(pub).filter((x) => x.endsWith('.js'))) {
    const s = readFileSync(new URL(f, pub), 'utf8');
    for (const m of s.matchAll(/(?:setItem\(\s*|document\.cookie\s*=\s*)['"]([\w-]+)/g)) used.add(m[1]);
  }
  assert.ok(used.size >= 2, 'kontrola nenašla žádné úložiště');
  for (const k of used) assert.ok(doc.includes('`' + k + '`'), `v cookies.md chybí ${k}`);
});
