// グラフ（SPEC 4-7）：累計スコアの推移・順位の分布。期間で絞り込める
import { html, options, raw } from '../ui/html.js';
import { empty, termOptions, rate } from '../ui/common.js';
import {
  cumulativeSeries, defaultChartNames, rankDistribution, summarize,
} from '../logic/index.js';
import { availableTerms } from './ranking.js';
import { assignSlots, chartAvailable, lineChart, rankBarChart, MAX_SERIES } from '../ui/charts.js';

export const title = 'グラフ';

/** 色の割り当て（画面を切り替えても、選ばれている人の色は変えない） */
const slots = new Map();

/** 'A,B,C' → ['A','B','C']（いない人は除く）。指定がなければ上位5人 */
export function pickNames(state, term, namesParam) {
  const opts = { term: term === 'all' ? null : term };
  const candidates = summarize(state.data.games, state.data.players, opts)
    .filter((r) => (opts.term ? r.termCount : r.count) > 0)
    .map((r) => r.name);
  if (namesParam === undefined) return defaultChartNames(state.data.games, state.data.players, 5, opts);
  return namesParam.split(',').filter((n) => candidates.includes(n)).slice(0, MAX_SERIES);
}

export function render(state, query) {
  const { games, players } = state.data;
  const terms = availableTerms(games);
  if (!terms.length) return empty('まだ対局がありません');
  const term = terms.includes(query.term) ? query.term : 'all';
  const opts = { term: term === 'all' ? null : term };
  const rows = summarize(games, players, opts)
    .filter((r) => (opts.term ? r.termCount : r.count) > 0)
    .sort((a, b) => (opts.term ? b.termTenths - a.termTenths : b.totalTenths - a.totalTenths));
  const selected = pickNames(state, term, query.names);
  const dist = rankDistribution(games, players, opts);
  const full = selected.length >= MAX_SERIES;

  return html`
    <div class="toolbar">
      <label class="field">
        <span>期間</span>
        <select data-nav="charts" data-key="term">${options(termOptions(terms), term)}</select>
      </label>
    </div>
    <h1 class="page-title">グラフ</h1>

    <section class="card">
      <h2>累計スコアの推移</h2>
      <p class="sub">横軸は対局（${term === 'all' ? '全期間' : term.replace('_', ' ')}の通し番号）。表示する人を選べます（${MAX_SERIES}人まで）</p>
      <div class="chips" role="group" aria-label="表示する人">
        ${rows.map((r) => {
          const on = selected.includes(r.name);
          return html`<label class="chip${on ? ' on' : ''}">
            <input type="checkbox" name="series" value="${r.name}"${on ? raw(' checked') : ''}${!on && full ? raw(' disabled') : ''}>
            <span>${r.name}</span>
          </label>`;
        })}
      </div>
      <div class="chart" style="height:320px"><canvas id="chart-cumulative" aria-label="累計スコアの推移の折れ線グラフ"></canvas></div>
      <p class="chart-fallback" hidden>グラフを読み込めませんでした（インターネットにつながっていないかもしれません）</p>
    </section>

    <section class="card">
      <h2>順位の分布</h2>
      <p class="sub">1位〜4位の割合（対局の多い順）</p>
      <div class="chart" style="height:${Math.max(160, dist.length * 34 + 60)}px"><canvas id="chart-ranks" aria-label="順位の分布の積み上げ棒グラフ"></canvas></div>
      <p class="chart-fallback" hidden>グラフを読み込めませんでした</p>
      <details class="table-view">
        <summary>表で見る</summary>
        <div class="scroll-x">
          <table class="table">
            <thead><tr><th>名前</th><th class="r">対局数</th><th class="r">1位</th><th class="r">2位</th><th class="r">3位</th><th class="r">4位</th></tr></thead>
            <tbody>
              ${dist.map((d) => html`<tr><td>${d.name}</td><td class="r num">${d.count}</td>${d.counts.map((c, k) => html`<td class="r num">${c}<small class="count">${rate(d.rates[k])}</small></td>`)}</tr>`)}
            </tbody>
          </table>
        </div>
      </details>
    </section>`;
}

export function mount(root, app, query) {
  root.querySelectorAll('input[name="series"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const names = [...root.querySelectorAll('input[name="series"]:checked')].map((x) => x.value);
      app.navigate('charts', { ...query, names: names.join(',') }, { replace: true });
    });
  });
  if (!chartAvailable()) {
    root.querySelectorAll('.chart-fallback').forEach((p) => p.removeAttribute('hidden'));
    return;
  }
  const { games, players } = app.state.data;
  const terms = availableTerms(games);
  const term = terms.includes(query.term) ? query.term : 'all';
  const opts = { term: term === 'all' ? null : term };
  const names = pickNames(app.state, term, query.names);
  assignSlots(slots, names);

  const c = cumulativeSeries(games, names, opts);
  app.addChart(lineChart(root.querySelector('#chart-cumulative'), {
    labels: c.labels,
    titles: c.labels.map((l, i) => `${l}局目（${c.dates[i]}）`),
    yTitle: '累計スコア',
    series: c.series.map((s) => ({ name: s.name, slot: slots.get(s.name), values: s.tenths.map((t) => t / 10) })),
  }));
  app.addChart(rankBarChart(root.querySelector('#chart-ranks'), rankDistribution(games, players, opts)));
}
