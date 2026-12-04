// Запуск Expo dev-сервера с токеном из ~/.expo-token.
// Нужен потому, что `npx expo login` на Windows падает (см. docs/RUNNING.md).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const tokenFile = join(homedir(), '.expo-token');
const env = { ...process.env };

if (!env.EXPO_TOKEN && existsSync(tokenFile)) {
  env.EXPO_TOKEN = readFileSync(tokenFile, 'utf8').trim();
} else if (!env.EXPO_TOKEN) {
  console.warn(`⚠ Нет ${tokenFile} — Expo Go на iPhone не откроет проект. См. docs/RUNNING.md`);
}

// Бандл нот для WebView кладётся в ассеты мобилки; пересобираем, если его нет или исходники новее.
const notationDir = join(import.meta.dirname, '..', 'packages', 'notation-view');
const notationBundle = join(import.meta.dirname, '..', 'apps', 'mobile', 'assets', 'notation', 'index.html');
const newestSource = Math.max(
  ...['src', 'index.html', 'package.json', 'vite.config.ts'].flatMap((name) => {
    const path = join(notationDir, name);
    if (!existsSync(path)) return [];
    return statSync(path).isDirectory()
      ? readdirSync(path, { recursive: true }).map((f) => statSync(join(path, String(f))).mtimeMs)
      : [statSync(path).mtimeMs];
  }),
);
if (!existsSync(notationBundle) || statSync(notationBundle).mtimeMs < newestSource) {
  console.log('Собираю бандл нот (notation-view)…');
  const build = spawnSync('pnpm', ['--filter', '@piano/notation-view', 'build:mobile'], {
    cwd: join(import.meta.dirname, '..'),
    stdio: 'inherit',
    shell: true,
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

// Веб-версия: страница и API на одном адресе через прокси (scripts/web-proxy.mjs).
if (process.argv.includes('--web')) {
  const { startWebProxy } = await import('./web-proxy.mjs');
  startWebProxy();
}

const child = spawn('npx', ['expo', 'start', ...process.argv.slice(2)], {
  cwd: join(import.meta.dirname, '..', 'apps', 'mobile'),
  env,
  stdio: 'inherit',
  shell: true,
});
child.on('exit', (code) => process.exit(code ?? 0));
