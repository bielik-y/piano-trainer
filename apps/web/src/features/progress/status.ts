import type { Attempt, MeasureProgress, Piece, PieceProgress } from '@piano/contracts';
import { advanceProgress, isCounted, nextHint, type NextHint, type ProgressDetails } from '@piano/practice-engine';

import { pl } from '@/features/library/text';
import { localDate } from '@/services/uuid';

/**
 * Что показывать о разучивании (ARCHITECTURE §5.3, DESIGN.md §15, холст — страница «Разучивание»):
 * тег, строка в библиотеке, подсказка и главная кнопка в шторке. Чистые функции — их проверяют тесты.
 */

/**
 * Прогресс пьесы для экрана: с сервера плюс неотправленные попытки. Статусы тактов (details) есть —
 * считаем точно; нет — по сводке с сервера, а первая засчитанная попытка из очереди уже делает «Разучиваю».
 */
export function progressNow(piece: Piece, pending: readonly Attempt[], details: ProgressDetails | null = null): PieceProgress {
  const own = pending.filter((a) => a.pieceId === piece.id);
  if (details) return advanceProgress(details, own).piece;
  if (own.length === 0) return piece.progress;
  const last = own.reduce((m, a) => (a.createdAt > m ? a.createdAt : m), piece.progress.lastPlayedAt ?? '');
  const started = piece.progress.status === 'not_started' && own.some(isCounted);
  return { ...piece.progress, lastPlayedAt: last || null, status: started ? 'learning' : piece.progress.status };
}

/** Играли ли пьесу сегодня как угодно — по локальной дате устройства. */
export function playedToday(progress: PieceProgress, lastLocalDay: string | null, today = localDate()): boolean {
  if (lastLocalDay === today) return true;
  return progress.lastPlayedAt !== null && localDate(new Date(progress.lastPlayedAt)) === today;
}

/** Синяя строка под автором в библиотеке: только у «Разучиваю». */
export function libraryLine(progress: PieceProgress): string | null {
  if (progress.status !== 'learning') return null;
  if (progress.allKnown) return 'Нужна проверка';
  return `${progress.knownMeasures} из ${progress.scoredMeasures}`;
}

export type StatusTagKind = 'learn' | 'known' | null;

/** Тег статуса: «Разучиваю» или «Знаю ноты»; не начата — без тега. */
export function statusTag(progress: PieceProgress): StatusTagKind {
  return progress.status === 'known' ? 'known' : progress.status === 'learning' ? 'learn' : null;
}

export const STATUS_TAG_TEXT = { learn: 'Разучиваю', known: 'Знаю ноты' } as const;

/** Подсказка в шторке: тон плашки (neutral — серая, go — синяя, fail — красная, ok — зелёная), заголовок, текст. */
export type PieceHint = {
  kind: NextHint;
  tone: 'neutral' | 'go' | 'fail' | 'ok';
  title: string | null;
  text: string;
  /** Такты, которые повторить после провала прогона (номера). */
  measures: string[];
  /** Главная кнопка: «Начать проверку» — с первого такта, иначе «Учить» — с места, где остановились. */
  primary: 'check' | 'learn';
};

const errorsText = (n: number) => `${n} ${pl(n, 'ошибка', 'ошибки', 'ошибок')}`;
/** После «не больше» — родительный падеж: «1 ошибки», «3 ошибок», «21 ошибки». */
const limitText = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'ошибки' : 'ошибок'}`;

const dateText = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
};

/** Подсказка «что сделать дальше» (ARCHITECTURE §5.3, таблица «Что показывать пользователю»). */
export function pieceHint(progress: PieceProgress, today: boolean, limit: number): PieceHint {
  const kind = nextHint(progress, today);
  const base = { kind, measures: [] as string[], primary: 'learn' as const };
  switch (kind) {
    case 'not_started':
      return { ...base, tone: 'neutral', title: null, text: 'Откройте «Учить» и сыграйте пьесу двумя руками.' };
    case 'learning':
      return { ...base, tone: 'neutral', title: null, text: LEARN_TEXT };
    case 'check_today':
      return {
        ...base,
        primary: 'check',
        tone: 'go',
        title: 'Все такты выучены!',
        text: `Осталась проверка: сыграйте пьесу целиком с первого такта, можно не больше ${limitText(limit)}.`,
      };
    case 'check_tomorrow':
      return { ...base, tone: 'go', title: 'Все такты выучены', text: 'Завтра начните занятие с проверки: сыграйте пьесу целиком с первого такта.' };
    case 'check_failed': {
      const check = progress.lastCheck!;
      return {
        ...base,
        tone: 'fail',
        title: `Проверка: ${errorsText(check.errors)}, нужно не больше ${check.limit}`,
        text: 'Повторите эти такты, а проверку — завтра.',
        measures: check.badMeasures.map((i) => String(i + 1)),
      };
    }
    case 'known':
      return {
        ...base,
        tone: 'ok',
        title: progress.knownSince ? `Знаю ноты · с ${dateText(progress.knownSince)}` : 'Знаю ноты',
        text: 'Дальше — «Играю»: пьеса в темпе под метроном. Скоро.',
      };
  }
}

/** Как выучить такт (решение 2026-12-13): 3 чистых раза подряд, и не за один день. */
export const LEARN_TEXT = 'Сыграйте каждый такт 3 раза подряд без ошибок, причём хотя бы раз — в другой день, — и он станет зелёным.';

/** Такт сыгран чисто нужное число раз, но всё за один день: ждёт подтверждения в другой день. */
export const waitsForAnotherDay = (m: MeasureProgress, need = 3) => m.status === 'learning' && m.cleanInRow >= need;

/** Подпись под картой тактов, когда выбрана плитка. */
export function measureCaption(m: MeasureProgress, need = 3): string {
  const n = m.index + 1;
  if (m.status === 'known') return `Такт ${n} · выучен: ${need} из ${need} чистых раз, не за один день`;
  if (m.status === 'not_started') return `Такт ${n} · ещё не сыгран целиком двумя руками`;
  if (waitsForAnotherDay(m, need)) return `Такт ${n} · ${need} из ${need}, но за один день — сыграйте его чисто ещё раз в другой день`;
  const left = need - m.cleanInRow;
  return `Такт ${n} · ${m.cleanInRow} из ${need} чистых раз, ${left === 1 ? 'нужен ещё один' : `нужно ещё ${left}`}`;
}
