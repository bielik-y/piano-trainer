import { decodeMidiMessage, type InputEvent } from '@piano/practice-engine';

import { ExpoMidi } from '../../../modules/expo-midi';
import type { NoteInput } from './types';

type ExpoMidiModule = NonNullable<typeof ExpoMidi>;

/** NoteInput поверх нативного модуля expo-midi. Время событий — нативная метка CoreMIDI, мс. */
export function createNativeInput(module: ExpoMidiModule): NoteInput {
  return {
    listDevices: () => module.listDevices(),
    connect: (deviceId) => module.connect(deviceId),
    disconnect: () => module.disconnect(),

    subscribe(listener) {
      const subscription = module.addListener('onMidiMessages', ({ messages }) => {
        const events: InputEvent[] = [];
        for (const [status, data1, data2, t] of messages) {
          const event = decodeMidiMessage(status, data1, data2, t);
          if (event) events.push(event);
        }
        if (events.length > 0) listener(events);
      });
      return () => subscription.remove();
    },

    onDevicesChanged(listener) {
      const subscription = module.addListener('onDevicesChanged', () => listener());
      return () => subscription.remove();
    },

    onConnectionLost(listener) {
      const subscription = module.addListener('onConnectionStateChanged', ({ state, deviceId }) => {
        if (state === 'lost') listener(deviceId);
      });
      return () => subscription.remove();
    },
  };
}
