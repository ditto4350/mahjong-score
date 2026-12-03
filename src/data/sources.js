// データの読み書き先
//
// - GAS モード  … 公開した GAS（ウェブアプリ）の URL に読み書きする（本番）
// - ローカルモード … private/ の CSV を読み込み、変更はこのブラウザ（localStorage）にだけ保存する
//                   （GAS をデプロイする前に、手元で画面を確かめるためのもの）
//
// どちらも同じ形で使える：
//   const source = createGasSource(url) / createLocalSource()
//   const data = await source.load()          // { games, players }
//   const { result, data } = await source.send({ action: 'addGame', game })
import { applyAction, UserError } from './actions.js';
import { parseGamesCsv, parsePlayersCsv } from './csv.js';

export const STORAGE_API_URL = 'mahjong-score.apiUrl';
export const STORAGE_LOCAL_DATA = 'mahjong-score.localData.v1';
export const LOCAL_CSV = Object.freeze({ games: './private/games.csv', players: './private/players.csv' });

const GAS_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

/** GAS のウェブアプリの URL として正しい形か */
export function isGasUrl(url) {
  return typeof url === 'string' && GAS_URL_RE.test(url.trim());
}

/** 返ってきたデータの形を確かめる（おかしなデータで画面が壊れないように） */
export function checkData(data) {
  const ok = data
    && Array.isArray(data.games) && Array.isArray(data.players)
    && data.games.every((g) => g && typeof g.id === 'string' && typeof g.timestamp === 'string'
      && typeof g.date === 'string' && Array.isArray(g.names) && g.names.length === 4
      && Array.isArray(g.points) && g.points.length === 4 && g.points.every(Number.isFinite)
      && typeof g.deleted === 'boolean')
    && data.players.every((p) => p && typeof p.name === 'string' && typeof p.guest === 'boolean');
  if (!ok) throw new Error('データの形が正しくありません（シートの列名や中身を確かめてください）');
  return data;
}

/**
 * GAS モード
 * @param {string} url
 * @param {{fetch?: typeof fetch}} [deps]
 */
export function createGasSource(url, { fetch: f = globalThis.fetch } = {}) {
  if (!isGasUrl(url)) throw new Error('GAS の URL の形が正しくありません');
  const parse = async (res) => {
    let body;
    try {
      body = await res.json();
    } catch {
      throw new Error('GAS から正しい返事がありません（デプロイの設定「アクセスできるユーザー：全員」を確かめてください）');
    }
    if (!body.ok) throw new UserError(body.error || 'エラーが起きました');
    return body;
  };
  return {
    mode: 'gas',
    label: 'スプレッドシート（GAS）',
    url,
    async load() {
      const body = await parse(await f(url, { redirect: 'follow' }));
      return checkData(body.data);
    },
    async send(action) {
      // CORS の事前確認が起きないよう text/plain で送る
      const res = await f(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(action),
        redirect: 'follow',
      });
      const body = await parse(res);
      return { result: body.result, data: checkData(body.data) };
    },
  };
}

/**
 * ローカルモード
 * @param {{fetch?: typeof fetch, storage?: Storage, now?: () => Date}} [deps]
 */
export function createLocalSource({ fetch: f = globalThis.fetch, storage = globalThis.localStorage, now = () => new Date() } = {}) {
  const readSaved = () => {
    try {
      const text = storage?.getItem(STORAGE_LOCAL_DATA);
      return text ? checkData(JSON.parse(text)) : null;
    } catch {
      return null; // 壊れていたら CSV から読み直す
    }
  };
  const getText = async (path) => {
    const res = await f(path, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${path} が読めません（${res.status}）`);
    return res.text();
  };
  let current = null;

  return {
    mode: 'local',
    label: 'ローカル（private/ の CSV）',
    /** このブラウザに保存した変更があるか */
    hasLocalChanges: () => readSaved() !== null,
    async load() {
      current = readSaved();
      if (!current) {
        const [g, p] = await Promise.all([getText(LOCAL_CSV.games), getText(LOCAL_CSV.players)]);
        current = checkData({ games: parseGamesCsv(g), players: parsePlayersCsv(p) });
      }
      return current;
    },
    async send(action) {
      if (!current) await this.load();
      const out = applyAction(current, action, { now: now() });
      current = out.data;
      storage?.setItem(STORAGE_LOCAL_DATA, JSON.stringify(current));
      return out;
    },
    /** このブラウザに保存した変更を消して、CSV の内容に戻す */
    reset() {
      storage?.removeItem(STORAGE_LOCAL_DATA);
      current = null;
    },
  };
}

/**
 * 招待リンク（#api=<URL>）から GAS の URL を取り出す
 * @returns {string|null}
 */
export function apiUrlFromHash(hash) {
  const m = /^#api=(.+)$/.exec(hash || '');
  if (!m) return null;
  let url;
  try {
    url = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  return isGasUrl(url) ? url.trim() : null;
}

/** 招待リンク（このページの URL ＋ #api=<GAS の URL>） */
export function inviteLink(pageUrl, apiUrl) {
  const base = pageUrl.split('#')[0];
  return `${base}#api=${encodeURIComponent(apiUrl)}`;
}

/**
 * どこに読み書きするかを決める
 * 1. 招待リンク（#api=…）で開いたら、その URL を保存して GAS モード
 * 2. 保存した URL があれば GAS モード
 * 3. なければローカルモード（private/ の CSV がなければ、画面で URL の入力を求める）
 * @returns {{mode: 'gas', url: string, fromInvite: boolean} | {mode: 'local'}}
 */
export function resolveSourceConfig(hash, storage) {
  const fromHash = apiUrlFromHash(hash);
  if (fromHash) {
    storage?.setItem(STORAGE_API_URL, fromHash);
    return { mode: 'gas', url: fromHash, fromInvite: true };
  }
  const saved = storage?.getItem(STORAGE_API_URL);
  if (isGasUrl(saved)) return { mode: 'gas', url: saved, fromInvite: false };
  return { mode: 'local' };
}
