import { applyInputEvents, EMPTY_KEYBOARD, releaseAll, type InputEvent, type KeyboardState } from '@piano/practice-engine';
import { useEffect, useSyncExternalStore } from 'react';

import { storage } from '../storage';
import type { MidiDevice, NoteInput } from './types';
import { createVirtualInput } from './virtual';
import { createWebMidiInput } from './web-midi';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'lost';
/** Доступ к Web MIDI: не запрашивали, ждём ответа, выдан, отказано. */
export type MidiAccessState = 'none' | 'pending' | 'granted' | 'denied';

/** Доступ к MIDI уже выдавали: при следующем запуске запрашиваем его сами, без нажатия. */
const ACCESS_KEY = 'midi-access-granted';

export const webMidi = createWebMidiInput();
/** Экранная клавиатура — только в разработке. */
export const virtualInput = import.meta.env.DEV ? createVirtualInput() : null;

function inputFor(device: MidiDevice): NoteInput | null {
  return device.transport === 'virtual' ? virtualInput : webMidi;
}

export interface InstrumentState {
  /** Доступные устройства: пианино и, в разработке, экранная клавиатура. */
  devices: MidiDevice[];
  /** Выбранное устройство: подключённое, подключаемое или потерянное. */
  device: MidiDevice | null;
  state: ConnectionState;
  /** Текст последней ошибки подключения для экрана. */
  error: string | null;
  keyboard: KeyboardState;
  /** В браузере есть Web MIDI (MIDIWeb Browser — да, обычный Safari — нет). */
  midiSupported: boolean;
  access: MidiAccessState;
}

/* Маленький стор (как zustand в apps/mobile): состояние, подписка, селекторы через useSyncExternalStore. */
let state: InstrumentState = {
  devices: [],
  device: null,
  state: 'disconnected',
  error: null,
  keyboard: EMPTY_KEYBOARD,
  midiSupported: webMidi.supported,
  access: 'none',
};
const subscribers = new Set<() => void>();
const getState = () => state;
function setState(patch: Partial<InstrumentState> | ((s: InstrumentState) => Partial<InstrumentState>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  for (const s of subscribers) s();
}

export const instrument = {
  getState,

  async refresh() {
    const lists = await Promise.all([webMidi.listDevices(), virtualInput?.listDevices() ?? Promise.resolve([])]);
    setState({ devices: lists.flat() });
  },

  /** Разрешить доступ к MIDI: браузер спрашивает только по нажатию. */
  async requestAccess() {
    if (!webMidi.supported || getState().access === 'pending') return;
    setState({ access: 'pending', error: null });
    try {
      await webMidi.requestAccess();
      storage.set(ACCESS_KEY, '1');
      setState({ access: 'granted' });
      await instrument.refresh();
    } catch {
      storage.remove(ACCESS_KEY);
      setState({ access: 'denied' });
    }
  },

  async connect(device: MidiDevice) {
    const input = inputFor(device);
    if (!input) return;
    const previous = getState().device;
    if (previous && previous.id !== device.id) await inputFor(previous)?.disconnect();
    setState((s) => ({ device, state: 'connecting', error: null, keyboard: releaseAll(s.keyboard) }));
    try {
      await input.connect(device.id);
      // Пока шло подключение, могли выбрать другое устройство или отключиться.
      if (getState().device?.id === device.id) setState({ state: 'connected' });
    } catch {
      if (getState().device?.id === device.id) {
        setState({
          device: null,
          state: 'disconnected',
          error: `Не удалось подключиться к «${device.name}». Проверьте кабель и попробуйте ещё раз.`,
        });
      }
    }
  },

  async disconnect() {
    const { device } = getState();
    setState((s) => ({ device: null, state: 'disconnected', error: null, keyboard: releaseAll(s.keyboard) }));
    if (device) await inputFor(device)?.disconnect();
  },
};

const inputListeners = new Set<(events: readonly InputEvent[]) => void>();

/**
 * События подключённого инструмента (нажатия, отпускания, педаль) — пачками, как их отдаёт устройство,
 * без React: для режима игры (docs/PRACTICE_WAIT_PLAN.md §3, решение 9). Возвращает отписку.
 */
export function subscribeInput(listener: (events: readonly InputEvent[]) => void): () => void {
  startInstrument();
  inputListeners.add(listener);
  return () => inputListeners.delete(listener);
}

let started = false;
/** Отписки от устройств: нужны только тестам, чтобы перезапуск не удваивал события. */
const stops: (() => void)[] = [];
/** Подписки на устройства — один раз на запуск приложения. */
function startInstrument() {
  if (started) return;
  started = true;
  for (const input of [webMidi, virtualInput]) {
    if (!input) continue;
    stops.push(
      input.subscribe((events) => {
        // Сначала практика: путь «клавиша → подсветка» не ждёт перерисовки экрана.
        for (const listener of inputListeners) listener(events);
        setState((s) => ({ keyboard: applyInputEvents(s.keyboard, events) }));
      }),
      input.onDevicesChanged(() => void instrument.refresh()),
    );
  }
  stops.push(
    webMidi.onConnectionLost((deviceId) => {
      if (getState().device?.id === deviceId) setState((s) => ({ state: 'lost', keyboard: releaseAll(s.keyboard) }));
    }),
  );
  if (webMidi.supported && storage.get(ACCESS_KEY)) void instrument.requestAccess();
  else void instrument.refresh();
}

function subscribe(onChange: () => void) {
  subscribers.add(onChange);
  return () => subscribers.delete(onChange);
}

/**
 * Состояние инструмента для экранов: подключение, устройства, нажатые клавиши. Берите только нужное:
 * селектор должен возвращать примитив или уже существующий объект стора, иначе экран перерисуется зря.
 */
export function useInstrument<T>(selector: (s: InstrumentState) => T): T {
  useEffect(startInstrument, []);
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

/** Для тестов: начальное состояние. */
export function resetInstrumentForTests() {
  for (const stop of stops.splice(0)) stop();
  started = false;
  state = { ...state, devices: [], device: null, state: 'disconnected', error: null, keyboard: EMPTY_KEYBOARD, access: 'none' };
}
