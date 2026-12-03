// 参加者の追加・ゲスト設定（SPEC 4-5）と、データの読み書き先の設定
import { html, raw } from '../ui/html.js';
import { empty } from '../ui/common.js';
import { summarize } from '../logic/index.js';
import { inviteLink, isGasUrl } from '../data/sources.js';

export const title = '参加者・設定';

export function render(state) {
  const { players, games } = state.data;
  const counts = new Map(summarize(games, players).map((r) => [r.name, r.count]));
  const src = state.source;

  return html`
    <h1 class="page-title">参加者</h1>

    <section class="card">
      <h2>参加者を追加</h2>
      <form id="player-form" class="form inline" autocomplete="off">
        <label class="field grow">
          <span>名前</span>
          <input type="text" name="name" maxlength="20" required placeholder="名前">
        </label>
        <label class="switch">
          <input type="checkbox" name="guest">
          <span>ゲスト</span>
        </label>
        <button type="submit" class="button primary">追加</button>
      </form>
      <p class="sub">ゲストは「メンバーのみ」のランキングに出ません。</p>
    </section>

    <section class="card">
      <h2>参加者一覧 <small>${players.length}人</small></h2>
      ${players.length ? html`
      <table class="table">
        <thead><tr><th>名前</th><th class="r">対局数</th><th class="c">ゲスト</th></tr></thead>
        <tbody>
          ${players.map((p) => html`<tr>
            <td>${p.name}</td>
            <td class="r num">${counts.get(p.name) ?? 0}</td>
            <td class="c"><input type="checkbox" data-guest="${p.name}" aria-label="${p.name}をゲストにする"${p.guest ? raw(' checked') : ''}></td>
          </tr>`)}
        </tbody>
      </table>` : empty('まだ参加者がいません')}
    </section>

    <section class="card settings">
      <h2>データの保存先</h2>
      ${src.mode === 'gas' ? html`
        <p>スプレッドシート（GAS）に保存しています。</p>
        <p class="sub url">${src.url}</p>
        <div class="actions wrap">
          <button type="button" class="button" data-act="copy-invite">友人に送る招待リンクをコピー</button>
          <button type="button" class="button ghost" data-act="forget">このブラウザから URL を消す</button>
        </div>
      ` : html`
        <p><strong>ローカルモード</strong>：<code>private/</code> の CSV を読み込んでいます。変更は<strong>このブラウザにだけ</strong>保存され、CSV やスプレッドシートには書き込みません。</p>
        <div class="actions wrap">
          <button type="button" class="button ghost" data-act="reset-local">このブラウザでの変更を消して CSV の内容に戻す</button>
        </div>
      `}
      <form id="api-form" class="form" autocomplete="off">
        <label class="field">
          <span>GAS のウェブアプリの URL</span>
          <input type="url" name="url" placeholder="https://script.google.com/macros/s/…/exec" value="${src.mode === 'gas' ? src.url : ''}">
        </label>
        <div class="actions"><button type="submit" class="button">この URL に切り替える</button></div>
      </form>
    </section>`;
}

export function mount(root, app) {
  const form = root.querySelector('#player-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const btn = form.querySelector('button');
    btn.disabled = true;
    const out = await app.send({ action: 'addPlayer', name: String(fd.get('name') ?? ''), guest: fd.get('guest') === 'on' });
    btn.disabled = false;
    if (out) app.toast(`${out.result.name} さんを追加しました`);
  });

  root.querySelectorAll('[data-guest]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      cb.disabled = true;
      const out = await app.send({ action: 'setGuest', name: cb.dataset.guest, guest: cb.checked });
      if (!out) { cb.checked = !cb.checked; cb.disabled = false; }
    });
  });

  root.querySelector('[data-act="copy-invite"]')?.addEventListener('click', async () => {
    const link = inviteLink(window.location.href, app.state.source.url);
    try {
      await navigator.clipboard.writeText(link);
      app.toast('招待リンクをコピーしました');
    } catch {
      window.prompt('この招待リンクをコピーしてください', link);
    }
  });
  root.querySelector('[data-act="forget"]')?.addEventListener('click', () => {
    if (window.confirm('このブラウザから GAS の URL を消しますか？（データは消えません）')) app.forgetApiUrl();
  });
  root.querySelector('[data-act="reset-local"]')?.addEventListener('click', () => {
    if (window.confirm('このブラウザで行った変更（記録・修正・削除・参加者の追加）を消して、CSV の内容に戻しますか？')) app.resetLocal();
  });
  root.querySelector('#api-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const url = String(new FormData(e.target).get('url') ?? '').trim();
    if (!isGasUrl(url)) {
      app.toast('URL の形が違います（https://script.google.com/macros/s/…/exec）', 'error');
      return;
    }
    app.useApiUrl(url);
  });
}
