// グラフ（Chart.js を CDN から読み込む。index.html の <script>）
// 色は dataviz の検証済みパレット。系列の色は「人」に付け、順位では塗り替えない

/** カテゴリの色（固定の順。8色まで） */
export const SERIES = Object.freeze({
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
});
export const MAX_SERIES = 8;

/** 1位〜4位（順序のある1色の濃淡。1位がいちばん目立つ） */
export const RANK_COLORS = Object.freeze({
  light: ['#0e3d7e', '#2370cd', '#519ced', '#84b9f3'],
  dark: ['#9dc8f7', '#519ced', '#2370cd', '#1757ac'],
});

const CHROME = {
  light: { text: '#191919', sub: '#666666', grid: '#e7e7e7', axis: '#c2c2c2', surface: '#ffffff' },
  dark: { text: '#efefef', sub: '#9c9c9c', grid: '#303030', axis: '#474747', surface: '#191919' },
};

export function colorMode() {
  const forced = document.documentElement.dataset.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function chartAvailable() {
  return typeof window !== 'undefined' && typeof window.Chart === 'function';
}

/**
 * 人 → 色の番号。選んだ順に空いている番号を使い、選ばれている間は変えない
 * @param {Map<string, number>} slots 前回の割り当て（書き換える）
 * @param {string[]} names いま選ばれている人
 */
export function assignSlots(slots, names) {
  for (const n of [...slots.keys()]) if (!names.includes(n)) slots.delete(n);
  for (const n of names) {
    if (slots.has(n)) continue;
    const used = new Set(slots.values());
    let s = 0;
    while (used.has(s)) s++;
    slots.set(n, s);
  }
  return slots;
}

function baseOptions(mode, { yTitle, percent = false, horizontal = false } = {}) {
  const c = CHROME[mode];
  const valueAxis = {
    grid: { color: c.grid },
    border: { color: c.axis },
    ticks: { color: c.sub, ...(percent ? { callback: (v) => `${v}%` } : {}) },
    title: yTitle ? { display: true, text: yTitle, color: c.sub } : undefined,
  };
  const categoryAxis = {
    grid: { display: false },
    border: { color: c.axis },
    ticks: { color: c.sub, autoSkip: true, maxRotation: 0 },
  };
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    color: c.sub,
    font: { family: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
    plugins: {
      legend: { labels: { color: c.sub, boxWidth: 12, boxHeight: 12, usePointStyle: true } },
      tooltip: {
        backgroundColor: mode === 'dark' ? '#2a2a2a' : '#ffffff',
        titleColor: c.text,
        bodyColor: c.text,
        borderColor: mode === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(11,11,11,0.10)',
        borderWidth: 1,
        padding: 10,
      },
    },
    scales: horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis },
  };
}

/**
 * 折れ線（累計スコア・その日の流れ）
 * @param {{labels: string[], series: {name: string, values: number[], slot: number}[], titles?: string[], yTitle?: string}} spec
 */
export function lineChart(canvas, spec) {
  const mode = colorMode();
  const opts = baseOptions(mode, { yTitle: spec.yTitle });
  opts.interaction = { mode: 'index', intersect: false };
  opts.plugins.tooltip.callbacks = {
    title: (items) => (spec.titles ? spec.titles[items[0].dataIndex] : items[0].label),
    label: (item) => ` ${item.dataset.label}：${item.parsed.y > 0 ? '+' : ''}${item.parsed.y.toFixed(1)}`,
  };
  opts.plugins.tooltip.itemSort = (a, b) => b.parsed.y - a.parsed.y;
  return new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: spec.labels,
      datasets: spec.series.map((s) => ({
        label: s.name,
        data: s.values,
        borderColor: SERIES[mode][s.slot],
        backgroundColor: SERIES[mode][s.slot],
        borderWidth: 2,
        pointRadius: spec.labels.length > 20 ? 0 : 3,
        pointHoverRadius: 5,
        pointHoverBorderColor: CHROME[mode].surface,
        pointHoverBorderWidth: 2,
        tension: 0,
      })),
    },
    options: opts,
  });
}

/**
 * 順位の分布（横向きの100%積み上げ棒）
 * @param {{name: string, counts: number[], count: number}[]} rows
 */
export function rankBarChart(canvas, rows) {
  const mode = colorMode();
  const opts = baseOptions(mode, { percent: true, horizontal: true });
  opts.indexAxis = 'y';
  opts.scales.x.stacked = true;
  opts.scales.x.max = 100;
  opts.scales.y.stacked = true;
  opts.plugins.tooltip.callbacks = {
    title: (items) => `${rows[items[0].dataIndex].name}（${rows[items[0].dataIndex].count}対局）`,
    label: (item) => ` ${item.dataset.label}：${rows[item.dataIndex].counts[item.datasetIndex]}回（${item.parsed.x.toFixed(1)}%）`,
  };
  return new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: rows.map((r) => r.name),
      datasets: [0, 1, 2, 3].map((k) => ({
        label: `${k + 1}位`,
        data: rows.map((r) => Math.round((r.counts[k] / r.count) * 1000) / 10),
        backgroundColor: RANK_COLORS[mode][k],
        borderColor: CHROME[mode].surface,
        borderWidth: { left: k ? 1 : 0, right: k < 3 ? 1 : 0 },
        borderSkipped: false,
        borderRadius: 0,
        barPercentage: 0.8,
      })),
    },
    options: opts,
  });
}
