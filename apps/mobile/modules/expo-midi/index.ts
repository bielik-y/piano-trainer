import { NativeModule, requireOptionalNativeModule } from 'expo';

export type NativeMidiTransport = 'usb' | 'ble' | 'virtual';

export interface NativeMidiDevice {
  /** kMIDIPropertyUniqueID источника: не меняется, когда пианино переподключают. */
  id: string;
  name: string;
  /** Пустая строка, если устройство не сообщает производителя. */
  manufacturer: string;
  transport: NativeMidiTransport;
}

/** [status, data1, data2, t]: только Note On/Off и Control Change; t — мс на шкале host time iOS. */
export type NativeMidiMessage = [number, number, number, number];

export type NativeConnectionState = 'connected' | 'disconnected' | 'lost';

export type ExpoMidiEvents = {
  /** Пачка сообщений одного прихода данных от CoreMIDI. */
  onMidiMessages: (event: { deviceId: string; messages: NativeMidiMessage[] }) => void;
  onDevicesChanged: (event: { devices: NativeMidiDevice[] }) => void;
  onConnectionStateChanged: (event: { state: NativeConnectionState; deviceId: string }) => void;
};

declare class ExpoMidiModule extends NativeModule<ExpoMidiEvents> {
  listDevices(): Promise<NativeMidiDevice[]>;
  connect(deviceId: string): Promise<void>;
  disconnect(): Promise<void>;
  /** Текущее время на шкале меток MIDI, мс. */
  now(): number;
}

/** null в Expo Go и на Android: там модуля нет, остаётся экранная клавиатура. */
export const ExpoMidi = requireOptionalNativeModule<ExpoMidiModule>('ExpoMidi');
