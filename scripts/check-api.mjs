// 公開した GAS（ウェブアプリ）の動作確認
//
//   node scripts/check-api.mjs <ウェブアプリのURL>
//     … GET して件数を出す。private/score.xlsx があれば、取り込んだデータの集計が元のシートと一致するか確かめる
//
//   node scripts/check-api.mjs <ウェブアプリのURL> --write
//     … 書き込みの確認（参加者の追加・ゲスト設定、対局の追加→修正→削除→元に戻す）。
//       テスト用の参加者と対局がシートに残るので、CSV を取り込む「前」の空のシートで行うこと
//       （CSV の取り込みは「現在のシートを置換する」なので、テスト用のデータは消える）
import { loadOriginal, hasOriginal } from './lib/original-xlsx.mjs';
import { migrateGame } from './lib/migrate.mjs';
import { summarize, buildSessions, sessionNameMap } from '../src/logic/index.js';

const [url, flag] = process.argv.slice(2);
if (!url || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
  console.error('使い方：node scripts/check-api.mjs https://script.google.com/macros/s/…/exec [--write]');
  process.exit(1);
}

async function get() {
  const res = await fetch(url, { redirect: 'follow' });
  return res.json();
}

async function post(body) {
  // CORS の事前確認が起きないよう text/plain で送る（ブラウザと同じ送り方）
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow',
  });
  return res.json();
}

let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? '✔' : '✖'} ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failed++;
}

async function main() {
  const r = await get();
  check('GET', r.ok === true, r.ok ? `対局 ${r.data.games.length}件・参加者 ${r.data.players.length}人` : r.error);
  if (!r.ok) return;

  if (flag === '--write') {
    await writeTest(r.data);
  } else if (hasOriginal() && r.data.games.length > 0) {
    compareWithOriginal(r.data);
  }
}

async function writeTest(data) {
  const names = ['テスト1', 'テスト2', 'テスト3', 'テスト4'];
  for (const name of names) {
    if (data.players.some((p) => p.name === name)) continue;
    const r = await post({ action: 'addPlayer', name, guest: false });
    check(`addPlayer ${name}`, r.ok, r.error);
  }
  let r = await post({ action: 'setGuest', name: 'テスト4', guest: true });
  check('setGuest', r.ok && r.data.players.find((p) => p.name === 'テスト4').guest === true, r.error);

  r = await post({ action: 'addGame', game: { date: '2026/12/02', names, points: [325, 300, 235, 140] } });
  check('addGame', r.ok, r.ok ? `id=${r.result.id}` : r.error);
  if (!r.ok) return;
  const id = r.result.id;

  r = await post({ action: 'updateGame', id, game: { date: '2026/12/01', names, points: [330, 300, 230, 140] } });
  const g = r.ok && r.data.games.find((x) => x.id === id);
  check('updateGame', !!g && g.date === '2026/12/01' && g.points[0] === 330, r.error);

  r = await post({ action: 'deleteGame', id });
  check('deleteGame', r.ok && r.data.games.find((x) => x.id === id).deleted === true, r.error);
  r = await post({ action: 'restoreGame', id });
  check('restoreGame', r.ok && r.data.games.find((x) => x.id === id).deleted === false, r.error);

  r = await post({ action: 'addGame', game: { date: '2026/12/02', names: ['テスト1', 'テスト1', 'テスト3', 'テスト4'], points: [325, 300, 235, 140] } });
  check('同じ人が2回だとエラーになる', r.ok === false, r.error);
  r = await post({ action: 'dropAll' });
  check('知らない操作はエラーになる', r.ok === false, r.error);
}

function compareWithOriginal(data) {
  const src = loadOriginal();
  const expectedGames = src.games.map(migrateGame);
  check('対局の件数が移行データと同じ', data.games.length >= expectedGames.length, `${data.games.length} / ${expectedGames.length}`);
  check('参加者の人数が移行データと同じ', data.players.length >= src.players.length, `${data.players.length} / ${src.players.length}`);

  // 取り込んだ分（移行データにある id）だけで比べる
  const ids = new Set(expectedGames.map((g) => g.id));
  const imported = data.games.filter((g) => ids.has(g.id));
  const missing = expectedGames.filter((g) => !imported.some((x) => x.id === g.id));
  check('移行データの対局がすべてある', missing.length === 0, missing.map((g) => g.id).slice(0, 5).join(', '));

  const a = JSON.stringify(summarize(imported, data.players));
  const b = JSON.stringify(summarize(expectedGames, src.players));
  check('参加数・通算スコア・通算順位が元のシートと一致', a === b);
  const sa = JSON.stringify([...sessionNameMap(buildSessions(imported))]);
  const sb = JSON.stringify([...sessionNameMap(buildSessions(expectedGames))]);
  check('セッションが元のシートと一致', sa === sb);
}

main()
  .catch((err) => {
    console.error(err);
    failed++;
  })
  .finally(() => {
    console.log(failed ? `\n${failed}件 うまくいきませんでした` : '\nすべて OK');
    process.exit(failed ? 1 : 0);
  });
