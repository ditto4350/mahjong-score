// 個人成績（SPEC 4-2、4-7 個人成績の詳細）
import { html, options } from '../ui/html.js';
import { score, rankText, rate, empty, link, termOptions, rankRowClass } from '../ui/common.js';
import {
  activeGames, participantNames, playerStats, summarize, termRanking, totalRanking,
} from '../logic/index.js';
import { availableTerms } from './ranking.js';

export const title = '個人成績';

/** 選べる人：対局に出たことのある人（参加者一覧の順） */
export function selectablePlayers(state) {
  return participantNames(activeGames(state.data.games), state.data.players);
}

/** 表示する人：指定 → 通算1位 */
export function pickPlayer(state, name) {
  const names = selectablePlayers(state);
  if (names.includes(name)) return name;
  return totalRanking(state.data.games, state.data.players)[0]?.name ?? null;
}

export function render(state, query) {
  const { games, players } = state.data;
  const name = pickPlayer(state, query.name);
  if (!name) return empty('まだ対局がありません');
  const terms = availableTerms(games);
  const term = terms.includes(query.term) ? query.term : 'all';
  const isAll = term === 'all';
  const s = playerStats(games, name, { term: isAll ? null : term });
  const ranking = isAll ? totalRanking(games, players) : termRanking(games, players, term);
  const rank = ranking.find((r) => r.name === name)?.rank ?? null;
  const guest = players.find((p) => p.name === name)?.guest ?? false;
  const total = summarize(games, players).find((r) => r.name === name);

  return html`
    <div class="toolbar">
      <label class="field">
        <span>名前</span>
        <select data-nav="personal" data-key="name" data-keep="term">${options(selectablePlayers(state).map((n) => ({ value: n, label: n })), name)}</select>
      </label>
      <label class="field">
        <span>期間</span>
        <select data-nav="personal" data-key="term" data-keep="name">${options(termOptions(terms), term)}</select>
      </label>
    </div>
    <h1 class="page-title">${name}${guest ? html` <span class="tag">ゲスト</span>` : ''} の個人成績</h1>
    <p class="sub">${isAll ? '全期間' : term.replace('_', ' ')}・${s.count}対局${isAll ? '' : `（通算 ${total.count}対局）`}</p>

    ${s.count === 0 ? empty('この期間の対局はありません') : html`
    <section class="stats">
      <div class="stat"><span class="label">${isAll ? '総合順位' : '期間順位'}</span><span class="value">${rank}<small>位</small></span><span class="note">${ranking.length}人中</span></div>
      <div class="stat"><span class="label">平均順位</span><span class="value">${rankText(s.avgRankTenths).replace('位', '')}<small>位</small></span><span class="note">切り上げ</span></div>
      <div class="stat"><span class="label">合計スコア</span><span class="value">${score(s.totalTenths)}</span><span class="note">1対局あたり ${score(s.avgTenths)}</span></div>
    </section>

    <section class="card">
      <h2>詳細</h2>
      <table class="table detail">
        <thead><tr><th>1位率</th><th>2位率</th><th>3位率</th><th>4位率</th></tr></thead>
        <tbody>
          <tr>${s.rankRates.map((r, k) => html`<td><span class="num">${rate(r)}</span><small class="count">${s.rankCounts[k]}回</small></td>`)}</tr>
        </tbody>
      </table>
      <dl class="kv">
        <div><dt>連対率（1位＋2位）</dt><dd class="num">${rate(s.rentaiRate)}</dd></div>
        <div><dt>ラス回避率（4位以外）</dt><dd class="num">${rate(s.lastAvoidRate)}</dd></div>
        <div><dt>平均スコア</dt><dd>${score(s.avgTenths)}</dd></div>
        <div><dt>最高スコア</dt><dd>${score(s.maxTenths)}</dd></div>
        <div><dt>最低スコア</dt><dd>${score(s.minTenths)}</dd></div>
      </dl>
    </section>

    <section class="card">
      <h2>戦歴</h2>
      <div class="scroll-y">
        <table class="table history">
          <thead><tr><th class="r">#</th><th>日付</th><th class="c-rank">順位</th><th class="r">スコア</th></tr></thead>
          <tbody>
            ${s.history.map((h) => html`<tr class="${rankRowClass(h.rank, 4)}">
              <td class="r num">${h.no}</td>
              <td>${link('session', { name: h.session }, h.session)}</td>
              <td class="c-rank"><span class="rank rank-${h.rank}">${h.rank}</span></td>
              <td class="r">${score(h.tenths)}</td>
            </tr>`)}
          </tbody>
        </table>
      </div>
    </section>`}`;
}
