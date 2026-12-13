import { Attempt, ATTEMPTS_BATCH_MAX } from '@piano/contracts';

import { saveAttempts } from './api/attempts';
import { RequestError } from './api/client';
import { storage } from './storage';
import { localDate } from './uuid';

/**
 * Очередь неотправленных попыток (outbox, docs/LEARN_PLAN.md §2): попытка сначала ложится в localStorage,
 * потом уходит на сервер. Без сети остаётся в очереди и уходит позже — при восстановлении сети, запуске
 * приложения или следующей попытке. Повтор безопасен: id попытки (UUIDv7) создаёт устройство, сервер
 * второй раз её не запишет. Запись убирается из очереди, только когда сервер ответил (saved или rejected).
 *
 * Попытки помечены пользователем: после выхода и входа под другой почтой чужие не уходят и не теряются —
 * дождутся своего пользователя.
 */
const QUEUE_KEY = 'attempt-queue';
/** Последний локальный день, когда пьесу играли на этом устройстве: pieceId → YYYY-MM-DD. */
const DAYS_KEY = 'attempt-days';

type Entry = { userId: string; attempt: Attempt };

function parseEntry(raw: unknown): Entry | null {
  if (!raw || typeof raw !== 'object') return null;
  const { userId, attempt } = raw as { userId?: unknown; attempt?: unknown };
  const parsed = Attempt.safeParse(attempt);
  return typeof userId === 'string' && parsed.success ? { userId, attempt: parsed.data } : null;
}

function load(): Entry[] {
  try {
    const raw: unknown = JSON.parse(storage.get(QUEUE_KEY) ?? '[]');
    // Испорченные записи (старый формат, ручная правка) отбрасываются по одной, остальные остаются.
    return Array.isArray(raw) ? raw.flatMap((e) => parseEntry(e) ?? []) : [];
  } catch {
    return [];
  }
}

function loadDays(): Record<string, string> {
  try {
    const raw: unknown = JSON.parse(storage.get(DAYS_KEY) ?? '{}');
    return raw && typeof raw === 'object' ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

let entries: Entry[] = load();
let days: Record<string, string> = loadDays();
const listeners = new Set<() => void>();
/** Снимки для useSyncExternalStore: тот же массив, пока очередь не менялась. */
const snapshots = new Map<string, readonly Attempt[]>();
let flushing: Promise<number> | null = null;

function commit(next: Entry[]) {
  entries = next;
  storage.set(QUEUE_KEY, JSON.stringify(entries));
  snapshots.clear();
  for (const fn of listeners) fn();
}

export const attemptQueue = {
  /** Положить попытку в очередь; пьеса считается сыгранной сегодня (для первой попытки за день). */
  add(userId: string, attempt: Attempt): void {
    days = { ...days, [attempt.pieceId]: attempt.localDate };
    storage.set(DAYS_KEY, JSON.stringify(days));
    commit([...entries, { userId, attempt }]);
  },

  /** Неотправленные попытки пользователя, по порядку добавления. */
  pending(userId: string): readonly Attempt[] {
    let list = snapshots.get(userId);
    if (!list) {
      list = entries.filter((e) => e.userId === userId).map((e) => e.attempt);
      snapshots.set(userId, list);
    }
    return list;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** Локальный день, когда пьесу последний раз играли на этом устройстве; null — не играли. */
  lastPlayedDay(pieceId: string): string | null {
    return days[pieceId] ?? null;
  },

  /**
   * Отправить очередь пользователя пачками. Возвращает, сколько попыток ушло (сохранены или отклонены).
   * Один запуск за раз: повторный вызов во время отправки ждёт её же. Нет сети, нужен вход, сервер упал —
   * отправка останавливается, очередь остаётся. Пачку, которую сервер не принял как неверную (400), убираем:
   * повтор не поможет, а очередь бы застряла.
   */
  flush(userId: string): Promise<number> {
    if (flushing) return flushing;
    const run = async () => {
      let sent = 0;
      for (;;) {
        const batch = entries.filter((e) => e.userId === userId).slice(0, ATTEMPTS_BATCH_MAX);
        if (batch.length === 0) break;
        let done: Set<string>;
        try {
          const res = await saveAttempts(batch.map((e) => e.attempt));
          done = new Set([...res.saved, ...res.rejected.map((r) => r.id)]);
        } catch (e) {
          if (!(e instanceof RequestError) || e.code !== 'invalid_request') break;
          if (import.meta.env.DEV) console.warn(`[attempts] сервер не принял пачку: ${e.message}`);
          done = new Set(batch.map((b) => b.attempt.id));
        }
        if (done.size === 0) break;
        sent += done.size;
        commit(entries.filter((e) => !(e.userId === userId && done.has(e.attempt.id))));
      }
      return sent;
    };
    // Сначала запоминаем запуск, потом сбрасываем: при пустой очереди run() завершается сразу,
    // и сброс внутри него случился бы раньше, чем запуск запомнен.
    const current = run().finally(() => {
      if (flushing === current) flushing = null;
    });
    flushing = current;
    return current;
  },

  /** Для тестов: начать с пустой очереди и того, что сейчас лежит в localStorage. */
  reloadForTests(): void {
    entries = load();
    days = loadDays();
    snapshots.clear();
    flushing = null;
  },
};

/**
 * Первая ли это попытка пьесы за локальный день: до неё сегодня пьесу не играли никак — ни здесь
 * (очередь помнит день), ни на другом устройстве (lastPlayedAt с сервера).
 */
export function isDayFirst(pieceId: string, serverLastPlayedAt: string | null, today = localDate()): boolean {
  if (attemptQueue.lastPlayedDay(pieceId) === today) return false;
  return !(serverLastPlayedAt && localDate(new Date(serverLastPlayedAt)) === today);
}
