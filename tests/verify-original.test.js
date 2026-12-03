// SPEC 6章：元のスプレッドシート（private/score.xlsx）とアプリの計算結果を照合する
//
// - private/score.xlsx がなければ skip（公開リポジトリには xlsx がないため）
// - 期待値はすべて xlsx のセルから読む（名前や戦績をテストコードに書かない）
// - 元のシートは「入力日時の日付」でまとめているので、照合は dateKey: 'timestamp' で行う。
//   アプリの標準（対局日）でまとめた場合の違いは scripts/report-original.mjs で確認する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasOriginal, loadOriginal, addr, toTenths } from '../scripts/lib/original-xlsx.mjs';
import {
  gameScores, formatScore, buildSessions, sessionNameMap, sessionTable,
  summarize, playerStats, totalRanking, termRanking, formatTenths,
} from '../src/logic/index.js';

const skip = !hasOriginal() && 'private/score.xlsx がないため skip';
const opts = { dateKey: 'timestamp' };
const SCORE_RE = /^[+-]?\d+\.\d$/;

let src;
const load = () => (src ??= loadOriginal());

test('件数：対局92件・参加者18人', { skip }, () => {
  const { games, players } = load();
  assert.equal(games.length, 92);
  assert.equal(players.length, 18);
});

test('各対局のスコアが元のシート（L〜O列）と一致し、表示に誤差が出ない', { skip }, () => {
  const { games, rows, cell } = load();
  games.forEach((g, i) => {
    const row = rows[i].row;
    gameScores(g).forEach((s, j) => {
      const orig = cell('フォームの回答 1', addr(row - 1, 11 + j));
      assert.equal(s.tenths, toTenths(orig), `${row}行目 ${j + 1}位`);
      assert.match(formatScore(s.tenths), SCORE_RE);
    });
  });
});

// 元のシートにはセッション名が2か所ある：
// - 「フォームの回答 1」W列 … SPEC 3-1 のとおり _1, _2 … と連番（途中の行から先は空）
// - 「DB」7行目（戦績・個人成績のシートが使う）… UNIQUE を横1行に使っているため重複が消えず、
//   番号が「その日の何件目の対局か」になって飛ぶことがある（例：_5 の次が _7）
// アプリは SPEC どおり W列と同じ番号にする。DB 7行目とは「どの対局が同じセッションか」が一致することを確かめる
/** DB 7行目のセッション名 → アプリのセッション名 */
function dbSessionMapping({ games, cell }) {
  const nameOf = sessionNameMap(buildSessions(games, opts));
  const map = new Map();
  games.forEach((g, i) => {
    const db = cell('DB', addr(6, 6 + i)); // DB!G7 から右に、元のシートの行の順
    const ours = nameOf.get(g.id);
    assert.equal(map.get(db) ?? ours, ours, `${i + 1}件目：DB では同じセッション ${db} なのに分かれている`);
    map.set(db, ours);
  });
  assert.equal(new Set(map.values()).size, map.size, 'DB では別のセッションなのに1つにまとまっている');
  return map;
}

test('セッション名が元のシート（W列）と一致し、まとまり方が DB シートと一致', { skip }, () => {
  const { games, rows, cell } = load();
  const nameOf = sessionNameMap(buildSessions(games, opts));
  let checked = 0;
  games.forEach((g, i) => {
    const w = cell('フォームの回答 1', addr(rows[i].row - 1, 22));
    if (w === null) return;
    assert.equal(nameOf.get(g.id), w, `${rows[i].row}行目`);
    checked++;
  });
  assert.ok(checked >= 50, `W列で照合できたのが ${checked} 件しかない`);
  dbSessionMapping(load());
});

test('戦績（2026/11/15）：各回戦・合計・順位表が元のシートと一致', { skip }, () => {
  const { games, cell } = load();
  const S = '戦績';
  const members = [7, 8, 9, 10].map((c) => cell(S, addr(4, c))); // H5:K5
  const session = buildSessions(games, opts).find((s) => s.name === '2026/11/15');
  assert.ok(session, '2026/11/15 のセッションがない');
  const t = sessionTable(session);

  assert.equal(t.title, cell(S, 'B1'));
  assert.deepEqual([...t.members].sort(), [...members].sort());

  members.forEach((name, k) => {
    const j = t.members.indexOf(name);
    // 各回戦（H6:K15 の空でない行）
    const rounds = [];
    for (let r = 5; r <= 14; r++) {
      const v = cell(S, addr(r, 7 + k));
      if (typeof v === 'number') rounds.push(toTenths(v));
    }
    assert.deepEqual(t.rounds.map((x) => x.tenths[j]), rounds, `${k + 1}列目の各回戦`);
    // 合計（H16:K16）
    assert.equal(t.totals[j], toTenths(cell(S, addr(15, 7 + k))), `${k + 1}列目の合計`);
  });

  // 順位表（B6:D9）
  const standings = [5, 6, 7, 8].map((r) => [cell(S, addr(r, 1)), cell(S, addr(r, 2)), toTenths(cell(S, addr(r, 3)))]);
  assert.deepEqual(t.standings.map((s) => [s.rank, s.name, s.tenths]), standings);
});

test('全員の参加数・通算スコア・期間スコア・通算順位が元のシート（DB 18行目〜）と一致', { skip }, () => {
  const { games, players, cell } = load();
  const term = cell('【NEW】2026_総合スコア', 'D2');
  const rows = summarize(games, players, { ...opts, term });
  let n = 0;
  for (let r = 17; cell('DB', addr(r, 1)) !== null && cell('DB', addr(r, 1)) !== ''; r++) {
    const name = cell('DB', addr(r, 1));
    const ours = rows.find((x) => x.name === name);
    assert.ok(ours, `DB ${r + 1}行目の人がいない`);
    const label = `DB ${r + 1}行目`;
    assert.equal(ours.guest, cell('DB', addr(r, 2)) === true, `${label} ゲスト`);
    assert.equal(ours.count, cell('DB', addr(r, 3)), `${label} 参加数`);
    assert.equal(ours.termTenths, toTenths(cell('DB', addr(r, 4))), `${label} 期間スコア`);
    assert.equal(ours.totalTenths, toTenths(cell('DB', addr(r, 5))), `${label} 通算スコア`);
    assert.equal(ours.totalRank, cell('DB', addr(r, 0)), `${label} 通算順位`);
    n++;
  }
  assert.equal(n, rows.length);
});

test('個人成績：総合順位・平均順位・合計スコア・戦歴が元のシートと一致', { skip }, () => {
  const { games, players, cell } = load();
  const S = '個人成績';
  const name = cell(S, 'B2');
  const s = playerStats(games, name, opts);
  const rank = summarize(games, players, opts).find((r) => r.name === name).totalRank;

  assert.equal(`${rank}位`, cell(S, 'E3'));
  assert.equal(`${formatTenths(s.avgRankTenths)}位`.replace('.0位', '位'), cell(S, 'E4').replace('.0位', '位'));
  assert.equal(s.totalTenths, toTenths(cell(S, 'E5')));

  // 戦歴の日付は DB 7行目のセッション名なので、アプリの番号に読み替えて比べる
  const toOurs = dbSessionMapping(load());
  const history = [];
  for (let r = 8; typeof cell(S, addr(r, 2)) === 'number'; r++) {
    history.push([
      cell(S, addr(r, 2)),
      toOurs.get(cell(S, addr(r, 3))),
      cell(S, addr(r, 4)),
      toTenths(cell(S, addr(r, 5))),
    ]);
  }
  assert.deepEqual(s.history.map((h) => [h.no, h.session, h.rank, h.tenths]), history);
});

test('通算ランキング：元のシートに載っている人の順位・合計が一致（全員が対象）', { skip }, () => {
  const { games, players, cell } = load();
  const S = '総合スコア';
  const ours = totalRanking(games, players, opts);
  let listed = 0;
  for (let r = 3; r < 22; r++) { // 4〜22行目（その下はゲストの表）
    const name = cell(S, addr(r, 2));
    const origRank = cell(S, addr(r, 1));
    if (!name) continue;
    const e = ours.find((x) => x.name === name);
    assert.ok(e, `${r + 1}行目の人がいない`);
    if (typeof origRank === 'number') {
      assert.equal(e.rank, origRank, `${r + 1}行目 順位`);
      assert.equal(e.tenths, toTenths(cell(S, addr(r, 3))), `${r + 1}行目 合計`);
      listed++;
    }
  }
  // 元のシートは順位の範囲が17行目分しかなく、最後の人が載っていない（SPEC 5-5）。アプリでは全員を出す
  assert.equal(ours.length, players.length);
  assert.ok(listed >= 10, '上位が照合できていない');
  // 上位10人の並びが一致
  const top = [];
  for (let r = 3; r < 13; r++) top.push(cell(S, addr(r, 2)));
  assert.deepEqual(ours.slice(0, 10).map((e) => e.name), top);
});

test('期間別ランキング：期間スコアと上位の順位が元のシートと一致（全員／メンバーのみ）', { skip }, () => {
  const { games, players, cell } = load();
  const S = '【NEW】2026_総合スコア';
  const term = cell(S, 'D2');
  for (const [memberOnly, col] of [[false, 1], [true, 5]]) {
    const ours = termRanking(games, players, term, { ...opts, memberOnly });
    const label = memberOnly ? 'メンバーのみ' : '全員';
    for (let r = 5; r < 22; r++) { // 6〜22行目
      const name = cell(S, addr(r, col + 1));
      const origRank = cell(S, addr(r, col));
      if (!name || typeof origRank !== 'number') continue;
      const tenths = toTenths(cell(S, addr(r, col + 2)));
      const e = ours.find((x) => x.name === name);
      if (tenths === 0 && !e) continue; // 元のシートは期間中に参加していない人も 0 で載せている
      assert.ok(e, `${label} ${r + 1}行目の人がいない`);
      assert.equal(e.tenths, tenths, `${label} ${r + 1}行目 期間スコア`);
      // 0 より上の人は、参加していない人（0）の影響を受けないので順位も一致する
      if (tenths > 0) assert.equal(e.rank, origRank, `${label} ${r + 1}行目 順位`);
    }
  }
});

test('すべての表示が小数第1位まで（誤差が出ない）', { skip }, () => {
  const { games, players } = load();
  for (const e of totalRanking(games, players)) assert.match(formatScore(e.tenths), SCORE_RE);
  for (const p of players) {
    const s = playerStats(games, p.name);
    for (const h of s.history) assert.match(formatScore(h.tenths), SCORE_RE);
    if (s.count) {
      assert.match(formatScore(s.avgTenths), SCORE_RE);
      assert.match(formatTenths(s.avgRankTenths), /^\d\.\d$/);
    }
  }
});
