// スコア計算（SPEC 2章）
// 25,000点持ち・30,000点返し、ウマ 10-30、オカ +20
//
// 浮動小数点の誤差（12.399999… など）を出さないため、
// スコアは「0.1点単位の整数（tenths）」で計算・合計し、表示のときだけ小数にする。
//   入力値 p（素点 / 100）に対し、スコア = p/10 - 30 + ウマ・オカ
//   → tenths = p - 300 + ウマ・オカ × 10

/** 順位ごとのウマ・オカ（1位はウマ +30 とオカ +20） */
export const UMA_OKA = Object.freeze([50, 10, -10, -30]);

/** 入力値の合計の基準（素点 100,000点） */
export const POINT_TOTAL = 1000;

/**
 * 1人分のスコアを 0.1点単位の整数で返す。
 * @param {number} rank 1〜4
 * @param {number} p 入力値（例：32,000点 → 320）。整数であること
 * @returns {number} 例：rank=1, p=325 → 525（= +52.5）
 */
export function scoreTenths(rank, p) {
  if (!(rank >= 1 && rank <= 4) || !Number.isInteger(rank)) {
    throw new RangeError(`順位は1〜4の整数です: ${rank}`);
  }
  if (!Number.isInteger(p)) {
    throw new TypeError(`得点は整数で入力してください: ${p}`);
  }
  return p - 300 + UMA_OKA[rank - 1] * 10;
}

/** 0.1点単位の整数を数値（小数第1位まで）に戻す */
export function tenthsToNumber(tenths) {
  return tenths / 10;
}

/**
 * 1対局の4人分のスコアを返す。
 * @param {{names: string[], points: number[]}} game names/points は 1位〜4位の順
 * @returns {{name: string, rank: number, point: number, tenths: number}[]}
 */
export function gameScores(game) {
  return game.names.map((name, i) => ({
    name,
    rank: i + 1,
    point: game.points[i],
    tenths: scoreTenths(i + 1, game.points[i]),
  }));
}

/**
 * 0.1点単位の整数をスコアの表示用文字列にする。
 * @param {number} tenths
 * @param {{sign?: boolean}} [opts] sign=true（既定）なら正の数に + を付ける
 * @returns {string} 例：525 → "+52.5"、-465 → "-46.5"、0 → "0.0"
 */
export function formatScore(tenths, { sign = true } = {}) {
  if (!Number.isInteger(tenths)) {
    throw new TypeError(`0.1点単位の整数ではありません: ${tenths}`);
  }
  const abs = Math.abs(tenths);
  const body = `${Math.floor(abs / 10)}.${abs % 10}`;
  if (tenths < 0) return `-${body}`;
  if (tenths > 0 && sign) return `+${body}`;
  return body;
}

/** 合計（0.1点単位の整数のまま足す） */
export function sumTenths(list) {
  return list.reduce((a, b) => a + b, 0);
}
