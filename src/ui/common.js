// 画面で共通に使う表示
import { html, raw } from './html.js';
import { formatScore, formatTenths, formatRate } from '../logic/index.js';
import { routeHash } from './router.js';

/** スコア（+52.5 / -46.0）。正負でクラスを付ける（色だけに頼らず符号も付ける） */
export function score(tenths) {
  if (tenths === null || tenths === undefined) return html`<span class="num">-</span>`;
  const cls = tenths > 0 ? 'num pos' : tenths < 0 ? 'num neg' : 'num';
  return html`<span class="${cls}">${formatScore(tenths)}</span>`;
}

export const rankText = (tenths) => (tenths === null ? '-' : `${formatTenths(tenths)}位`);
export const rate = (r) => formatRate(r);

export function link(route, query, label, cls = '') {
  return html`<a href="${routeHash(route, query)}"${cls ? raw(` class="${cls}"`) : ''}>${label}</a>`;
}

/** 名前（ゲストなら印を付ける） */
export function playerName(name, guest) {
  return guest ? html`${name}<span class="tag" title="ゲスト">ゲスト</span>` : html`${name}`;
}

/** 何もないときの表示 */
export function empty(message, action = '') {
  return html`<div class="empty"><p>${message}</p>${action}</div>`;
}

/** 'YYYY/MM/DD' ↔ <input type="date"> の 'YYYY-MM-DD' */
export const toInputDate = (d) => (d || '').replace(/\//g, '-');
export const fromInputDate = (d) => (d || '').replace(/-/g, '/');

/** ランキングの順位の印：1〜3位は色付き、4位以下は目立たない色（1対局の4位と見分けるため） */
export const standingClass = (rank) => (rank <= 3 ? `rank-${rank}` : 'rank-other');

/** 順位表（順位・名前・スコア） */
export function rankingTable(rows, { caption, valueLabel = '合計', guestOf = () => false, showCount = false } = {}) {
  if (!rows.length) return empty('まだ対局がありません');
  return html`
    <table class="table ranking">
      ${caption ? html`<caption>${caption}</caption>` : ''}
      <thead><tr><th class="c-rank">順位</th><th>名前</th>${showCount ? html`<th class="r">対局数</th>` : ''}<th class="r">${valueLabel}</th></tr></thead>
      <tbody>
        ${rows.map((r) => html`<tr>
          <td class="c-rank"><span class="rank ${standingClass(r.rank)}">${r.rank}</span></td>
          <td>${link('personal', { name: r.name }, playerName(r.name, guestOf(r.name)))}</td>
          ${showCount ? html`<td class="r num">${r.count}</td>` : ''}
          <td class="r">${score(r.tenths)}</td>
        </tr>`)}
      </tbody>
    </table>`;
}

/** 期間の選択肢（新しい順）。withAll なら先頭に「全期間」 */
export function termOptions(terms, { withAll = true, allLabel = '全期間' } = {}) {
  const list = [...terms].reverse().map((t) => ({ value: t, label: t.replace('_', ' ') }));
  return withAll ? [{ value: 'all', label: allLabel }, ...list] : list;
}
