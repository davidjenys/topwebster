import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFx, parseEcb, _resetFxCache } from '../src/lib/fx.js';

const XML = `<gesmes:Envelope><Cube><Cube time='2026-12-18'>
${['USD', 'JPY', 'CZK', 'DKK', 'GBP', 'HUF', 'PLN', 'RON', 'SEK', 'CHF', 'NOK'].map((c, i) => `<Cube currency='${c}' rate='${c === 'CZK' ? '24.500' : 1 + i}'/>`).join('\n')}
</Cube></Cube></gesmes:Envelope>`;

test('parseEcb čte datum a kurzy', () => {
  const fx = parseEcb(XML);
  assert.equal(fx.date, '2026-12-18');
  assert.equal(fx.rates.CZK, 24.5);
  assert.throws(() => parseEcb('<html>chyba</html>'));
});

test('getFx drží mezipaměť a při výpadku ECB vrací poslední známé kurzy', async () => {
  _resetFxCache();
  let calls = 0;
  const ok = (async () => { calls++; return new Response(XML); }) as typeof fetch;
  const down = (async () => { calls++; throw new Error('down'); }) as typeof fetch;
  assert.equal((await getFx(0, ok))?.rates.CZK, 24.5);
  await getFx(60_000, ok);
  assert.equal(calls, 1, 'v rámci TTL se ECB znovu nevolá');
  assert.equal((await getFx(7 * 3600_000, down))?.date, '2026-12-18');
  _resetFxCache();
  assert.equal(await getFx(0, down), null);
});
