// HTML を組み立てる道具
// 名前などは URL を知っている誰でも書き込めるので、埋め込む値は必ずエスケープする。
//   html`<td>${name}</td>`        … ${} の中は自動でエスケープ
//   html`<ul>${items.map(...)}</ul>` … 配列はつなげる（中身が html`` ならそのまま）
//   raw('<b>…</b>')               … エスケープしない（自分で書いた固定の HTML だけに使う）

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

export function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function raw(value) {
  return new SafeHtml(String(value));
}

function render(v) {
  if (v instanceof SafeHtml) return v.value;
  if (Array.isArray(v)) return v.map(render).join('');
  if (v === null || v === undefined || v === false) return '';
  return escapeHtml(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += render(v) + strings[i + 1];
  });
  return new SafeHtml(out);
}

/** <option> の並び。selected の値に selected を付ける */
export function options(list, selected) {
  return list.map(({ value, label, disabled }) => html`<option value="${value}"${value === selected ? raw(' selected') : ''}${disabled ? raw(' disabled') : ''}>${label}</option>`);
}
