// 表示用の整形
export { formatScore } from './score.js';

/** 10倍の整数（例：23）→ "2.3" */
export function formatTenths(tenths) {
  if (tenths === null || tenths === undefined) return '-';
  const abs = Math.abs(tenths);
  return `${tenths < 0 ? '-' : ''}${Math.floor(abs / 10)}.${abs % 10}`;
}

/** 率（0〜1）→ "33.3%"（小数第1位で四捨五入） */
export function formatRate(rate) {
  const permille = Math.round(rate * 1000);
  return `${Math.floor(permille / 10)}.${permille % 10}%`;
}
