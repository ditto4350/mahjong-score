// テスト用の架空データ（実在の名前は使わない）
let seq = 0;
export function game(date, names, points, { timestamp, deleted = false, id } = {}) {
  seq++;
  const ts = timestamp ?? `${date.replace(/\//g, '-')} 20:${String(seq % 60).padStart(2, '0')}:00`;
  return { id: id ?? `g${String(seq).padStart(4, '0')}`, timestamp: ts, date, names, points, deleted };
}
export const P = ['A', 'B', 'C', 'D', 'E', 'F'];
export const players = [
  { name: 'A', guest: false },
  { name: 'B', guest: false },
  { name: 'C', guest: false },
  { name: 'D', guest: false },
  { name: 'E', guest: true },
  { name: 'F', guest: false },
];
