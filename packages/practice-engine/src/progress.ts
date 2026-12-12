/**
 * Разучивание композиции (ARCHITECTURE §5.3, docs/LEARN_PLAN.md): статусы тактов и пьесы —
 * чистые функции от журнала попыток. Ничего не хранится: клиент и сервер считают одинаково.
 */
import type { Attempt } from './attempt.ts';

/** Пороги разучивания; значения — дизайн-решения (ARCHITECTURE §5.3, «Откуда числа»). */
export interface MasteryCriterion {
  /** Такт «знаю ноты», когда столько последних раз подряд он сыгран чисто. */
  cleanInRow: number;
  /** Порог ошибок прогона — не меньше этого… */
  checkErrorsMin: number;
  /** …и одна ошибка на столько оцениваемых тактов, с округлением вверх. */
  checkMeasuresPerError: number;
}

export const WAIT_MASTERY: MasteryCriterion = { cleanInRow: 3, checkErrorsMin: 2, checkMeasuresPerError: 16 };

export type MeasureStatus = 'not_started' | 'learning' | 'known';
export type PieceStatus = 'not_started' | 'learning' | 'known';

export interface MeasureProgress {
  index: number;
  status: MeasureStatus;
  /** Сколько последних раз подряд такт сыгран чисто (0…cleanInRow): «2 из 3». */
  cleanInRow: number;
}

/** Итог проверочного прогона. */
export interface CheckResult {
  /** createdAt попытки. */
  at: string;
  errors: number;
  limit: number;
  passed: boolean;
  /** Такты с ошибками, по возрастанию. */
  badMeasures: number[];
}

export interface PieceProgress {
  status: PieceStatus;
  /** «52» из «52 из 73». */
  knownMeasures: number;
  /** «73» из «52 из 73». */
  scoredMeasures: number;
  /** Все такты «знаю ноты», а пьеса ещё нет: «Нужна проверка». */
  allKnown: boolean;
  /** Последняя попытка любого вида (одна рука, «без зачёта» тоже). */
  lastPlayedAt: string | null;
  /** Последняя засчитанная попытка. */
  lastCountedAt: string | null;
  /** Последний проверочный прогон. */
  lastCheck: CheckResult | null;
  /** localDate прогона, после которого пьеса — «Знаю ноты». */
  knownSince: string | null;
}

/** Что сделать дальше (ARCHITECTURE §5.3, «Что показывать пользователю»). */
export type NextHint = 'not_started' | 'learning' | 'check_today' | 'check_tomorrow' | 'check_failed' | 'known';

/**
 * Такты, которые участвуют в прогрессе: все такты пьесы, кроме unscoredMeasures. Такты без нот
 * тоже: их засчитывает AttemptRecorder, когда курсор проходит их подряд. Клиент берёт число тактов
 * из партитуры, сервер — measureCount пьесы.
 */
export function scoredMeasureIndices(measureCount: number, unscoredMeasures: Iterable<number> = []): number[] {
  const unscored = new Set(unscoredMeasures);
  return Array.from({ length: Math.max(0, measureCount) }, (_, i) => i).filter((i) => !unscored.has(i));
}

/** Порог ошибок прогона: max(2, ⌈тактов / 16⌉). */
export function checkErrorLimit(scoredCount: number, criterion: MasteryCriterion = WAIT_MASTERY): number {
  return Math.max(criterion.checkErrorsMin, Math.ceil(scoredCount / criterion.checkMeasuresPerError));
}

/** Засчитанная попытка: обе руки и без перехода к такту. */
export function isCounted(attempt: Attempt): boolean {
  return attempt.hands === 'RL' && !attempt.free;
}

/** Журнал по времени: createdAt, при равенстве — id (UUIDv7 растёт со временем). */
export function sortAttempts(attempts: readonly Attempt[]): Attempt[] {
  return [...attempts].sort((a, b) => cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id));
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * История тактов: по каждому — подряд идущие чистые разы с конца.
 * Без свойств в параметрах конструктора: API запускает пакет в Node, а тот только вырезает типы.
 */
class MeasureLog {
  private readonly streak = new Map<number, number>();
  private readonly played = new Set<number>();
  private readonly scored: readonly number[];
  private readonly criterion: MasteryCriterion;

  constructor(scored: readonly number[], criterion: MasteryCriterion) {
    this.scored = scored;
    this.criterion = criterion;
  }

  /** Учесть засчитанную попытку: только такты, сыгранные целиком. */
  push(attempt: Attempt) {
    for (const m of attempt.measures) {
      if (!m.complete) continue;
      this.played.add(m.index);
      this.streak.set(m.index, m.errors === 0 ? (this.streak.get(m.index) ?? 0) + 1 : 0);
    }
  }

  statuses(): MeasureProgress[] {
    const need = this.criterion.cleanInRow;
    return this.scored.map((index) => {
      const clean = Math.min(this.streak.get(index) ?? 0, need);
      const status: MeasureStatus = !this.played.has(index) ? 'not_started' : clean >= need ? 'known' : 'learning';
      return { index, status, cleanInRow: clean };
    });
  }
}

/** Статусы оцениваемых тактов по журналу (порядок попыток любой). */
export function measureStatuses(
  attempts: readonly Attempt[],
  scoredMeasures: readonly number[],
  criterion: MasteryCriterion = WAIT_MASTERY,
): MeasureProgress[] {
  const log = new MeasureLog(scoredMeasures, criterion);
  for (const a of sortAttempts(attempts)) if (isCounted(a)) log.push(a);
  return log.statuses();
}

/**
 * Проверочный прогон (ARCHITECTURE §5.3): засчитанная первая за день попытка от первого такта до конца
 * (каждый оцениваемый такт сыгран целиком), когда на её старте все такты «знаю ноты».
 * null — попытка прогоном не была.
 */
export function checkRun(
  attempt: Attempt,
  statusesBefore: readonly MeasureProgress[],
  criterion: MasteryCriterion = WAIT_MASTERY,
): CheckResult | null {
  if (!isCounted(attempt) || !attempt.dayFirst || !attempt.reachedEnd) return null;
  if (statusesBefore.length === 0 || statusesBefore.some((m) => m.status !== 'known')) return null;
  const complete = new Set(attempt.measures.filter((m) => m.complete).map((m) => m.index));
  if (statusesBefore.some((m) => !complete.has(m.index))) return null;
  const limit = checkErrorLimit(statusesBefore.length, criterion);
  return {
    at: attempt.createdAt,
    errors: attempt.errors,
    limit,
    passed: attempt.errors <= limit,
    badMeasures: attempt.measures.filter((m) => m.errors > 0).map((m) => m.index),
  };
}

/** Сводка по пьесе: статус, «N из M», последний прогон. */
export function pieceProgress(
  attempts: readonly Attempt[],
  scoredMeasures: readonly number[],
  criterion: MasteryCriterion = WAIT_MASTERY,
): PieceProgress {
  const log = new MeasureLog(scoredMeasures, criterion);
  let status: PieceStatus = 'not_started';
  let lastPlayedAt: string | null = null;
  let lastCountedAt: string | null = null;
  let lastCheck: CheckResult | null = null;
  let knownSince: string | null = null;

  for (const a of sortAttempts(attempts)) {
    lastPlayedAt = a.createdAt;
    if (!isCounted(a)) continue;
    lastCountedAt = a.createdAt;
    const check = checkRun(a, log.statuses(), criterion);
    if (check) {
      lastCheck = check;
      if (check.passed && status !== 'known') {
        status = 'known';
        knownSince = a.localDate;
      }
    }
    if (status === 'not_started') status = 'learning';
    log.push(a);
  }

  const measures = log.statuses();
  const knownMeasures = measures.filter((m) => m.status === 'known').length;
  return {
    status,
    knownMeasures,
    scoredMeasures: measures.length,
    allKnown: status === 'learning' && measures.length > 0 && knownMeasures === measures.length,
    lastPlayedAt,
    lastCountedAt,
    lastCheck,
    knownSince,
  };
}

/** Подсказка «что дальше»; playedToday — пьесу сегодня уже играли как угодно (решает клиент по локальной дате). */
export function nextHint(progress: PieceProgress, playedToday: boolean): NextHint {
  if (progress.status === 'known') return 'known';
  if (progress.status === 'not_started') return 'not_started';
  const { lastCheck } = progress;
  if (lastCheck && !lastCheck.passed && lastCheck.at === progress.lastCountedAt) return 'check_failed';
  if (progress.allKnown) return playedToday ? 'check_tomorrow' : 'check_today';
  return 'learning';
}
