import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';

import { ensureLocalCert } from '../../scripts/local-cert.mjs';

const API_PORT = Number(process.env.API_PORT ?? 3000);
const WEB_PORT = Number(process.env.WEB_PORT ?? 8080);

/**
 * Версия бандла нот (public/notation/index.html, 8 МБ) — хеш содержимого. Идёт в адрес iframe (?v=…):
 * готовая сборка отдаёт такой адрес с вечным кэшем, а новая версия бандла — это новый адрес.
 */
const notationFile = fileURLToPath(new URL('./public/notation/index.html', import.meta.url));
const NOTATION_VERSION = existsSync(notationFile)
  ? createHash('sha256').update(readFileSync(notationFile)).digest('hex').slice(0, 12)
  : 'dev';

/**
 * /v1/… → API: страница и API на одном адресе, телефону в MIDIWeb не нужен второй порт и CORS.
 * Если API не запущен, отвечаем 502 — клиент считает это «нет связи с сервером».
 */
const apiProxy: Record<string, ProxyOptions> = {
  '/v1': {
    target: `http://localhost:${API_PORT}`,
    configure(proxy) {
      proxy.on('error', (_error, _req, res) => {
        if (!('writeHead' in res) || res.headersSent) return;
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('API не запущен: pnpm dev:api');
      });
    },
  },
};

/**
 * HTTPS в локальной сети: в iOS 27 страница по http:// с адреса в сети работает без JIT («Enhanced Security»
 * WebKit), и ноты на iPhone считаются в 10–40 раз медленнее. Сертификат — scripts/local-cert.mjs; WEB_HTTP=1 —
 * по http. Для тестов и сборки сертификат не нужен.
 */
function https(command: 'build' | 'serve') {
  if (command !== 'serve' || process.env.VITEST || process.env.WEB_HTTP === '1') return undefined;
  return ensureLocalCert() ?? undefined;
}

export default defineConfig(({ command }) => ({
  define: { __NOTATION_VERSION__: JSON.stringify(NOTATION_VERSION) },
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // host: true — адрес в локальной сети для iPhone; порт тот же, что у прежней веб-версии,
  // поэтому localStorage (токен устройства, кэш библиотеки) остаётся.
  server: { host: true, port: WEB_PORT, strictPort: true, proxy: apiProxy, https: https(command) },
  preview: { host: true, port: WEB_PORT, strictPort: true, proxy: apiProxy, https: https(command) },
  test: {
    environment: 'happy-dom',
    environmentOptions: { happyDOM: { url: `http://localhost:${WEB_PORT}` } },
    setupFiles: ['./src/test-setup.ts'],
  },
}));
