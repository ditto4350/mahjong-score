// gas/Code.gs を Node で動かすための、Googleスプレッドシート等の偽物
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../gas/Code.gs', import.meta.url), 'utf8');

class FakeRange {
  constructor(sheet, row, col, nr, nc) {
    Object.assign(this, { sheet, row, col, nr, nc });
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nr; r++) {
      const src = this.sheet.rows[this.row - 1 + r] ?? [];
      const line = [];
      for (let c = 0; c < this.nc; c++) line.push(src[this.col - 1 + c] ?? '');
      out.push(line);
    }
    return out;
  }
  setValues(values) {
    values.forEach((line, r) => {
      const idx = this.row - 1 + r;
      while (this.sheet.rows.length <= idx) this.sheet.rows.push([]);
      line.forEach((v, c) => (this.sheet.rows[idx][this.col - 1 + c] = v));
    });
    return this;
  }
  setValue(v) {
    return this.setValues([[v]]);
  }
  setNumberFormat(f) {
    this.sheet.formats.push({ row: this.row, col: this.col, nr: this.nr, nc: this.nc, f });
    return this;
  }
}

class FakeSheet {
  constructor(name, rows = []) {
    this.name = name;
    this.rows = rows.map((r) => r.slice());
    this.formats = [];
  }
  getName() { return this.name; }
  getLastRow() {
    let last = 0;
    this.rows.forEach((r, i) => { if (r.some((v) => v !== '' && v !== null && v !== undefined)) last = i + 1; });
    return last;
  }
  getMaxRows() { return Math.max(1000, this.rows.length); }
  getRange(row, col, nr = 1, nc = 1) { return new FakeRange(this, row, col, nr, nc); }
  setFrozenRows() {}
}

const pad = (n) => String(n).padStart(2, '0');
/** Utilities.formatDate（Asia/Tokyo 固定、使う書式だけ） */
function formatDate(date, tz, fmt) {
  if (tz !== 'Asia/Tokyo') throw new Error(`想定外のタイムゾーン: ${tz}`);
  const d = new Date(date.getTime() + 9 * 3600 * 1000);
  return fmt
    .replace('yyyy', d.getUTCFullYear())
    .replace('MM', pad(d.getUTCMonth() + 1))
    .replace('dd', pad(d.getUTCDate()))
    .replace('HH', pad(d.getUTCHours()))
    .replace('mm', pad(d.getUTCMinutes()))
    .replace('ss', pad(d.getUTCSeconds()));
}

/**
 * @param {{games?: any[][], players?: any[][]}} sheets 1行目（列名）を含む行の配列
 * @returns GAS の関数を呼べる context。`ctx.sheets`、`ctx.setNow(date)`、`ctx.get()`、`ctx.post(body)` 付き
 */
export function loadGas(sheets = {}) {
  const book = new Map(Object.entries(sheets).map(([n, rows]) => [n, new FakeSheet(n, rows)]));
  const lock = { held: false, failNext: false };
  const ctx = {
    console: { error() {}, log() {} },
    Logger: { log() {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => book.get(n) ?? null,
        insertSheet: (n) => { const s = new FakeSheet(n); book.set(n, s); return s; },
      }),
      flush() {},
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() {
          if (lock.failNext) { lock.failNext = false; throw new Error('timeout'); }
          lock.held = true;
        },
        releaseLock() { lock.held = false; },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, mime: null, setMimeType(m) { this.mime = m; return this; } }),
    },
    Utilities: { formatDate },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx, { filename: 'Code.gs' });

  let now = new Date('2026-12-02T11:00:00Z'); // 日本時間 20:00:00
  ctx.now_ = () => now;
  ctx.setNow = (d) => { now = d; };
  ctx.sheet = (n) => book.get(n);
  ctx.lock = lock;
  const parse = (out) => {
    assertJson(out);
    return JSON.parse(out.text);
  };
  ctx.get = () => parse(ctx.doGet({}));
  ctx.post = (body) => parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }));
  return ctx;
}

function assertJson(out) {
  if (out.mime !== 'application/json') throw new Error('JSON で返していない');
}
