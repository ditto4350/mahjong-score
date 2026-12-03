import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadGas } from './gas-mock.js';

const GAME_HEADER = ['id', 'timestamp', 'date', 'name1', 'name2', 'name3', 'name4',
  'point1', 'point2', 'point3', 'point4', 'deleted'];
const PLAYER_HEADER = ['name', 'guest'];

/** CSV を「テキストに変換しない」で取り込んだ状態（すべて文字） */
function fresh() {
  return loadGas({
    games: [
      GAME_HEADER,
      ['20241124203758', '2024-11-24 20:37:58', '2024/11/24', 'A', 'B', 'C', 'D', '325', '300', '235', '140', 'FALSE'],
      ['20241124205835', '2024-11-24 20:58:35', '2024/11/24', 'D', 'C', 'B', 'A', '380', '324', '233', '63', 'FALSE'],
    ],
    players: [PLAYER_HEADER, ['A', 'FALSE'], ['B', 'FALSE'], ['C', 'FALSE'], ['D', 'FALSE'], ['E', 'TRUE']],
  });
}

const newGame = { date: '2026/12/02', names: ['A', 'B', 'C', 'E'], points: [400, 300, 200, 100] };

test('GET：games と players を JSON で返す', () => {
  const r = fresh().get();
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.games[0], {
    id: '20241124203758', timestamp: '2024-11-24 20:37:58', date: '2024/11/24',
    names: ['A', 'B', 'C', 'D'], points: [325, 300, 235, 140], deleted: false,
  });
  assert.equal(r.data.games.length, 2);
  assert.deepEqual(r.data.players.at(-1), { name: 'E', guest: true });
});

test('GET：数値・日付・チェックボックスとして保存された値も読める', () => {
  const gas = loadGas({
    games: [
      GAME_HEADER,
      [20241124203758, new Date('2024-11-24T11:37:58Z'), new Date('2024-11-23T15:00:00Z'), 'A', 'B', 'C', 'D', 325, 300, 235, 140, true],
    ],
    players: [PLAYER_HEADER, ['A', false], [' B ', true]],
  });
  const r = gas.get();
  assert.deepEqual(r.data.games[0], {
    id: '20241124203758', timestamp: '2024-11-24 20:37:58', date: '2024/11/24',
    names: ['A', 'B', 'C', 'D'], points: [325, 300, 235, 140], deleted: true,
  });
  assert.deepEqual(r.data.players, [{ name: 'A', guest: false }, { name: 'B', guest: true }]);
});

test('addGame：id と入力日時はサーバーが付け、文字として保存する', () => {
  const gas = fresh();
  const r = gas.post({ action: 'addGame', game: newGame });
  assert.equal(r.ok, true);
  assert.deepEqual(r.result, { id: '20261202200000' });
  assert.equal(r.data.games.length, 3);
  const row = gas.sheet('games').rows[3];
  assert.deepEqual(row, ['20261202200000', '2026-12-02 20:00:00', '2026/12/02', 'A', 'B', 'C', 'E', '400', '300', '200', '100', 'FALSE']);
  assert.ok(gas.sheet('games').formats.some((f) => f.row === 4 && f.f === '@'), '書式なしテキストにしていない');
});

test('addGame：同じ秒に2件入ったら id に -2 を付ける', () => {
  const gas = fresh();
  gas.post({ action: 'addGame', game: newGame });
  const r = gas.post({ action: 'addGame', game: newGame });
  assert.equal(r.result.id, '20261202200000-2');
});

test('addGame：保存できない入力はエラー（シートは変わらない）', () => {
  const cases = [
    [{ ...newGame, date: '2026-12-02' }, /日付/],
    [{ ...newGame, date: '2026/02/30' }, /日付/],
    [{ ...newGame, names: ['A', 'B', 'A', 'E'] }, /同じ人が2回/],
    [{ ...newGame, names: ['A', 'B', 'C', 'Z'] }, /参加者一覧にない/],
    [{ ...newGame, names: ['A', 'B', 'C'] }, /すべて入力/],
    [{ ...newGame, names: ['A', '', 'C', 'E'] }, /2位の名前/],
    [{ ...newGame, points: [400, '300', 200, 100] }, /2位の得点は整数/],
    [{ ...newGame, points: [400, 300, 20.5, 100] }, /3位の得点は整数/],
    [{ ...newGame, points: [400, 300, 200, 99999] }, /大きすぎます/],
  ];
  for (const [game, re] of cases) {
    const gas = fresh();
    const r = gas.post({ action: 'addGame', game });
    assert.equal(r.ok, false, JSON.stringify(game));
    assert.match(r.error, re);
    assert.equal(gas.sheet('games').rows.length, 3);
  }
});

test('addGame：合計が1000でなくても保存できる（警告は画面側で出す）', () => {
  const r = fresh().post({ action: 'addGame', game: { ...newGame, points: [462, 437, 25, -149] } });
  assert.equal(r.ok, true);
});

test('updateGame：id・入力日時・削除フラグはそのまま、内容だけ直す', () => {
  const gas = fresh();
  const r = gas.post({ action: 'updateGame', id: '20241124203758', game: { date: '2024/11/23', names: ['B', 'A', 'C', 'D'], points: [330, 295, 235, 140] } });
  assert.equal(r.ok, true);
  assert.deepEqual(gas.sheet('games').rows[1], ['20241124203758', '2024-11-24 20:37:58', '2024/11/23', 'B', 'A', 'C', 'D', '330', '295', '235', '140', 'FALSE']);
  assert.equal(gas.sheet('games').rows.length, 3);
});

test('updateGame：ない id はエラー', () => {
  const r = fresh().post({ action: 'updateGame', id: 'nope', game: newGame });
  assert.equal(r.ok, false);
  assert.match(r.error, /見つかりません/);
});

test('deleteGame / restoreGame：削除フラグだけを切り替え、行は消さない', () => {
  const gas = fresh();
  let r = gas.post({ action: 'deleteGame', id: '20241124205835' });
  assert.deepEqual(r.result, { id: '20241124205835', deleted: true });
  assert.equal(gas.sheet('games').rows.length, 3);
  assert.equal(gas.sheet('games').rows[2][11], 'TRUE');
  assert.equal(r.data.games[1].deleted, true);
  r = gas.post({ action: 'restoreGame', id: '20241124205835' });
  assert.equal(gas.sheet('games').rows[2][11], 'FALSE');
  assert.equal(r.data.games[1].deleted, false);
});

test('addPlayer / setGuest', () => {
  const gas = fresh();
  let r = gas.post({ action: 'addPlayer', name: '  F  ', guest: true });
  assert.deepEqual(r.result, { name: 'F', guest: true });
  assert.deepEqual(r.data.players.at(-1), { name: 'F', guest: true });
  r = gas.post({ action: 'setGuest', name: 'F', guest: false });
  assert.deepEqual(r.data.players.at(-1), { name: 'F', guest: false });
  // 追加した人で対局を保存できる
  assert.equal(gas.post({ action: 'addGame', game: { ...newGame, names: ['A', 'B', 'C', 'F'] } }).ok, true);
});

test('addPlayer：重複・空・長すぎる・数式に見える名前はエラー', () => {
  const cases = [
    [{ name: 'A', guest: false }, /同じ名前/],
    [{ name: '  ', guest: false }, /名前を入力/],
    [{ name: 'あ'.repeat(21), guest: false }, /20文字/],
    [{ name: '=HYPERLINK("x")', guest: false }, /= \+ - @/],
    [{ name: 'G', guest: 'yes' }, /ゲストかどうか/],
  ];
  for (const [body, re] of cases) {
    const r = fresh().post({ action: 'addPlayer', ...body });
    assert.equal(r.ok, false, JSON.stringify(body));
    assert.match(r.error, re);
  }
  assert.match(fresh().post({ action: 'setGuest', name: 'Z', guest: true }).error, /見つかりません/);
});

test('POST：おかしなリクエスト', () => {
  const gas = fresh();
  assert.match(gas.post('not json').error, /JSON ではありません/);
  assert.match(gas.post({}).error, /action/);
  assert.match(gas.post({ action: 'dropAll' }).error, /知らない操作/);
  assert.match(gas.post({ action: 'constructor' }).error, /知らない操作/);
  assert.match(gas.post('x'.repeat(10001)).error, /大きすぎます/);
  assert.match(JSON.parse(gas.doPost({}).text).error, /空です/);
});

test('POST：ロックが取れないときは保存しない', () => {
  const gas = fresh();
  gas.lock.failNext = true;
  const r = gas.post({ action: 'addGame', game: newGame });
  assert.equal(r.ok, false);
  assert.match(r.error, /保存中/);
  assert.equal(gas.sheet('games').rows.length, 3);
  assert.equal(gas.lock.held, false);
});

test('シートや列名がおかしいときは分かるエラーにする', () => {
  const noSheet = loadGas({ players: [PLAYER_HEADER] });
  assert.match(noSheet.get().error, /シート「games」がありません/);
  const badHeader = loadGas({ games: [['ID', 'timestamp']], players: [PLAYER_HEADER] });
  assert.match(badHeader.get().error, /列名が違います/);
});

test('setup：シートがなければ作って列名を入れる', () => {
  const gas = loadGas({});
  gas.setup();
  assert.deepEqual(gas.sheet('games').rows[0], GAME_HEADER);
  assert.deepEqual(gas.sheet('players').rows[0], PLAYER_HEADER);
  assert.deepEqual(gas.get(), { ok: true, data: { games: [], players: [] } });
});
