// Кладёт собранный бандл в ассеты мобилки: Metro отдаёт его как asset, WebView открывает файл офлайн.
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');
const from = join(root, 'dist', 'index.html');
const to = join(root, '..', '..', 'apps', 'mobile', 'assets', 'notation', 'index.html');

mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
console.log(`notation-view → ${to} (${(statSync(to).size / 1024 / 1024).toFixed(1)} МБ)`);
