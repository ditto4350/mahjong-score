import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateGame, suspiciousGames, gameWarnings, isValidDate, WARNING } from '../src/logic/validate.js';
import { game, players } from './helpers.js';

const ok = { date: '2026/11/15', names: ['A', 'B', 'C', 'D'], points: [325, 300, 235, 140] };

test('正しい入力', () => {
  assert.deepEqual(validateGame(ok, players), { ok: true, errors: [], warnings: [] });
});

test('合計が1000でなければ警告（保存はできる）', () => {
  const r = validateGame({ ...ok, points: [325, 300, 250, 50] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings.map((w) => w.code), [WARNING.SUM]);
  assert.match(r.warnings[0].message, /925/);
});

test('得点の大きい順と順位が合わなければ警告。同点は警告しない', () => {
  assert.deepEqual(gameWarnings({ points: [300, 320, 200, 180] }).map((w) => w.code), [WARNING.ORDER]);
  assert.deepEqual(gameWarnings({ points: [300, 300, 200, 200] }), []);
});

test('同じ人を2回選べない', () => {
  const r = validateGame({ ...ok, names: ['A', 'B', 'A', 'D'] });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /同じ人が2回/);
});

test('名前・得点の入れ忘れ、整数でない得点、一覧にない名前、日付', () => {
  const r = validateGame({ date: '2026/02/30', names: ['A', '', 'C', 'Z'], points: [325, '', 23.5, 140] }, players);
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors, [
    '日付を YYYY/MM/DD の形で入力してください',
    '2位の名前を選んでください',
    '参加者一覧にない名前です：Z',
    '2位の得点を入力してください',
    '3位の得点は整数で入力してください（32,000点 → 320）',
  ]);
  assert.equal(isValidDate('2024/02/29'), true);
  assert.equal(isValidDate('2025/02/29'), false);
});

test('入力ミスの疑いがある対局（新しい順、削除済みは除く）', () => {
  const games = [
    game('2026/01/01', ['A', 'B', 'C', 'D'], [325, 300, 235, 140], { timestamp: '2026-01-01 20:00:00' }),
    game('2026/01/02', ['A', 'B', 'C', 'D'], [325, 300, 235, 115], { timestamp: '2026-01-02 20:00:00' }),
    game('2026/01/03', ['A', 'B', 'C', 'D'], [300, 320, 240, 140], { timestamp: '2026-01-03 20:00:00' }),
    game('2026/01/04', ['A', 'B', 'C', 'D'], [1, 2, 3, 4], { timestamp: '2026-01-04 20:00:00', deleted: true }),
  ];
  const s = suspiciousGames(games);
  assert.deepEqual(s.map((x) => [x.game.date, x.warnings.map((w) => w.code)]), [
    ['2026/01/03', [WARNING.ORDER]],
    ['2026/01/02', [WARNING.SUM]],
  ]);
});
