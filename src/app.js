// アプリの入口：データを読み込み、URL の # に合わせて画面を出す
import { html } from './ui/html.js';
import { MENU, parseRoute, routeHash } from './ui/router.js';
import {
  createGasSource, createLocalSource, resolveSourceConfig, STORAGE_API_URL,
} from './data/sources.js';
import { UserError } from './data/actions.js';
import * as input from './views/input.js';
import * as session from './views/session.js';
import * as ranking from './views/ranking.js';
import * as personal from './views/personal.js';
import * as charts from './views/charts.js';
import * as games from './views/games.js';
import * as players from './views/players.js';

const VIEWS = { input, session, ranking, personal, charts, games, players };

const root = document.getElementById('view');
const nav = document.getElementById('nav');
const toastBox = document.getElementById('toast');
const banner = document.getElementById('banner');
let storage;
try {
  storage = window.localStorage;
} catch {
  storage = null; // プライベートブラウズなどで使えないとき
}

const app = {
  state: { data: null, source: null },
  source: null,
  charts: [],
  lastRoute: null,

  addChart(chart) {
    this.charts.push(chart);
  },

  navigate(name, query = {}, { replace = false } = {}) {
    const hash = routeHash(name, query);
    if (replace) {
      history.replaceState(null, '', hash);
      renderView();
    } else if (location.hash === hash) {
      renderView();
    } else {
      location.hash = hash; // hashchange で renderView
    }
  },

  /** 書き込み。成功したら最新のデータで画面を描き直し、結果を返す。失敗したらメッセージを出して null */
  async send(action) {
    setBusy(true);
    try {
      const out = await this.source.send(action);
      this.state.data = out.data;
      renderView();
      return out;
    } catch (err) {
      console.error(err);
      const message = err instanceof UserError ? err.message : `保存できませんでした：${err.message}`;
      this.toast(message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  },

  toast(message, kind = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.textContent = message;
    toastBox.append(el);
    setTimeout(() => el.remove(), kind === 'error' ? 7000 : 3000);
  },

  useApiUrl(url) {
    storage?.setItem(STORAGE_API_URL, url);
    location.replace(`${location.pathname}${location.search}#/session`);
    location.reload();
  },

  forgetApiUrl() {
    storage?.removeItem(STORAGE_API_URL);
    location.replace(`${location.pathname}${location.search}#/session`);
    location.reload();
  },

  resetLocal() {
    this.source.reset?.();
    load();
  },
};

function setBusy(on) {
  document.body.classList.toggle('busy', on);
}

function renderNav(current) {
  nav.innerHTML = String(html`${MENU.map((m) => html`
    <a href="${routeHash(m.route)}" class="${m.route === current ? 'active' : ''}"${m.route === current ? html` aria-current="page"` : ''}>
      <span class="icon" aria-hidden="true">${m.icon}</span><span class="label">${m.label}</span>
    </a>`)}`);
}

function renderBanner() {
  const src = app.state.source;
  if (src?.mode === 'local') {
    banner.hidden = false;
    banner.innerHTML = String(html`<strong>ローカルモード</strong>：private/ の CSV を表示中。記録・修正はこのブラウザにだけ保存されます（<a href="#/players">設定</a>）`);
  } else {
    banner.hidden = true;
  }
}

function destroyCharts() {
  app.charts.forEach((c) => c.destroy());
  app.charts = [];
}

function renderView() {
  if (!app.state.data) return;
  destroyCharts();
  const { name, query } = parseRoute(location.hash);
  const view = VIEWS[name];
  renderNav(name === 'players' ? null : name);
  try {
    root.innerHTML = String(view.render(app.state, query));
    document.title = `${view.title} | 麻雀スコア`;
    bindNavControls(name, query);
    view.mount?.(root, app, query);
  } catch (err) {
    console.error(err);
    root.innerHTML = String(html`<div class="empty error"><p>表示できませんでした：${err.message}</p></div>`);
  }
  if (app.lastRoute !== name) window.scrollTo(0, 0);
  app.lastRoute = name;
}

/** <select data-nav="画面" data-key="クエリ名" data-keep="残すクエリ名"> を選んだら画面を切り替える */
function bindNavControls(name, query) {
  root.querySelectorAll('select[data-nav]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const next = { [sel.dataset.key]: sel.value };
      for (const k of (sel.dataset.keep || '').split(',').filter(Boolean)) next[k] = query[k];
      app.navigate(sel.dataset.nav, next);
    });
  });
}

function renderLoading() {
  root.innerHTML = '<div class="empty"><p class="loading">読み込み中…</p></div>';
}

function renderLoadError(err) {
  const src = app.state.source;
  const isLocal = src?.mode === 'local';
  root.innerHTML = String(html`
    <div class="empty error">
      ${isLocal ? html`
        <h1 class="page-title">データの場所が設定されていません</h1>
        <p>友人から届いた<strong>招待リンク</strong>から開いてください。</p>
        <p class="sub">（手元で試すときは <code>npm run serve</code> で開くと private/ の CSV を表示します）</p>
      ` : html`
        <h1 class="page-title">データを読み込めませんでした</h1>
        <p>${err.message}</p>
        <p><button type="button" class="button primary" id="retry">もう一度読み込む</button></p>
      `}
      <form id="setup-form" class="form card">
        <label class="field">
          <span>GAS のウェブアプリの URL</span>
          <input type="url" name="url" placeholder="https://script.google.com/macros/s/…/exec" value="${src?.mode === 'gas' ? src.url : ''}">
        </label>
        <div class="actions"><button type="submit" class="button">この URL を使う</button></div>
      </form>
    </div>`);
  root.querySelector('#retry')?.addEventListener('click', load);
  root.querySelector('#setup-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = String(new FormData(e.target).get('url') ?? '').trim();
    try {
      createGasSource(url);
      app.useApiUrl(url);
    } catch (er) {
      app.toast(er.message, 'error');
    }
  });
}

async function load() {
  renderLoading();
  try {
    app.state.data = await app.source.load();
    renderBanner();
    renderView();
  } catch (err) {
    console.error(err);
    app.state.data = null;
    renderNav(null);
    renderLoadError(err);
  }
}

function start() {
  const config = resolveSourceConfig(location.hash, storage);
  if (config.mode === 'gas') {
    app.source = createGasSource(config.url);
    app.state.source = { mode: 'gas', url: config.url };
    if (config.fromInvite) {
      // 招待リンクの URL を履歴に残さない
      history.replaceState(null, '', `${location.pathname}${location.search}#/session`);
    }
  } else {
    app.source = createLocalSource({ storage });
    app.state.source = { mode: 'local' };
  }
  window.addEventListener('hashchange', renderView);
  document.getElementById('reload').addEventListener('click', () => {
    if (app.state.source.mode === 'local' || !app.state.data) load();
    else load().then(() => app.toast('最新の状態にしました'));
  });
  load();
}

start();
