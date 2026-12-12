import type { Session } from '@piano/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { SESSION_KEY } from '@/app/query-client';
import { fetchSession, loginByEmail, logout } from '@/services/api/auth';

/** Кто вошёл на устройстве. Кэш переживает перезагрузку, но при запуске сверяется с сервером. */
export function useSession() {
  return useQuery({ queryKey: SESSION_KEY, queryFn: fetchSession, staleTime: 0 });
}

/**
 * Всё, кроме сессии: её запрос не удаляем, а перезаписываем — иначе AuthGate, подписанный на
 * удалённый запрос, не увидит новую сессию.
 */
const notSession = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] !== SESSION_KEY[0] };

/** Вход: кэш прошлого пользователя (или анонимного устройства) выбрасывается целиком. */
export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => loginByEmail(email),
    onSuccess: (session) => {
      client.removeQueries(notSession);
      client.setQueryData<Session>(SESSION_KEY, session);
    },
  });
}

/** Выход: библиотека и всё остальное из кэша пропадают, остаётся экран входа. */
export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      client.removeQueries(notSession);
      client.setQueryData<Session>(SESSION_KEY, { user: null });
    },
  });
}
