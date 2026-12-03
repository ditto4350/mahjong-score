// 画面の切り替え（URL の # の部分で決める。例：#/session?name=2026%2F11%2F15）

export const ROUTES = Object.freeze(['input', 'session', 'ranking', 'personal', 'charts', 'games', 'players']);
export const DEFAULT_ROUTE = 'session';

/** 上のメニュー（スマホは上のバーの2段目、PC は上のバーの中。SPEC 4-8） */
export const MENU = Object.freeze([
  { route: 'input', label: '記録', icon: '✎' },
  { route: 'session', label: '戦績', icon: '▦' },
  { route: 'ranking', label: 'ランキング', icon: '♛' },
  { route: 'personal', label: '個人成績', icon: '☺' },
  { route: 'charts', label: 'グラフ', icon: '↗' },
  { route: 'games', label: '対局一覧', icon: '☰' },
]);

/** '#/session?name=x' → { name: 'session', query: { name: 'x' } } */
export function parseRoute(hash) {
  const m = /^#\/([a-z]+)(?:\?(.*))?$/.exec(hash || '');
  if (!m || !ROUTES.includes(m[1])) return { name: DEFAULT_ROUTE, query: {} };
  return { name: m[1], query: Object.fromEntries(new URLSearchParams(m[2] || '')) };
}

/** { name, query } → '#/session?name=x'（空の値は付けない） */
export function routeHash(name, query = {}) {
  const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const s = q.toString();
  return `#/${name}${s ? `?${s}` : ''}`;
}
