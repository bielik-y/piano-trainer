/**
 * Разучивание композиции (ARCHITECTURE §5.3, docs/LEARN_PLAN.md): статусы тактов и пьесы —
 * чистые функции от журнала попыток. Ничего не хранится: клиент и сервер считают одинаково.
 */
import type { Attempt } from './attempt.ts';

/** Пороги разучивания; значения — дизайн-решения (ARCHITECTURE §5.3, «Откуда числа»). */
export interface MasteryCriterion {
  /** Такт «знаю ноты», когда столько последних раз подряд он сыгран чисто… */
  cleanInRow: number;
  /**
   * …и эти чистые разы пришлись хотя бы на столько разных дней (решение 2026-12-13): три раза подряд за
   * вечер — это «получается сейчас», а не «запомнил»; один чистый раз на другой день это подтверждает.
   */
  cleanDays: number;
  /** Порог ошибок прогона — не меньше этого… */
  checkErrorsMin: number;
  /** …и одна ошибка на столько оцениваемых тактов, с округлением вверх. */
  checkMeasuresPerError: number;
}

export const WAIT_MASTERY: MasteryCriterion = { cleanInRow: 3, cleanDays: 2, checkErrorsMin: 2, checkMeasuresPerError: 16 };

export type MeasureStatus = 'not_started' | 'learning' | 'known';
export type PieceStatus = 'not_started' | 'learning' | 'known';

export interface MeasureProgress {
  index: number;
  status: MeasureStatus;
  /** Сколько последних раз подряд такт сыгран чисто (0…cleanInRow): «2 из 3». */
  cleanInRow: number;
  /** На сколько разных дней пришлись эти чистые разы (0…cleanDays): «3 из 3, но всё сегодня». */
  cleanDays: number;
  /** Локальная дата последнего чистого раза из серии; null — серии нет. */
  lastCleanDay: string | null;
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

/** Прогресс целиком: сводка по пьесе и статусы всех тактов — ответ `GET /v1/pieces/:id/progress`. */
export interface ProgressDetails {
  piece: PieceProgress;
  measures: MeasureProgress[];
}

/**
 * Журнал, сведённый к состоянию: по такту — сыгран ли и сколько чистых раз подряд с конца, по пьесе —
 * статус, последние попытки и прогон. Этого хватает, чтобы продолжить счёт новыми попытками: так клиент
 * добавляет к прогрессу с сервера ещё не отправленные попытки (advanceProgress).
 * Без свойств в параметрах конструктора: API запускает пакет в Node, а тот только вырезает типы.
 */
/** Серия чистых раз такта с конца: сколько раз, за сколько разных дней, последний день. */
type Streak = { count: number; days: number; lastDay: string | null };
const NO_STREAK: Streak = { count: 0, days: 0, lastDay: null };

class ProgressLog {
  private readonly streak = new Map<number, Streak>();
  private readonly played = new Set<number>();
  private readonly scored: readonly number[];
  private readonly criterion: MasteryCriterion;
  private status: PieceStatus = 'not_started';
  private lastPlayedAt: string | null = null;
  private lastCountedAt: string | null = null;
  private lastCheck: CheckResult | null = null;
  private knownSince: string | null = null;

  constructor(scored: readonly number[], criterion: MasteryCriterion) {
    this.scored = scored;
    this.criterion = criterion;
  }

  static from(details: ProgressDetails, criterion: MasteryCriterion): ProgressLog {
    const log = new ProgressLog(
      details.measures.map((m) => m.index),
      criterion,
    );
    for (const m of details.measures) {
      if (m.status !== 'not_started') log.played.add(m.index);
      log.streak.set(m.index, { count: m.cleanInRow, days: m.cleanDays, lastDay: m.lastCleanDay });
    }
    const p = details.piece;
    log.status = p.status;
    log.lastPlayedAt = p.lastPlayedAt;
    log.lastCountedAt = p.lastCountedAt;
    log.lastCheck = p.lastCheck;
    log.knownSince = p.knownSince;
    return log;
  }

  /** Учесть попытку; незасчитанная меняет только lastPlayedAt. */
  push(attempt: Attempt) {
    this.lastPlayedAt = attempt.createdAt;
    if (!isCounted(attempt)) return;
    this.lastCountedAt = attempt.createdAt;
    const check = checkRun(attempt, this.measures(), this.criterion);
    if (check) {
      this.lastCheck = check;
      if (check.passed && this.status !== 'known') {
        this.status = 'known';
        this.knownSince = attempt.localDate;
      }
    }
    if (this.status === 'not_started') this.status = 'learning';
    // Только такты, сыгранные целиком. Счёт и дни ограничены порогами: больше для статуса не нужно,
    // а состояние с сервера (advanceProgress) хранит их так же.
    const { cleanInRow, cleanDays } = this.criterion;
    for (const m of attempt.measures) {
      if (!m.complete) continue;
      this.played.add(m.index);
      if (m.errors > 0) {
        this.streak.set(m.index, NO_STREAK);
        continue;
      }
      const prev = this.streak.get(m.index) ?? NO_STREAK;
      const newDay = prev.lastDay !== attempt.localDate;
      this.streak.set(m.index, {
        count: Math.min(prev.count + 1, cleanInRow),
        days: Math.min(prev.days + (newDay ? 1 : 0), cleanDays),
        lastDay: attempt.localDate,
      });
    }
  }

  measures(): MeasureProgress[] {
    const { cleanInRow, cleanDays } = this.criterion;
    return this.scored.map((index) => {
      const st = this.streak.get(index) ?? NO_STREAK;
      const known = st.count >= cleanInRow && st.days >= cleanDays;
      const status: MeasureStatus = !this.played.has(index) ? 'not_started' : known ? 'known' : 'learning';
      return { index, status, cleanInRow: st.count, cleanDays: st.days, lastCleanDay: st.lastDay };
    });
  }

  details(): ProgressDetails {
    const measures = this.measures();
    const knownMeasures = measures.filter((m) => m.status === 'known').length;
    return {
      measures,
      piece: {
        status: this.status,
        knownMeasures,
        scoredMeasures: measures.length,
        allKnown: this.status === 'learning' && measures.length > 0 && knownMeasures === measures.length,
        lastPlayedAt: this.lastPlayedAt,
        lastCountedAt: this.lastCountedAt,
        lastCheck: this.lastCheck,
        knownSince: this.knownSince,
      },
    };
  }
}

/** Прогресс по всему журналу (порядок попыток любой). */
export function progressDetails(
  attempts: readonly Attempt[],
  scoredMeasures: readonly number[],
  criterion: MasteryCriterion = WAIT_MASTERY,
): ProgressDetails {
  const log = new ProgressLog(scoredMeasures, criterion);
  for (const a of sortAttempts(attempts)) log.push(a);
  return log.details();
}

/**
 * Продолжить прогресс новыми попытками, не имея журнала: прогресс с сервера плюс неотправленные
 * попытки — тот же результат, что прогресс по журналу с ними. Попытки не новее lastPlayedAt уже в
 * журнале (сервер записал, а очередь ещё не узнала) — их пропускаем, чтобы не посчитать дважды.
 */
export function advanceProgress(
  details: ProgressDetails,
  attempts: readonly Attempt[],
  criterion: MasteryCriterion = WAIT_MASTERY,
): ProgressDetails {
  const last = details.piece.lastPlayedAt;
  const fresh = last === null ? attempts : attempts.filter((a) => a.createdAt > last);
  if (fresh.length === 0) return details;
  const log = ProgressLog.from(details, criterion);
  for (const a of sortAttempts(fresh)) log.push(a);
  return log.details();
}

/** Статусы оцениваемых тактов по журналу (порядок попыток любой). */
export function measureStatuses(
  attempts: readonly Attempt[],
  scoredMeasures: readonly number[],
  criterion: MasteryCriterion = WAIT_MASTERY,
): MeasureProgress[] {
  return progressDetails(attempts, scoredMeasures, criterion).measures;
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
  return progressDetails(attempts, scoredMeasures, criterion).piece;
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
