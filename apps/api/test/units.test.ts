import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { loadSecretsFile } from '../src/lib/secrets-file.js';
import { clientIp } from '../src/lib/security.js';

test('soubor tajných hodnot: načte KEY=VALUE, nepřepíše existující env, ignoruje nesmysly', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'sec-')), 'app.env');
  writeFileSync(f, '# komentář\nBW_TEST_A=hodnota=s=rovnítky\nBW_TEST_B="v uvozovkách"\nbw_lower=x\nBW_TEST_C=nova\n');
  process.env.BW_TEST_C = 'puvodni';
  assert.equal(loadSecretsFile(f), 2);
  assert.equal(process.env.BW_TEST_A, 'hodnota=s=rovnítky');
  assert.equal(process.env.BW_TEST_B, 'v uvozovkách');
  assert.equal(process.env.BW_TEST_C, 'puvodni');
  assert.equal(process.env.bw_lower, undefined);
  assert.equal(loadSecretsFile('/neexistuje'), 0);
});

test('IP klienta na Cloud Run: bere poslední položku X-Forwarded-For (podvržený začátek se ignoruje)', async () => {
  const app = new Hono().get('/', (c) => c.text(clientIp(c)));
  process.env.CLIENT_IP_SOURCE = 'xff-right';
  const r = await app.request('/', { headers: { 'x-forwarded-for': '1.2.3.4, 203.0.113.7' } });
  assert.equal(await r.text(), '203.0.113.7');
  process.env.CLIENT_IP_SOURCE = 'cf-connecting-ip';
  const r2 = await app.request('/', { headers: { 'cf-connecting-ip': '198.51.100.1', 'x-forwarded-for': '1.2.3.4' } });
  assert.equal(await r2.text(), '198.51.100.1');
  delete process.env.CLIENT_IP_SOURCE;
});
