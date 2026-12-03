// 元のシートの数字とアプリの数字を並べた表（Markdown）を出す（画面に出すだけ）
//   node scripts/compare-original.mjs [個人成績で比べる人の名前]
//
// - 元のシート：private/score.xlsx のセル（戦績・個人成績・総合スコアのシート）
// - アプリ：private/games.csv・players.csv（新シートに取り込むデータ）を、アプリと同じ計算で集計した値
// 名前を指定しなければ、元のシートの「個人成績」で選ばれている人で比べる
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadOriginal, addr, toTenths, ROOT } from './lib/original-xlsx.mjs';
import { parseGamesCsv, parsePlayersCsv } from '../src/data/csv.js';
import {
  buildSessions, sessionTable, playerStats, totalRanking, formatScore, formatTenths,
} from '../src/logic/index.js';

const src = loadOriginal();
const { cell } = src;
const games = parseGamesCsv(readFileSync(path.join(ROOT, 'private', 'games.csv'), 'utf8'));
const players = parsePlayersCsv(readFileSync(path.join(ROOT, 'private', 'players.csv'), 'utf8'));

const rows = [];
const add = (item, orig, app) => rows.push({ item, orig: String(orig), app: String(app), ok: String(orig) === String(app) });
const fmt = (v) => formatScore(toTenths(v));

// 1. 2026/11/15 の戦績：4人の合計
const S = '戦績';
const session = buildSessions(games).find((s) => s.name === '2026/11/15');
const t = sessionTable(session);
for (let k = 0; k < 4; k++) {
  const name = cell(S, addr(4, 7 + k));
  const j = t.members.indexOf(name);
  add(`2026/11/15 の合計：${name}`, fmt(cell(S, addr(15, 7 + k))), j < 0 ? '（いない）' : formatScore(t.totals[j]));
}

// 2. 個人成績：平均順位・合計スコア
const P = '個人成績';
const name = process.argv[2] ?? cell(P, 'B2');
const s = playerStats(games, name);
const ranks = totalRanking(games, players);
if (name === cell(P, 'B2')) {
  add(`${name}：総合順位`, cell(P, 'E3'), `${ranks.find((r) => r.name === name)?.rank}位`);
  add(`${name}：平均順位`, cell(P, 'E4'), `${formatTenths(s.avgRankTenths)}位`);
  add(`${name}：合計スコア`, fmt(cell(P, 'E5')), formatScore(s.totalTenths));
} else {
  // 元のシートの個人成績で選ばれていない人は、DB シートの値と比べる
  for (let r = 17; cell('DB', addr(r, 1)); r++) {
    if (cell('DB', addr(r, 1)) !== name) continue;
    add(`${name}：総合順位`, `${cell('DB', addr(r, 0))}位`, `${ranks.find((x) => x.name === name)?.rank}位`);
    add(`${name}：合計スコア`, fmt(cell('DB', addr(r, 5))), formatScore(s.totalTenths));
  }
  add(`${name}：平均順位`, '（元のシートで選ばれていないため値なし）', `${formatTenths(s.avgRankTenths)}位`);
}
add(`${name}：参加数`, src.games.filter((g) => g.names.includes(name)).length, s.count);

// 3. 通算ランキング上位3人
const T = '総合スコア';
for (let i = 0; i < 3; i++) {
  const r = 3 + i;
  const e = ranks[i];
  add(`通算${i + 1}位`, `${cell(T, addr(r, 1))}位 ${cell(T, addr(r, 2))} ${fmt(cell(T, addr(r, 3)))}`, `${e.rank}位 ${e.name} ${formatScore(e.tenths)}`);
}

console.log('| 項目 | 元のシート | アプリ | 一致 |');
console.log('|---|---|---|---|');
for (const r of rows) console.log(`| ${r.item} | ${r.orig} | ${r.app} | ${r.ok ? '✅' : '❌'} |`);
const ng = rows.filter((r) => !r.ok && !r.orig.startsWith('（'));
console.log(ng.length ? `\n一致しない項目：${ng.length}件` : '\nすべて一致');
process.exit(ng.length ? 1 : 0);
