import { Asset } from 'expo-asset';

/**
 * Бандл нот (packages/notation-view → assets/notation/index.html): один HTML с Verovio и WASM.
 * Собирается `pnpm --filter @piano/notation-view build:mobile`, `pnpm dev:mobile` делает это сам.
 * Metro отдаёт .html как ассет (metro.config.js).
 */
const bundleModule: number = require('../../../assets/notation/index.html');

export type NotationBundle = {
  /** file:// на локальную копию бандла. */
  uri: string;
  /** Папка с бандлом: iOS WebView читает файлы только внутри allowingReadAccessToURL. */
  readAccessDir: string;
  /** Сколько заняла подготовка файла (скачивание с dev-сервера в Expo Go, дальше из кэша). */
  loadMs: number;
};

let cached: Promise<NotationBundle> | null = null;

/** Готовит локальный файл бандла; результат один на запуск приложения. */
export function loadNotationBundle(): Promise<NotationBundle> {
  cached ??= (async () => {
    const started = Date.now();
    const asset = await Asset.fromModule(bundleModule).downloadAsync();
    const uri = asset.localUri ?? asset.uri;
    return { uri, readAccessDir: uri.slice(0, uri.lastIndexOf('/') + 1), loadMs: Date.now() - started };
  })();
  cached.catch(() => {
    cached = null; // при ошибке следующая попытка начнёт заново
  });
  return cached;
}
