/**
 * Высоты по записи: ступень звукоряда (октава × 7 + номер ноты, до = 0 … си = 6; до первой октавы — 28),
 * как ScoreNote.diatonic. Нужна, чтобы поставить призрак неверной ноты на нужную линейку.
 */
import type { ScoreNote } from '@piano/score-core';

// Номер ноты для каждого полутона: чёрные клавиши — как диез (до♯ = до) или как бемоль (ре♭ = ре).
const AS_SHARP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const AS_FLAT = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];

/**
 * Ступень сыгранной высоты. Как записать чёрную клавишу, решает тональность: в бемольных (fifths < 0) — бемолем,
 * в диезных и без знаков — диезом. Высоту, которой нет в нотах, по-другому не угадать.
 */
export function diatonicOf(midi: number, fifths = 0): number {
  const octave = Math.floor(midi / 12) - 1;
  const pc = ((midi % 12) + 12) % 12;
  return octave * 7 + (fifths < 0 ? AS_FLAT : AS_SHARP)[pc]!;
}

/**
 * На сколько ступеней сыгранная нота выше (> 0) или ниже (< 0) ожидаемой по записи. Призрак ставится
 * на steps полупромежутков выше головки ожидаемой ноты.
 */
export function stepsFrom(expected: Pick<ScoreNote, 'midi' | 'diatonic'>, playedMidi: number, fifths = 0): number {
  const from = Number.isFinite(expected.diatonic) ? expected.diatonic : diatonicOf(expected.midi, fifths);
  return diatonicOf(playedMidi, fifths) - from;
}
