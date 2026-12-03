// コミットするファイルに、参加者の名前が入っていないかを確かめる
//   node scripts/check-no-names.mjs        （npm run check-names）
// 名前は private/score.xlsx から読む（このスクリプト自体には名前を書かない）
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadOriginal, hasOriginal, ROOT } from './lib/original-xlsx.mjs';

if (!hasOriginal()) {
  console.log('private/score.xlsx がないので確認できません');
  process.exit(0);
}
const { players } = loadOriginal();
// git に入る（または入る予定の）ファイル：追跡中 ＋ 未追跡で .gitignore にないもの
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const hits = [];
for (const f of files) {
  let text;
  try {
    text = readFileSync(path.join(ROOT, f), 'utf8');
  } catch {
    continue; // 削除済みなど
  }
  const found = players.filter((p) => text.includes(p.name)).length;
  if (found) hits.push(`${f}（${found}人分）`);
}
if (hits.length) {
  console.error('参加者の名前が入っているファイルがあります：');
  for (const h of hits) console.error(`  - ${h}`);
  process.exit(1);
}
console.log(`OK：${files.length}ファイルに参加者の名前は入っていません`);
