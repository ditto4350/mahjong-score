import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvValue, toCsv, migrateGame, gameRow, playerRow, GAME_COLUMNS } from '../scripts/lib/migrate.mjs';
import { hasOriginal, loadOriginal } from '../scripts/lib/original-xlsx.mjs';
import { summarize, buildSessions, sessionNameMap } from '../src/logic/index.js';
import { game } from './helpers.js';

/** テスト用の最小の CSV パーサ（"" で囲んだ値に対応） */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let v = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { v += '"'; i++; }
      else if (c === '"') q = false;
      else v += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(v); v = ''; }
    else if (c === '\r') continue;
    else if (c === '\n') { row.push(v); rows.push(row); row = []; v = ''; }
    else v += c;
  }
  return rows;
}

test('CSV の値：カンマ・引用符・改行は "" で囲む', () => {
  assert.equal(csvValue('A'), 'A');
  assert.equal(csvValue('A,B'), '"A,B"');
  assert.equal(csvValue('A"B'), '"A""B"');
  assert.equal(csvValue(-149), '-149');
  assert.equal(csvValue(null), '');
});

test('対局日は入力日時の日付にする', () => {
  const g = game('2025/05/14', ['A', 'B', 'C', 'D'], [300, 250, 250, 200], { timestamp: '2025-05-18 18:31:58' });
  assert.equal(migrateGame(g).date, '2025/05/18');
  assert.equal(g.date, '2025/05/14'); // 元のデータは変えない
});

test('1行の形', () => {
  const g = game('2025/05/18', ['A', 'B', 'C', 'D'], [462, 437, 25, -149], { timestamp: '2025-05-18 18:31:58', id: '20250518183158' });
  assert.deepEqual(gameRow(g), ['20250518183158', '2025-05-18 18:31:58', '2025/05/18', 'A', 'B', 'C', 'D', 462, 437, 25, -149, 'FALSE']);
  assert.deepEqual(playerRow({ name: 'E', guest: true }), ['E', 'TRUE']);
  assert.equal(gameRow(g).length, GAME_COLUMNS.length);
});

const skip = !hasOriginal() && 'private/score.xlsx がないため skip';

test('移行データ：CSV に書いて読み戻しても同じ', { skip }, () => {
  const { games } = loadOriginal();
  const migrated = games.map(migrateGame);
  const rows = parseCsv(toCsv(GAME_COLUMNS, migrated.map(gameRow)));
  assert.deepEqual(rows[0], GAME_COLUMNS);
  assert.equal(rows.length - 1, 92);
  rows.slice(1).forEach((r, i) => assert.deepEqual(r, gameRow(migrated[i]).map(String)));
});

test('移行データを対局日でまとめると、元のシート（入力日時でまとめる）と同じ結果になる', { skip }, () => {
  const { games, players } = loadOriginal();
  const migrated = games.map(migrateGame);
  for (const term of [null, '2025_上半期', '2025_下半期', '2026_上半期', '2026_下半期']) {
    assert.deepEqual(
      summarize(migrated, players, { dateKey: 'date', term }),
      summarize(games, players, { dateKey: 'timestamp', term }),
      `期間 ${term ?? '全期間'}`,
    );
  }
  const a = sessionNameMap(buildSessions(migrated, { dateKey: 'date' }));
  const b = sessionNameMap(buildSessions(games, { dateKey: 'timestamp' }));
  assert.deepEqual([...a], [...b]);
});
