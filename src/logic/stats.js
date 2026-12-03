// 参加者ごとの集計（SPEC 3-3、4-2、4-3、4-4、4-7）
import { activeGames, dateOf, rankIn } from './games.js';
import { scoreTenths, sumTenths } from './score.js';
import { buildSessions, sessionNameMap } from './session.js';
import { termOf } from './term.js';
import { rankByValue } from './ranking.js';

/**
 * 期間で絞り込むかどうか
 * @param {string|null|undefined} term '2026_下半期' など。null/undefined/'all' なら全期間
 */
export function inTerm(game, term, dateKey = 'date') {
  if (!term || term === 'all') return true;
  return termOf(dateOf(game, dateKey)) === term;
}

/** 対局に出てくる名前を、参加者一覧の順 → 一覧にない名前は初めて出た順、で返す */
export function participantNames(games, players = []) {
  const seen = new Set();
  for (const g of games) for (const n of g.names) seen.add(n);
  const ordered = players.map((p) => p.name).filter((n) => seen.has(n));
  for (const n of seen) if (!ordered.includes(n)) ordered.push(n);
  return ordered;
}

/**
 * 割り算の結果を 0.1 単位で切り上げた値を、10倍の整数で返す（整数だけで計算する）
 * 例：123 / 54 = 2.277… → 23（= 2.3）
 */
export function ceilTenthsOfRatio(numerator, denominator) {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || numerator < 0 || denominator <= 0) {
    throw new RangeError(`0 以上の整数 ÷ 正の整数 のみ: ${numerator} / ${denominator}`);
  }
  // 整数どうしの計算なので、2.3 ちょうどが 2.4 に切り上がるような誤差は出ない
  return Math.floor((numerator * 10 + denominator - 1) / denominator);
}

/**
 * 割り算の結果を 0.1 単位で四捨五入した値を、10倍の整数で返す（0 から遠い方へ丸める）
 * tenths の合計 ÷ 回数 → 0.1点単位の平均スコア に使う
 */
export function roundRatio(numerator, denominator) {
  const sign = Math.sign(numerator) * Math.sign(denominator);
  const n = Math.abs(numerator);
  const d = Math.abs(denominator);
  return sign * Math.floor((2 * n + d) / (2 * d)) || 0;
}

/**
 * 1人の成績（SPEC 4-2、4-7 個人成績の詳細）
 * @param {object[]} games すべての対局（削除済みを含んでよい）
 * @param {string} name
 * @param {{dateKey?: 'date'|'timestamp', term?: string|null}} [opts]
 */
export function playerStats(games, name, { dateKey = 'date', term = null } = {}) {
  const sessions = buildSessions(games, { dateKey });
  const sessionOf = sessionNameMap(sessions);

  const history = [];
  for (const game of activeGames(games, dateKey)) {
    if (!inTerm(game, term, dateKey)) continue;
    const rank = rankIn(game, name);
    if (!rank) continue;
    history.push({
      no: history.length + 1,
      gameId: game.id,
      session: sessionOf.get(game.id),
      date: dateOf(game, dateKey),
      rank,
      point: game.points[rank - 1],
      tenths: scoreTenths(rank, game.points[rank - 1]),
    });
  }

  const count = history.length;
  const rankCounts = [0, 0, 0, 0];
  for (const h of history) rankCounts[h.rank - 1]++;
  const totalTenths = sumTenths(history.map((h) => h.tenths));
  const scores = history.map((h) => h.tenths);

  return {
    name,
    count,
    totalTenths,
    history,
    rankCounts,
    /** 平均順位（0.1 単位で切り上げ、10倍の整数。例：23 = 2.3位）。参加 0 回なら null */
    avgRankTenths: count ? ceilTenthsOfRatio(sumTenths(history.map((h) => h.rank)), count) : null,
    /** 1〜4位の率（0〜1） */
    rankRates: rankCounts.map((c) => (count ? c / count : 0)),
    /** 連対率（1位＋2位） */
    rentaiRate: count ? (rankCounts[0] + rankCounts[1]) / count : 0,
    /** ラス回避率（4位以外） */
    lastAvoidRate: count ? (count - rankCounts[3]) / count : 0,
    /** 1対局あたりの平均スコア（0.1点単位で四捨五入した整数） */
    avgTenths: count ? roundRatio(totalTenths, count) : null,
    maxTenths: count ? Math.max(...scores) : null,
    minTenths: count ? Math.min(...scores) : null,
  };
}

/**
 * 全員の集計値（参加数、通算スコア、期間スコア、通算順位）（SPEC 3-3）
 * 対局に1回でも出た人だけを返す（SPEC 5-5：参加者全員が対象。参加 0 回の人は出さない）
 * @param {{dateKey?: 'date'|'timestamp', term?: string|null}} [opts]
 * @returns {{name, guest, count, totalTenths, termCount, termTenths, totalRank}[]}
 */
export function summarize(games, players = [], { dateKey = 'date', term = null } = {}) {
  const active = activeGames(games, dateKey);
  const guestOf = new Map(players.map((p) => [p.name, !!p.guest]));
  const rows = participantNames(active, players).map((name) => ({
    name,
    guest: guestOf.get(name) ?? false,
    count: 0,
    totalTenths: 0,
    termCount: 0,
    termTenths: 0,
  }));
  const byName = new Map(rows.map((r) => [r.name, r]));

  for (const game of active) {
    const inT = inTerm(game, term, dateKey);
    game.names.forEach((n, i) => {
      const r = byName.get(n);
      const t = scoreTenths(i + 1, game.points[i]);
      r.count++;
      r.totalTenths += t;
      if (inT) {
        r.termCount++;
        r.termTenths += t;
      }
    });
  }

  const ranked = rankByValue(rows.map((r) => ({ name: r.name, value: r.totalTenths })));
  const rankOf = new Map(ranked.map((e) => [e.name, e.rank]));
  return rows.map((r) => ({ ...r, totalRank: rankOf.get(r.name) }));
}

/**
 * 通算ランキング（SPEC 4-4）
 * @param {{memberOnly?: boolean, dateKey?: string}} [opts] memberOnly=true ならゲストを除く
 * @returns {{rank: number, name: string, guest: boolean, count: number, tenths: number}[]}
 */
export function totalRanking(games, players = [], { memberOnly = false, dateKey = 'date' } = {}) {
  const rows = summarize(games, players, { dateKey }).filter((r) => !memberOnly || !r.guest);
  return rankByValue(rows.map((r) => ({ name: r.name, guest: r.guest, count: r.count, value: r.totalTenths })))
    .map(({ value, ...e }) => ({ ...e, tenths: value }));
}

/**
 * 期間別ランキング（SPEC 4-3）。その期間に1回以上参加した人だけを出す
 * @param {{memberOnly?: boolean, dateKey?: string}} [opts]
 */
export function termRanking(games, players = [], term, { memberOnly = false, dateKey = 'date' } = {}) {
  const rows = summarize(games, players, { dateKey, term })
    .filter((r) => r.termCount > 0)
    .filter((r) => !memberOnly || !r.guest);
  return rankByValue(rows.map((r) => ({ name: r.name, guest: r.guest, count: r.termCount, value: r.termTenths })))
    .map(({ value, ...e }) => ({ ...e, tenths: value }));
}
