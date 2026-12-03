// ④ 画面のデータまわり：CSV の読み込み、ローカルモードの書き込み（GAS と同じ動きか）、読み書き先の切り替え
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseCsv, parseGamesCsv, parsePlayersCsv } from '../src/data/csv.js';
import { applyAction, jstTimestamp, jstToday, newId, UserError } from '../src/data/actions.js';
import {
  createGasSource, createLocalSource, resolveSourceConfig, apiUrlFromHash, inviteLink, isGasUrl,
  checkData, STORAGE_API_URL, STORAGE_LOCAL_DATA,
} from '../src/data/sources.js';
import { toCsv, gameRow, playerRow, GAME_COLUMNS, PLAYER_COLUMNS, migrateGame } from '../scripts/lib/migrate.mjs';
import { hasOriginal, loadOriginal } from '../scripts/lib/original-xlsx.mjs';
import { loadGas } from './gas-mock.js';

const GAS_URL = 'https://script.google.com/macros/s/AKfy-test_123/exec';
const NOW = new Date('2026-12-02T11:00:00Z'); // 日本時間 20:00:00

const sample = {
  games: [
    { id: '20241124203758', timestamp: '2024-11-24 20:37:58', date: '2024/11/24', names: ['A', 'B', 'C', 'D'], points: [325, 300, 235, 140], deleted: false },
    { id: '20241124205835', timestamp: '2024-11-24 20:58:35', date: '2024/11/24', names: ['D', 'C', 'B', 'A'], points: [380, 324, 233, 63], deleted: false },
  ],
  players: [{ name: 'A', guest: false }, { name: 'B', guest: false }, { name: 'C', guest: false }, { name: 'D', guest: false }, { name: 'E', guest: true }],
};

const csvOf = (data) => ({
  games: toCsv(GAME_COLUMNS, data.games.map(gameRow)),
  players: toCsv(PLAYER_COLUMNS, data.players.map(playerRow)),
});

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    map: m,
  };
}

function fakeFetchFiles(files) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    if (!(url in files)) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, status: 200, text: async () => files[url] };
  };
  f.calls = calls;
  return f;
}

// ---- CSV ----

test('CSV：② で作った形を読める（"" で囲んだ値・BOM・CRLF）', () => {
  const data = {
    games: [{ ...sample.games[0], names: ['A,1', 'B"2', 'C', 'D'] }],
    players: [{ name: 'A,1', guest: true }, { name: 'B"2', guest: false }],
  };
  const csv = csvOf(data);
  assert.deepEqual(parseGamesCsv(`﻿${csv.games}`), data.games);
  assert.deepEqual(parsePlayersCsv(csv.players), data.players);
  assert.deepEqual(parseCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
});

test('CSV：列が足りなければエラー', () => {
  assert.throws(() => parseGamesCsv('id,timestamp\n1,2\n'), /列が足りません/);
  assert.throws(() => parsePlayersCsv(''), /空です/);
});

const skipCsv = !existsSync(new URL('../private/games.csv', import.meta.url)) && 'private/games.csv がないため skip';

test('CSV：private/ の CSV を読むと、元の xlsx から作った移行データと同じ', { skip: skipCsv || (!hasOriginal() && 'xlsx がないため skip') }, () => {
  const games = parseGamesCsv(readFileSync(new URL('../private/games.csv', import.meta.url), 'utf8'));
  const players = parsePlayersCsv(readFileSync(new URL('../private/players.csv', import.meta.url), 'utf8'));
  const src = loadOriginal();
  assert.deepEqual(games, src.games.map(migrateGame));
  assert.deepEqual(players, src.players);
  assert.doesNotThrow(() => checkData({ games, players }));
});

// ---- ローカルモードの書き込みが GAS と同じ動きか ----

/** 同じ操作を GAS（偽物のシート）とローカルモードの両方で行い、結果を比べる */
function parity(steps) {
  const csv = csvOf(sample);
  const gas = loadGas({ games: parseCsv(csv.games), players: parseCsv(csv.players) });
  gas.setNow(NOW);
  let local = sample;
  for (const body of steps) {
    const g = gas.post(body);
    let l;
    try {
      const out = applyAction(local, body, { now: NOW });
      local = out.data;
      l = { ok: true, result: out.result, data: out.data };
    } catch (err) {
      assert.ok(err instanceof UserError, `想定外のエラー：${err.stack}`);
      l = { ok: false, error: err.message };
    }
    assert.equal(l.ok, g.ok, `${JSON.stringify(body)}：GAS=${g.error ?? 'ok'} ローカル=${l.error ?? 'ok'}`);
    if (g.ok) {
      assert.deepEqual(l.result, g.result, JSON.stringify(body));
      assert.deepEqual(l.data, g.data, JSON.stringify(body));
    } else {
      assert.equal(l.error, g.error, JSON.stringify(body));
    }
  }
}

test('ローカルモード：追加・修正・削除・元に戻す・参加者が GAS と同じ結果になる', () => {
  parity([
    { action: 'addGame', game: { date: '2026/12/02', names: ['A', 'B', 'C', 'E'], points: [400, 300, 200, 100] } },
    { action: 'addGame', game: { date: '2026/12/02', names: ['A', 'B', 'C', 'E'], points: [462, 437, 25, -149] } },
    { action: 'updateGame', id: '20261202200000', game: { date: '2026/12/01', names: [' B ', 'A', 'C', 'E'], points: [330, 295, 235, 140] } },
    { action: 'deleteGame', id: '20241124205835' },
    { action: 'restoreGame', id: '20241124205835' },
    { action: 'deleteGame', id: '20261202200000-2' },
    { action: 'addPlayer', name: '  F ', guest: true },
    { action: 'setGuest', name: 'F', guest: false },
    { action: 'addGame', game: { date: '2026/12/02', names: ['A', 'B', 'C', 'F'], points: [300, 250, 250, 200] } },
  ]);
});

test('ローカルモード：保存できない入力のエラーも GAS と同じ', () => {
  const g = { date: '2026/12/02', names: ['A', 'B', 'C', 'E'], points: [400, 300, 200, 100] };
  parity([
    { action: 'addGame', game: { ...g, date: '2026-12-02' } },
    { action: 'addGame', game: { ...g, names: ['A', 'B', 'A', 'E'] } },
    { action: 'addGame', game: { ...g, names: ['A', 'B', 'C', 'Z'] } },
    { action: 'addGame', game: { ...g, names: ['A', '', 'C', 'E'] } },
    { action: 'addGame', game: { ...g, points: [400, 300, 20.5, 100] } },
    { action: 'addGame', game: { ...g, points: [400, 300, 200, 99999] } },
    { action: 'updateGame', id: 'nope', game: g },
    { action: 'deleteGame', id: 'nope' },
    { action: 'addPlayer', name: 'A', guest: false },
    { action: 'addPlayer', name: '', guest: false },
    { action: 'addPlayer', name: '=1+1', guest: false },
    { action: 'addPlayer', name: 'G', guest: 'yes' },
    { action: 'setGuest', name: 'Z', guest: true },
    { action: 'dropAll' },
  ]);
});

test('ローカルモード：元のデータは書き換えない', () => {
  const before = JSON.stringify(sample);
  applyAction(sample, { action: 'deleteGame', id: '20241124203758' }, { now: NOW });
  applyAction(sample, { action: 'addPlayer', name: 'F', guest: false }, { now: NOW });
  assert.equal(JSON.stringify(sample), before);
});

test('日本時間の日時と id', () => {
  assert.equal(jstTimestamp(NOW), '2026-12-02 20:00:00');
  assert.equal(jstToday(new Date('2026-12-02T15:30:00Z')), '2026/12/03'); // 日本時間 0:30 は翌日
  assert.equal(newId(NOW, [{ id: '20261202200000' }]), '20261202200000-2');
});

// ---- 読み書き先 ----

test('ローカルモード：CSV を読み、変更はブラウザ（localStorage）にだけ保存する', async () => {
  const csv = csvOf(sample);
  const fetch = fakeFetchFiles({ './private/games.csv': csv.games, './private/players.csv': csv.players });
  const storage = memoryStorage();
  const src = createLocalSource({ fetch, storage, now: () => NOW });
  assert.equal(src.mode, 'local');
  assert.deepEqual(await src.load(), sample);
  assert.equal(src.hasLocalChanges(), false);

  const out = await src.send({ action: 'deleteGame', id: '20241124203758' });
  assert.equal(out.data.games[0].deleted, true);
  assert.equal(src.hasLocalChanges(), true);

  // 読み込み直しても、保存した変更が残る（CSV は読まない）
  const again = createLocalSource({ fetch, storage, now: () => NOW });
  assert.equal((await again.load()).games[0].deleted, true);
  assert.equal(fetch.calls.length, 2);

  // リセットすると CSV の内容に戻る
  again.reset();
  assert.equal(storage.getItem(STORAGE_LOCAL_DATA), null);
  assert.equal((await again.load()).games[0].deleted, false);
});

test('ローカルモード：CSV がなければ分かるエラー', async () => {
  const src = createLocalSource({ fetch: fakeFetchFiles({}), storage: memoryStorage() });
  await assert.rejects(src.load(), /private\/games\.csv が読めません（404）/);
});

test('ローカルモード：保存したデータが壊れていたら CSV から読み直す', async () => {
  const csv = csvOf(sample);
  const storage = memoryStorage();
  storage.setItem(STORAGE_LOCAL_DATA, '{"games": "broken"');
  const src = createLocalSource({ fetch: fakeFetchFiles({ './private/games.csv': csv.games, './private/players.csv': csv.players }), storage });
  assert.deepEqual(await src.load(), sample);
});

/** GAS の偽物を fetch の形で包む（リダイレクトの後の返事だけを再現） */
function gasFetch(gas) {
  const calls = [];
  const f = async (url, opts = {}) => {
    calls.push({ url, ...opts });
    const out = opts.method === 'POST' ? gas.doPost({ postData: { contents: opts.body } }) : gas.doGet({});
    return { ok: true, json: async () => JSON.parse(out.text) };
  };
  f.calls = calls;
  return f;
}

test('GAS モード：GET で読み、POST は text/plain の JSON で送る', async () => {
  const csv = csvOf(sample);
  const gas = loadGas({ games: parseCsv(csv.games), players: parseCsv(csv.players) });
  gas.setNow(NOW);
  const fetch = gasFetch(gas);
  const src = createGasSource(GAS_URL, { fetch });
  assert.deepEqual(await src.load(), sample);
  const out = await src.send({ action: 'addGame', game: { date: '2026/12/02', names: ['A', 'B', 'C', 'E'], points: [400, 300, 200, 100] } });
  assert.equal(out.result.id, '20261202200000');
  assert.equal(out.data.games.length, 3);
  const post = fetch.calls.at(-1);
  assert.equal(post.method, 'POST');
  assert.equal(post.headers['Content-Type'], 'text/plain;charset=utf-8');
  assert.equal(JSON.parse(post.body).action, 'addGame');
  await assert.rejects(src.send({ action: 'addPlayer', name: 'A', guest: false }), (err) => err instanceof UserError && /同じ名前/.test(err.message));
});

test('GAS モード：JSON でない返事（公開設定の間違いなど）は分かるエラー', async () => {
  const src = createGasSource(GAS_URL, { fetch: async () => ({ ok: true, json: async () => { throw new SyntaxError('x'); } }) });
  await assert.rejects(src.load(), /アクセスできるユーザー：全員/);
  assert.throws(() => createGasSource('https://example.com/exec'), /URL の形/);
});

test('URL の形・招待リンク', () => {
  assert.equal(isGasUrl(GAS_URL), true);
  assert.equal(isGasUrl('https://script.google.com/macros/s/x/dev'), false);
  assert.equal(isGasUrl('https://evil.example.com/macros/s/x/exec'), false);
  assert.equal(isGasUrl('javascript:alert(1)'), false);
  const link = inviteLink('https://user.github.io/mahjong-score/#/ranking', GAS_URL);
  assert.equal(link, `https://user.github.io/mahjong-score/#api=${encodeURIComponent(GAS_URL)}`);
  assert.equal(apiUrlFromHash(link.slice(link.indexOf('#'))), GAS_URL);
  assert.equal(apiUrlFromHash('#api=https%3A%2F%2Fevil.example.com%2Fexec'), null);
  assert.equal(apiUrlFromHash('#api=%E0%A4%A'), null);
  assert.equal(apiUrlFromHash('#/session'), null);
});

test('読み書き先：招待リンク → 保存した URL → ローカル の順', () => {
  const storage = memoryStorage();
  assert.deepEqual(resolveSourceConfig('#/session', storage), { mode: 'local' });
  assert.deepEqual(resolveSourceConfig(`#api=${encodeURIComponent(GAS_URL)}`, storage), { mode: 'gas', url: GAS_URL, fromInvite: true });
  assert.equal(storage.getItem(STORAGE_API_URL), GAS_URL);
  assert.deepEqual(resolveSourceConfig('#/ranking', storage), { mode: 'gas', url: GAS_URL, fromInvite: false });
  storage.setItem(STORAGE_API_URL, 'https://evil.example.com/');
  assert.deepEqual(resolveSourceConfig('#/ranking', storage), { mode: 'local' });
  assert.deepEqual(resolveSourceConfig('#/ranking', null), { mode: 'local' });
});

test('データの形のチェック', () => {
  assert.doesNotThrow(() => checkData(sample));
  assert.throws(() => checkData({ games: [{ id: 1 }], players: [] }), /データの形/);
  assert.throws(() => checkData(null), /データの形/);
});
