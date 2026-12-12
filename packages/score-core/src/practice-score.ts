import type { MeasureInfo, PracticeScore, ScoreNote } from './index.ts';
import type { MeiNote } from './mei.ts';

/** Запись timemap Verovio (`renderToTimemap()`): что начинает и заканчивает звучать в момент qstamp. */
export interface TimemapEntry {
  /** Время в четвертях от начала партитуры. */
  qstamp: number;
  tstamp?: number;
  tempo?: number;
  on?: string[];
  off?: string[];
  measureOn?: string;
}

export interface PracticeScoreInput {
  /** Ноты в порядке записи (scanMei). */
  notes: readonly MeiNote[];
  /**
   * Timemap без развёртки повторов (Verovio: `expandNever: true` до loadData) — иначе ноты под репризой
   * встречаются дважды, а экран показывает пьесу так, как она записана.
   */
  timemap: readonly TimemapEntry[];
  /** Высота ноты в MIDI (Verovio: `getMIDIValuesForElement(id).pitch`); null — не нашлась. */
  midi: (id: string) => number | null;
  measures: readonly MeasureInfo[];
}

const DEFAULT_TEMPO = 120;

/**
 * Плоский индекс нот для движка практики. Ноты без начала в timemap или без высоты пропускаются;
 * порядок — по onsetQ, затем по высоте.
 */
export function buildPracticeScore(input: PracticeScoreInput): PracticeScore {
  const onset = new Map<string, number>();
  const offset = new Map<string, number>();
  for (const entry of input.timemap) {
    for (const id of entry.on ?? []) if (!onset.has(id)) onset.set(id, entry.qstamp);
    for (const id of entry.off ?? []) if (!offset.has(id)) offset.set(id, entry.qstamp);
  }

  const notes: ScoreNote[] = [];
  for (const n of input.notes) {
    const onsetQ = onset.get(n.id);
    const midi = input.midi(n.id);
    if (onsetQ === undefined || midi === null || !Number.isFinite(midi)) continue;
    notes.push({
      id: n.id,
      midi,
      diatonic: n.diatonic,
      staff: n.staff,
      measureIndex: n.measureIndex,
      onsetQ,
      durationQ: Math.max(0, (offset.get(n.id) ?? onsetQ) - onsetQ),
      tieContinuation: n.tieContinuation,
      grace: n.grace,
    });
  }
  notes.sort((a, b) => a.onsetQ - b.onsetQ || a.midi - b.midi);

  return {
    measures: [...input.measures],
    notes,
    tempoBpm: input.timemap.find((e) => e.tempo)?.tempo ?? DEFAULT_TEMPO,
  };
}
