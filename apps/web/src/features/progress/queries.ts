import type { Attempt } from '@piano/contracts';
import { advanceProgress, type ProgressDetails } from '@piano/practice-engine';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { useSession } from '@/features/auth/queries';
import { keys } from '@/features/library/queries';
import { fetchPieceProgress } from '@/services/api/library';
import { attemptQueue } from '@/services/attempt-queue';

/** Ключ статусов тактов пьесы: ['progress', pieceId]. */
export const progressKey = (pieceId: string) => ['progress', pieceId] as const;

/** Пока очередь не пуста, раз в столько отправка повторяется сама (на случай, если `online` не пришло). */
const RETRY_MS = 30_000;

/** После отправки попыток сервер пересчитал прогресс: обновить список пьес и статусы тактов. */
function refresh(client: QueryClient) {
  void client.invalidateQueries({ queryKey: keys.pieces });
  void client.invalidateQueries({ queryKey: ['progress'] });
}

const NO_ATTEMPTS: readonly Attempt[] = [];

/** Неотправленные попытки вошедшего пользователя; обновляется при каждом изменении очереди. */
export function usePendingAttempts(): readonly Attempt[] {
  const userId = useSession().data?.user?.id ?? null;
  return useSyncExternalStore(attemptQueue.subscribe, () => (userId ? attemptQueue.pending(userId) : NO_ATTEMPTS));
}

/**
 * Фоновая отправка очереди, пока пользователь в приложении: при входе и запуске, при восстановлении сети
 * и раз в 30 с, пока в очереди что-то есть. Подключается один раз — за AuthGate.
 */
export function useAttemptSync(): void {
  const client = useQueryClient();
  const userId = useSession().data?.user?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    const flush = () => {
      attemptQueue
        .flush(userId)
        .then((sent) => sent > 0 && refresh(client))
        .catch(() => undefined);
    };
    flush();
    const retry = setInterval(() => {
      if (attemptQueue.pending(userId).length > 0) flush();
    }, RETRY_MS);
    window.addEventListener('online', flush);
    return () => {
      clearInterval(retry);
      window.removeEventListener('online', flush);
    };
  }, [userId, client]);
}

/** Сохранить попытку: в очередь и сразу на сервер. */
export function useRecordAttempt(): (attempt: Attempt) => void {
  const client = useQueryClient();
  const userId = useSession().data?.user?.id ?? null;
  return useCallback(
    (attempt: Attempt) => {
      if (!userId) return;
      attemptQueue.add(userId, attempt);
      attemptQueue
        .flush(userId)
        .then((sent) => sent > 0 && refresh(client))
        .catch(() => undefined);
    },
    [userId, client],
  );
}

/**
 * Статусы всех тактов пьесы: с сервера плюс неотправленные попытки — статус меняется сразу после игры,
 * и без сети тоже. data = null, пока статусов с сервера нет (не загрузились, нет сети и кэша).
 */
export function usePieceDetails(pieceId: string, enabled = true): { data: ProgressDetails | null; isPending: boolean } {
  const query = useQuery({ queryKey: progressKey(pieceId), queryFn: () => fetchPieceProgress(pieceId), enabled });
  const pending = usePendingAttempts();
  const own = pending.filter((a) => a.pieceId === pieceId);
  return {
    data: query.data ? advanceProgress(query.data, own) : null,
    isPending: query.isPending,
  };
}
