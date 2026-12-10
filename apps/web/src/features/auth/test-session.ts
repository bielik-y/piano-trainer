import type { Session } from '@piano/contracts';
import type { QueryClient } from '@tanstack/react-query';

import { SESSION_KEY } from '@/app/query-client';

/** Для тестов экранов за входом: пользователь, который уже вошёл. */
export const TEST_SESSION: Session = { user: { id: '01900000-0000-7000-8000-00000000aaaa', email: 'me@test.ru' } };

/** QueryClient, в котором вход уже выполнен: экран за AuthGate открывается сразу. */
export function signedIn(client: QueryClient): QueryClient {
  client.setQueryData(SESSION_KEY, TEST_SESSION);
  return client;
}
