// 手元で画面を確かめるための小さなサーバー（追加のインストール不要）
//   npm run serve            → http://localhost:8080/
//   node scripts/serve.mjs 3000
//
// - この PC からしか開けない（127.0.0.1 で待ち受ける）
// - アプリに必要なファイルだけを返す。private/ は games.csv と players.csv だけ
//   （xlsx や .git などは返さない）
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 8080);
const HOST = '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** 返してよいパスか */
export function isAllowed(urlPath) {
  if (urlPath === '/' || urlPath === '/index.html') return true;
  if (urlPath === '/private/games.csv' || urlPath === '/private/players.csv') return true;
  return /^\/(css|src)\/[\w\-./]+\.(css|js)$/.test(urlPath) && !urlPath.includes('..');
}

export function resolvePath(urlPath) {
  const p = urlPath === '/' ? '/index.html' : urlPath;
  const file = path.resolve(ROOT, `.${p}`);
  if (!file.startsWith(ROOT + path.sep)) return null;
  return file;
}

async function handle(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad Request');
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end('Method Not Allowed');
    return;
  }
  const file = isAllowed(urlPath) ? resolvePath(urlPath) : null;
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
    return;
  }
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not Found');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createServer(handle).listen(PORT, HOST, () => {
    console.log(`http://localhost:${PORT}/ で開けます（止めるときは Ctrl+C）`);
    console.log('private/ の CSV を読み込む「ローカルモード」で動きます。変更はブラウザにだけ保存されます。');
  });
}

export { handle };
