import { fileURLToPath } from 'node:url';

import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import type { ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';

const API_PORT = Number(process.env.API_PORT ?? 3000);
const WEB_PORT = Number(process.env.WEB_PORT ?? 8080);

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

export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // host: true — адрес в локальной сети для iPhone; порт тот же, что у прежней веб-версии,
  // поэтому localStorage (токен устройства, кэш библиотеки) остаётся.
  server: { host: true, port: WEB_PORT, strictPort: true, proxy: apiProxy },
  preview: { host: true, port: WEB_PORT, strictPort: true, proxy: apiProxy },
  test: {
    environment: 'happy-dom',
    environmentOptions: { happyDOM: { url: `http://localhost:${WEB_PORT}` } },
    setupFiles: ['./src/test-setup.ts'],
  },
});
