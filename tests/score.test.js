import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreTenths, formatScore, gameScores, sumTenths, tenthsToNumber } from '../src/logic/score.js';

test('SPEC 2章の例：325/300/235/140 → +52.5/+10.0/-16.5/-46.0', () => {
  const s = gameScores({ names: ['A', 'B', 'C', 'D'], points: [325, 300, 235, 140] });
  assert.deepEqual(s.map((x) => formatScore(x.tenths)), ['+52.5', '+10.0', '-16.5', '-46.0']);
  assert.equal(sumTenths(s.map((x) => x.tenths)), 0);
});

test('浮動小数点の誤差が出やすい値（元のシートでは 12.399999…）', () => {
  // 元のシート：324/10 + 10 - 30 = 12.399999999999999
  assert.equal(scoreTenths(2, 324), 124);
  assert.equal(formatScore(scoreTenths(2, 324)), '+12.4');
  assert.equal(tenthsToNumber(124), 12.4);
  // 152 の2位：-4.800000000000001
  assert.equal(formatScore(scoreTenths(2, 152)), '-4.8');
  // 341 の1位：54.099999999999994
  assert.equal(formatScore(scoreTenths(1, 341)), '+54.1');
});

test('合計が多くても誤差が積み上がらない', () => {
  const list = Array.from({ length: 1000 }, () => scoreTenths(2, 321)); // +12.1 × 1000
  assert.equal(formatScore(sumTenths(list)), '+12100.0');
});

test('マイナスの得点（飛び）', () => {
  assert.equal(formatScore(scoreTenths(4, -18)), '-61.8');
});

test('formatScore：0 と符号', () => {
  assert.equal(formatScore(0), '0.0');
  assert.equal(formatScore(5), '+0.5');
  assert.equal(formatScore(-5), '-0.5');
  assert.equal(formatScore(525, { sign: false }), '52.5');
});

test('整数でない得点や範囲外の順位はエラー', () => {
  assert.throws(() => scoreTenths(1, 32.5), TypeError);
  assert.throws(() => scoreTenths(0, 300), RangeError);
  assert.throws(() => scoreTenths(5, 300), RangeError);
  assert.throws(() => formatScore(1.5), TypeError);
});
