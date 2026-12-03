// 期間（term）（SPEC 3-2）
// `年_上半期`（1〜6月）、`年_下半期`（7〜12月）

/** 'YYYY/MM/DD' → 'YYYY_上半期' / 'YYYY_下半期' */
export function termOf(date) {
  const m = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`日付の形が正しくありません: ${date}`);
  const month = Number(m[2]);
  return `${m[1]}_${month <= 6 ? '上半期' : '下半期'}`;
}

/** 期間を古い順に並べるための比較 */
export function compareTerms(a, b) {
  return a < b ? -1 : a > b ? 1 : 0; // '2025_上半期' < '2025_下半期'（「上」< 「下」）
}

/** 日付の一覧に出てくる期間を、古い順に重複なく返す */
export function listTerms(dates) {
  return [...new Set(dates.map(termOf))].sort(compareTerms);
}
