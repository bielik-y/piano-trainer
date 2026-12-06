// Бандл нот (packages/notation-view: Verovio + WASM одним index.html) для iframe экрана «Ноты».
// Кладётся в public/notation/index.html (не в git) и пересобирается, если его нет или исходники новее.
// Запускается перед `vite` и `vite build` (scripts в package.json).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const repo = join(import.meta.dirname, '..', '..', '..');
const notationDir = join(repo, 'packages', 'notation-view');
const built = join(notationDir, 'dist', 'index.html');
const target = join(import.meta.dirname, '..', 'public', 'notation', 'index.html');

const mtime = (path) => (existsSync(path) ? statSync(path).mtimeMs : 0);
const newestSource = Math.max(
  ...['src', 'index.html', 'package.json', 'vite.config.ts', '../score-core/src'].flatMap((name) => {
    const path = join(notationDir, name);
    if (!existsSync(path)) return [];
    return statSync(path).isDirectory()
      ? readdirSync(path, { recursive: true }).map((f) => statSync(join(path, String(f))).mtimeMs)
      : [statSync(path).mtimeMs];
  }),
);

if (mtime(built) < newestSource) {
  console.log('Собираю бандл нот (notation-view)…');
  const build = spawnSync('pnpm', ['--filter', '@piano/notation-view', 'build'], { cwd: repo, stdio: 'inherit', shell: true });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

if (mtime(target) < mtime(built)) {
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(built, target);
  console.log(`notation-view → ${target} (${(statSync(target).size / 1024 / 1024).toFixed(1)} МБ)`);
}
