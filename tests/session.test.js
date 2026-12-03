import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSessions, sessionTable, sessionTitle, memberKey } from '../src/logic/session.js';
import { formatScore } from '../src/logic/score.js';
import { game } from './helpers.js';

test('同じ日・同じ顔ぶれは1つのセッション（順位が違っても同じ）', () => {
  const games = [
    game('2025/11/15', ['A', 'B', 'C', 'D'], [325, 300, 235, 140]),
    game('2025/11/15', ['D', 'C', 'B', 'A'], [400, 300, 200, 100]),
  ];
  const s = buildSessions(games);
  assert.equal(s.length, 1);
  assert.equal(s[0].name, '2025/11/15');
  assert.equal(s[0].games.length, 2);
  assert.equal(memberKey(['D', 'C', 'B', 'A']), memberKey(['A', 'B', 'C', 'D']));
});

test('同じ日に違う顔ぶれが2つ以上あると _1, _2（最初に入力された順）', () => {
  const games = [
    game('2025/03/15', ['A', 'B', 'C', 'E'], [300, 250, 250, 200], { timestamp: '2025-03-15 21:00:00' }),
    game('2025/03/15', ['A', 'B', 'C', 'D'], [300, 250, 250, 200], { timestamp: '2025-03-15 18:00:00' }),
    game('2025/03/15', ['B', 'A', 'C', 'D'], [300, 250, 250, 200], { timestamp: '2025-03-15 19:00:00' }),
    game('2025/03/16', ['A', 'B', 'C', 'D'], [300, 250, 250, 200]),
  ];
  const s = buildSessions(games);
  assert.deepEqual(s.map((x) => [x.name, x.games.length]), [
    ['2025/03/15_1', 2],
    ['2025/03/15_2', 1],
    ['2025/03/16', 1],
  ]);
  assert.deepEqual(s[1].members, ['A', 'B', 'C', 'E']);
});

test('削除済みの対局はセッションに入らない', () => {
  const games = [
    game('2025/03/15', ['A', 'B', 'C', 'D'], [300, 250, 250, 200]),
    game('2025/03/15', ['A', 'B', 'C', 'E'], [300, 250, 250, 200], { deleted: true }),
  ];
  const s = buildSessions(games);
  assert.equal(s.length, 1);
  assert.equal(s[0].name, '2025/03/15');
});

test('集計に使う日付：対局日（標準）と入力日時を切り替えられる', () => {
  const games = [
    // 11/23 に打って、日付が変わってから入力した
    game('2025/11/23', ['A', 'B', 'C', 'D'], [325, 300, 235, 140], { timestamp: '2025-11-24 00:30:00' }),
  ];
  assert.equal(buildSessions(games)[0].name, '2025/11/23');
  assert.equal(buildSessions(games, { dateKey: 'timestamp' })[0].name, '2025/11/24');
});

test('戦績表・順位表・その日の流れ', () => {
  const games = [
    game('2026/11/15', ['A', 'B', 'C', 'D'], [325, 300, 235, 140]), // +52.5 +10.0 -16.5 -46.0
    game('2026/11/15', ['D', 'C', 'B', 'A'], [380, 324, 233, 63]), // +58.0 +12.4 -16.7 -53.7
  ];
  const t = sessionTable(buildSessions(games)[0]);
  assert.equal(t.title, '2026年11月15日の戦績');
  assert.deepEqual(t.members, ['A', 'B', 'C', 'D']);
  assert.deepEqual(t.rounds.map((r) => r.tenths.map((x) => formatScore(x))), [
    ['+52.5', '+10.0', '-16.5', '-46.0'],
    ['-53.7', '-16.7', '+12.4', '+58.0'],
  ]);
  assert.deepEqual(t.totals.map((x) => formatScore(x)), ['-1.2', '-6.7', '-4.1', '+12.0']);
  assert.deepEqual(t.standings.map((s) => [s.rank, s.name, formatScore(s.tenths)]), [
    [1, 'D', '+12.0'],
    [2, 'A', '-1.2'],
    [3, 'C', '-4.1'],
    [4, 'B', '-6.7'],
  ]);
  assert.deepEqual(t.flow.map((f) => f.cumulative), [
    [525, 100, -165, -460],
    [-12, -67, -41, 120],
  ]);
});

test('タイトルは連番を付けない', () => {
  assert.equal(sessionTitle('2025/03/15_2'), '2025年3月15日の戦績');
});
