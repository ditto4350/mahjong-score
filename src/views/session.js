// 戦績（SPEC 4-1）：セッションを選び、戦績表・順位表・その日の流れを出す
import { html, options } from '../ui/html.js';
import { score, empty, link, playerName, lastRankOf, rankRowClass, standingClass } from '../ui/common.js';
import { buildSessions, sessionTable } from '../logic/index.js';
import { chartAvailable, lineChart } from '../ui/charts.js';

export const title = '戦績';

/** 表示するセッション（指定がなければいちばん新しいもの） */
export function pickSession(sessions, name) {
  return sessions.find((s) => s.name === name) ?? sessions.at(-1) ?? null;
}

export function render(state, query) {
  const sessions = buildSessions(state.data.games);
  if (!sessions.length) return empty('まだ対局がありません', link('input', {}, '対局を記録する', 'button'));
  const session = pickSession(sessions, query.name);
  const t = sessionTable(session);
  const last = lastRankOf(t.standings);
  const guest = new Map(state.data.players.map((p) => [p.name, p.guest]));
  const list = [...sessions].reverse().map((s) => ({ value: s.name, label: `${s.name}（${s.games.length}回戦）` }));

  return html`
    <div class="toolbar">
      <label class="field">
        <span>日付</span>
        <select data-nav="session" data-key="name">${options(list, session.name)}</select>
      </label>
    </div>
    <h1 class="page-title">${t.title}</h1>
    ${session.name.includes('_') ? html`<p class="sub">${session.name}（この日の ${session.name.split('_')[1]} 組目）</p>` : ''}

    <div class="grid two">
      <section class="card">
        <h2>順位表</h2>
        <table class="table">
          <thead><tr><th class="c-rank">順位</th><th>名前</th><th class="r">合計得点</th></tr></thead>
          <tbody>
            ${t.standings.map((s) => html`<tr class="${rankRowClass(s.rank, last)}">
              <td class="c-rank"><span class="rank ${standingClass(s.rank, last)}">${s.rank}</span></td>
              <td>${link('personal', { name: s.name }, playerName(s.name, guest.get(s.name)))}</td>
              <td class="r">${score(s.tenths)}</td>
            </tr>`)}
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>その日の流れ</h2>
        <div class="chart" style="height:240px"><canvas id="chart-flow" aria-label="回戦ごとの累計スコアの折れ線グラフ"></canvas></div>
        <p class="chart-fallback" hidden>グラフを読み込めませんでした（インターネットにつながっていないかもしれません）</p>
      </section>
    </div>

    <section class="card">
      <h2>戦績表</h2>
      <div class="scroll-x">
        <table class="table score-grid">
          <thead><tr><th></th>${t.members.map((m) => html`<th class="r">${m}</th>`)}<th></th></tr></thead>
          <tbody>
            ${t.rounds.map((r) => html`<tr>
              <th scope="row">${r.round}回戦</th>
              ${r.tenths.map((x, j) => html`<td class="r${r.game.names[0] === t.members[j] ? ' top' : ''}">${score(x)}</td>`)}
              <td class="r">${link('input', { id: r.game.id }, '修正', 'small')}</td>
            </tr>`)}
          </tbody>
          <tfoot><tr><th scope="row">合計</th>${t.totals.map((x) => html`<td class="r">${score(x)}</td>`)}<td></td></tr></tfoot>
        </table>
      </div>
    </section>`;
}

export function mount(root, app, query) {
  if (!chartAvailable()) {
    root.querySelector('.chart-fallback')?.removeAttribute('hidden');
    return;
  }
  const sessions = buildSessions(app.state.data.games);
  const session = pickSession(sessions, query.name);
  if (!session) return;
  const t = sessionTable(session);
  app.addChart(lineChart(root.querySelector('#chart-flow'), {
    labels: ['開始', ...t.flow.map((f) => `${f.round}回戦`)],
    yTitle: '累計スコア',
    series: t.members.map((name, j) => ({
      name,
      slot: j,
      values: [0, ...t.flow.map((f) => f.cumulative[j] / 10)],
    })),
  }));
}
