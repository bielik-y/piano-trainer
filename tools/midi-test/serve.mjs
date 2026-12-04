// Тестовая страница MIDI по локальной сети: node tools/midi-test/serve.mjs [порт]
// Открывать на iPhone в MIDIWeb Browser по адресу компьютера в той же Wi-Fi сети.
// Кнопка «Отправить журнал» сохраняет события в tools/midi-test/logs/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';

const dir = import.meta.dirname;
const port = Number(process.argv[2] ?? 8770);
const logsDir = join(dir, 'logs');

createServer((req, res) => {
  const agent = String(req.headers['user-agent'] ?? '').slice(0, 120);
  console.log(`${new Date().toISOString()} ${req.socket.remoteAddress} ${req.method} ${req.url} ${agent}`);
  if (req.method === 'POST' && req.url === '/diag') {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 100_000) req.destroy();
    });
    req.on('end', () => {
      console.log(`  диагностика: ${body}`);
      res.writeHead(204);
      res.end();
    });
    return;
  }
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(readFileSync(join(dir, 'index.html')));
    return;
  }
  if (req.method === 'POST' && req.url === '/log') {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5_000_000) req.destroy();
    });
    req.on('end', () => {
      mkdirSync(logsDir, { recursive: true });
      const file = join(logsDir, `midi-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
      writeFileSync(file, body);
      console.log(`Журнал сохранён: ${file}`);
      res.writeHead(204);
      res.end();
    });
    return;
  }
  res.writeHead(404);
  res.end();
}).listen(port, '0.0.0.0', () => {
  console.log('Тестовая страница MIDI запущена. Откройте на iPhone в MIDIWeb:');
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${port}`);
    }
  }
});
