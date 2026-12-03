// 新シートの形の CSV（private/games.csv・players.csv）を読む
// 列名は scripts/lib/migrate.mjs・gas/Code.gs と同じ

export const GAME_COLUMNS = Object.freeze([
  'id', 'timestamp', 'date', 'name1', 'name2', 'name3', 'name4',
  'point1', 'point2', 'point3', 'point4', 'deleted',
]);
export const PLAYER_COLUMNS = Object.freeze(['name', 'guest']);

/** CSV を行の配列にする（"" で囲んだ値、"" のエスケープ、CRLF、先頭の BOM に対応） */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let v = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { v += '"'; i++; }
      else if (c === '"') quoted = false;
      else v += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(v); v = ''; }
    else if (c === '\r') continue;
    else if (c === '\n') { row.push(v); rows.push(row); row = []; v = ''; }
    else v += c;
  }
  if (v !== '' || row.length) { row.push(v); rows.push(row); }
  return rows;
}

const toBool = (v) => v === true || String(v).trim().toUpperCase() === 'TRUE';

/** 列名の行を見て、1行をオブジェクトにする */
function toObjects(rows, columns, label) {
  if (!rows.length) throw new Error(`${label} が空です`);
  const header = rows[0].map((h) => h.trim());
  const idx = columns.map((c) => header.indexOf(c));
  const missing = columns.filter((_, i) => idx[i] < 0);
  if (missing.length) throw new Error(`${label} の列が足りません：${missing.join(', ')}`);
  return rows.slice(1)
    .filter((r) => r.some((v) => v.trim() !== ''))
    .map((r) => Object.fromEntries(columns.map((c, i) => [c, (r[idx[i]] ?? '').trim()])));
}

/** games.csv の中身 → 対局の配列（src/logic/games.js の形） */
export function parseGamesCsv(text) {
  return toObjects(parseCsv(text), GAME_COLUMNS, 'games.csv').map((o) => ({
    id: o.id,
    timestamp: o.timestamp,
    date: o.date,
    names: [o.name1, o.name2, o.name3, o.name4],
    points: [o.point1, o.point2, o.point3, o.point4].map(Number),
    deleted: toBool(o.deleted),
  }));
}

/** players.csv の中身 → 参加者の配列 */
export function parsePlayersCsv(text) {
  return toObjects(parseCsv(text), PLAYER_COLUMNS, 'players.csv').map((o) => ({
    name: o.name,
    guest: toBool(o.guest),
  }));
}
