// 対局データの共通処理
//
// 対局（game）の形：
//   {
//     id: string,
//     timestamp: 'YYYY-MM-DD HH:mm:ss',  // 入力日時（日本時間）
//     date: 'YYYY/MM/DD',                // 対局日
//     names: [1位, 2位, 3位, 4位],
//     points: [1位, 2位, 3位, 4位],       // 入力値（素点 / 100）
//     deleted: boolean,                  // 削除フラグ
//   }

/**
 * 集計に使う日付の選び方（SPEC 5-2）
 * - 'date'      … 対局日（日付欄）。アプリの標準
 * - 'timestamp' … 入力日時の日付。元のシートと同じやり方（照合テスト用）
 */
export const DATE_KEYS = Object.freeze(['date', 'timestamp']);

/** 対局の集計用の日付 'YYYY/MM/DD' */
export function dateOf(game, dateKey = 'date') {
  if (dateKey === 'timestamp') return game.timestamp.slice(0, 10).replace(/-/g, '/');
  if (dateKey === 'date') return game.date;
  throw new RangeError(`dateKey は 'date' か 'timestamp' です: ${dateKey}`);
}

/** 入力日時の順に並べる（同じなら id の順） */
export function compareGames(a, b) {
  if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

/**
 * 集計の対象にする対局（削除フラグが立っていないもの）を、
 * 集計用の日付 → 入力日時の順に並べて返す。
 */
export function activeGames(games, dateKey = 'date') {
  return games
    .filter((g) => !g.deleted)
    .slice()
    .sort((a, b) => {
      const da = dateOf(a, dateKey);
      const db = dateOf(b, dateKey);
      if (da !== db) return da < db ? -1 : 1;
      return compareGames(a, b);
    });
}

/** その対局での順位（参加していなければ 0） */
export function rankIn(game, name) {
  return game.names.indexOf(name) + 1;
}
