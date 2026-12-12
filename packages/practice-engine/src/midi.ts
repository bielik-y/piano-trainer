/**
 * Разбор сообщений MIDI с пианино и состояние клавиатуры (что нажато, педаль, последняя нота).
 * Чистые функции: одинаково работают для нативного модуля и экранной клавиатуры.
 */
import type { NoteEvent } from './index.ts';

/** Правая педаль (sustain, CC64). value 0–127; нажата при value ≥ 64. */
export interface PedalEvent {
  type: 'pedal';
  value: number;
  /** Время в мс, на той же шкале, что и у нот. */
  t: number;
}

/** Всё, что приходит с инструмента и нужно приложению. */
export type InputEvent = NoteEvent | PedalEvent;

export const SUSTAIN_CC = 64;
/** Диапазон 88-клавишного пианино: ля субконтроктавы … до пятой октавы. */
export const PIANO_LOWEST = 21;
export const PIANO_HIGHEST = 108;

/**
 * Одно сообщение MIDI 1.0 → событие. Note On с силой 0 — это отпускание (так шлют многие пианино).
 * Каналы не различаем: цифровое пианино играет одним инструментом.
 */
export function decodeMidiMessage(
  status: number,
  data1: number,
  data2: number,
  t: number,
): InputEvent | null {
  const kind = status & 0xf0;
  if (kind === 0x90) {
    return data2 === 0
      ? { type: 'off', midi: data1, velocity: 0, t }
      : { type: 'on', midi: data1, velocity: data2, t };
  }
  if (kind === 0x80) return { type: 'off', midi: data1, velocity: data2, t };
  if (kind === 0xb0 && data1 === SUSTAIN_CC) return { type: 'pedal', value: data2, t };
  return null;
}

export const isPedalDown = (value: number) => value >= 64;

export const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

/** Научная нотация: 60 → «C4», 21 → «A0», 61 → «C♯4». */
export function noteName(midi: number): string {
  const pitchClass = ((midi % 12) + 12) % 12;
  return `${NAMES[pitchClass]}${Math.floor(midi / 12) - 1}`;
}

export interface KeyboardState {
  /** Нажатые клавиши: номер MIDI → сила нажатия. */
  pressed: ReadonlyMap<number, number>;
  /** Педаль, 0–127. */
  pedal: number;
  /** Последняя нажатая клавиша. */
  last: { midi: number; velocity: number; t: number } | null;
}

export const EMPTY_KEYBOARD: KeyboardState = { pressed: new Map(), pedal: 0, last: null };

/** Пачка событий → новое состояние клавиатуры. Без событий возвращает то же состояние. */
export function applyInputEvents(state: KeyboardState, events: readonly InputEvent[]): KeyboardState {
  if (events.length === 0) return state;
  const pressed = new Map(state.pressed);
  let { pedal, last } = state;
  for (const event of events) {
    if (event.type === 'pedal') {
      pedal = event.value;
    } else if (event.type === 'on') {
      pressed.set(event.midi, event.velocity);
      last = { midi: event.midi, velocity: event.velocity, t: event.t };
    } else {
      pressed.delete(event.midi);
    }
  }
  return { pressed, pedal, last };
}

/** Связь пропала или устройство отключили: клавиши и педаль отпущены, последняя нота остаётся. */
export function releaseAll(state: KeyboardState): KeyboardState {
  if (state.pressed.size === 0 && state.pedal === 0) return state;
  return { pressed: new Map(), pedal: 0, last: state.last };
}
