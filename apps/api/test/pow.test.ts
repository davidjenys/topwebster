import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.SIGNING_SECRET ??= 's'.repeat(40);
const { createChallenge, verifySolution, solveForTest } = await import('../src/lib/pow.js');

test('proof-of-work: platné řešení, časová past, vypršení, opakované použití', () => {
  process.env.POW_MIN_AGE_MS = '2000';
  const t0 = 1_000_000;
  const ch = createChallenge('lead', t0);
  const sol = { ...ch, number: solveForTest(ch) };
  assert.equal(verifySolution(sol, 'lead', t0 + 500), 'too_fast');
  assert.equal(verifySolution(sol, 'chat', t0 + 5000), 'invalid');
  assert.equal(verifySolution({ ...sol, signature: 'a'.repeat(64) }, 'lead', t0 + 5000), 'invalid');
  assert.equal(verifySolution(sol, 'lead', t0 + 11 * 60_000), 'expired');
  assert.equal(verifySolution(sol, 'lead', t0 + 5000), 'ok');
  assert.equal(verifySolution(sol, 'lead', t0 + 6000), 'replay');
  assert.equal(verifySolution(undefined, 'lead'), 'missing');
});
