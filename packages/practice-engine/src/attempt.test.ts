import type { MeasureInfo, PracticeScore, ScoreNote } from '@piano/score-core';
import { describe, expect, it } from 'vitest';

import { createAttemptRecorder, type AttemptMeta } from './attempt.ts';
import type { InputEvent } from './midi.ts';
import { diatonicOf } from './pitch.ts';
import { createWaitMatcher } from './wait.ts';

/*
 * Три такта 2/4: в каждом две доли — RH и LH вместе (до⁵ + до³, ре⁵ + ре³ и т. д.).
 * Такт i: доли 2i и 2i+1.
 */
const RH = [72, 74, 76, 77, 79, 81];
const LH = [48, 50, 52, 53, 55, 57];
const note = (id: string, midi: number, staff: 1 | 2, beat: number): ScoreNote => ({
  id,
  midi,
  diatonic: diatonicOf(midi, 0),
  staff,
  measureIndex: Math.floor(beat / 2),
  onsetQ: beat,
  durationQ: 1,
  tieContinuation: false,
  grace: false,
});
const measures: MeasureInfo[] = [0, 1, 2].map((index) => ({
  index,
  number: String(index + 1),
  timeSig: { beats: 2, beatType: 4 },
  fifths: 0,
  startQ: index * 2,
  durationQ: 2,
}));
const SCORE: PracticeScore = {
  measures,
  tempoBpm: 100,
  notes: RH.flatMap((midi, beat) => [note(`r${beat}`, midi, 1, beat), note(`l${beat}`, LH[beat]!, 2, beat)]),
};

const META: AttemptMeta = { id: 'a1', pieceId: 'p1', dayFirst: false, localDate: '2026-12-12', createdAt: '2026-12-12T10:00:00.000Z' };

let clock = 0;
const on = (midi: number): InputEvent => ({ type: 'on', midi, velocity: 80, t: (clock += 100) });

function setup(startMeasure = 0) {
  const matcher = createWaitMatcher({ score: SCORE, hands: 'RL' });
  matcher.reset(matcher.groupAt(startMeasure));
  const recorder = createAttemptRecorder({ matcher, hands: 'RL', measureCount: 3 });
  const press = (midi: number) => recorder.record(matcher.feed(on(midi)));
  /** Сыграть текущую долю целиком. */
  const playGroup = () => {
    for (const midi of matcher.current()!.midis) press(midi);
  };
  return { matcher, recorder, press, playGroup };
}

describe('createAttemptRecorder', () => {
  it('вся пьеса без ошибок: все такты целиком, дошли до конца', () => {
    const { recorder, playGroup } = setup();
    for (let i = 0; i < 6; i++) playGroup();
    const a = recorder.finish(META)!;
    expect(a).toMatchObject({ id: 'a1', pieceId: 'p1', mode: 'wait', hands: 'RL', free: false });
    expect(a).toMatchObject({ startMeasure: 0, endMeasure: 2, reachedEnd: true, errors: 0, missed: 0, noteAccuracy: 1 });
    expect(a.measures).toEqual([
      { index: 0, complete: true, errors: 0 },
      { index: 1, complete: true, errors: 0 },
      { index: 2, complete: true, errors: 0 },
    ]);
    expect(a.durationMs).toBeGreaterThan(0);
  });

  it('неверное нажатие считается в такте, где стоит курсор', () => {
    const { recorder, playGroup, press } = setup();
    playGroup();
    playGroup();
    press(60); // такт 2, первая доля
    press(61);
    playGroup();
    const a = recorder.finish(META)!;
    expect(a.measures).toEqual([
      { index: 0, complete: true, errors: 0 },
      { index: 1, complete: false, errors: 2 },
    ]);
    expect(a).toMatchObject({ errors: 2, endMeasure: 1, reachedEnd: false });
  });

  it('аккорд взят частично — доля и такт не пройдены', () => {
    const { recorder, playGroup, press } = setup();
    playGroup();
    press(74); // вторая доля такта 1: только правая рука
    const a = recorder.finish(META)!;
    expect(a.measures).toEqual([{ index: 0, complete: false, errors: 0 }]);
  });

  it('старт с середины пьесы: startMeasure — такт старта', () => {
    const { recorder, playGroup } = setup(1);
    for (let i = 0; i < 4; i++) playGroup();
    const a = recorder.finish(META)!;
    expect(a).toMatchObject({ startMeasure: 1, endMeasure: 2, reachedEnd: true });
    expect(a.measures.map((m) => m.index)).toEqual([1, 2]);
  });

  it('старт со второй доли такта — этот такт не целиком', () => {
    const matcher = createWaitMatcher({ score: SCORE, hands: 'RL' });
    matcher.reset(1);
    const recorder = createAttemptRecorder({ matcher, hands: 'RL', measureCount: 3 });
    for (let i = 0; i < 3; i++) for (const midi of matcher.current()!.midis) recorder.record(matcher.feed(on(midi)));
    expect(recorder.finish(META)!.measures).toEqual([
      { index: 0, complete: false, errors: 0 },
      { index: 1, complete: true, errors: 0 },
    ]);
  });

  it('переход к такту делает попытку «без зачёта»', () => {
    const { matcher, recorder, playGroup } = setup();
    playGroup();
    matcher.seek(matcher.groupAt(2));
    playGroup();
    playGroup();
    expect(recorder.finish(META)).toMatchObject({ free: true, reachedEnd: true });
  });

  it('одна рука — hands из конфига', () => {
    const matcher = createWaitMatcher({ score: SCORE, hands: 'R' });
    const recorder = createAttemptRecorder({ matcher, hands: 'R', measureCount: 3 });
    recorder.record(matcher.feed(on(72)));
    expect(recorder.finish(META)).toMatchObject({ hands: 'R', measures: [{ index: 0, complete: false, errors: 0 }] });
  });

  it('ни одной взятой ноты — попытки нет, даже с ошибками', () => {
    const { recorder, press } = setup();
    expect(recorder.finish(META)).toBeNull();
    press(60);
    expect(recorder.finish(META)).toBeNull();
  });

  it('meta переносится в попытку как есть', () => {
    const { recorder, playGroup } = setup();
    playGroup();
    const meta = { ...META, dayFirst: true };
    expect(recorder.finish(meta)).toMatchObject(meta);
  });

  describe('такты без нот', () => {
    /* Пять тактов: ноты только в тактах 1 и 3 (по доле), такты 0, 2, 4 — паузы. */
    const restScore: PracticeScore = {
      measures: [0, 1, 2, 3, 4].map((index) => ({ ...measures[0]!, index, number: String(index + 1), startQ: index * 2 })),
      tempoBpm: 100,
      notes: [
        { ...note('a', 72, 1, 2), measureIndex: 1 },
        { ...note('b', 76, 1, 6), measureIndex: 3 },
      ],
    };
    const restSetup = (startMeasure = 0) => {
      const matcher = createWaitMatcher({ score: restScore, hands: 'RL' });
      matcher.reset(matcher.groupAt(startMeasure));
      const recorder = createAttemptRecorder({ matcher, hands: 'RL', measureCount: 5 });
      const play = () => recorder.record(matcher.feed(on(matcher.current()!.midis[0]!)));
      return { matcher, recorder, play };
    };

    it('вся пьеса подряд — паузы до, между и после нот пройдены', () => {
      const { recorder, play } = restSetup();
      play();
      play();
      const a = recorder.finish(META)!;
      expect(a.measures.map((m) => [m.index, m.complete])).toEqual([
        [0, true],
        [1, true],
        [2, true],
        [3, true],
        [4, true],
      ]);
      expect(a).toMatchObject({ startMeasure: 0, endMeasure: 4, reachedEnd: true });
    });

    it('не до конца — паузы после последней взятой доли не пройдены', () => {
      const { recorder, play } = restSetup();
      play();
      expect(recorder.finish(META)!.measures.map((m) => m.index)).toEqual([0, 1]);
    });

    it('старт не с начала — паузы перед первой долей не пройдены', () => {
      const { recorder, play } = restSetup(2);
      play();
      expect(recorder.finish(META)!.measures.map((m) => m.index)).toEqual([3, 4]);
    });

    it('после перехода к такту паузы на пропущенном участке не пройдены', () => {
      const { matcher, recorder } = restSetup();
      matcher.seek(1);
      recorder.record(matcher.feed(on(76)));
      expect(recorder.finish(META)!.measures.map((m) => m.index)).toEqual([3, 4]);
    });
  });
});
