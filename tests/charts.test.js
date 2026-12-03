import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cumulativeSeries, rankDistribution, defaultChartNames } from '../src/logic/charts.js';
import { game, players } from './helpers.js';

const games = [
  game('2026/05/01', ['A', 'B', 'C', 'D'], [325, 300, 235, 140]),
  game('2026/08/01', ['C', 'E', 'A', 'B'], [400, 300, 200, 100]),
];

test('累計スコアの推移：参加していない対局では据え置き', () => {
  const r = cumulativeSeries(games, ['A', 'D', 'E']);
  assert.deepEqual(r.labels, ['1', '2']);
  assert.deepEqual(r.dates, ['2026/05/01', '2026/08/01']);
  assert.deepEqual(r.series.map((s) => s.tenths), [[525, 325], [-460, -460], [0, 100]]);
});

test('累計スコアの推移：期間で絞り込み', () => {
  const r = cumulativeSeries(games, ['A'], { term: '2026_下半期' });
  assert.deepEqual(r.series[0].tenths, [-200]);
});

test('順位の分布', () => {
  const r = rankDistribution(games, players);
  const a = r.find((x) => x.name === 'A');
  assert.deepEqual(a.counts, [1, 0, 1, 0]);
  assert.deepEqual(a.rates, [0.5, 0, 0.5, 0]);
});

test('初期表示は通算上位5人', () => {
  // C+60-16.5=+43.5, A+52.5-20=+32.5, E+10, B+10-50=-40, D-46
  assert.deepEqual(defaultChartNames(games, players), ['C', 'A', 'E', 'B', 'D']);
});
