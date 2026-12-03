// ローカルモード（CSV を読み込んで動かすとき）の書き込み処理
// gas/Code.gs の doPost と同じ動きをブラウザの中で行う（保存先はこのブラウザの localStorage）
import { validateGame } from '../logic/validate.js';

export const MAX_NAME_LENGTH = 20;
export const MAX_ABS_POINT = 2000;

/** 画面にそのまま出してよいエラー */
export class UserError extends Error {}

const pad = (n) => String(n).padStart(2, '0');

/** 日本時間の 'YYYY-MM-DD HH:mm:ss' */
export function jstTimestamp(date) {
  const d = new Date(date.getTime() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} `
    + `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** 日本時間の今日 'YYYY/MM/DD' */
export function jstToday(date = new Date()) {
  return jstTimestamp(date).slice(0, 10).replace(/-/g, '/');
}

/** id は入力日時の yyyyMMddHHmmss。重なったら -2, -3 … */
export function newId(date, games) {
  const base = jstTimestamp(date).replace(/\D/g, '');
  const used = new Set(games.map((g) => g.id));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

function cleanGame(input, players) {
  if (!input || typeof input !== 'object') throw new UserError('対局の内容を指定してください');
  const game = {
    date: input.date,
    names: Array.isArray(input.names) ? input.names.map((n) => (typeof n === 'string' ? n.trim() : '')) : input.names,
    points: input.points,
  };
  const v = validateGame(game, players);
  if (!v.ok) throw new UserError(v.errors[0]);
  game.points.forEach((p, i) => {
    if (Math.abs(p) > MAX_ABS_POINT) throw new UserError(`${i + 1}位の得点が大きすぎます`);
  });
  return game;
}

export function cleanName(name) {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean) throw new UserError('名前を入力してください');
  if (clean.length > MAX_NAME_LENGTH) throw new UserError(`名前は${MAX_NAME_LENGTH}文字までにしてください`);
  if (/^[=+\-@]/.test(clean)) throw new UserError('名前の最初に = + - @ は使えません');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(clean)) throw new UserError('名前に使えない文字が入っています');
  return clean;
}

function findGameIndex(games, id) {
  if (typeof id !== 'string' || !id) throw new UserError('対局の id を指定してください');
  const i = games.findIndex((g) => g.id === id);
  if (i < 0) throw new UserError('対局が見つかりません（ほかの人が直した可能性があります。画面を更新してください）');
  return i;
}

/**
 * 書き込みを1件行う（元のデータは変えず、新しいデータを返す）
 * @param {{games: object[], players: object[]}} data
 * @param {object} body gas/Code.gs の doPost と同じ形
 * @param {{now?: Date}} [opts]
 * @returns {{result: object, data: {games: object[], players: object[]}}}
 */
export function applyAction(data, body, { now = new Date() } = {}) {
  const games = data.games.map((g) => ({ ...g, names: [...g.names], points: [...g.points] }));
  const players = data.players.map((p) => ({ ...p }));
  let result;

  switch (body?.action) {
    case 'addGame': {
      const g = cleanGame(body.game, players);
      const id = newId(now, games);
      games.push({ id, timestamp: jstTimestamp(now), date: g.date, names: g.names, points: g.points, deleted: false });
      result = { id };
      break;
    }
    case 'updateGame': {
      const g = cleanGame(body.game, players);
      const i = findGameIndex(games, body.id);
      games[i] = { ...games[i], date: g.date, names: g.names, points: g.points };
      result = { id: body.id };
      break;
    }
    case 'deleteGame':
    case 'restoreGame': {
      const i = findGameIndex(games, body.id);
      games[i].deleted = body.action === 'deleteGame';
      result = { id: body.id, deleted: games[i].deleted };
      break;
    }
    case 'addPlayer': {
      const name = cleanName(body.name);
      if (typeof body.guest !== 'boolean') throw new UserError('ゲストかどうかを指定してください');
      if (players.some((p) => p.name === name)) throw new UserError(`同じ名前の参加者がいます：${name}`);
      players.push({ name, guest: body.guest });
      result = { name, guest: body.guest };
      break;
    }
    case 'setGuest': {
      if (typeof body.guest !== 'boolean') throw new UserError('ゲストかどうかを指定してください');
      const p = players.find((x) => x.name === body.name);
      if (!p) throw new UserError(`参加者が見つかりません：${body.name}`);
      p.guest = body.guest;
      result = { name: p.name, guest: p.guest };
      break;
    }
    default:
      throw new UserError(`知らない操作です：${body?.action}`);
  }
  return { result, data: { games, players } };
}
