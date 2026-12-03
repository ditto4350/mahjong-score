// 元のスプレッドシート（private/ の xlsx）を読み込む
// 照合テスト（tests/verify-original.test.js）と移行用CSVの出力（②）で使う。
// ※ 読み込んだ名前や戦績はコミットしないこと
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_XLSX = path.join(ROOT, 'private', 'score.xlsx');

export const SHEET_GAMES = 'フォームの回答 1';
export const SHEET_PLAYERS = '【入力】参加者';

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** 0始まりの行・列 → 'A1' 形式 */
export const addr = (r, c) => XLSX.utils.encode_cell({ r, c });

/** 元のシートの小数（12.399999… など）→ 0.1点単位の整数 */
export const toTenths = (v) => Math.round(v * 10);

/**
 * スプレッドシートの日付シリアル値（1899/12/30 からの日数）を、
 * 時差の変換をせずにそのままの日時（壁時計の時刻）として分解する
 */
export function serialToParts(serial) {
  const ms = Math.round((serial - 25569) * 86400000);
  const d = new Date(ms);
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds(),
  };
}

/** シリアル値 → 'YYYY-MM-DD HH:mm:ss' */
export function serialToTimestamp(serial) {
  const p = serialToParts(serial);
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
}

/** シリアル値 → 'YYYY/MM/DD' */
export function serialToDate(serial) {
  const p = serialToParts(Math.floor(serial));
  return `${p.y}/${pad(p.m)}/${pad(p.d)}`;
}

/** 入力日時 'YYYY-MM-DD HH:mm:ss' → id 'yyyyMMddHHmmss'（重なったら -2, -3 …） */
export function makeIds(timestamps) {
  const used = new Map();
  return timestamps.map((ts) => {
    const base = ts.replace(/\D/g, '');
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}

export function hasOriginal(file = DEFAULT_XLSX) {
  return existsSync(file);
}

/**
 * @returns {{
 *   games: object[],        // src/logic/games.js の形
 *   players: {name: string, guest: boolean}[],
 *   rows: {row: number, timestampSerial: number}[], // games と同じ順。元のシートの行番号
 *   cell: (sheet: string, addr: string) => any,     // 元のシートのセルの値
 *   sheetRows: (sheet: string) => any[][],
 * }}
 */
export function loadOriginal(file = DEFAULT_XLSX) {
  const wb = XLSX.read(readFileSync(file));
  const sheetRows = (name) => {
    const ws = wb.Sheets[name];
    if (!ws) throw new Error(`シートが見つかりません: ${name}`);
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  };
  const cell = (sheet, addr) => wb.Sheets[sheet]?.[addr]?.v ?? null;

  // 対局（A:タイムスタンプ B:日付 C〜F:1〜4位 G〜J:得点）
  const raw = sheetRows(SHEET_GAMES)
    .map((r, i) => ({ r, row: i + 1 }))
    .slice(1)
    .filter(({ r }) => typeof r[0] === 'number');
  const timestamps = raw.map(({ r }) => serialToTimestamp(r[0]));
  const ids = makeIds(timestamps);
  const games = raw.map(({ r }, i) => ({
    id: ids[i],
    timestamp: timestamps[i],
    date: serialToDate(r[1]),
    names: r.slice(2, 6).map((n) => String(n).trim()),
    points: r.slice(6, 10),
    deleted: false,
  }));
  const rows = raw.map(({ r, row }) => ({ row, timestampSerial: r[0] }));

  // 参加者（A:名前 B:ゲスト）
  const players = sheetRows(SHEET_PLAYERS)
    .slice(1)
    .filter((r) => r[0] !== null && String(r[0]).trim() !== '')
    .map((r) => ({ name: String(r[0]).trim(), guest: r[1] === true }));

  return { games, players, rows, cell, sheetRows };
}
