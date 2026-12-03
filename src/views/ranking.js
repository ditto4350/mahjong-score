// ランキング：期間別（SPEC 4-3）と通算（SPEC 4-4）
// 左（スマホでは上）が全員、右（下）がゲストを除いたメンバーのみ
import { html, options } from '../ui/html.js';
import { rankingTable, termOptions, empty } from '../ui/common.js';
import { activeGames, listTerms, termOf, termRanking, totalRanking } from '../logic/index.js';

export const title = 'ランキング';

/** 選べる期間（古い順） */
export function availableTerms(games) {
  return listTerms(activeGames(games).map((g) => g.date));
}

/** 表示する期間：指定 → いちばん新しい期間 */
export function pickTerm(terms, term) {
  if (term === 'all') return 'all';
  return terms.includes(term) ? term : terms.at(-1) ?? 'all';
}

export function render(state, query) {
  const { games, players } = state.data;
  const terms = availableTerms(games);
  if (!terms.length) return empty('まだ対局がありません');
  const term = pickTerm(terms, query.term);
  const guest = new Map(players.map((p) => [p.name, p.guest]));
  const guestOf = (n) => guest.get(n) ?? false;
  const isAll = term === 'all';
  const all = isAll ? totalRanking(games, players) : termRanking(games, players, term);
  const members = isAll
    ? totalRanking(games, players, { memberOnly: true })
    : termRanking(games, players, term, { memberOnly: true });
  const label = isAll ? '通算' : term.replace('_', ' ');
  const valueLabel = isAll ? '合計スコア' : '期間スコア';
  const nGames = isAll ? activeGames(games).length : activeGames(games).filter((g) => termOf(g.date) === term).length;

  return html`
    <div class="toolbar">
      <label class="field">
        <span>期間</span>
        <select data-nav="ranking" data-key="term">${options(termOptions(terms, { allLabel: '通算（全期間）' }), term)}</select>
      </label>
    </div>
    <h1 class="page-title">${label}スコアランキング</h1>
    <p class="sub">${nGames}対局${isAll ? '' : '（上半期 1〜6月／下半期 7〜12月）'}</p>
    <div class="grid two">
      <section class="card">
        <h2>全員</h2>
        ${rankingTable(all, { valueLabel, guestOf, showCount: true })}
      </section>
      <section class="card">
        <h2>メンバーのみ <small>（ゲストを除く）</small></h2>
        ${rankingTable(members, { valueLabel, guestOf, showCount: true })}
      </section>
    </div>`;
}
