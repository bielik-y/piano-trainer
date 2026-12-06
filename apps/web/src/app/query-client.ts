import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { defaultShouldDehydrateQuery, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

const DAY = 24 * 60 * 60 * 1000;

/** Ключ кэша партитуры (MusicXML): большой, поэтому только в памяти. */
export const SCORE_KEY = 'score';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { gcTime: 7 * DAY, staleTime: 30 * 1000, retry: 1 },
    },
  });
}

/**
 * Кэш библиотеки в localStorage: после перезагрузки страницы список виден сразу, потом обновляется
 * с сервера. Ключ и buster — как у прежней веб-версии на Expo (тот же адрес :8080, тот же кэш).
 */
export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createSyncStoragePersister({
    storage: typeof window === 'undefined' ? undefined : window.localStorage,
    key: 'library-cache',
  }),
  maxAge: 7 * DAY,
  // v2: у пьесы появилось поле cover — кэш без него сбрасывается.
  buster: 'v2',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => defaultShouldDehydrateQuery(query) && query.queryKey[0] !== SCORE_KEY,
  },
};
