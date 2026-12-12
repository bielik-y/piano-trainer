import type { MeasureInfo, PracticeScore, ScoreNote, Staff } from '@piano/score-core';
import { describe, expect, it } from 'vitest';

import type { InputEvent } from './midi.ts';
import { diatonicOf, stepsFrom } from './pitch.ts';
import { createWaitMatcher } from './wait.ts';

/*
 * Та же музыка, что в packages/score-core/fixtures/wait-cases.musicxml (соль мажор, 4/4):
 * такт 1 — RH аккорд до⁵+ми⁵, ре⁵, ми⁵ (лига в такт 2); LH до³ (целая);
 * такт 2 — RH ми⁵ (продолжение лиги), форшлаг фа♯⁵, соль⁵, ля⁵; LH соль³ и си² на первой доле, на третьей — соль³ в двух голосах;
 * такт 3 — RH фа♯⁵; LH ре³.
 */
type Extra = { staff?: Staff; tie?: boolean; grace?: boolean; duration?: number };
const n = (id: string, midi: number, measureIndex: number, onsetQ: number, extra: Extra = {}): ScoreNote => ({
  id,
  midi,
  diatonic: diatonicOf(midi, 1),
  staff: extra.staff ?? (midi >= 60 ? 1 : 2),
  measureIndex,
  onsetQ,
  durationQ: extra.duration ?? 1,
  tieContinuation: extra.tie ?? false,
  grace: extra.grace ?? false,
});

const measures: MeasureInfo[] = [0, 1, 2].map((index) => ({
  index,
  number: String(index + 1),
  timeSig: { beats: 4, beatType: 4 },
  fifths: 1,
  startQ: index * 4,
  durationQ: 4,
}));

const SCORE: PracticeScore = {
  measures,
  tempoBpm: 120,
  notes: [
    n('c3', 48, 0, 0, { duration: 4 }),
    n('c5', 72, 0, 0),
    n('e5', 76, 0, 0),
    n('d5', 74, 0, 1),
    n('e5tie', 76, 0, 2, { duration: 2 }),
    n('b2', 47, 1, 4, { duration: 2 }),
    n('g3a', 55, 1, 4, { duration: 2 }),
    n('e5cont', 76, 1, 4, { duration: 2, tie: true }),
    n('fis5g', 78, 1, 5.94, { grace: true, duration: 0 }),
    n('g3b', 55, 1, 6, { duration: 2 }),
    n('g3c', 55, 1, 6, { duration: 2 }),
    n('g5', 79, 1, 6),
    n('a5', 81, 1, 7),
    n('d3', 50, 2, 8, { duration: 4 }),
    n('fis5', 78, 2, 8, { duration: 4 }),
  ],
};

let clock = 0;
const on = (midi: number, t = (clock += 100)): InputEvent => ({ type: 'on', midi, velocity: 80, t });
const off = (midi: number): InputEvent => ({ type: 'off', midi, velocity: 0, t: (clock += 10) });

/** Сыграть доли по порядку, каждую — всеми высотами. */
function playGroups(m: ReturnType<typeof createWaitMatcher>, count: number) {
  for (let i = 0; i < count; i++) for (const midi of m.current()!.midis) m.feed(on(midi));
}

describe('createWaitMatcher: доли', () => {
  it('аккорд — одна доля; продолжение лиги и форшлаг не ждём; унисон — одно нажатие', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    expect(m.groups.map((g) => g.ids)).toEqual([
      ['c3', 'c5', 'e5'],
      ['d5'],
      ['e5tie'],
      ['b2', 'g3a'],
      ['g3b', 'g3c', 'g5'],
      ['a5'],
      ['d3', 'fis5'],
    ]);
    expect(m.groups[4]!.midis).toEqual([55, 79]);
    expect(m.groups.map((g) => g.measureIndex)).toEqual([0, 0, 0, 1, 1, 1, 2]);
  });

  it('руки: только свои нотоносцы', () => {
    expect(createWaitMatcher({ score: SCORE, hands: 'R' }).groups.map((g) => g.ids)).toEqual([
      ['c5', 'e5'],
      ['d5'],
      ['e5tie'],
      ['g5'],
      ['a5'],
      ['fis5'],
    ]);
    expect(createWaitMatcher({ score: SCORE, hands: 'L' }).groups.map((g) => g.ids)).toEqual([
      ['c3'],
      ['b2', 'g3a'],
      ['g3b', 'g3c'],
      ['d3'],
    ]);
  });

  it('диапазон тактов и такты без оценки', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL', range: { from: 1, to: 2 }, unscoredMeasures: [1] });
    expect(m.groups.map((g) => g.ids)).toEqual([['d3', 'fis5']]);
    expect(m.groups[0]!.index).toBe(0);
  });
});

describe('createWaitMatcher: нажатия', () => {
  it('аккорд в любом порядке: взятые копятся, курсор уходит, когда нажаты все', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    let u = m.feed(on(76));
    expect(u).toMatchObject({ cursor: 0, taken: ['e5'] });
    expect(u.completed).toBeUndefined();
    expect(u.results).toEqual([{ kind: 'correct', noteId: 'e5', playedMidi: 76 }]);
    expect(m.expectedNext()).toEqual(['c3', 'c5']);
    u = m.feed(on(48));
    expect(u.taken).toEqual(['c3', 'e5']);
    u = m.feed(on(72));
    expect(u.completed?.ids).toEqual(['c3', 'c5', 'e5']);
    expect(u.cursor).toBe(1);
    expect(u.taken).toEqual([]);
    expect(m.expectedNext()).toEqual(['d5']);
  });

  it('окна аккорда нет: взятая нота ждёт остальные сколько угодно', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    m.feed(on(72, 0));
    m.feed(on(76, 10));
    expect(m.feed(on(48, 60_000)).completed?.index).toBe(0);
  });

  it('ошибка: курсор стоит, ждущие ноты краснеют, призрак у ближайшей по высоте', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    m.feed(on(76)); // ми⁵ взята
    const u = m.feed(on(74)); // ре⁵ вместо до⁵ / до³
    expect(u.results).toEqual([{ kind: 'wrong', playedMidi: 74 }]);
    expect(u.cursor).toBe(0);
    expect(u.taken).toEqual(['e5']);
    expect(u.wrong).toEqual({ midi: 74, ids: ['c3', 'c5'], nearId: 'c5', steps: 1 });
    expect(m.summary().extra).toBe(1);
  });

  it('повтор уже взятой ноты доли — не ошибка; нота прошлой доли — ошибка', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    m.feed(on(72));
    const repeat = m.feed(on(72));
    expect(repeat.results).toEqual([]);
    expect(repeat.wrong).toBeUndefined();
    m.feed(on(76));
    m.feed(on(48));
    expect(m.cursor()).toBe(1);
    expect(m.feed(on(72)).wrong?.ids).toEqual(['d5']);
  });

  it('отпускания и педаль ничего не меняют', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    m.feed(on(72));
    expect(m.feed(off(72))).toMatchObject({ results: [], taken: ['c5'] });
    expect(m.feed({ type: 'pedal', value: 127, t: 5 })).toMatchObject({ results: [], taken: ['c5'] });
    expect(m.summary().extra).toBe(0);
  });

  it('унисон двух голосов закрывается одним нажатием', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'L' });
    playGroups(m, 2);
    expect(m.current()!.ids).toEqual(['g3b', 'g3c']);
    const u = m.feed(on(55));
    expect(u.completed?.ids).toEqual(['g3b', 'g3c']);
    expect(u.results.map((r) => r.noteId)).toEqual(['g3b', 'g3c']);
  });

  it('конец пьесы: complete, нажатия больше ничего не делают, итог попытки', () => {
    clock = 0;
    const m = createWaitMatcher({ score: SCORE, hands: 'R' });
    m.feed(on(73)); // лишняя до♯⁵
    playGroups(m, m.groups.length);
    expect(m.isComplete()).toBe(true);
    expect(m.current()).toBeNull();
    expect(m.feed(on(60))).toMatchObject({ results: [], cursor: m.groups.length });
    const s = m.summary();
    expect(s).toMatchObject({ correct: 7, extra: 1, missed: 0, rhythmAccuracy: null, free: false });
    expect(s.noteAccuracy).toBeCloseTo(7 / 8);
    expect(s.durationMs).toBe(700); // от первого нажатия (t=100) до последней доли (t=800)
  });
});

describe('createWaitMatcher: переходы', () => {
  it('seek: курсор на долю, взятые сброшены, попытка свободная', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    m.feed(on(72));
    m.seek(m.groupAt(1));
    expect(m.cursor()).toBe(3);
    expect(m.taken()).toEqual([]);
    expect(m.summary().free).toBe(true);
    m.seek(99);
    expect(m.isComplete()).toBe(true);
    m.seek(-5);
    expect(m.cursor()).toBe(0);
  });

  it('reset: новая засчитываемая попытка с доли старта', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'RL' });
    m.feed(on(30));
    m.seek(2);
    m.reset(m.groupAt(1));
    expect(m.cursor()).toBe(3);
    expect(m.summary()).toMatchObject({ free: false, extra: 0, correct: 0, durationMs: 0, noteAccuracy: 0 });
  });

  it('groupAt и groupOfNote', () => {
    const m = createWaitMatcher({ score: SCORE, hands: 'R' });
    expect(m.groupAt(0)).toBe(0);
    expect(m.groupAt(1)).toBe(3);
    expect(m.groupAt(2)).toBe(5);
    expect(m.groupAt(3)).toBe(m.groups.length);
    expect(m.groupOfNote('a5')).toBe(4);
    expect(m.groupOfNote('e5cont')).toBe(-1);
    expect(m.groupOfNote('c3')).toBe(-1);
  });
});

describe('ступени по записи', () => {
  it('до первой октавы — 28; чёрные клавиши по тональности', () => {
    expect(diatonicOf(60)).toBe(28);
    expect(diatonicOf(61)).toBe(28); // до♯
    expect(diatonicOf(61, -2)).toBe(29); // ре♭
    expect(diatonicOf(59)).toBe(27); // си малой октавы
    expect(diatonicOf(21)).toBe(5); // ля субконтроктавы
  });

  it('stepsFrom: выше — плюс, ниже — минус, по записи ожидаемой ноты', () => {
    const fis = { midi: 78, diatonic: 5 * 7 + 3 };
    expect(stepsFrom(fis, 79, 1)).toBe(1); // соль
    expect(stepsFrom(fis, 77, 1)).toBe(0); // фа — та же линейка
    expect(stepsFrom(fis, 74, 1)).toBe(-2); // ре
    expect(stepsFrom({ midi: 60, diatonic: Number.NaN }, 64)).toBe(2);
  });
});
