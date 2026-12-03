// 対局の一覧・修正・削除（SPEC 4-6）
import { html, options, raw } from '../ui/html.js';
import { score, empty, link, rankRowClass } from '../ui/common.js';
import {
  buildSessions, sessionNameMap, suspiciousGames, gameScores, compareGames,
} from '../logic/index.js';

export const title = '対局一覧';

/** 一度に出す件数（「もっと見る」で増やす） */
export const PAGE_SIZE = 30;

/**
 * 一覧に出す対局（新しい順）
 * @param {{session?: string, deleted?: string}} query session で絞り込み、deleted='1' なら削除済みも出す
 */
export function listGames(games, query) {
  const nameOf = sessionNameMap(buildSessions(games));
  const showDeleted = query.deleted === '1';
  return games
    .filter((g) => (showDeleted ? true : !g.deleted))
    // 削除済みの対局はセッションに入らないので、対局日で表示・絞り込みする
    .map((g) => ({ game: g, session: nameOf.get(g.id) ?? g.date }))
    .filter((x) => !query.session
      || x.session === query.session
      || (x.game.deleted && x.game.date === query.session.slice(0, 10)))
    .sort((a, b) => (a.game.date !== b.game.date ? (a.game.date < b.game.date ? 1 : -1) : -compareGames(a.game, b.game)));
}

function gameCard(x, { warnings = [] } = {}) {
  const g = x.game;
  const s = gameScores(g);
  return html`
    <article class="game${g.deleted ? ' deleted' : ''}" data-id="${g.id}">
      <header>
        <span class="date">${g.deleted ? x.session : link('session', { name: x.session }, x.session)}</span>
        ${g.deleted ? html`<span class="tag">削除済み</span>` : ''}
        <span class="ts">入力 ${g.timestamp}</span>
      </header>
      <ol class="results">
        ${s.map((r) => html`<li class="${rankRowClass(r.rank, 4)}"><span class="rank rank-${r.rank}">${r.rank}</span><span class="name">${r.name}</span><span class="num point">${r.point}</span>${score(r.tenths)}</li>`)}
      </ol>
      ${warnings.length ? html`<ul class="msg warning">${warnings.map((w) => html`<li>⚠ ${w.message}</li>`)}</ul>` : ''}
      <footer class="actions">
        ${g.deleted
          ? html`<button type="button" class="button small" data-act="restore">元に戻す</button>`
          : html`${link('input', { id: g.id }, '修正', 'button small')}<button type="button" class="button small danger" data-act="delete">削除</button>`}
      </footer>
    </article>`;
}

export function render(state, query) {
  const { games } = state.data;
  if (!games.length) return empty('まだ対局がありません', link('input', {}, '対局を記録する', 'button'));
  const sessions = buildSessions(games);
  const list = listGames(games, query);
  const suspicious = suspiciousGames(games);
  const nameOf = sessionNameMap(sessions);
  const showDeleted = query.deleted === '1';
  const show = Math.max(PAGE_SIZE, Number.parseInt(query.show, 10) || PAGE_SIZE);
  const nDeleted = games.filter((g) => g.deleted).length;
  const sessionList = [{ value: '', label: 'すべて' }, ...[...sessions].reverse().map((s) => ({ value: s.name, label: `${s.name}（${s.games.length}）` }))];

  return html`
    <h1 class="page-title">対局一覧</h1>

    ${suspicious.length ? html`
    <section class="card attention">
      <h2>⚠ 入力ミスの疑いがある対局 <small>${suspicious.length}件</small></h2>
      <p class="sub">得点の合計が1000でない、または得点の大きい順と順位が合っていない対局です。正しければそのままで大丈夫です。</p>
      <details${suspicious.length <= 3 ? raw(' open') : ''}>
        <summary>一覧を見る</summary>
        <div class="game-list">
          ${suspicious.map((x) => gameCard({ game: x.game, session: nameOf.get(x.game.id) }, { warnings: x.warnings }))}
        </div>
      </details>
    </section>` : ''}

    <div class="toolbar">
      <label class="field">
        <span>日付</span>
        <select data-nav="games" data-key="session" data-keep="deleted">${options(sessionList, query.session ?? '')}</select>
      </label>
      <label class="switch">
        <input type="checkbox" data-nav-toggle="deleted"${showDeleted ? raw(' checked') : ''}>
        <span>削除済みを表示${nDeleted ? `（${nDeleted}件）` : ''}</span>
      </label>
    </div>

    <p class="sub">${list.length}件（新しい順）</p>
    ${list.length ? html`<div class="game-list">${list.slice(0, show).map((x) => gameCard(x, { warnings: [] }))}</div>` : empty('該当する対局はありません')}
    ${list.length > show ? html`<p class="more">${link('games', { ...query, show: show + PAGE_SIZE }, `もっと見る（残り ${list.length - show}件）`, 'button')}</p>` : ''}
    <p class="aside">${link('players', {}, '参加者の追加・ゲストの設定')}</p>`;
}

export function mount(root, app, query) {
  root.querySelector('[data-nav-toggle="deleted"]')?.addEventListener('change', (e) => {
    app.navigate('games', { ...query, deleted: e.target.checked ? '1' : '' }, { replace: true });
  });
  root.querySelectorAll('.game [data-act]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.closest('.game').dataset.id;
      const game = app.state.data.games.find((g) => g.id === id);
      if (!game) return;
      if (btn.dataset.act === 'delete') {
        const ok = window.confirm(`この対局を削除しますか？\n\n${game.date}  ${game.names.join(' / ')}\n\n（「削除済みを表示」からいつでも元に戻せます）`);
        if (!ok) return;
        btn.disabled = true;
        if (await app.send({ action: 'deleteGame', id })) app.toast('削除しました');
      } else {
        btn.disabled = true;
        if (await app.send({ action: 'restoreGame', id })) app.toast('元に戻しました');
      }
    });
  });
}
