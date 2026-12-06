/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Адрес API с префиксом /v1. Без него — тот же адрес, что у страницы (Vite пересылает /v1 на API). */
  readonly VITE_API_URL?: string;
  /** '1' — страницы /dev/… и в готовой сборке (замеры на телефоне: `VITE_DEV_PAGES=1 pnpm build:web`). */
  readonly VITE_DEV_PAGES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Хеш бандла нот (vite.config.ts): адрес iframe меняется вместе с бандлом. */
declare const __NOTATION_VERSION__: string;
