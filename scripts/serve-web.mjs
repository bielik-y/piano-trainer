// Готовая веб-версия в локальной сети: apps/web/dist после `pnpm build:web`, с `--expo` —
// прежняя версия на Expo (apps/mobile/dist после `pnpm build:web:expo`).
// Статика со сжатием gzip и кэшем, маршруты приложения → index.html, /v1/… → API (localhost:3000).
// Тот же адрес и порт, что у `pnpm dev:web` (8080): токен устройства в localStorage сохраняется.
// По HTTPS (сертификат — scripts/local-cert.mjs, docs/RUNNING.md): в iOS 27 страница по http:// из локальной сети
// работает без JIT, и Verovio считает в 10–40 раз медленнее. `--http` — по http (для проверки на компьютере).
// Сертификат удостоверяющего центра для установки на телефон — /ca.crt.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer as createHttpServer, request } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import { CA_CERT, ensureLocalCert } from './local-cert.mjs';

const EXPO = process.argv.includes('--expo');
const TLS = process.argv.includes('--http') ? null : ensureLocalCert();
const ROOT = resolve(import.meta.dirname, '..', 'apps', EXPO ? 'mobile' : 'web', 'dist');
const PORT = Number(process.env.WEB_PORT ?? 8080);
const API = { host: 'localhost', port: Number(process.env.API_PORT ?? 3000) };

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.ttf', '.wasm']);
// Имена с хешем содержимого можно кэшировать навсегда: у Expo — entry-a40376bb….js, index.109e5301….html,
// у Vite — всё в dist/assets (index-BcD3f2aZ.js).
const HASHED = EXPO ? /[.-][0-9a-f]{16,}\./ : /[\\/]assets[\\/][^\\/]+-[\w-]{8}\.\w+$/;

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error(`Нет сборки в ${ROOT}. Сначала: pnpm build:web${EXPO ? ':expo' : ''}`);
  process.exit(1);
}

/** Файлы читаются и сжимаются один раз: сборка во время работы сервера не меняется. */
const cache = new Map();
function load(file) {
  let entry = cache.get(file);
  if (!entry) {
    const ext = extname(file);
    const raw = readFileSync(file);
    entry = { raw, gz: COMPRESSIBLE.has(ext) ? gzipSync(raw, { level: 9 }) : null, type: TYPES[ext] };
    cache.set(file, entry);
  }
  return entry;
}

function resolveFile(urlPath) {
  const rel = normalize(decodeURIComponent(urlPath)).replace(/^([/\\])+/, '');
  const file = join(ROOT, rel);
  if (file.startsWith(ROOT) && existsSync(file) && statSync(file).isFile()) return file;
  return null;
}

function proxyToApi(req, res) {
  const upstream = request(
    { ...API, path: req.url, method: req.method, headers: { ...req.headers, host: `${API.host}:${API.port}` } },
    (apiRes) => {
      res.writeHead(apiRes.statusCode ?? 502, apiRes.headers);
      apiRes.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy();
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'network', message: 'API не запущен: pnpm dev:api' }));
  });
  req.pipe(upstream);
}

const createServer = TLS ? (handler) => createHttpsServer(TLS, handler) : createHttpServer;

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://local');
  if (url.pathname.startsWith('/v1/')) return proxyToApi(req, res);
  // Сертификат удостоверяющего центра — поставить на телефон, чтобы не было предупреждения (docs/RUNNING.md).
  if (url.pathname === '/ca.crt' && existsSync(CA_CERT)) {
    res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="piano-trainer-ca.crt"' });
    return res.end(readFileSync(CA_CERT));
  }

  // Ассеты лежат в dist/assets/…; маршруты приложения (/piece/…/notes) — это index.html.
  const file = resolveFile(url.pathname) ?? join(ROOT, 'index.html');
  const { raw, gz, type } = load(file);
  const gzip = gz && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  const headers = {
    'Content-Type': type ?? 'application/octet-stream',
    // Бандл нот с ?v=<хеш> (адрес меняется вместе с файлом) — тоже навсегда.
    'Cache-Control': HASHED.test(file) || url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'no-cache',
    Vary: 'Accept-Encoding',
  };
  if (gzip) headers['Content-Encoding'] = 'gzip';
  const body = gzip ? gz : raw;
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(PORT, '0.0.0.0', () => {
  console.log('\nВеб-версия Piano Trainer (готовая сборка):');
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) console.log(`  ${TLS ? 'https' : 'http'}://${a.address}:${PORT}`);
  }
  console.log('API запускается отдельно: pnpm dev:api\n');
});
