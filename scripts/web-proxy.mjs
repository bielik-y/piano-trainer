// Один адрес для веб-версии в локальной сети: /v1/… → API (localhost:3000), остальное → dev-сервер
// Expo (localhost:8081), включая WebSocket горячей перезагрузки. Страница и API на одном origin:
// не нужны CORS и второй порт, а встроенные браузеры не режут запросы к API.
import { request } from 'node:http';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';

const PORT = Number(process.env.WEB_PROXY_PORT ?? 8080);
const API = { host: 'localhost', port: Number(process.env.API_PORT ?? 3000) };
const EXPO = { host: 'localhost', port: Number(process.env.EXPO_PORT ?? 8081) };

const targetFor = (url = '') => (url.startsWith('/v1/') ? API : EXPO);

/**
 * Заголовки для upstream: host и origin — адрес самого сервера. Dev-сервер Expo отвечает 500 на
 * запросы с «чужим» Origin (например, шрифты, которые браузер грузит в режиме CORS).
 */
function upstreamHeaders(headers, target) {
  const self = `${target.host}:${target.port}`;
  const result = { ...headers, host: self };
  if (result.origin) result.origin = `http://${self}`;
  return result;
}

export function startWebProxy() {
  const server = createServer((req, res) => {
    const target = targetFor(req.url);
    const upstream = request(
      {
        ...target,
        path: req.url,
        method: req.method,
        headers: upstreamHeaders(req.headers, target),
      },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );
    upstream.on('error', () => {
      if (res.headersSent) return res.destroy();
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify(
          target === API
            ? { code: 'network', message: 'API не запущен: pnpm dev:api' }
            : { code: 'network', message: 'Dev-сервер Expo ещё запускается' },
        ),
      );
    });
    req.pipe(upstream);
  });

  // WebSocket (горячая перезагрузка, логи): пересылаем соединение как есть.
  server.on('upgrade', (req, socket, head) => {
    const target = targetFor(req.url);
    const upstream = connect(target.port, target.host, () => {
      const headers = Object.entries(upstreamHeaders(req.headers, target))
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
        .join('\r\n');
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
      upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log('\nВеб-версия Piano Trainer (страница и API на одном адресе):');
    for (const list of Object.values(networkInterfaces())) {
      for (const a of list ?? []) {
        if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${PORT}`);
      }
    }
    console.log('На iPhone открывайте этот адрес в MIDIWeb Browser. API запускается отдельно: pnpm dev:api\n');
  });
  return server;
}
