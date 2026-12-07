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

export interface PracticeIndex {
  score: PracticeScore;
  /** xml:id тактов MEI по порядку (= MeasureInfo.index): по ним тап по нотам узнаёт номер такта. */
  measureIds: string[];
}

/**
 * Строит индекс по загруженной пьесе. Вызывать сразу после loadData, до выбора тактов (select): после него
 * timemap Verovio содержит только выбранные такты, а отрисовка после такого timemap роняет WASM (Verovio 6.3).
 */
export function readPracticeIndex(tk: VerovioToolkit, measures: readonly MeasureInfo[]): PracticeIndex {
  const timemap = tk.renderToTimemap({ includeMeasures: true }) as TimemapEntry[];
  const mei = tk.getMEI({});
  return {
    score: buildPracticeScore({
      notes: scanMei(mei),
      timemap: Array.isArray(timemap) ? timemap : [],
      midi: (id) => tk.getMIDIValuesForElement(id).pitch ?? null,
      measures,
    }),
    measureIds: [...mei.matchAll(/<measure\b[^>]*?\sxml:id="([^"]+)"/g)].map((m) => m[1]!),
  };
}
