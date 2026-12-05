import type { InputEvent } from '@piano/practice-engine';

import type { MidiDevice, NoteInput } from './types';

export const VIRTUAL_DEVICE: MidiDevice = {
  id: 'virtual',
  name: 'Экранная клавиатура',
  manufacturer: '',
  transport: 'virtual',
};

export interface VirtualInput extends NoteInput {
  press(midi: number, velocity?: number): void;
  release(midi: number): void;
  setPedal(down: boolean): void;
}

/**
 * Экранная клавиатура как устройство: для разработки без пианино (только в dev-сборке).
 * Время — performance.now(), как у Web MIDI, но это время нажатия мышью, для оценки ритма не годится.
 */
export function createVirtualInput(): VirtualInput {
  const listeners = new Set<(events: readonly InputEvent[]) => void>();
  let connected = false;

  const emit = (event: InputEvent) => {
    if (!connected) return;
    for (const listener of listeners) listener([event]);
  };

  return {
    listDevices: async () => [VIRTUAL_DEVICE],
    connect: async () => {
      connected = true;
    },
    disconnect: async () => {
      connected = false;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onDevicesChanged: () => () => {},
    onConnectionLost: () => () => {},

    press: (midi, velocity = 80) => emit({ type: 'on', midi, velocity, t: performance.now() }),
    release: (midi) => emit({ type: 'off', midi, velocity: 0, t: performance.now() }),
    setPedal: (down) => emit({ type: 'pedal', value: down ? 127 : 0, t: performance.now() }),
  };
}
