import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  playerStats, summarize, totalRanking, termRanking, ceilTenthsOfRatio, roundRatio,
} from '../src/logic/stats.js';
import { formatScore } from '../src/logic/score.js';
import { formatTenths, formatRate } from '../src/logic/format.js';
import { game, players } from './helpers.js';

const games = [
  game('2026/05/01', ['A', 'B', 'C', 'D'], [325, 300, 235, 140]), // A+52.5 B+10.0 C-16.5 D-46.0
  game('2026/05/01', ['B', 'A', 'C', 'D'], [400, 300, 200, 100]), // B+60.0 A+10.0 C-20.0 D-50.0
  game('2026/08/01', ['C', 'E', 'A', 'B'], [400, 300, 200, 100]), // C+60.0 E+10.0 A-20.0 B-50.0
  game('2026/08/01', ['C', 'E', 'A', 'B'], [999, 1, 0, 0], { deleted: true }),
];

test('個人成績：参加数・合計・平均順位・戦歴', () => {
  const s = playerStats(games, 'A');
  assert.equal(s.count, 3);
  assert.equal(formatScore(s.totalTenths), '+42.5');
  assert.equal(formatTenths(s.avgRankTenths), '2.0'); // (1+2+3)/3
  assert.deepEqual(s.history.map((h) => [h.no, h.session, h.rank, formatScore(h.tenths)]), [
    [1, '2026/05/01', 1, '+52.5'],
    [2, '2026/05/01', 2, '+10.0'],
    [3, '2026/08/01', 3, '-20.0'],
  ]);
  assert.deepEqual(s.rankCounts, [1, 1, 1, 0]);
  assert.equal(formatRate(s.rentaiRate), '66.7%');
  assert.equal(formatRate(s.lastAvoidRate), '100.0%');
  assert.equal(formatScore(s.avgTenths), '+14.2'); // 42.5 / 3 = 14.166…
  assert.equal(formatScore(s.maxTenths), '+52.5');
  assert.equal(formatScore(s.minTenths), '-20.0');
});

test('平均順位は小数第1位で切り上げ（ちょうどの値は切り上げない）', () => {
  assert.equal(ceilTenthsOfRatio(123, 54), 23); // 2.277… → 2.3
  assert.equal(ceilTenthsOfRatio(23, 10), 23); // 2.3 ちょうど → 2.3
  assert.equal(ceilTenthsOfRatio(7, 3), 24); // 2.333… → 2.4
  assert.equal(ceilTenthsOfRatio(4, 4), 10);
});

test('平均スコアの丸め（0.05 は 0 から遠い方へ）', () => {
  assert.equal(roundRatio(425, 3), 142);
  assert.equal(roundRatio(-425, 3), -142);
  assert.equal(roundRatio(5, 10), 1);
  assert.equal(roundRatio(-5, 10), -1);
  assert.ok(Object.is(roundRatio(-1, 10), 0)); // -0 にならない
});

test('期間で絞り込んだ個人成績', () => {
  const s = playerStats(games, 'A', { term: '2026_下半期' });
  assert.equal(s.count, 1);
  assert.equal(s.history[0].no, 1);
  assert.equal(formatScore(s.totalTenths), '-20.0');
});

test('参加0回の人', () => {
  const s = playerStats(games, 'F');
  assert.equal(s.count, 0);
  assert.equal(s.avgRankTenths, null);
});

test('集計値：削除済みは含めない', () => {
  const rows = summarize(games, players, { term: '2026_上半期' });
  const a = rows.find((r) => r.name === 'A');
  assert.deepEqual([a.count, a.totalTenths, a.termCount, a.termTenths], [3, 425, 2, 625]);
  assert.equal(rows.find((r) => r.name === 'E').count, 1);
  assert.equal(rows.find((r) => r.name === 'F'), undefined); // 参加0回は出さない
});

test('通算ランキング：全員／メンバーのみ', () => {
  const all = totalRanking(games, players);
  assert.deepEqual(all.map((e) => [e.rank, e.name, formatScore(e.tenths)]), [
    [1, 'A', '+42.5'],
    [2, 'C', '+23.5'],
    [3, 'B', '+20.0'],
    [4, 'E', '+10.0'],
    [5, 'D', '-96.0'],
  ]);
  const members = totalRanking(games, players, { memberOnly: true });
  assert.deepEqual(members.map((e) => [e.rank, e.name]), [[1, 'A'], [2, 'C'], [3, 'B'], [4, 'D']]);
});

test('期間別ランキング：その期間に参加した人だけ', () => {
  const r = termRanking(games, players, '2026_下半期');
  assert.deepEqual(r.map((e) => [e.rank, e.name, formatScore(e.tenths)]), [
    [1, 'C', '+60.0'],
    [2, 'E', '+10.0'],
    [3, 'A', '-20.0'],
    [4, 'B', '-50.0'],
  ]);
  const m = termRanking(games, players, '2026_下半期', { memberOnly: true });
  assert.deepEqual(m.map((e) => [e.rank, e.name]), [[1, 'C'], [2, 'A'], [3, 'B']]);
});

test('合計が同じなら同じ順位', () => {
  const g = [
    game('2026/01/01', ['A', 'B', 'C', 'D'], [300, 300, 200, 200]), // A+50 B+10 C-20 D-40
    game('2026/01/02', ['B', 'A', 'D', 'C'], [300, 300, 200, 200]), // B+50 A+10 D-20 C-40
  ];
  const r = totalRanking(g, players);
  assert.deepEqual(r.map((e) => [e.rank, e.name]), [[1, 'A'], [1, 'B'], [3, 'C'], [3, 'D']]);
});
