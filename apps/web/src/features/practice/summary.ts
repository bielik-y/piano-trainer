import type { Attempt, CheckResult, PieceStatus } from '@piano/contracts';
import { advanceProgress, checkRun, isCounted, type ProgressDetails } from '@piano/practice-engine';

import { pl } from '@/features/library/text';
import { waitsForAnotherDay } from '@/features/progress/status';

/** Плитка такта в итоге: зелёная — чисто, красная — с ошибками (число — нажатия), серая — не целиком. */
export type SummaryTile = { index: number; label: string; kind: 'ok' | 'bad' | 'part'; errors: number };

/** Итог попытки (холст, «Учить — итог попытки»; docs/LEARN_PLAN.md §5). */
export type AttemptSummary = {
  /** «Итог попытки · такты 1–16». */
  caption: string;
  title: string;
  /** Статус пьесы после попытки; null — неизвестен (нет статусов с сервера). */
  status: PieceStatus | null;
  /** «Без зачёта»: одна рука или переход к такту — статусы не меняются. */
  free: boolean;
  /** Процент верных нот, неверные нажатия, время «0:42». */
  accuracy: string;
  errors: number;
  time: string;
  tiles: SummaryTile[];
  hint: string;
  check: CheckResult | null;
};

/** «5, 9 и 12». */
export function listMeasures(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} и ${labels.at(-1)}`;
}

export const formatTime = (ms: number) => {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

/**
 * Итог по попытке. before — прогресс перед ней (с сервера плюс неотправленные); null — его нет, тогда без
 * статуса и без «проверки»: итог всё равно показываем, данные о самой попытке есть.
 */
export function summarize(attempt: Attempt, before: ProgressDetails | null, numberOf: (index: number) => string): AttemptSummary {
  const counted = isCounted(attempt);
  const check = before ? checkRun(attempt, before.measures) : null;
  const after = before ? advanceProgress(before, [attempt]) : null;

  const tiles: SummaryTile[] = attempt.measures.map((m) => ({
    index: m.index,
    label: numberOf(m.index),
    kind: m.errors > 0 ? 'bad' : m.complete ? 'ok' : 'part',
    errors: m.errors,
  }));
  const bad = tiles.filter((t) => t.kind === 'bad').map((t) => t.label);

  let title = attempt.errors === 0 ? 'Без ошибок' : attempt.errors <= 3 ? 'Почти без ошибок' : 'Есть ошибки';
  let hint: string;
  if (check) {
    const n = `${check.errors} ${pl(check.errors, 'ошибка', 'ошибки', 'ошибок')}`;
    title = check.passed ? 'Проверка пройдена' : 'Проверка не пройдена';
    hint = check.passed
      ? `Пьеса — «Знаю ноты». ${check.errors ? `${n}, можно было не больше ${check.limit}.` : 'Без единой ошибки.'}`
      : `Проверка: ${n}, нужно не больше ${check.limit}. Повторите ${bad.length > 1 ? 'такты' : 'такт'} ${listMeasures(bad)}, а проверку — завтра.`;
  } else if (!counted) {
    const why = attempt.hands !== 'RL' ? 'Игра одной рукой' : 'После перехода к такту игра';
    hint = `${why} — тренировка: статусы тактов не меняются.`;
  } else {
    const parts: string[] = [];
    if (bad.length) {
      parts.push(`Ошиблись в ${bad.length > 1 ? 'тактах' : 'такте'} ${listMeasures(bad)} — ${bad.length > 1 ? 'они' : 'он'} снова «разучиваю».`);
    }
    if (before && after) {
      const was = new Map(before.measures.map((m) => [m.index, m.status]));
      const learned = after.measures.filter((m) => m.status === 'known' && was.get(m.index) !== 'known').map((m) => numberOf(m.index));
      // 3 из 3, но всё за один день: такт ждёт чистого раза в другой день.
      const waitedBefore = new Set(before.measures.filter((m) => waitsForAnotherDay(m)).map((m) => m.index));
      const waiting = after.measures.filter((m) => waitsForAnotherDay(m) && !waitedBefore.has(m.index)).map((m) => numberOf(m.index));
      if (after.piece.allKnown) parts.push('Все такты выучены! Осталась проверка — завтра первым делом сыграйте пьесу целиком.');
      else if (learned.length > 0 && learned.length <= 5) parts.push(`${learned.length > 1 ? 'Выучены такты' : 'Выучен такт'} ${listMeasures(learned)}.`);
      else if (learned.length > 5) parts.push(`Выучено новых тактов: ${learned.length}.`);
      if (waiting.length > 0) {
        const which = waiting.length > 5 ? `${waiting.length} ${pl(waiting.length, 'такт', 'такта', 'тактов')}` : `${waiting.length > 1 ? 'Такты' : 'Такт'} ${listMeasures(waiting)}`;
        parts.push(`${which} — 3 из 3 за сегодня: сыграйте ${waiting.length > 1 ? 'их' : 'его'} чисто ещё раз в другой день, и ${waiting.length > 1 ? 'они станут выученными' : 'он станет выученным'}.`);
      }
    }
    const clean = tiles.filter((t) => t.kind === 'ok').length;
    if (parts.length === 0 && clean > 0) parts.push(`Чистых тактов: ${clean} — каждый на шаг ближе к «3 из 3».`);
    hint = parts.join(' ') || 'Сыграйте каждый такт 3 раза подряд без ошибок, хотя бы раз — в другой день, — он станет «знаю ноты».';
  }

  const first = numberOf(attempt.startMeasure);
  const last = numberOf(attempt.endMeasure);
  return {
    caption: `Итог попытки · ${first === last ? `такт ${first}` : `такты ${first}–${last}`}`,
    title,
    status: after ? after.piece.status : null,
    free: !counted,
    // С ошибками — вниз: «100%» рядом с «1 неверное нажатие» читается как противоречие.
    accuracy: `${attempt.errors > 0 ? Math.min(99, Math.floor(attempt.noteAccuracy * 100)) : Math.round(attempt.noteAccuracy * 100)}%`,
    errors: attempt.errors,
    time: formatTime(attempt.durationMs),
    tiles,
    hint,
    check,
  };
}
