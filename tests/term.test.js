import { test } from 'node:test';
import assert from 'node:assert/strict';
import { termOf, listTerms } from '../src/logic/term.js';

test('上半期は1〜6月、下半期は7〜12月', () => {
  assert.equal(termOf('2026/01/01'), '2026_上半期');
  assert.equal(termOf('2026/06/30'), '2026_上半期');
  assert.equal(termOf('2026/07/01'), '2026_下半期');
  assert.equal(termOf('2026/12/31'), '2026_下半期');
});

test('期間の一覧は古い順・重複なし', () => {
  assert.deepEqual(
    listTerms(['2026/11/15', '2025/03/15', '2025/08/01', '2026/01/02', '2025/03/16']),
    ['2025_上半期', '2025_下半期', '2026_上半期', '2026_下半期'],
  );
});

test('日付の形が違うとエラー', () => {
  assert.throws(() => termOf('2026-11-15'), RangeError);
});
