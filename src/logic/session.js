// セッション（同じ日に同じ4人で打った対局のまとまり）（SPEC 3-1）
import { activeGames, dateOf } from './games.js';
import { gameScores, sumTenths } from './score.js';
import { rankByValue } from './ranking.js';

/** 4人の顔ぶれのキー（名前を並べ替えて連結したもの） */
export function memberKey(names) {
  return names.slice().sort().join('\u0000');
}

/**
 * 対局をセッションに分ける。
 * 同じ日に違う顔ぶれのグループが2つ以上ある日は `YYYY/MM/DD_1`, `_2` …
 * （番号は、その日にそのグループの最初の対局が入力された順）
 *
 * @param {object[]} games
 * @param {{dateKey?: 'date'|'timestamp'}} [opts]
 * @returns {{
 *   name: string, date: string, members: string[], games: object[]
 * }[]} 日付の古い順。members は最初の対局の順位順、games は入力日時の順
 */
export function buildSessions(games, { dateKey = 'date' } = {}) {
  const byDate = new Map(); // date -> Map(memberKey -> session)
  for (const game of activeGames(games, dateKey)) {
    const date = dateOf(game, dateKey);
    if (!byDate.has(date)) byDate.set(date, new Map());
    const groups = byDate.get(date);
    const key = memberKey(game.names);
    if (!groups.has(key)) {
      groups.set(key, { name: '', date, members: game.names.slice(), games: [] });
    }
    groups.get(key).games.push(game);
  }

  const sessions = [];
  for (const [date, groups] of byDate) {
    const list = [...groups.values()];
    list.forEach((s, i) => {
      s.name = list.length > 1 ? `${date}_${i + 1}` : date;
      sessions.push(s);
    });
  }
  return sessions;
}

/** 対局 id → セッション名 */
export function sessionNameMap(sessions) {
  const map = new Map();
  for (const s of sessions) for (const g of s.games) map.set(g.id, s.name);
  return map;
}

/** 'YYYY/MM/DD' または 'YYYY/MM/DD_2' → 「YYYY年M月D日の戦績」 */
export function sessionTitle(sessionName) {
  const [y, m, d] = sessionName.slice(0, 10).split('/').map(Number);
  return `${y}年${m}月${d}日の戦績`;
}

/**
 * 戦績画面（SPEC 4-1）の表
 * @returns {{
 *   title: string,
 *   members: string[],
 *   rounds: {round: number, game: object, tenths: number[]}[],  // tenths は members の順
 *   totals: number[],                                            // members の順
 *   standings: {rank: number, name: string, tenths: number}[],   // 合計の順位表
 *   flow: {round: number, cumulative: number[]}[],               // その日の流れ（累計）
 * }}
 */
export function sessionTable(session) {
  const { members } = session;
  const rounds = session.games.map((game, i) => {
    const byName = new Map(gameScores(game).map((s) => [s.name, s.tenths]));
    return { round: i + 1, game, tenths: members.map((m) => byName.get(m)) };
  });
  const totals = members.map((_, j) => sumTenths(rounds.map((r) => r.tenths[j])));

  const standings = rankByValue(
    members.map((name, j) => ({ name, value: totals[j] })),
  ).map((e) => ({ rank: e.rank, name: e.name, tenths: e.value }));

  const running = members.map(() => 0);
  const flow = rounds.map((r) => {
    r.tenths.forEach((t, j) => (running[j] += t));
    return { round: r.round, cumulative: running.slice() };
  });

  return { title: sessionTitle(session.name), members, rounds, totals, standings, flow };
}
