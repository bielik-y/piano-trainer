import type { InputEvent } from '@piano/practice-engine';

/** usb — пианино через Web MIDI (MIDIWeb Browser, кабель USB); virtual — экранная клавиатура. */
export type MidiTransport = 'usb' | 'virtual';

export interface MidiDevice {
  id: string;
  name: string;
  /** Пустая строка, если устройство не сообщает производителя. */
  manufacturer: string;
  transport: MidiTransport;
}

/**
 * Источник нот для практики (тот же интерфейс, что у нативного модуля в apps/mobile). Реализации:
 * Web MIDI (`web-midi.ts`) и экранная клавиатура для разработки без пианино (`virtual.ts`).
 * Подключено одно устройство за раз.
 */
export interface NoteInput {
  listDevices(): Promise<MidiDevice[]>;
  connect(deviceId: string): Promise<void>;
  disconnect(): Promise<void>;
  /** Нажатия, отпускания и педаль подключённого устройства — пачками, раз в кадр. Возвращает отписку. */
  subscribe(listener: (events: readonly InputEvent[]) => void): () => void;
  /** Набор доступных устройств изменился. */
  onDevicesChanged(listener: () => void): () => void;
  /** Подключённое устройство пропало: выдернули кабель, выключили пианино. */
  onConnectionLost(listener: (deviceId: string) => void): () => void;
}
