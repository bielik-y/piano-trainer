/**
 * Попытка разучивания (ARCHITECTURE §5.3, docs/LEARN_PLAN.md §5): что сыграно по каждому такту.
 * Экран отдаёт сюда каждое WaitUpdate, а на конце пьесы, «Назад» или «Заново» забирает готовую Attempt.
 */
import type { Hands } from '@piano/score-core';

import type { WaitMatcher, WaitUpdate } from './wait';

/** Такт в попытке. */
export interface MeasureResult {
  /** Индекс такта, с 0. */
  index: number;
  /** Все ноты такта взяты в этой попытке. */
  complete: boolean;
  /** Неверные нажатия, пока курсор стоял в такте. */
  errors: number;
}

/** Сохранённая попытка: запись журнала `attempts`, append-only. */
export interface Attempt {
  /** UUIDv7 с устройства. */
  id: string;
  pieceId: string;
  mode: 'wait';
  hands: Hands;
  /** Был переход к такту: попытка «без зачёта». */
  free: boolean;
  startMeasure: number;
  endMeasure: number;
  /** Дошли до последнего такта пьесы. */
  reachedEnd: boolean;
  /** Первая попытка этой пьесы за локальный день — решает клиент. */
  dayFirst: boolean;
  /** По каждому такту, где что-то сыграно, по возрастанию индекса. */
  measures: MeasureResult[];
  /** Неверные нажатия за попытку. */
  errors: number;
  /** Пропущенные ноты; в режиме ожидания всегда 0. */
  missed: number;
  /** 0–1. */
  noteAccuracy: number;
  durationMs: number;
  /** YYYY-MM-DD по часам устройства. */
  localDate: string;
  /** Время устройства, ISO в UTC (`Date.toISOString()`): по этой строке журнал сортируется. */
  createdAt: string;
}

/** Что знает только экран: кто, когда и какая это попытка за день. */
export interface AttemptMeta {
  id: string;
  pieceId: string;
  dayFirst: boolean;
  localDate: string;
  createdAt: string;
}

export interface AttemptRecorder {
  /** Учесть ответ матчера на нажатие. */
  record(update: WaitUpdate): void;
  /** Готовая попытка; null — не взято ни одной ноты (такую не сохраняем). */
  finish(meta: AttemptMeta): Attempt | null;
}

export interface AttemptRecorderConfig {
  /** Матчер сразу после reset(): с его курсора начинается попытка. */
  matcher: WaitMatcher;
  hands: Hands;
}

/** Новый рекордер на каждую попытку: после «Играть» и после каждого «Заново». */
export function createAttemptRecorder({ matcher, hands }: AttemptRecorderConfig): AttemptRecorder {
  const { groups } = matcher;
  const startGroup = matcher.cursor();
  /** Сколько долей в такте — чтобы понять, что такт взят целиком. */
  const groupsInMeasure = new Map<number, number>();
  for (const g of groups) groupsInMeasure.set(g.measureIndex, (groupsInMeasure.get(g.measureIndex) ?? 0) + 1);

  const done = new Map<number, Set<number>>();
  const errors = new Map<number, number>();
  let lastMeasure = groups[startGroup]?.measureIndex ?? groups.at(-1)?.measureIndex ?? 0;

  return {
    record(update) {
      if (update.completed) {
        const { measureIndex, index } = update.completed;
        let set = done.get(measureIndex);
        if (!set) done.set(measureIndex, (set = new Set()));
        set.add(index);
        lastMeasure = measureIndex;
      }
      if (update.wrong) {
        const measure = groups[update.cursor]?.measureIndex;
        if (measure !== undefined) {
          errors.set(measure, (errors.get(measure) ?? 0) + 1);
          lastMeasure = measure;
        }
      }
    },

    finish(meta) {
      const summary = matcher.summary();
      if (summary.correct === 0) return null;
      const indices = [...new Set([...done.keys(), ...errors.keys()])].sort((a, b) => a - b);
      const measures = indices.map((index) => ({
        index,
        complete: (done.get(index)?.size ?? 0) === groupsInMeasure.get(index),
        errors: errors.get(index) ?? 0,
      }));
      return {
        ...meta,
        mode: 'wait',
        hands,
        free: summary.free,
        startMeasure: groups[startGroup]?.measureIndex ?? lastMeasure,
        endMeasure: lastMeasure,
        reachedEnd: matcher.isComplete(),
        measures,
        errors: summary.extra,
        missed: summary.missed,
        noteAccuracy: summary.noteAccuracy,
        durationMs: summary.durationMs,
      };
    },
  };
}
