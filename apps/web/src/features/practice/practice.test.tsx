import type { HostToViewMessage } from '@piano/notation-view/protocol';
import type { PracticeScore, ScoreNote } from '@piano/score-core';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readPosition, savePosition } from '@/features/notes/position';
import { instrument, resetInstrumentForTests, virtualInput } from '@/services/midi/instrument';
import { VIRTUAL_DEVICE } from '@/services/midi/virtual';

import { parseHands } from './hands';
import { keyboardWindow } from './practice-parts';
import { useWaitSession } from './use-wait-session';

// Два такта: 1 — до⁴ + до⁵ (аккорд), ми⁴; 2 — соль⁴, до⁵.
const note = (id: string, midi: number, measureIndex: number, onsetQ: number): ScoreNote => ({
  id,
  midi,
  diatonic: Number.NaN,
  staff: midi >= 60 && id.startsWith('r') ? 1 : 2,
  measureIndex,
  onsetQ,
  durationQ: 1,
  tieContinuation: false,
  grace: false,
});
const SCORE: PracticeScore = {
  tempoBpm: 120,
  measures: [0, 1].map((index) => ({ index, number: String(index + 1), timeSig: { beats: 2, beatType: 4 }, fifths: 0, startQ: index * 2, durationQ: 2 })),
  notes: [note('l1', 60, 0, 0), note('r1', 72, 0, 0), note('l2', 64, 0, 1), note('l3', 67, 1, 2), note('r2', 72, 1, 3)],
};

function setup(startMeasure = 0) {
  const posted: HostToViewMessage[] = [];
  const shown: number[] = [];
  const hook = renderHook((props: { hands: 'RL' | 'R' | 'L' }) =>
    useWaitSession({ enabled: true, post: (m) => posted.push(m), showMeasure: (i) => shown.push(i), startMeasure, hands: props.hands }),
    { initialProps: { hands: 'RL' } },
  );
  act(() => hook.result.current.begin(SCORE));
  return { posted, shown, hook, last: (type: HostToViewMessage['type']) => posted.filter((m) => m.type === type).at(-1) };
}

const press = (midi: number) => act(() => virtualInput!.press(midi));

beforeEach(async () => {
  await instrument.disconnect();
  resetInstrumentForTests();
  await instrument.connect(VIRTUAL_DEVICE);
});

describe('сессия ожидания', () => {
  it('начинает с такта старта: включает практику и ставит курсор', () => {
    const { posted, shown, hook } = setup(1);
    expect(posted.slice(0, 3).map((m) => m.type)).toEqual(['setPractice', 'practiceClear', 'practiceCursor']);
    expect(posted[2]).toEqual({ type: 'practiceCursor', ids: ['l3'], taken: [] });
    expect(shown).toEqual([1]);
    expect(hook.result.current.status).toMatchObject({ free: false, complete: false, measure: 1, expected: [67] });
  });

  it('нажатия с инструмента: аккорд по одной ноте, вспышка, ошибка с призраком', () => {
    const { last, hook } = setup();
    press(60);
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: ['l1', 'r1'], taken: ['l1'] });
    expect(hook.result.current.status?.expected).toEqual([72]);
    press(72);
    expect(last('practiceHit')).toEqual({ type: 'practiceHit', ids: ['l1', 'r1'] });
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: ['l2'], taken: [] });
    press(65);
    expect(last('practiceMiss')).toEqual({ type: 'practiceMiss', ids: ['l2'], ghost: { nearId: 'l2', steps: 1 } });
  });

  it('курсор ушёл в следующий такт — экран просят показать его', () => {
    const { shown } = setup();
    press(60);
    press(72);
    press(64);
    expect(shown.at(-1)).toBe(1);
  });

  it('тап и перемотка — переход без зачёта; «Заново» — к такту старта', () => {
    const { hook, last } = setup();
    act(() => hook.result.current.tap(1, 'r2'));
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: ['r2'], taken: [] });
    expect(hook.result.current.status).toMatchObject({ free: true, fromMeasure: 1 });
    act(() => hook.result.current.tap(0));
    expect(last('practiceCursor')).toMatchObject({ ids: ['l1', 'r1'] });
    act(() => hook.result.current.seekMeasure(1));
    expect(last('practiceCursor')).toMatchObject({ ids: ['l3'] });
    act(() => hook.result.current.restart());
    expect(last('practiceCursor')).toMatchObject({ ids: ['l1', 'r1'] });
    expect(hook.result.current.status).toMatchObject({ free: false });
  });

  it('конец пьесы: курсор пропадает, «Пройдено»', () => {
    const { hook, last } = setup(1);
    press(67);
    press(72);
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: [], taken: [] });
    expect(hook.result.current.status).toMatchObject({ complete: true, measure: 1 });
  });

  it('смена рук — новая попытка с текущего такта, ждём ноты только своих рук', () => {
    const { hook, last } = setup();
    hook.rerender({ hands: 'R' });
    expect(last('practiceCursor')).toEqual({ type: 'practiceCursor', ids: ['r1'], taken: [] });
  });

  it('выключенная сессия не слушает инструмент', () => {
    const post = vi.fn();
    renderHook(() => useWaitSession({ enabled: false, post, showMeasure: () => {}, startMeasure: 0, hands: 'RL' }));
    press(60);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('мелочи режима игры', () => {
  it('место в пьесе: для каждой пьесы своё, мусор — с начала', () => {
    savePosition('a', 5);
    savePosition('b', 2);
    expect(readPosition('a')).toBe(5);
    expect(readPosition('b')).toBe(2);
    expect(readPosition('c')).toBe(0);
    localStorage.setItem('notes-position:d', 'x');
    expect(readPosition('d')).toBe(0);
  });

  it('руки: по умолчанию обе', () => {
    expect(parseHands(null)).toBe('RL');
    expect(parseHands('L')).toBe('L');
    expect(parseHands('both')).toBe('RL');
  });

  it('окно экранной клавиатуры — две октавы от «до» ниже ожидаемых', () => {
    expect(keyboardWindow([60, 72])).toEqual({ low: 60, high: 83 });
    expect(keyboardWindow([67])).toEqual({ low: 60, high: 83 });
    expect(keyboardWindow([])).toEqual({ low: 60, high: 83 });
    expect(keyboardWindow([40, 79])).toEqual({ low: 36, high: 83 });
  });
});
