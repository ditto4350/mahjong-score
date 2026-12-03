/**
 * 麻雀スコア管理 API（SPEC 5-1）
 *
 * 新シート（games / players の2シート）に追加する Google Apps Script。
 * ウェブアプリとして公開し、Webアプリ（GitHub Pages）から呼び出す。
 *   デプロイ設定：実行するユーザー「自分」、アクセスできるユーザー「全員」
 *
 * GET  … games と players を JSON で返す
 *   → { ok: true, data: { games: [...], players: [...] } }
 * POST … 本文に JSON を入れて送る（CORS の事前確認が起きないよう Content-Type: text/plain）
 *   { action: 'addGame',     game: { date, names: [4], points: [4] } }
 *   { action: 'updateGame',  id, game: { date, names: [4], points: [4] } }
 *   { action: 'deleteGame',  id }   … 削除フラグを立てるだけ（行は消さない）
 *   { action: 'restoreGame', id }   … 削除フラグを戻す
 *   { action: 'addPlayer',   name, guest }
 *   { action: 'setGuest',    name, guest }
 *   → { ok: true, result: {...}, data: { games, players } }   成功（最新のデータも返す）
 *   → { ok: false, error: 'メッセージ' }                        失敗
 *
 * シートの値はすべて文字（書式「書式なしテキスト」）で保存する。
 * 数値や日付として保存されている値（手で入力した場合など）も読めるようにしてある。
 */

var SHEET_GAMES = 'games';
var SHEET_PLAYERS = 'players';
var GAME_COLUMNS = ['id', 'timestamp', 'date', 'name1', 'name2', 'name3', 'name4',
  'point1', 'point2', 'point3', 'point4', 'deleted'];
var PLAYER_COLUMNS = ['name', 'guest'];
var COL_DELETED = GAME_COLUMNS.indexOf('deleted') + 1;
var COL_GUEST = PLAYER_COLUMNS.indexOf('guest') + 1;

var TIME_ZONE = 'Asia/Tokyo';
var MAX_BODY_LENGTH = 10000;  // POST 本文の上限（文字数）
var MAX_NAME_LENGTH = 20;     // 名前の長さの上限
var MAX_ABS_POINT = 2000;     // 得点の絶対値の上限（200,000点）
var LOCK_TIMEOUT_MS = 10000;

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

function doGet(e) {
  return respond_(function () {
    return { ok: true, data: readAll_() };
  });
}

function doPost(e) {
  return respond_(function () {
    var body = parseBody_(e);
    var lock = LockService.getScriptLock();
    try {
      lock.waitLock(LOCK_TIMEOUT_MS);
    } catch (err) {
      throw userError_('ほかの人が保存中です。少し待ってからもう一度保存してください');
    }
    try {
      var result = dispatch_(body);
      SpreadsheetApp.flush();
      return { ok: true, result: result, data: readAll_() };
    } finally {
      lock.releaseLock();
    }
  });
}

/**
 * 最初に1回、エディタから実行する（権限の確認と、シートの準備）
 * - games / players シートがなければ作って列名を入れる
 * - 列名が正しいか確かめる
 * - 列の書式を「書式なしテキスト」にする（日付や id が勝手に変換されないように）
 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  [[SHEET_GAMES, GAME_COLUMNS], [SHEET_PLAYERS, PLAYER_COLUMNS]].forEach(function (def) {
    var sh = ss.getSheetByName(def[0]) || ss.insertSheet(def[0]);
    if (sh.getLastRow() === 0) {
      writeRow_(sh, 1, def[1]);
    }
    checkHeader_(sh, def[1]);
    sh.getRange(1, 1, sh.getMaxRows(), def[1].length).setNumberFormat('@');
    sh.setFrozenRows(1);
  });
  var data = readAll_();
  Logger.log('準備できました：対局 ' + data.games.length + '件、参加者 ' + data.players.length + '人');
}

// ---------------------------------------------------------------------------
// 処理の振り分け
// ---------------------------------------------------------------------------

var ACTIONS = {
  addGame: function (b) { return addGame_(b.game); },
  updateGame: function (b) { return updateGame_(b.id, b.game); },
  deleteGame: function (b) { return setDeleted_(b.id, true); },
  restoreGame: function (b) { return setDeleted_(b.id, false); },
  addPlayer: function (b) { return addPlayer_(b.name, b.guest); },
  setGuest: function (b) { return setGuest_(b.name, b.guest); }
};

function dispatch_(body) {
  var fn = Object.prototype.hasOwnProperty.call(ACTIONS, body.action) ? ACTIONS[body.action] : null;
  if (!fn) throw userError_('知らない操作です：' + body.action);
  return fn(body);
}

function parseBody_(e) {
  var text = e && e.postData && e.postData.contents;
  if (!text) throw userError_('送られたデータが空です');
  if (text.length > MAX_BODY_LENGTH) throw userError_('送られたデータが大きすぎます');
  var body;
  try {
    body = JSON.parse(text);
  } catch (err) {
    throw userError_('送られたデータが JSON ではありません');
  }
  if (!body || typeof body !== 'object' || typeof body.action !== 'string') {
    throw userError_('action を指定してください');
  }
  return body;
}

function respond_(fn) {
  var out;
  try {
    out = fn();
  } catch (err) {
    if (err && err.userMessage) {
      out = { ok: false, error: err.userMessage };
    } else {
      console.error(err && err.stack ? err.stack : err);
      out = { ok: false, error: 'サーバーでエラーが起きました：' + (err && err.message ? err.message : err) };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

/** 画面にそのまま出してよいエラー */
function userError_(message) {
  var err = new Error(message);
  err.userMessage = message;
  return err;
}

// ---------------------------------------------------------------------------
// 対局
// ---------------------------------------------------------------------------

function addGame_(input) {
  var players = readPlayers_();
  var g = cleanGame_(input, players);
  var sh = sheet_(SHEET_GAMES, GAME_COLUMNS);
  var games = readGames_();
  var now = now_();
  var ids = {};
  games.forEach(function (x) { ids[x.id] = true; });
  var id = newId_(now, ids);
  var row = [id, formatTimestamp_(now), g.date].concat(g.names, g.points, ['FALSE']);
  writeRow_(sh, sh.getLastRow() + 1, row);
  return { id: id };
}

function updateGame_(id, input) {
  var players = readPlayers_();
  var g = cleanGame_(input, players);
  var found = findGame_(id);
  var old = found.game;
  var row = [old.id, old.timestamp, g.date].concat(g.names, g.points, [old.deleted ? 'TRUE' : 'FALSE']);
  writeRow_(found.sheet, found.row, row);
  return { id: old.id };
}

function setDeleted_(id, deleted) {
  var found = findGame_(id);
  writeCell_(found.sheet, found.row, COL_DELETED, deleted ? 'TRUE' : 'FALSE');
  return { id: found.game.id, deleted: deleted };
}

function findGame_(id) {
  if (typeof id !== 'string' || !id) throw userError_('対局の id を指定してください');
  var sh = sheet_(SHEET_GAMES, GAME_COLUMNS);
  var rows = readRows_(sh, GAME_COLUMNS.length);
  for (var i = 0; i < rows.length; i++) {
    if (idString_(rows[i][0]) === id) {
      return { sheet: sh, row: i + 2, game: rowToGame_(rows[i]) };
    }
  }
  throw userError_('対局が見つかりません（ほかの人が直した可能性があります。画面を更新してください）');
}

/** 入力の確認（保存できないものはエラー）。合計が1000でない等の「警告」は画面側で出す */
function cleanGame_(input, players) {
  if (!input || typeof input !== 'object') throw userError_('対局の内容を指定してください');
  var date = input.date;
  if (!isValidDate_(date)) throw userError_('日付を YYYY/MM/DD の形で入力してください');

  var names = input.names;
  var points = input.points;
  if (!Array.isArray(names) || names.length !== 4 || !Array.isArray(points) || points.length !== 4) {
    throw userError_('1位〜4位の名前と得点をすべて入力してください');
  }
  var known = {};
  players.forEach(function (p) { known[p.name] = true; });
  var seen = {};
  var cleanNames = names.map(function (n, i) {
    var name = typeof n === 'string' ? n.trim() : '';
    if (!name) throw userError_((i + 1) + '位の名前を選んでください');
    if (!known[name]) throw userError_('参加者一覧にない名前です：' + name);
    if (seen[name]) throw userError_('同じ人が2回選ばれています：' + name);
    seen[name] = true;
    return name;
  });
  var cleanPoints = points.map(function (p, i) {
    if (typeof p !== 'number' || !isFinite(p) || Math.floor(p) !== p) {
      throw userError_((i + 1) + '位の得点は整数で入力してください（32,000点 → 320）');
    }
    if (Math.abs(p) > MAX_ABS_POINT) throw userError_((i + 1) + '位の得点が大きすぎます');
    return p;
  });
  return { date: date, names: cleanNames, points: cleanPoints };
}

/** id は入力日時（日本時間）の yyyyMMddHHmmss。重なったら -2, -3 … */
function newId_(date, existing) {
  var base = Utilities.formatDate(date, TIME_ZONE, 'yyyyMMddHHmmss');
  if (!existing[base]) return base;
  for (var n = 2; ; n++) {
    if (!existing[base + '-' + n]) return base + '-' + n;
  }
}

function now_() {
  return new Date();
}

// ---------------------------------------------------------------------------
// 参加者
// ---------------------------------------------------------------------------

function addPlayer_(name, guest) {
  var clean = cleanName_(name);
  if (typeof guest !== 'boolean') throw userError_('ゲストかどうかを指定してください');
  var players = readPlayers_();
  players.forEach(function (p) {
    if (p.name === clean) throw userError_('同じ名前の参加者がいます：' + clean);
  });
  var sh = sheet_(SHEET_PLAYERS, PLAYER_COLUMNS);
  writeRow_(sh, sh.getLastRow() + 1, [clean, guest ? 'TRUE' : 'FALSE']);
  return { name: clean, guest: guest };
}

function setGuest_(name, guest) {
  if (typeof guest !== 'boolean') throw userError_('ゲストかどうかを指定してください');
  var sh = sheet_(SHEET_PLAYERS, PLAYER_COLUMNS);
  var rows = readRows_(sh, PLAYER_COLUMNS.length);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === name) {
      writeCell_(sh, i + 2, COL_GUEST, guest ? 'TRUE' : 'FALSE');
      return { name: name, guest: guest };
    }
  }
  throw userError_('参加者が見つかりません：' + name);
}

function cleanName_(name) {
  var clean = typeof name === 'string' ? name.trim() : '';
  if (!clean) throw userError_('名前を入力してください');
  if (clean.length > MAX_NAME_LENGTH) throw userError_('名前は' + MAX_NAME_LENGTH + '文字までにしてください');
  if (/^[=+\-@]/.test(clean)) throw userError_('名前の最初に = + - @ は使えません');
  if (/[\u0000-\u001f]/.test(clean)) throw userError_('名前に使えない文字が入っています');
  return clean;
}

// ---------------------------------------------------------------------------
// シートの読み書き
// ---------------------------------------------------------------------------

function readAll_() {
  return { games: readGames_(), players: readPlayers_() };
}

function readGames_() {
  var sh = sheet_(SHEET_GAMES, GAME_COLUMNS);
  return readRows_(sh, GAME_COLUMNS.length)
    .filter(function (r) { return idString_(r[0]) !== ''; })
    .map(rowToGame_);
}

function readPlayers_() {
  var sh = sheet_(SHEET_PLAYERS, PLAYER_COLUMNS);
  return readRows_(sh, PLAYER_COLUMNS.length)
    .filter(function (r) { return String(r[0]).trim() !== ''; })
    .map(function (r) { return { name: String(r[0]).trim(), guest: toBool_(r[1]) }; });
}

function rowToGame_(r) {
  return {
    id: idString_(r[0]),
    timestamp: isDate_(r[1]) ? formatTimestamp_(r[1]) : String(r[1]).trim(),
    date: isDate_(r[2]) ? Utilities.formatDate(r[2], TIME_ZONE, 'yyyy/MM/dd') : String(r[2]).trim(),
    names: [r[3], r[4], r[5], r[6]].map(function (v) { return String(v).trim(); }),
    points: [r[7], r[8], r[9], r[10]].map(Number),
    deleted: toBool_(r[11])
  };
}

function sheet_(name, columns) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw userError_('シート「' + name + '」がありません。setup を実行してください');
  checkHeader_(sh, columns);
  return sh;
}

function checkHeader_(sh, columns) {
  var header = sh.getRange(1, 1, 1, columns.length).getValues()[0].map(function (v) { return String(v).trim(); });
  if (header.join(',') !== columns.join(',')) {
    throw userError_('シート「' + sh.getName() + '」の1行目の列名が違います（' + columns.join(', ') + ' にしてください）');
  }
}

function readRows_(sh, width) {
  var last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, width).getValues();
}

/** 1行を文字として書く（日付や id が勝手に数値・日付に変換されないように） */
function writeRow_(sh, row, values) {
  var range = sh.getRange(row, 1, 1, values.length);
  range.setNumberFormat('@');
  range.setValues([values.map(String)]);
}

function writeCell_(sh, row, col, value) {
  var range = sh.getRange(row, col);
  range.setNumberFormat('@');
  range.setValue(String(value));
}

// ---------------------------------------------------------------------------
// 小さな道具
// ---------------------------------------------------------------------------

function formatTimestamp_(date) {
  return Utilities.formatDate(date, TIME_ZONE, 'yyyy-MM-dd HH:mm:ss');
}

/** 数値として保存された id（20241124203758）も文字にそろえる */
function idString_(v) {
  if (typeof v === 'number') return v.toFixed(0);
  return String(v === null || v === undefined ? '' : v).trim();
}

/** 日付型か（シートから読んだ日付は Date になる） */
function isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]';
}

function toBool_(v) {
  return v === true || String(v).trim().toUpperCase() === 'TRUE';
}

function isValidDate_(s) {
  if (typeof s !== 'string' || !/^\d{4}\/\d{2}\/\d{2}$/.test(s)) return false;
  var p = s.split('/').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}
