import type { InputEvent } from '@piano/practice-engine';

export type MidiTransport = 'usb' | 'ble' | 'virtual';

export interface MidiDevice {
  id: string;
  name: string;
  /** Пустая строка, если устройство не сообщает производителя. */
  manufacturer: string;
  transport: MidiTransport;
}

/**
 * Источник нот для практики. Реализации:
 * - нативный модуль modules/expo-midi (iOS, `native.ts`),
 * - экранная клавиатура для разработки без пианино (`virtual.ts`).
 * Подключено одно устройство за раз.
 */
export interface NoteInput {
  listDevices(): Promise<MidiDevice[]>;
  connect(deviceId: string): Promise<void>;
  disconnect(): Promise<void>;
  /**
   * Нажатия, отпускания и педаль подключённого устройства. События приходят пачками —
   * так, как их отдал CoreMIDI, — чтобы экран обновлялся один раз на пачку.
   * Возвращает функцию отписки.
   */
  subscribe(listener: (events: readonly InputEvent[]) => void): () => void;
  /** Набор доступных устройств изменился. */
  onDevicesChanged(listener: () => void): () => void;
  /** Подключённое устройство пропало: выдернули кабель, потерялся Bluetooth. */
  onConnectionLost(listener: (deviceId: string) => void): () => void;
}
