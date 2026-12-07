/**
 * Индекс нот для движка практики из пьесы, загруженной в Verovio: id нот совпадают с теми, что нарисованы,
 * поэтому подсветка попадает в нужные ноты (docs/PRACTICE_WAIT_PLAN.md §2).
 */
import { buildPracticeScore, scanMei, type MeasureInfo, type PracticeScore, type TimemapEntry } from '@piano/score-core';
import type { VerovioToolkit } from 'verovio/esm';

/**
 * Опции Verovio до loadData: без развёртки повторов timemap идёт по записи, как ноты на экране.
 * Иначе ноты под репризой встречаются в timemap дважды (Соната K. 545 — 2566 вместо 1283).
 */
export const PRACTICE_LOAD_OPTIONS = { expandNever: true } as const;

/** Строит PracticeScore по загруженной пьесе. Раскладку страниц не трогает. */
export function readPracticeScore(tk: VerovioToolkit, measures: readonly MeasureInfo[]): PracticeScore {
  const timemap = tk.renderToTimemap({ includeMeasures: true }) as TimemapEntry[];
  return buildPracticeScore({
    notes: scanMei(tk.getMEI({})),
    timemap: Array.isArray(timemap) ? timemap : [],
    midi: (id) => tk.getMIDIValuesForElement(id).pitch ?? null,
    measures,
  });
}
