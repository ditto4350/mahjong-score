// グラフ用のデータ（SPEC 4-7）。描画（Chart.js）は画面側で行う
import { activeGames, dateOf, rankIn } from './games.js';
import { scoreTenths } from './score.js';
import { inTerm, summarize } from './stats.js';

/**
 * 累計スコアの推移
 * 横軸 = 対局（期間内の通し番号）。参加していない対局では値を据え置く
 * @param {string[]} names 表示する参加者
 * @param {{dateKey?: string, term?: string|null}} [opts]
 * @returns {{labels: string[], dates: string[], series: {name: string, tenths: number[]}[]}}
 */
export function cumulativeSeries(games, names, { dateKey = 'date', term = null } = {}) {
  const list = activeGames(games, dateKey).filter((g) => inTerm(g, term, dateKey));
  const running = new Map(names.map((n) => [n, 0]));
  const series = names.map((name) => ({ name, tenths: [] }));
  for (const game of list) {
    for (const name of names) {
      const rank = rankIn(game, name);
      if (rank) running.set(name, running.get(name) + scoreTenths(rank, game.points[rank - 1]));
    }
    series.forEach((s) => s.tenths.push(running.get(s.name)));
  }
  return {
    labels: list.map((_, i) => String(i + 1)),
    dates: list.map((g) => dateOf(g, dateKey)),
    series,
  };
}

/** 累計スコアのグラフに最初に出す人（通算上位 n 人） */
export function defaultChartNames(games, players = [], n = 5, opts = {}) {
  return summarize(games, players, opts)
    .map((r) => ({ name: r.name, value: opts.term ? r.termTenths : r.totalTenths, count: opts.term ? r.termCount : r.count }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, n)
    .map((r) => r.name);
}

/**
 * 順位の分布（積み上げ棒グラフ）
 * @returns {{name: string, count: number, counts: number[], rates: number[]}[]} 参加数の多い順
 */
export function rankDistribution(games, players = [], { dateKey = 'date', term = null } = {}) {
  const list = activeGames(games, dateKey).filter((g) => inTerm(g, term, dateKey));
  const map = new Map();
  for (const game of list) {
    game.names.forEach((n, i) => {
      if (!map.has(n)) map.set(n, [0, 0, 0, 0]);
      map.get(n)[i]++;
    });
  }
  const order = players.map((p) => p.name);
  return [...map.entries()]
    .map(([name, counts]) => {
      const count = counts.reduce((a, b) => a + b, 0);
      return { name, count, counts, rates: counts.map((c) => c / count) };
    })
    .sort((a, b) => b.count - a.count || order.indexOf(a.name) - order.indexOf(b.name));
}
