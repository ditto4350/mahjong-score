// 移行用CSVを作る（SPEC 5-1「データの移行」の 1.）
//
//   node scripts/export-csv.mjs                 … 全件を private/games.csv・private/players.csv に出力
//   node scripts/export-csv.mjs --after "2026-12-01 00:00:00"
//                                               … その入力日時より後の対局だけを private/games-diff.csv に出力
//                                                 （切り替え日までに元のフォームに入った分を取り込むとき）
//   オプション：--xlsx <パス>（既定 private/score.xlsx）
//
// ※ CSV には友人の名前と戦績が入るので、private/ 以外には出力しない（.gitignore で除外済み）
//
// 対局日について（SPEC 5-2 の決定）：
//   元のフォームの「日付」欄は、同じ日に入力した対局が1件ずつ違う日付になっているなど、
//   当てにならないものが多い。移行する対局の「対局日」には、元のシートと同じく
//   入力日時の日付を入れる。これで集計結果が元のシートと同じになる。
//   新しく入力する対局は、アプリの入力画面の日付を対局日にする。
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { loadOriginal, DEFAULT_XLSX, ROOT } from './lib/original-xlsx.mjs';
import { suspiciousGames, buildSessions, validateGame } from '../src/logic/index.js';
import { GAME_COLUMNS, PLAYER_COLUMNS, toCsv, migrateGame, gameRow, playerRow } from './lib/migrate.mjs';

function parseArgs(argv) {
  const args = { xlsx: DEFAULT_XLSX, after: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--xlsx') args.xlsx = argv[++i];
    else if (argv[i] === '--after') args.after = argv[++i];
    else throw new Error(`知らないオプションです: ${argv[i]}`);
  }
  if (args.after && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(args.after)) {
    throw new Error('--after は "YYYY-MM-DD HH:mm:ss" の形で指定してください');
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const src = loadOriginal(args.xlsx);
  const players = src.players;
  let games = src.games.map(migrateGame);
  if (args.after) games = games.filter((g) => g.timestamp > args.after);

  // 書き出す前のチェック（保存できない入力があれば止める）
  const problems = [];
  const ids = new Set();
  for (const g of games) {
    if (ids.has(g.id)) problems.push(`id が重なっています: ${g.id}`);
    ids.add(g.id);
    const v = validateGame(g, players);
    for (const e of v.errors) problems.push(`${g.timestamp}：${e}`);
  }
  if (new Set(players.map((p) => p.name)).size !== players.length) problems.push('参加者の名前が重なっています');
  if (problems.length) {
    console.error('CSV を出力できません：');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }

  const outDir = path.join(ROOT, 'private');
  mkdirSync(outDir, { recursive: true });
  const gamesFile = path.join(outDir, args.after ? 'games-diff.csv' : 'games.csv');
  writeFileSync(gamesFile, toCsv(args.after ? null : GAME_COLUMNS, games.map(gameRow)), 'utf8');
  console.log(`対局 ${games.length}件 → ${path.relative(ROOT, gamesFile)}`);
  if (!args.after) {
    const playersFile = path.join(outDir, 'players.csv');
    writeFileSync(playersFile, toCsv(PLAYER_COLUMNS, players.map(playerRow)), 'utf8');
    console.log(`参加者 ${players.length}人（ゲスト ${players.filter((p) => p.guest).length}人） → ${path.relative(ROOT, playersFile)}`);
  }

  if (games.length) {
    console.log(`入力日時：${games[0].timestamp} 〜 ${games.at(-1).timestamp}`);
    console.log(`セッション：${buildSessions(games).length}`);
  }
  const sus = suspiciousGames(games);
  console.log(`入力ミスの疑い：${sus.length}件（そのまま移行し、アプリの対局一覧に表示されます）`);
  for (const { game, warnings } of sus) {
    console.log(`  ${game.date} id=${game.id} 得点 ${game.points.join(' / ')}：${warnings.map((w) => w.code).join(', ')}`);
  }
  const shifted = src.games.filter((g) => (!args.after || g.timestamp > args.after) && migrateGame(g).date !== g.date);
  console.log(`元の「日付」欄と違う対局日になった対局：${shifted.length}件（詳しくは node scripts/report-original.mjs）`);
}

main();
