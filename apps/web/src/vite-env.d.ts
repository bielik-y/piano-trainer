/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Адрес API с префиксом /v1. Без него — тот же адрес, что у страницы (Vite пересылает /v1 на API). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
