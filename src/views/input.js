// 対局の入力（SPEC 4-5）と修正（SPEC 4-6）。修正も同じフォームを使い、同じチェックをかける
import { html, options } from '../ui/html.js';
import { score, empty, link, toInputDate, fromInputDate, rankRowClass } from '../ui/common.js';
import {
  validateGame, scoreTenths, POINT_TOTAL, buildSessions, sessionNameMap,
} from '../logic/index.js';
import { jstToday } from '../data/actions.js';

export const title = '記録';

const RANKS = [0, 1, 2, 3];

/** 全角の数字・マイナスを半角にする（日本語入力のまま打っても読めるように） */
export function normalizeDigits(s) {
  return String(s ?? '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[－ー−‐]/g, '-')
    .replace(/[,，\s]/g, '');
}

/** 得点の入力欄の文字 → 数値（空なら ''、整数でなければ元の文字のまま。チェックでエラーになる） */
export function parsePoint(s) {
  const t = normalizeDigits(s);
  if (t === '') return '';
  return /^[+-]?\d+$/.test(t) ? Number(t) : t;
}

/** フォームの値 → 対局の入力 */
export function readForm(values) {
  return {
    date: fromInputDate(values.date),
    names: RANKS.map((k) => values[`name${k}`] ?? ''),
    points: RANKS.map((k) => parsePoint(values[`point${k}`])),
  };
}

/** 入力中の状態（合計・エラー・警告・各順位のスコア） */
export function formStatus(input, players) {
  const v = validateGame(input, players);
  const nums = input.points.map((p) => (typeof p === 'number' && Number.isInteger(p) ? p : null));
  const sum = nums.every((p) => p !== null) ? nums.reduce((a, b) => a + b, 0) : null;
  return {
    ...v,
    sum,
    previews: nums.map((p, k) => (p === null ? null : scoreTenths(k + 1, p))),
  };
}

function nameOptions(players, selected, takenByOthers) {
  return options([
    { value: '', label: '選んでください' },
    ...players.map((p) => ({
      value: p.name,
      label: p.guest ? `${p.name}（ゲスト）` : p.name,
      disabled: takenByOthers.includes(p.name),
    })),
  ], selected);
}

/** 入力の初期値（修正なら元の対局、新規なら今日・空欄） */
export function initialValues(state, query, today = jstToday()) {
  const game = query.id ? state.data.games.find((g) => g.id === query.id) : null;
  if (query.id && !game) return null;
  return game
    ? { mode: 'edit', game, date: game.date, names: [...game.names], points: game.points.map(String) }
    : { mode: 'add', game: null, date: today, names: ['', '', '', ''], points: ['', '', '', ''] };
}

export function render(state, query) {
  const { players } = state.data;
  const init = initialValues(state, query);
  if (!init) return empty('この対局は見つかりませんでした（削除されたか、ほかの人が直した可能性があります）', link('games', {}, '対局一覧へ', 'button'));
  if (!players.length) return empty('まず参加者を登録してください', link('players', {}, '参加者を登録する', 'button'));
  const edit = init.mode === 'edit';

  return html`
    <h1 class="page-title">${edit ? '対局の修正' : '対局の記録'}</h1>
    ${edit ? html`<p class="sub">入力日時 ${init.game.timestamp}${init.game.deleted ? html`（<strong>削除済み</strong>）` : ''}</p>` : ''}

    <form id="game-form" class="card form" novalidate autocomplete="off">
      <label class="field">
        <span>対局日</span>
        <input type="date" name="date" value="${toInputDate(init.date)}" required>
      </label>

      <p class="hint">得点は100で割った数を入力します：<strong>32,000点 → 320</strong>（マイナスは -50 のように）</p>

      <div class="entry-head" aria-hidden="true"><span>順位</span><span>名前</span><span>得点</span><span class="r">スコア</span></div>
      ${RANKS.map((k) => html`
        <div class="entry">
          <span class="rank rank-${k + 1}" aria-hidden="true">${k + 1}</span>
          <label class="sr-only" for="name${k}">${k + 1}位の名前</label>
          <select id="name${k}" name="name${k}" required>${nameOptions(players, init.names[k], init.names.filter((_, j) => j !== k))}</select>
          <label class="sr-only" for="point${k}">${k + 1}位の得点</label>
          <input id="point${k}" name="point${k}" type="number" step="1" min="-2000" max="2000" enterkeyhint="next"
            placeholder="${['320', '280', '230', '170'][k]}" value="${init.points[k]}" class="num">
          <output class="r preview" data-preview="${k}"></output>
        </div>`)}

      <div class="status" id="form-status" aria-live="polite"></div>

      <div class="actions">
        ${edit ? link('games', {}, 'やめる', 'button ghost') : ''}
        <button type="submit" class="button primary">確認する</button>
      </div>
    </form>

    <section id="confirm" class="card confirm" hidden></section>

    <p class="aside">${link('players', {}, '参加者の追加・ゲストの設定はこちら')}</p>`;
}

/** 入力中の状態の表示（合計・エラー・警告） */
export function renderStatus(status, { showErrors = false } = {}) {
  const sumOk = status.sum === POINT_TOTAL;
  return html`
    <p class="sum">合計 <span class="num${status.sum !== null && !sumOk ? ' warn-text' : ''}">${status.sum ?? '-'}</span> / ${POINT_TOTAL}</p>
    ${showErrors && status.errors.length ? html`<ul class="msg error">${status.errors.map((e) => html`<li>${e}</li>`)}</ul>` : ''}
    ${status.warnings.length ? html`<ul class="msg warning">${status.warnings.map((w) => html`<li>⚠ ${w.message}</li>`)}</ul>` : ''}`;
}

/** 保存前の確認画面（計算後のスコア） */
export function renderConfirm(input, status, { edit = false } = {}) {
  return html`
    <h2>${edit ? 'この内容で直しますか？' : 'この内容で保存しますか？'}</h2>
    <p class="sub">対局日 ${input.date}</p>
    <table class="table">
      <thead><tr><th class="c-rank">順位</th><th>名前</th><th class="r">得点</th><th class="r">スコア</th></tr></thead>
      <tbody>
        ${RANKS.map((k) => html`<tr class="${rankRowClass(k + 1, 4)}">
          <td class="c-rank"><span class="rank rank-${k + 1}">${k + 1}</span></td>
          <td>${input.names[k]}</td>
          <td class="r num">${(input.points[k] * 100).toLocaleString('ja-JP')}点</td>
          <td class="r">${score(status.previews[k])}</td>
        </tr>`)}
      </tbody>
    </table>
    ${status.warnings.length ? html`
      <ul class="msg warning">${status.warnings.map((w) => html`<li>⚠ ${w.message}</li>`)}</ul>
      <p class="sub">このままでも保存できます。入力ミスなら「戻る」で直してください。</p>` : ''}
    <div class="actions">
      <button type="button" class="button ghost" data-act="back">戻る</button>
      <button type="button" class="button primary" data-act="save">${edit ? '直す' : '保存する'}</button>
    </div>`;
}

export function mount(root, app, query) {
  const form = root.querySelector('#game-form');
  if (!form) return;
  const init = initialValues(app.state, query);
  const confirmBox = root.querySelector('#confirm');
  const statusBox = root.querySelector('#form-status');
  const players = app.state.data.players;
  let showErrors = false;

  const values = () => Object.fromEntries(new FormData(form).entries());
  const selects = RANKS.map((k) => form.querySelector(`#name${k}`));

  const update = () => {
    const input = readForm(values());
    const status = formStatus(input, players);
    // 同じ人を2回選べないように、ほかの欄で選んだ人は選べなくする
    selects.forEach((sel, k) => {
      const others = input.names.filter((n, j) => j !== k && n);
      [...sel.options].forEach((o) => { o.disabled = o.value !== '' && others.includes(o.value); });
    });
    root.querySelectorAll('[data-preview]').forEach((o) => {
      const t = status.previews[Number(o.dataset.preview)];
      o.innerHTML = t === null ? '' : String(score(t));
    });
    statusBox.innerHTML = String(renderStatus(status, { showErrors }));
    return { input, status };
  };

  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    showErrors = true;
    const { input, status } = update();
    if (!status.ok) {
      statusBox.querySelector('.msg.error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    confirmBox.innerHTML = String(renderConfirm(input, status, { edit: init.mode === 'edit' }));
    form.hidden = true;
    confirmBox.hidden = false;
    confirmBox.scrollIntoView({ block: 'start' });

    confirmBox.querySelector('[data-act="back"]').addEventListener('click', () => {
      confirmBox.hidden = true;
      form.hidden = false;
    });
    const saveBtn = confirmBox.querySelector('[data-act="save"]');
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = '保存中…';
      const action = init.mode === 'edit'
        ? { action: 'updateGame', id: init.game.id, game: input }
        : { action: 'addGame', game: input };
      const out = await app.send(action);
      if (!out) {
        saveBtn.disabled = false;
        saveBtn.textContent = init.mode === 'edit' ? '直す' : '保存する';
        return;
      }
      const session = sessionNameMap(buildSessions(app.state.data.games)).get(out.result.id);
      if (init.mode === 'edit') {
        app.toast('直しました');
        app.navigate('games');
      } else {
        app.toast('保存しました');
        app.navigate('session', { name: session });
      }
    });
  });
}
