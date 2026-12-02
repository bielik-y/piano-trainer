import {
  applyInputEvents,
  EMPTY_KEYBOARD,
  releaseAll,
  type KeyboardState,
} from '@piano/practice-engine';
import { useEffect } from 'react';
import { create } from 'zustand';

import { ExpoMidi } from '../../../modules/expo-midi';
import { createNativeInput } from './native';
import type { MidiDevice, NoteInput } from './types';
import { createVirtualInput } from './virtual';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'lost';

const nativeInput = ExpoMidi ? createNativeInput(ExpoMidi) : null;

/** Экранная клавиатура: в разработке и там, где нативного модуля нет (Expo Go). */
export const virtualInput = __DEV__ || !nativeInput ? createVirtualInput() : null;

function inputFor(device: MidiDevice): NoteInput | null {
  return device.transport === 'virtual' ? virtualInput : nativeInput;
}

export interface InstrumentStore {
  /** Доступные устройства: пианино и, в разработке, экранная клавиатура. */
  devices: MidiDevice[];
  /** Выбранное устройство: подключённое, подключаемое или потерянное. */
  device: MidiDevice | null;
  state: ConnectionState;
  /** Текст последней ошибки подключения для экрана. */
  error: string | null;
  keyboard: KeyboardState;
  /** Нативный модуль есть в сборке. В Expo Go его нет — работает только экранная клавиатура. */
  nativeAvailable: boolean;
  refresh(): Promise<void>;
  connect(device: MidiDevice): Promise<void>;
  disconnect(): Promise<void>;
}

const useInstrumentStore = create<InstrumentStore>()((set, get) => ({
  devices: [],
  device: null,
  state: 'disconnected',
  error: null,
  keyboard: EMPTY_KEYBOARD,
  nativeAvailable: nativeInput !== null,

  async refresh() {
    const lists = await Promise.all([
      nativeInput?.listDevices() ?? Promise.resolve([]),
      virtualInput?.listDevices() ?? Promise.resolve([]),
    ]);
    set({ devices: lists.flat() });
  },

  async connect(device) {
    const input = inputFor(device);
    if (!input) return;
    const previous = get().device;
    if (previous && previous.id !== device.id) await inputFor(previous)?.disconnect();

    set((s) => ({ device, state: 'connecting', error: null, keyboard: releaseAll(s.keyboard) }));
    try {
      await input.connect(device.id);
      // Пока шло подключение, могли выбрать другое устройство или отключиться.
      if (get().device?.id === device.id) set({ state: 'connected' });
    } catch {
      if (get().device?.id === device.id) {
        set({
          device: null,
          state: 'disconnected',
          error: `Не удалось подключиться к «${device.name}». Проверьте кабель и попробуйте ещё раз.`,
        });
      }
    }
  },

  async disconnect() {
    const { device } = get();
    set((s) => ({ device: null, state: 'disconnected', error: null, keyboard: releaseAll(s.keyboard) }));
    if (device) await inputFor(device)?.disconnect();
  },
}));

let started = false;

/** Подписки на устройства — один раз на запуск приложения. */
function startInstrument() {
  if (started) return;
  started = true;
  const { getState, setState } = useInstrumentStore;

  for (const input of [nativeInput, virtualInput]) {
    input?.subscribe((events) =>
      setState((s) => ({ keyboard: applyInputEvents(s.keyboard, events) })),
    );
    input?.onDevicesChanged(() => void getState().refresh());
  }
  nativeInput?.onConnectionLost((deviceId) => {
    if (getState().device?.id === deviceId) {
      setState((s) => ({ state: 'lost', keyboard: releaseAll(s.keyboard) }));
    }
  });

  void getState().refresh();
}

/**
 * Состояние инструмента для экранов: подключение, устройства, нажатые клавиши.
 * Берите из стора только нужное — экран перерисуется, только когда оно изменится.
 */
export function useInstrument<T>(selector: (store: InstrumentStore) => T): T {
  useEffect(startInstrument, []);
  return useInstrumentStore(selector);
}
