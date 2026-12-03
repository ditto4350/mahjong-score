// ランキング（SPEC 3-3、4-3、4-4）
// 順位は Excel / Googleスプレッドシートの RANK と同じ：
// 同じ値なら同じ順位、その次の順位は人数分とばす（例：1, 2, 2, 4）

/**
 * 値の大きい順に並べて順位を付ける。同じ値の人どうしは元の並びのまま。
 * @template T
 * @param {(T & {value: number})[]} entries
 * @returns {(T & {value: number, rank: number})[]}
 */
export function rankByValue(entries) {
  const sorted = entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.value - a.e.value || a.i - b.i)
    .map(({ e }) => e);
  return sorted.map((e) => ({
    ...e,
    rank: 1 + sorted.filter((o) => o.value > e.value).length,
  }));
}
