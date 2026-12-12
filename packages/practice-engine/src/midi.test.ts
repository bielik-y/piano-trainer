import { describe, expect, it } from 'vitest';

import {
  applyInputEvents,
  decodeMidiMessage,
  EMPTY_KEYBOARD,
  isBlackKey,
  isPedalDown,
  noteName,
  releaseAll,
  type InputEvent,
} from './midi.ts';

describe('decodeMidiMessage', () => {
  it('Note On с силой — нажатие', () => {
    expect(decodeMidiMessage(0x90, 60, 87, 10)).toEqual({ type: 'on', midi: 60, velocity: 87, t: 10 });
  });

  it('Note On с силой 0 — отпускание', () => {
    expect(decodeMidiMessage(0x90, 60, 0, 12)).toEqual({ type: 'off', midi: 60, velocity: 0, t: 12 });
  });

  it('Note Off — отпускание, на любом канале', () => {
    expect(decodeMidiMessage(0x83, 64, 40, 5)).toEqual({ type: 'off', midi: 64, velocity: 40, t: 5 });
  });

  it('CC64 — педаль, остальные контроллеры пропускаются', () => {
    expect(decodeMidiMessage(0xb0, 64, 127, 7)).toEqual({ type: 'pedal', value: 127, t: 7 });
    expect(decodeMidiMessage(0xb0, 7, 100, 7)).toBeNull();
  });

  it('прочие сообщения пропускаются', () => {
    expect(decodeMidiMessage(0xe0, 0, 64, 1)).toBeNull();
    expect(decodeMidiMessage(0xfe, 0, 0, 1)).toBeNull();
  });
});

describe('applyInputEvents', () => {
  const events: InputEvent[] = [
    { type: 'on', midi: 60, velocity: 80, t: 1 },
    { type: 'on', midi: 64, velocity: 70, t: 2 },
    { type: 'pedal', value: 127, t: 3 },
    { type: 'off', midi: 60, velocity: 0, t: 4 },
  ];

  it('копит нажатые клавиши, педаль и последнюю ноту', () => {
    const state = applyInputEvents(EMPTY_KEYBOARD, events);
    expect([...state.pressed]).toEqual([[64, 70]]);
    expect(state.pedal).toBe(127);
    expect(state.last).toEqual({ midi: 64, velocity: 70, t: 2 });
  });

  it('не меняет исходное состояние', () => {
    applyInputEvents(EMPTY_KEYBOARD, events);
    expect(EMPTY_KEYBOARD.pressed.size).toBe(0);
  });

  it('пустая пачка — то же состояние', () => {
    expect(applyInputEvents(EMPTY_KEYBOARD, [])).toBe(EMPTY_KEYBOARD);
  });

  it('отпускание не нажатой клавиши ничего не ломает', () => {
    const state = applyInputEvents(EMPTY_KEYBOARD, [{ type: 'off', midi: 50, velocity: 0, t: 1 }]);
    expect(state.pressed.size).toBe(0);
    expect(state.last).toBeNull();
  });

  it('releaseAll отпускает всё, но помнит последнюю ноту', () => {
    const state = releaseAll(applyInputEvents(EMPTY_KEYBOARD, events));
    expect(state.pressed.size).toBe(0);
    expect(state.pedal).toBe(0);
    expect(state.last?.midi).toBe(64);
  });
});

describe('ноты и клавиши', () => {
  it('noteName', () => {
    expect(noteName(60)).toBe('C4');
    expect(noteName(21)).toBe('A0');
    expect(noteName(108)).toBe('C8');
    expect(noteName(61)).toBe('C♯4');
  });

  it('isBlackKey', () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([
      false, true, false, true, false, false, true,
    ]);
  });

  it('isPedalDown — с середины хода', () => {
    expect(isPedalDown(63)).toBe(false);
    expect(isPedalDown(64)).toBe(true);
  });
});
