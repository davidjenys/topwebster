import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quote, autoApproveG1 } from '../src/pricing.js';
import { canTransition } from '../src/pipeline.js';

test('Firemní web ve standardu = 990 €, auto-schválení pro CZ', () => {
  const q = quote({ pkg: 'firemni', pages: 6, langs: 2, rush: false });
  assert.equal(q.totalEur, 990);
  assert.equal(q.depositEur, 495);
  assert.equal(autoApproveG1(q, 'CZ'), true);
  assert.equal(autoApproveG1(q, 'DE'), false);
});

test('Jazyky a stránky navíc se účtují, expres není standard', () => {
  const q = quote({ pkg: 'vizitka', pages: 5, langs: 3, rush: true });
  assert.equal(q.lines.length, 4);
  assert.equal(q.standard, false);
  assert.equal(q.totalEur, Math.round((590 + 2 * 60 + 2 * 90) * 1.2));
});

test('Stavový automat nedovolí přeskočit platbu', () => {
  assert.equal(canTransition('ACCEPTED', 'DESIGN'), false);
  assert.equal(canTransition('DEPOSIT_PAID', 'DESIGN'), true);
  assert.equal(canTransition('QA', 'LAUNCHED'), false);
});
