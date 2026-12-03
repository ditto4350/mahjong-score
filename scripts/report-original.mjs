// 元の xlsx を調べて、移行前に確認しておくことを画面に出す（ファイルには書き出さない）
//   node scripts/report-original.mjs [xlsx のパス]
//
// 1. 日付欄（対局日）と入力日時の日付がずれている対局と、セッション名の変わり方（SPEC 5-2）
// 2. 入力ミスの疑いがある対局（SPEC 5-3、4-6）
// 3. 同点の対局（SPEC 5-4）
// 4. 参加者一覧にない名前・一度も参加していない参加者
// 5. 対局日でまとめた場合に、期間スコアが変わる人
import { loadOriginal, DEFAULT_XLSX } from './lib/original-xlsx.mjs';
import {
  buildSessions, sessionNameMap, suspiciousGames, summarize, termOf, listTerms, formatScore,
} from '../src/logic/index.js';

const file = process.argv[2] ?? DEFAULT_XLSX;
const { games, players } = loadOriginal(file);
const line = (s = '') => console.log(s);

line(`対局 ${games.length}件・参加者 ${players.length}人（ゲスト ${players.filter((p) => p.guest).length}人）`);

// 1. 日付のずれ
const byTs = sessionNameMap(buildSessions(games, { dateKey: 'timestamp' }));
const byDate = sessionNameMap(buildSessions(games, { dateKey: 'date' }));
const shifted = games.filter((g) => g.timestamp.slice(0, 10).replace(/-/g, '/') !== g.date);
line();
line(`■ 日付欄と入力日時の日付がずれている対局：${shifted.length}件`);
for (const g of shifted) {
  const days = Math.round((Date.parse(g.timestamp.slice(0, 10)) - Date.parse(g.date.replace(/\//g, '-'))) / 86400000);
  line(`  入力 ${g.timestamp}  日付欄 ${g.date}（${days > 0 ? '+' : ''}${days}日）  セッション ${byTs.get(g.id)} → ${byDate.get(g.id)}`);
}
const changed = games.filter((g) => byTs.get(g.id) !== byDate.get(g.id));
line(`  → セッション名が変わる対局：${changed.length}件`);

// 2. 入力ミスの疑い
const sus = suspiciousGames(games);
line();
line(`■ 入力ミスの疑いがある対局：${sus.length}件`);
for (const { game, warnings } of sus) {
  line(`  ${byDate.get(game.id)}（入力 ${game.timestamp}） 得点 ${game.points.join(' / ')}`);
  for (const w of warnings) line(`    - ${w.message}`);
}

// 3. 同点
const ties = games.filter((g) => g.points.some((p, i) => i > 0 && p === g.points[i - 1]));
line();
line(`■ 同点がある対局：${ties.length}件（入力された順位のまま計算）`);
for (const g of ties) line(`  ${byDate.get(g.id)} 得点 ${g.points.join(' / ')}`);

// 4. 名前
const known = new Set(players.map((p) => p.name));
const used = new Set(games.flatMap((g) => g.names));
line();
line(`■ 参加者一覧にない名前：${[...used].filter((n) => !known.has(n)).join('、') || 'なし'}`);
line(`■ 一度も参加していない参加者：${players.filter((p) => !used.has(p.name)).map((p) => p.name).join('、') || 'なし'}`);

// 5. 期間スコアの違い
line();
line('■ 対局日でまとめると期間スコアが変わる人（入力日時 → 対局日）');
const terms = listTerms([...games.map((g) => g.date), ...games.map((g) => g.timestamp.slice(0, 10).replace(/-/g, '/'))]);
let any = false;
for (const term of terms) {
  const a = summarize(games, players, { dateKey: 'timestamp', term });
  const b = summarize(games, players, { dateKey: 'date', term });
  for (const ra of a) {
    const rb = b.find((x) => x.name === ra.name);
    if (ra.termTenths !== rb.termTenths) {
      any = true;
      line(`  ${term} ${ra.name}：${formatScore(ra.termTenths)} → ${formatScore(rb.termTenths)}`);
    }
  }
}
if (!any) line('  なし（ずれはすべて同じ期間の中）');
const crossTerm = shifted.filter((g) => termOf(g.date) !== termOf(g.timestamp.slice(0, 10).replace(/-/g, '/')));
line(`  期間をまたいでずれている対局：${crossTerm.length}件`);
