import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import fx from '../src/data/fx.json' with { type: 'json' };

// public/fx.js je klasický skript pro prohlížeč; v testu ho spustíme s objektem module.
const sandbox = { module: { exports: {} } };
vm.runInNewContext(readFileSync(new URL('../public/fx.js', import.meta.url), 'utf8'), sandbox);
const { charm, approx, detect } = sandbox.module.exports;

test('ceny tvaru 29, 590, 990, 1 490 zaokrouhlení nezmění (eura se jinak nezaokrouhlují vůbec)', () => {
  for (const p of [29, 590, 990, 1490]) assert.equal(charm(p), p);
});

test('přepočet a cenové zaokrouhlení podle řádu', () => {
  assert.equal(charm(590 * 24.5), 14990);
  assert.equal(charm(990 * 24.5), 24990);
  assert.equal(charm(1490 * 24.5), 36990);
  assert.equal(charm(29 * 24.5), 790);
  assert.equal(charm(590 * 4.4383), 2690);
  assert.equal(charm(590 * 365.7), 219900);
  assert.equal(charm(590 * 19717.36), 11699000);
});

test('měna podle jazyka prohlížeče', () => {
  const r = fx.rates;
  assert.equal(detect(['cs'], r), 'CZK');
  assert.equal(detect(['cs-CZ', 'en'], r), 'CZK');
  assert.equal(detect(['sk-SK'], r), 'EUR');
  assert.equal(detect(['de-CH'], r), 'CHF');
  assert.equal(detect(['de'], r), 'EUR');
  assert.equal(detect(['en-GB'], r), 'GBP');
  assert.equal(detect(['en'], r), 'EUR');
  assert.equal(detect(['pl'], r), 'PLN');
  assert.equal(detect(['bg'], r), 'EUR');
  assert.equal(detect(['uk-UA'], r), 'EUR', 'měna bez kurzu ECB → EUR');
  assert.equal(detect([], r), 'EUR');
});

test('přibližné částky se zaokrouhlují obyčejně na dvě platné číslice', () => {
  assert.equal(approx(1000 * 24.5), 25000);
  assert.equal(approx(1000 * 4.4383), 4400);
  assert.equal(approx(1000 * 0.83648), 840);
  assert.equal(approx(1000 * 365.7), 370000);
});
