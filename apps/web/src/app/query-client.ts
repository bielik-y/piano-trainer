import type { Session } from '@piano/contracts';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { defaultShouldDehydrateQuery, MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

import { RequestError } from '@/services/api/client';

const DAY = 24 * 60 * 60 * 1000;

/** Ключ кэша партитуры (MusicXML): большой, поэтому только в памяти. */
export const SCORE_KEY = 'score';

/** Ключ сессии входа по почте (features/auth). */
export const SESSION_KEY = ['session'] as const;

const isLoginRequired = (error: unknown) => error instanceof RequestError && error.code === 'login_required';

export function createQueryClient(): QueryClient {
  // Сервер ответил «нужен вход» (вышли на другом устройстве, база сброшена) — показываем экран входа.
  const onError = (error: unknown) => {
    if (isLoginRequired(error)) client.setQueryData<Session>(SESSION_KEY, { user: null });
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        gcTime: 7 * DAY,
        staleTime: 30 * 1000,
        retry: (count, error) => !isLoginRequired(error) && count < 1,
      },
    },
  });
  return client;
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
  // v2: у пьесы появилось поле cover — кэш без него сбрасывается. v3: у пьесы — progress, у тактов в
  // статусах разучивания — cleanDays и lastCleanDay (правило двух дней).
  buster: 'v3',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => defaultShouldDehydrateQuery(query) && query.queryKey[0] !== SCORE_KEY,
  },
};
