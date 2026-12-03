// 入力チェック（SPEC 4-5、4-6）
// errors   … 保存できない（直してもらう）
// warnings … 保存はできるが確認を出す（元のシートの移行データにもある）
import { POINT_TOTAL } from './score.js';

const DATE_RE = /^\d{4}\/\d{2}\/\d{2}$/;

/** 'YYYY/MM/DD' が実在する日付か */
export function isValidDate(date) {
  if (!DATE_RE.test(date)) return false;
  const [y, m, d] = date.split('/').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** 警告の種類 */
export const WARNING = Object.freeze({
  SUM: 'sum',     // 4人の得点の合計が 1000 でない
  ORDER: 'order', // 得点の大きい順と順位が合っていない
});

/**
 * 警告（入力ミスの疑い）だけを調べる
 * @param {{points: number[]}} game
 * @returns {{code: string, message: string}[]}
 */
export function gameWarnings(game) {
  const warnings = [];
  const { points } = game;
  if (points.every(Number.isFinite)) {
    const sum = points.reduce((a, b) => a + b, 0);
    if (sum !== POINT_TOTAL) {
      warnings.push({
        code: WARNING.SUM,
        message: `4人の得点の合計が ${sum} です（${POINT_TOTAL} になるはずです）`,
      });
    }
    // 同点は「入力された順位を優先」するので警告しない（SPEC 5-4）
    const bad = [];
    for (let i = 1; i < points.length; i++) {
      if (points[i] > points[i - 1]) bad.push(`${i}位（${points[i - 1]}）より ${i + 1}位（${points[i]}）の得点が大きい`);
    }
    if (bad.length) {
      warnings.push({ code: WARNING.ORDER, message: `得点の大きい順と順位が合っていません：${bad.join('、')}` });
    }
  }
  return warnings;
}

/**
 * 入力画面・修正画面のチェック
 * @param {{date: string, names: string[], points: (number|string|null)[]}} input
 * @param {{name: string}[]} [players] 渡すと、一覧にない名前をエラーにする
 * @returns {{ok: boolean, errors: string[], warnings: {code: string, message: string}[]}}
 */
export function validateGame(input, players = null) {
  const errors = [];
  const { date, names = [], points = [] } = input;

  if (!date || !isValidDate(date)) errors.push('日付を YYYY/MM/DD の形で入力してください');

  if (names.length !== 4 || points.length !== 4) {
    errors.push('1位〜4位の名前と得点をすべて入力してください');
    return { ok: false, errors, warnings: [] };
  }

  names.forEach((n, i) => {
    if (!n || !String(n).trim()) errors.push(`${i + 1}位の名前を選んでください`);
  });
  const filled = names.filter((n) => n && String(n).trim());
  const dup = [...new Set(filled.filter((n, i) => filled.indexOf(n) !== i))];
  if (dup.length) errors.push(`同じ人が2回選ばれています：${dup.join('、')}`);

  if (players) {
    const known = new Set(players.map((p) => p.name));
    const unknown = filled.filter((n) => !known.has(n));
    if (unknown.length) errors.push(`参加者一覧にない名前です：${unknown.join('、')}`);
  }

  points.forEach((p, i) => {
    if (p === null || p === undefined || p === '') errors.push(`${i + 1}位の得点を入力してください`);
    else if (typeof p !== 'number' || !Number.isInteger(p)) errors.push(`${i + 1}位の得点は整数で入力してください（32,000点 → 320）`);
  });

  const warnings = errors.length ? [] : gameWarnings({ points });
  return { ok: errors.length === 0, errors, warnings };
}

/**
 * 入力ミスの疑いがある対局（SPEC 4-6）。削除済みは除く。新しい順
 * @returns {{game: object, warnings: {code: string, message: string}[]}[]}
 */
export function suspiciousGames(games) {
  return games
    .filter((g) => !g.deleted)
    .map((game) => ({ game, warnings: gameWarnings(game) }))
    .filter((x) => x.warnings.length)
    .sort((a, b) => (a.game.timestamp < b.game.timestamp ? 1 : a.game.timestamp > b.game.timestamp ? -1 : 0));
}
