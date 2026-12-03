// 本物のブラウザ（Microsoft Edge / Chrome、画面なし）で画面を開いて確かめる
//   node scripts/browser-check.mjs
//
// - ローカルモード（private/ の CSV）で、すべての画面をスマホ幅と PC 幅で開き、
//   エラーが出ないこと・中身が表示されることを確かめて、スクリーンショットを .tmp/screens/ に保存する
// - 記録 → 確認 → 保存、修正、削除 → 元に戻す、参加者の追加 を実際に操作する
//   （変更はブラウザの localStorage だけ。ブラウザの設定は .tmp/browser-profile/ に作り、終わったら消す）
// 追加のインストールは不要（Node の WebSocket で DevTools Protocol を使う）
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.tmp');
const PROFILE = path.join(TMP, 'browser-profile');
const SHOTS = path.join(TMP, 'screens');

const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? '✔' : '✖'} ${label}${detail ? `  ${detail}` : ''}`);
  if (!ok) failed++;
};

// ---- DevTools Protocol ----

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.listeners.forEach((fn) => fn(msg));
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    return new Cdp(ws);
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(fn) {
    this.listeners.push(fn);
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async waitFor(expr, timeout = 10000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (await this.eval(`!!(${expr})`)) return true;
      await sleep(100);
    }
    return false;
  }
  close() {
    this.ws.close();
  }
}

async function launchBrowser() {
  const exe = BROWSERS.find((b) => existsSync(b));
  if (!exe) throw new Error('Edge か Chrome が見つかりません');
  rmSync(PROFILE, { recursive: true, force: true });
  mkdirSync(PROFILE, { recursive: true });
  const proc = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--disable-background-networking', '--disable-component-update', '--lang=ja-JP', 'about:blank',
  ], { stdio: 'ignore' });
  const portFile = path.join(PROFILE, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('ブラウザが起動しませんでした');
  const port = Number(readFileSync(portFile, 'utf8').split('\n')[0]);
  return { proc, port, exe };
}

async function openPage(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const cdp = await Cdp.connect(target.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  return cdp;
}

// ---- 確かめること ----

const VIEWPORTS = {
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, mobile: true },
  pc: { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
};

const PAGES = [
  ['session', '#/session', '#view .page-title', '戦績'],
  ['session-2026-11-15', '#/session?name=2026%2F11%2F15', '#view .page-title', '2026年11月15日の戦績'],
  ['ranking', '#/ranking', '#view .page-title', 'スコアランキング'],
  ['ranking-all', '#/ranking?term=all', '#view .page-title', '通算スコアランキング'],
  ['personal', '#/personal', '#view .page-title', 'の個人成績'],
  ['charts', '#/charts', '#view .page-title', 'グラフ'],
  ['games', '#/games', '#view .page-title', '対局一覧'],
  ['input', '#/input', '#view .page-title', '対局の記録'],
  ['players', '#/players', '#view .page-title', '参加者'],
];

async function shot(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
}

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  const server = createServer(handle);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const { proc, port, exe } = await launchBrowser();
  console.log(`ブラウザ：${path.basename(exe)}  ページ：${base}`);
  let cdp;
  try {
    cdp = await openPage(port);
    const errors = [];
    cdp.on((m) => {
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
      if (m.method === 'Page.javascriptDialogOpening') cdp.send('Page.handleJavaScriptDialog', { accept: true });
    });

    // 1. 各画面
    for (const [vp, metrics] of Object.entries(VIEWPORTS)) {
      await cdp.send('Emulation.setDeviceMetricsOverride', metrics);
      for (const [name, hash, sel, text] of PAGES) {
        errors.length = 0;
        await cdp.send('Page.navigate', { url: `${base}${hash}` });
        const ok = await cdp.waitFor(`document.querySelector(${JSON.stringify(sel)})?.textContent.includes(${JSON.stringify(text)})`);
        await sleep(name.startsWith('charts') || name.startsWith('session') ? 800 : 200);
        const info = await cdp.eval(`({
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          charts: [...document.querySelectorAll('canvas')].map((c) => c.width > 0 && c.height > 0),
          fallback: [...document.querySelectorAll('.chart-fallback')].some((p) => !p.hidden),
          navBottom: (() => { const r = document.getElementById('nav').getBoundingClientRect(); return r.bottom >= window.innerHeight - 2; })(),
        })`);
        check(`${vp} ${name}：表示`, ok);
        check(`${vp} ${name}：エラーなし`, errors.length === 0, errors.join(' / '));
        check(`${vp} ${name}：横にはみ出さない`, !info.overflow);
        if (info.charts.length) check(`${vp} ${name}：グラフ ${info.charts.length}個`, info.charts.every(Boolean) && !info.fallback);
        if (name === 'session') check(`${vp}：メニューは${vp === 'mobile' ? '下' : '上'}`, info.navBottom === (vp === 'mobile'));
        await shot(cdp, `${vp}-${name}`);
      }
    }

    // ダークモード（スマホ幅）
    await cdp.send('Emulation.setDeviceMetricsOverride', VIEWPORTS.mobile);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
    for (const [name, hash] of [['session', '#/session?name=2026%2F11%2F15'], ['charts', '#/charts'], ['games', '#/games']]) {
      errors.length = 0;
      await cdp.send('Page.navigate', { url: `${base}${hash}` });
      await cdp.waitFor(`document.querySelector('#view .page-title')`);
      await sleep(800);
      check(`dark ${name}：エラーなし`, errors.length === 0, errors.join(' / '));
      await shot(cdp, `dark-${name}`);
    }
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

    // 2. 操作（スマホ幅）
    errors.length = 0;
    await cdp.send('Page.navigate', { url: `${base}#/input` });
    await cdp.waitFor(`document.querySelector('#game-form')`);
    const names = await cdp.eval(`[...document.querySelector('#name0').options].map((o) => o.value).filter(Boolean).slice(0, 4)`);
    const before = await cdp.eval(`JSON.parse(localStorage.getItem('mahjong-score.localData.v1') || 'null')`);
    check('最初はブラウザに変更が保存されていない', before === null);

    const fill = (k, name, point) => `(() => {
      const s = document.querySelector('#name${k}'); s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('change', { bubbles: true }));
      const p = document.querySelector('#point${k}'); p.value = ${JSON.stringify(point)}; p.dispatchEvent(new Event('input', { bubbles: true }));
    })()`;
    // 同じ人を2回選べない
    await cdp.eval(fill(0, names[0], '325'));
    check('ほかの欄で選んだ人は選べない', await cdp.eval(`[...document.querySelector('#name1').options].find((o) => o.value === ${JSON.stringify(names[0])}).disabled`));
    await cdp.eval(fill(1, names[1], '300'));
    await cdp.eval(fill(2, names[2], '25'));
    await cdp.eval(fill(3, names[3], '140'));
    check('合計が1000でない警告', await cdp.eval(`document.querySelector('#form-status').textContent.includes('合計が 790')`));
    check('得点の順と順位が合わない警告', await cdp.eval(`document.querySelector('#form-status').textContent.includes('得点の大きい順と順位が合っていません')`));
    check('入力中にスコアが出る', await cdp.eval(`document.querySelector('[data-preview="0"]').textContent === '+52.5'`));
    await cdp.eval(fill(2, names[2], '235'));
    await shot(cdp, 'flow-1-input');
    await cdp.eval(`document.querySelector('#game-form button[type=submit]').click()`);
    check('確認画面', await cdp.waitFor(`!document.querySelector('#confirm').hidden`));
    const confirmText = await cdp.eval(`document.querySelector('#confirm').textContent.replace(/\\s+/g, ' ')`);
    check('確認画面に計算後のスコア', ['+52.5', '+10.0', '-16.5', '-46.0'].every((s) => confirmText.includes(s)), confirmText.slice(0, 120));
    await shot(cdp, 'flow-2-confirm');
    await cdp.eval(`document.querySelector('#confirm [data-act="save"]').click()`);
    check('保存すると戦績に移る', await cdp.waitFor(`location.hash.startsWith('#/session') && document.querySelector('.toast')?.textContent.includes('保存しました')`));
    const today = await cdp.eval(`(() => { const d = new Date(Date.now() + 9 * 3600e3); return d.toISOString().slice(0, 10).replace(/-/g, '/'); })()`);
    check('今日の戦績に出る', await cdp.waitFor(`document.querySelector('#view .page-title').textContent.includes(${JSON.stringify(`${Number(today.slice(5, 7))}月${Number(today.slice(8))}日`)})`));
    await shot(cdp, 'flow-3-saved');
    const saved = await cdp.eval(`JSON.parse(localStorage.getItem('mahjong-score.localData.v1')).games.length`);
    check('ブラウザに保存（93件）', saved === 93, String(saved));

    // 修正
    await cdp.eval(`document.querySelector('.score-grid a.small').click()`);
    await cdp.waitFor(`document.querySelector('#view .page-title')?.textContent === '対局の修正'`);
    await cdp.eval(fill(0, names[0], '330'));
    await cdp.eval(fill(1, names[1], '295'));
    await cdp.eval(`document.querySelector('#game-form button[type=submit]').click()`);
    await cdp.waitFor(`!document.querySelector('#confirm').hidden`);
    await cdp.eval(`document.querySelector('#confirm [data-act="save"]').click()`);
    check('修正すると対局一覧に移る', await cdp.waitFor(`location.hash.startsWith('#/games') && document.querySelector('.toast')?.textContent.includes('直しました')`));
    check('修正が反映', await cdp.eval(`JSON.parse(localStorage.getItem('mahjong-score.localData.v1')).games.at(-1).points[0] === 330`));

    // 削除 → 元に戻す
    const id = await cdp.eval(`JSON.parse(localStorage.getItem('mahjong-score.localData.v1')).games.at(-1).id`);
    await cdp.eval(`document.querySelector('.game-list:not(details .game-list) .game[data-id="${id}"] [data-act="delete"]').click()`);
    check('削除（確認ダイアログ → 一覧から消える）', await cdp.waitFor(`!document.querySelector('.game[data-id="${id}"]') && document.querySelector('.toast')?.textContent.includes('削除しました')`));
    await cdp.eval(`document.querySelector('[data-nav-toggle="deleted"]').click()`);
    check('削除済みを表示', await cdp.waitFor(`document.querySelector('.game.deleted[data-id="${id}"]')`));
    await shot(cdp, 'flow-4-deleted');
    await cdp.eval(`document.querySelector('.game[data-id="${id}"] [data-act="restore"]').click()`);
    check('元に戻す', await cdp.waitFor(`document.querySelector('.game[data-id="${id}"]:not(.deleted)')`));

    // 参加者の追加
    await cdp.send('Page.navigate', { url: `${base}#/players` });
    await cdp.waitFor(`document.querySelector('#player-form')`);
    await cdp.eval(`(() => { const f = document.querySelector('#player-form'); f.name.value = 'テスト参加者'; f.guest.checked = true; f.requestSubmit(); })()`);
    check('参加者を追加', await cdp.waitFor(`document.querySelector('[data-guest="テスト参加者"]')?.checked === true`));
    await cdp.eval(`document.querySelector('[data-guest="テスト参加者"]').click()`);
    check('ゲストを外す', await cdp.waitFor(`JSON.parse(localStorage.getItem('mahjong-score.localData.v1')).players.at(-1).guest === false`));

    // CSV の内容に戻す
    await cdp.eval(`document.querySelector('[data-act="reset-local"]').click()`);
    check('CSV の内容に戻す', await cdp.waitFor(`localStorage.getItem('mahjong-score.localData.v1') === null && !document.querySelector('[data-guest="テスト参加者"]')`));
    check('操作中にエラーなし', errors.length === 0, errors.join(' / '));

    // 3. GAS の URL がおかしいとき（招待リンクの形だが中身が違う）
    errors.length = 0;
    await cdp.send('Page.navigate', { url: `${base}#api=${encodeURIComponent('https://evil.example.com/exec')}` });
    check('おかしな招待リンクは使わない（ローカルモードのまま）', await cdp.waitFor(`document.getElementById('banner') && !document.getElementById('banner').hidden`));
  } finally {
    cdp?.close();
    proc.kill();
    server.close();
    await sleep(500);
    try {
      rmSync(PROFILE, { recursive: true, force: true });
    } catch {
      // ブラウザの終了待ち。次に実行したときに消える
    }
  }
  console.log(`\nスクリーンショット：${path.relative(ROOT, SHOTS)}${path.sep}`);
  console.log(failed ? `${failed}件 うまくいきませんでした` : 'すべて OK');
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
