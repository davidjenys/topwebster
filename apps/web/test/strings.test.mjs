import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Ceny jen v eurech bez přepínání měny (23. 12. 2026) a úvod slibuje jen to, co je v ceníku.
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
