/**
 * Режим ожидания (`wait`): курсор стоит на доле, пока не нажаты все её высоты; время не оценивается.
 * См. docs/ARCHITECTURE.md §6.2 и docs/PRACTICE_WAIT_PLAN.md §3.
 */
import { notesInRange, type Hands, type MeasureRange, type PracticeScore, type ScoreNote } from '@piano/score-core';

import type { AttemptSummary, MatchResult } from './index.ts';
import type { InputEvent } from './midi.ts';
import { stepsFrom } from './pitch.ts';

/** Доля: ноты выбранных рук с одним временем начала. */
export interface WaitGroup {
  /** Номер доли в попытке, с 0. */
  index: number;
  measureIndex: number;
  onsetQ: number;
  /** Все ноты доли — их подсвечивает экран. */
  notes: readonly ScoreNote[];
  ids: readonly string[];
  /** Разные высоты доли, по возрастанию: унисон двух голосов — одно нажатие. */
  midis: readonly number[];
}

/** Неверное нажатие: что сыграли и где поставить призрак. */
export interface WaitWrong {
  midi: number;
  /** Ноты доли, которые ещё ждём: они краснеют и дрожат. */
  ids: string[];
  /** Ожидаемая нота, ближайшая по высоте, — у неё ставится призрак. */
  nearId: string;
  /** На сколько ступеней по записи сыгранная нота выше (> 0) или ниже (< 0) nearId. */
  steps: number;
}

/** Что изменилось после события: экран переводит это в подсветку. */
export interface WaitUpdate {
  results: MatchResult[];
  /** Текущая доля после события; равна groups.length, когда всё сыграно. */
  cursor: number;
  /** Ноты текущей доли, которые уже нажаты (зелёные, ждут остальные). */
  taken: string[];
  /** Доля добрана целиком этим нажатием: зелёная вспышка, курсор уже на следующей. */
  completed?: WaitGroup;
  wrong?: WaitWrong;
}

export interface WaitSummary extends AttemptSummary {
  /** Был переход к такту (seek): попытка не идёт в зачёт освоения. */
  free: boolean;
  /** Сколько высот нажато верно. */
  correct: number;
}

export interface WaitMatcherConfig {
  score: PracticeScore;
  /** По умолчанию — вся пьеса. */
  range?: MeasureRange;
  hands: Hands;
  /** Такты без оценки (ARCHITECTURE §7.3): их ноты не ждём, курсор их пропускает. */
  unscoredMeasures?: Iterable<number>;
}

export interface WaitMatcher {
  readonly groups: readonly WaitGroup[];
  /** Обработать событие инструмента: учитываются только нажатия, отпускания и педаль — нет. */
  feed(event: InputEvent): WaitUpdate;
  cursor(): number;
  current(): WaitGroup | null;
  /** Ноты текущей доли, которые ещё ждём. */
  expectedNext(): string[];
  /** Ноты текущей доли, которые уже нажаты. */
  taken(): string[];
  isComplete(): boolean;
  /** Переход к доле (тап, перемотка, «Перейти к такту»): попытка становится свободной. */
  seek(groupIndex: number): void;
  /** Новая засчитываемая попытка с доли startGroup («Заново»): счётчики с нуля. */
  reset(startGroup?: number): void;
  /** Первая доля такта measureIndex или следующего за ним; groups.length — после конца. */
  groupAt(measureIndex: number): number;
  /** Доля, в которой звучит нота id; -1 — такой ноты среди ожидаемых нет. */
  groupOfNote(id: string): number;
  summary(): WaitSummary;
}

/** Ноты с одинаковым временем начала: допускаем расхождение округления qstamp. */
const SAME_ONSET = 1e-6;

function buildGroups(config: WaitMatcherConfig): WaitGroup[] {
  const { score } = config;
  const range = config.range ?? { from: 0, to: Math.max(0, score.measures.length - 1) };
  const unscored = new Set(config.unscoredMeasures ?? []);
  const playable = notesInRange(score, range, config.hands)
    .filter((n) => !n.tieContinuation && !n.grace && !unscored.has(n.measureIndex))
    .sort((a, b) => a.onsetQ - b.onsetQ || a.midi - b.midi);

  const groups: WaitGroup[] = [];
  for (const note of playable) {
    const last = groups.at(-1);
    if (last && Math.abs(last.onsetQ - note.onsetQ) < SAME_ONSET) {
      (last.notes as ScoreNote[]).push(note);
    } else {
      groups.push({ index: groups.length, measureIndex: note.measureIndex, onsetQ: note.onsetQ, notes: [note], ids: [], midis: [] });
    }
  }
  for (const g of groups) {
    g.ids = g.notes.map((n) => n.id);
    g.midis = [...new Set(g.notes.map((n) => n.midi))].sort((a, b) => a - b);
  }
  return groups;
}

export function createWaitMatcher(config: WaitMatcherConfig): WaitMatcher {
  const groups = buildGroups(config);
  const groupByNote = new Map<string, number>();
  for (const g of groups) for (const id of g.ids) groupByNote.set(id, g.index);
  const fifthsAt = (measureIndex: number) => config.score.measures[measureIndex]?.fifths ?? 0;

  let cursor = 0;
  /** Нажатые высоты текущей доли. */
  let pressed = new Set<number>();
  let correct = 0;
  let extra = 0;
  let free = false;
  let startT: number | undefined;
  let lastT: number | undefined;
  let endT: number | undefined;

  const current = () => groups[cursor] ?? null;
  const takenIds = () => current()?.notes.filter((n) => pressed.has(n.midi)).map((n) => n.id) ?? [];
  const waitingIds = () => current()?.notes.filter((n) => !pressed.has(n.midi)).map((n) => n.id) ?? [];
  const update = (patch: Partial<WaitUpdate> = {}): WaitUpdate => ({ results: [], cursor, taken: takenIds(), ...patch });

  function feed(event: InputEvent): WaitUpdate {
    if (event.type !== 'on') return update();
    const group = current();
    if (!group) return update();
    startT ??= event.t;
    lastT = event.t;

    if (pressed.has(event.midi)) return update();

    if (group.midis.includes(event.midi)) {
      pressed.add(event.midi);
      correct++;
      const results: MatchResult[] = group.notes
        .filter((n) => n.midi === event.midi)
        .map((n) => ({ kind: 'correct', noteId: n.id, playedMidi: event.midi }));
      if (pressed.size < group.midis.length) return update({ results });
      cursor++;
      pressed = new Set();
      if (cursor >= groups.length) endT = event.t;
      return update({ results, completed: group });
    }

    extra++;
    const waiting = group.notes.filter((n) => !pressed.has(n.midi));
    const near = waiting.reduce((best, n) => (Math.abs(n.midi - event.midi) < Math.abs(best.midi - event.midi) ? n : best));
    return update({
      results: [{ kind: 'wrong', playedMidi: event.midi }],
      wrong: {
        midi: event.midi,
        ids: waiting.map((n) => n.id),
        nearId: near.id,
        steps: stepsFrom(near, event.midi, fifthsAt(near.measureIndex)),
      },
    });
  }

  function clampGroup(index: number) {
    return Math.max(0, Math.min(groups.length, Math.trunc(index)));
  }

  return {
    groups,
    feed,
    cursor: () => cursor,
    current,
    expectedNext: waitingIds,
    taken: takenIds,
    isComplete: () => cursor >= groups.length,
    seek(groupIndex) {
      cursor = clampGroup(groupIndex);
      pressed = new Set();
      endT = undefined;
      free = true;
    },
    reset(startGroup = 0) {
      cursor = clampGroup(startGroup);
      pressed = new Set();
      correct = 0;
      extra = 0;
      free = false;
      startT = lastT = endT = undefined;
    },
    groupAt(measureIndex) {
      const found = groups.findIndex((g) => g.measureIndex >= measureIndex);
      return found < 0 ? groups.length : found;
    },
    groupOfNote: (id) => groupByNote.get(id) ?? -1,
    summary() {
      const total = correct + extra;
      return {
        noteAccuracy: total ? correct / total : 0,
        rhythmAccuracy: null,
        missed: 0,
        extra,
        correct,
        durationMs: startT === undefined ? 0 : (endT ?? lastT ?? startT) - startT,
        free,
      };
    },
  };
}
