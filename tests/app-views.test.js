// ④ 画面：HTML を組み立てる部分のテスト（ブラウザなしで動かす）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { html, raw, escapeHtml, options } from '../src/ui/html.js';
import { parseRoute, routeHash, MENU } from '../src/ui/router.js';
import { assignSlots } from '../src/ui/charts.js';
import * as session from '../src/views/session.js';
import * as ranking from '../src/views/ranking.js';
import * as personal from '../src/views/personal.js';
import * as charts from '../src/views/charts.js';
import * as games from '../src/views/games.js';
import * as input from '../src/views/input.js';
import * as players from '../src/views/players.js';
import { parseGamesCsv, parsePlayersCsv } from '../src/data/csv.js';
import { buildSessions, sessionTable, formatScore, listTerms, activeGames, summarize } from '../src/logic/index.js';
import { isAllowed, resolvePath } from '../scripts/serve.mjs';
import { game, players as samplePlayers } from './helpers.js';

const XSS = '<img src=x onerror=alert(1)>';

function sampleState() {
  return {
    source: { mode: 'local' },
    data: {
      players: [...samplePlayers, { name: XSS, guest: false }],
      games: [
        game('2026/05/01', ['A', 'B', 'C', 'D'], [325, 300, 235, 140], { timestamp: '2026-05-01 20:00:00', id: 'g1' }),
        game('2026/05/01', ['B', 'A', 'C', 'D'], [400, 300, 200, 100], { timestamp: '2026-05-01 21:00:00', id: 'g2' }),
        game('2026/08/01', ['C', 'E', 'A', XSS], [400, 300, 25, 100], { timestamp: '2026-08-01 20:00:00', id: 'g3' }),
        game('2026/08/01', ['C', 'E', 'A', 'B'], [300, 300, 200, 200], { timestamp: '2026-08-01 21:00:00', id: 'g4', deleted: true }),
      ],
    },
  };
}

const VIEWS = { session, ranking, personal, charts, games, input, players };
const str = (v) => String(v);

// ---- 道具 ----

test('html：埋め込む値はエスケープする', () => {
  assert.equal(str(html`<td>${XSS}</td>`), '<td>&lt;img src=x onerror=alert(1)&gt;</td>');
  assert.equal(str(html`<a title="${'"x" \'y\''}">`), '<a title="&quot;x&quot; &#39;y&#39;">');
  assert.equal(str(html`<ul>${['<a>', html`<b>${'&'}</b>`]}</ul>`), '<ul>&lt;a&gt;<b>&amp;</b></ul>');
  assert.equal(str(html`${raw('<br>')}${null}${undefined}${false}${0}`), '<br>0');
  assert.equal(escapeHtml(null), '');
  assert.equal(str(html`${options([{ value: 'a', label: XSS }, { value: 'b', label: 'B', disabled: true }], 'a')}`),
    '<option value="a" selected>&lt;img src=x onerror=alert(1)&gt;</option><option value="b" disabled>B</option>');
});

test('画面の切り替え：# の読み書き', () => {
  assert.deepEqual(parseRoute('#/session?name=2026%2F11%2F15'), { name: 'session', query: { name: '2026/11/15' } });
  assert.deepEqual(parseRoute(''), { name: 'session', query: {} });
  assert.deepEqual(parseRoute('#/unknown'), { name: 'session', query: {} });
  assert.deepEqual(parseRoute('#api=https%3A%2F%2Fx'), { name: 'session', query: {} });
  assert.equal(routeHash('games', { session: '2025/03/15_2', deleted: '' }), '#/games?session=2025%2F03%2F15_2');
  assert.deepEqual(parseRoute(routeHash('personal', { name: 'A B&C', term: '2026_下半期' })).query, { name: 'A B&C', term: '2026_下半期' });
  // SPEC 4-8 のメニュー
  assert.deepEqual(MENU.map((m) => m.label), ['記録', '戦績', 'ランキング', '個人成績', 'グラフ', '対局一覧']);
});

test('グラフの色：選ばれている人の色は、ほかの人を足したり外したりしても変わらない', () => {
  const slots = new Map();
  assignSlots(slots, ['A', 'B', 'C']);
  assert.deepEqual([...slots], [['A', 0], ['B', 1], ['C', 2]]);
  assignSlots(slots, ['A', 'C', 'D']); // B を外して D を足す
  assert.deepEqual([...slots], [['A', 0], ['C', 2], ['D', 1]]);
});

test('手元用サーバー：アプリに必要なファイルだけを返す', () => {
  for (const ok of ['/', '/index.html', '/css/style.css', '/src/app.js', '/src/views/input.js', '/private/games.csv', '/private/players.csv']) {
    assert.equal(isAllowed(ok), true, ok);
  }
  for (const ng of ['/private/score.xlsx', '/.git/config', '/package.json', '/scripts/serve.mjs', '/src/../private/score.xlsx', '/node_modules/xlsx/package.json', '/PROGRESS.md', '/tests/helpers.js']) {
    assert.equal(isAllowed(ng), false, ng);
  }
  assert.equal(resolvePath('/../secret'), null);
});

// ---- 各画面（例のデータ） ----

test('どの画面も表示でき、名前はエスケープされる', () => {
  const state = sampleState();
  for (const [name, view] of Object.entries(VIEWS)) {
    const out = str(view.render(state, {}));
    assert.ok(out.length > 100, name);
    assert.ok(!out.includes('<img'), `${name} にエスケープされていない名前がある`);
  }
  // 名前を指定したとき
  assert.ok(!str(personal.render(state, { name: XSS })).includes('<img'));
  assert.ok(!str(charts.render(state, { names: XSS })).includes('<img'));
});

test('データがないとき', () => {
  const state = { source: { mode: 'local' }, data: { games: [], players: [] } };
  for (const [name, view] of Object.entries(VIEWS)) {
    assert.doesNotThrow(() => view.render(state, {}), name);
  }
  assert.match(str(input.render(state, {})), /まず参加者を登録/);
  assert.match(str(session.render(state, {})), /まだ対局がありません/);
});

test('戦績：いちばん新しいセッションを出し、選んだセッションに切り替えられる', () => {
  const state = sampleState();
  const latest = str(session.render(state, {}));
  assert.match(latest, /2026年8月1日の戦績/);
  assert.doesNotMatch(latest, /scope="row">2回戦/); // g4 は削除済み
  const first = str(session.render(state, { name: '2026/05/01' }));
  assert.match(first, /2026年5月1日の戦績/);
  assert.match(first, /scope="row">2回戦/);
  assert.match(first, /\+62\.5/); // A：+52.5 + 10.0
});

test('ランキング：期間（新しい順）と通算、全員とメンバーのみ', () => {
  const state = sampleState();
  const out = str(ranking.render(state, {}));
  assert.match(out, /2026 下半期スコアランキング/);
  assert.match(out, /メンバーのみ/);
  const all = str(ranking.render(state, { term: 'all' }));
  assert.match(all, /通算スコアランキング/);
  // E はゲストなので、メンバーのみの表には出ない
  const membersPart = all.split('メンバーのみ')[1];
  assert.doesNotMatch(membersPart, />E</);
  assert.match(all.split('メンバーのみ')[0], />E</);
});

test('個人成績：順位・平均順位・合計・詳細・戦歴', () => {
  const state = sampleState();
  const out = str(personal.render(state, { name: 'A' }));
  assert.match(out, /A の個人成績/);
  assert.match(out, /総合順位/);
  assert.match(out, /連対率/);
  assert.match(out, /ラス回避率/);
  assert.match(out, /最高スコア/);
  const term = str(personal.render(state, { name: 'A', term: '2026_下半期' }));
  assert.match(term, /期間順位/);
  assert.match(term, /1対局/);
  // 指定がなければ通算1位の人（B：+10.0 +60.0。g4 は削除済みなので数えない）
  assert.equal(personal.pickPlayer(state, undefined), 'B');
});

test('対局一覧：入力ミスの疑い・削除済みの切り替え・絞り込み', () => {
  const state = sampleState();
  const out = str(games.render(state, {}));
  assert.match(out, /入力ミスの疑いがある対局/);
  assert.match(out, /合計が 825/);
  assert.doesNotMatch(out, /data-id="g4"/);
  assert.match(str(games.render(state, { deleted: '1' })), /data-id="g4"[\s\S]*元に戻す/);
  assert.deepEqual(games.listGames(state.data.games, {}).map((x) => x.game.id), ['g3', 'g2', 'g1']);
  assert.deepEqual(games.listGames(state.data.games, { session: '2026/05/01' }).map((x) => x.game.id), ['g2', 'g1']);
  assert.deepEqual(games.listGames(state.data.games, { session: '2026/08/01', deleted: '1' }).map((x) => x.game.id), ['g4', 'g3']);
});

test('入力：得点の読み取り（全角・カンマ・マイナス）', () => {
  assert.equal(input.parsePoint('３２０'), 320);
  assert.equal(input.parsePoint('－５０'), -50);
  assert.equal(input.parsePoint(' 1,000 '), 1000);
  assert.equal(input.parsePoint(''), '');
  assert.equal(input.parsePoint('32.5'), '32.5'); // 整数でない → チェックでエラー
});

test('入力：合計・警告・エラー・確認画面のスコア', () => {
  const state = sampleState();
  const form = { date: '2026-12-02', name0: 'A', name1: 'B', name2: 'C', name3: 'D', point0: '325', point1: '300', point2: '235', point3: '140' };
  const ok = input.formStatus(input.readForm(form), state.data.players);
  assert.equal(ok.ok, true);
  assert.equal(ok.sum, 1000);
  assert.deepEqual(ok.previews.map((t) => formatScore(t)), ['+52.5', '+10.0', '-16.5', '-46.0']);
  const confirm = str(input.renderConfirm(input.readForm(form), ok));
  assert.match(confirm, /32,500点/);
  assert.match(confirm, /\+52\.5[\s\S]*\+10\.0[\s\S]*-16\.5[\s\S]*-46\.0/);
  assert.match(confirm, /保存する/);

  const bad = input.formStatus(input.readForm({ ...form, point2: '25' }), state.data.players);
  assert.equal(bad.ok, true);
  assert.match(str(input.renderStatus(bad)), /合計が 790/);
  assert.match(str(input.renderStatus(bad)), /得点の大きい順と順位が合っていません/);

  const dup = input.formStatus(input.readForm({ ...form, name2: 'A' }), state.data.players);
  assert.equal(dup.ok, false);
  assert.match(str(input.renderStatus(dup, { showErrors: true })), /同じ人が2回/);
  assert.doesNotMatch(str(input.renderStatus(dup)), /同じ人が2回/); // 「確認する」を押す前はエラーを出さない
});

test('入力：修正は元の対局の内容を入れておく。ない id は案内を出す', () => {
  const state = sampleState();
  const out = str(input.render(state, { id: 'g2' }));
  assert.match(out, /対局の修正/);
  assert.match(out, /value="2026-05-01"/);
  assert.match(out, /<option value="B" selected/);
  assert.match(out, /value="400"/);
  assert.match(str(input.render(state, { id: 'g4' })), /削除済み/);
  assert.match(str(input.render(state, { id: 'nope' })), /見つかりませんでした/);
  const init = input.initialValues(state, {}, '2026/12/02');
  assert.equal(init.date, '2026/12/02');
  // 「32,000点 → 320 と入力」の案内（SPEC 4-5）
  assert.match(str(input.render(state, {})), /32,000点 → 320/);
});

test('入力：ほかの欄で選んだ人は選べない', () => {
  const state = sampleState();
  const out = str(input.render(state, { id: 'g1' }));
  // 1位の欄（A を選択）では B・C・D が選べない
  const first = out.split('id="name0"')[1].split('</select>')[0];
  assert.match(first, /value="A" selected/);
  assert.match(first, /value="B" disabled/);
  assert.match(first, /value="E">/);
});

test('参加者・設定：ローカルモードと GAS モードで表示が変わる', () => {
  const state = sampleState();
  assert.match(str(players.render(state)), /ローカルモード/);
  const gas = { ...state, source: { mode: 'gas', url: 'https://script.google.com/macros/s/x/exec' } };
  const out = str(players.render(gas));
  assert.match(out, /招待リンク/);
  assert.match(out, /script\.google\.com/);
});

// ---- 本物のデータ（private/ の CSV）ですべての組み合わせを表示 ----

const csvPath = new URL('../private/games.csv', import.meta.url);
const skip = !existsSync(csvPath) && 'private/ の CSV がないため skip';

test('private/ の CSV：すべてのセッション・人・期間で、どの画面もエラーなく表示できる', { skip }, () => {
  const state = {
    source: { mode: 'local' },
    data: {
      games: parseGamesCsv(readFileSync(csvPath, 'utf8')),
      players: parsePlayersCsv(readFileSync(new URL('../private/players.csv', import.meta.url), 'utf8')),
    },
  };
  const sessions = buildSessions(state.data.games);
  const terms = ['all', ...listTerms(activeGames(state.data.games).map((g) => g.date))];
  let n = 0;
  for (const s of sessions) {
    const out = str(session.render(state, { name: s.name }));
    const t = sessionTable(s);
    // 戦績表の合計が計算ロジックと同じ
    for (const total of t.totals) assert.ok(out.includes(formatScore(total)), `${s.name} の合計`);
    assert.doesNotMatch(out, /\d\.\d{2,}/, `${s.name} に誤差のある数字`);
    n++;
  }
  for (const term of terms) {
    for (const v of [ranking, charts]) {
      assert.doesNotMatch(str(v.render(state, { term })), /\d\.\d{2,}|NaN|undefined/);
      n++;
    }
    for (const p of summarize(state.data.games, state.data.players)) {
      assert.doesNotMatch(str(personal.render(state, { name: p.name, term })), /\d\.\d{2,}|NaN|undefined/);
      n++;
    }
  }
  for (const g of state.data.games) {
    assert.doesNotMatch(str(input.render(state, { id: g.id })), /NaN|undefined/);
    n++;
  }
  const list = str(games.render(state, {}));
  assert.match(list, /入力ミスの疑いがある対局 <small>8件/);
  assert.ok(n > 100);
});

test('対局一覧：30件ずつ表示し「もっと見る」で増やす', () => {
  const many = Array.from({ length: 65 }, (_, i) => game('2026/05/01', ['A', 'B', 'C', 'D'], [325, 300, 235, 140], {
    timestamp: `2026-05-01 ${String(10 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00`, id: `m${i}`,
  }));
  const state = { source: { mode: 'local' }, data: { players: samplePlayers, games: many } };
  const count = (out) => (out.match(/<article class="game"/g) || []).length;
  const first = String(games.render(state, {}));
  assert.equal(count(first), 30);
  assert.match(first, /もっと見る（残り 35件）/);
  assert.match(first, /show=60/);
  const all = String(games.render(state, { show: '90' }));
  assert.equal(count(all), 65);
  assert.doesNotMatch(all, /もっと見る/);
  assert.equal(count(String(games.render(state, { show: 'abc' }))), 30);
});
