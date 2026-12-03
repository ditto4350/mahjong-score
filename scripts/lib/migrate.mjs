// 移行用CSVの形（export-csv.mjs とテストで使う）

/** 新シートの列（GAS とアプリもこの名前で読む） */
export const GAME_COLUMNS = [
  'id', 'timestamp', 'date',
  'name1', 'name2', 'name3', 'name4',
  'point1', 'point2', 'point3', 'point4',
  'deleted',
];
export const PLAYER_COLUMNS = ['name', 'guest'];

/** CSV の1つの値（カンマ・引用符・改行を含むときは "" で囲む） */
export function csvValue(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** header が null なら見出し行なし（既存のシートに行を追加するとき） */
export function toCsv(header, rows) {
  return [...(header ? [header] : []), ...rows].map((r) => r.map(csvValue).join(',')).join('\r\n') + '\r\n';
}

/** 元のシートの対局 → 新シートの1行（対局日は入力日時の日付） */
export function migrateGame(g) {
  return { ...g, date: g.timestamp.slice(0, 10).replace(/-/g, '/') };
}

export function gameRow(g) {
  return [g.id, g.timestamp, g.date, ...g.names, ...g.points, g.deleted ? 'TRUE' : 'FALSE'];
}

export function playerRow(p) {
  return [p.name, p.guest ? 'TRUE' : 'FALSE'];
}
