import { decodeMidiMessage, type InputEvent } from '@piano/practice-engine';

import type { MidiDevice, NoteInput } from './types';

/** Порты, которые MIDIWeb Browser создаёт сам (связь с другими приложениями): это не пианино. */
export const HIDDEN_PORTS: readonly RegExp[] = [/^MIDIWeb\b/i];

/* Минимум Web MIDI, который нужен приложению: так проще подменить в тестах. */
export interface MidiInputPort {
  id: string;
  name: string | null;
  manufacturer: string | null;
  state: 'connected' | 'disconnected';
  onmidimessage: ((event: MidiMessage) => void) | null;
  addEventListener?(type: 'midimessage', listener: (event: MidiMessage) => void): void;
  removeEventListener?(type: 'midimessage', listener: (event: MidiMessage) => void): void;
  open?(): Promise<unknown>;
}
export interface MidiMessage {
  data: Uint8Array | null;
  timeStamp: number;
}
export interface MidiStateEvent {
  port: { id: string; type: 'input' | 'output'; state: 'connected' | 'disconnected' } | null;
}
export interface MidiAccessLike {
  inputs: { forEach(cb: (port: MidiInputPort) => void): void };
  onstatechange: ((event: MidiStateEvent) => void) | null;
}

export interface WebMidiInput extends NoteInput {
  /** В браузере есть Web MIDI (в MIDIWeb — есть, в обычном Safari — нет). */
  readonly supported: boolean;
  /** Доступ к MIDI уже выдан. */
  hasAccess(): boolean;
  /** Запросить доступ. Браузер разрешает это только по нажатию пользователя. */
  requestAccess(): Promise<void>;
}

type RequestAccess = (options: { sysex: boolean }) => Promise<MidiAccessLike>;

/** Пачка событий за кадр: экран обновляется один раз, как с пачками CoreMIDI в apps/mobile. */
const nextFrame = (cb: () => void) =>
  typeof requestAnimationFrame === 'function' ? requestAnimationFrame(cb) : setTimeout(cb, 16);

/**
 * Пианино через Web MIDI (MIDIWeb Browser на iPhone, проверено с Yamaha P-145 по USB, tools/midi-test).
 * Подписка и через onmidimessage, и через addEventListener: замены Web MIDI в iOS-браузерах
 * поддерживают не всё, а повторы одного сообщения отсекаются по данным и метке времени.
 * Метка события — MIDIMessageEvent.timeStamp, на шкале performance.now().
 */
export function createWebMidiInput(request?: RequestAccess): WebMidiInput {
  const requestMidi: RequestAccess | undefined =
    request ??
    (typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator
      ? (options) => (navigator as unknown as { requestMIDIAccess: RequestAccess }).requestMIDIAccess(options)
      : undefined);

  let access: MidiAccessLike | null = null;
  let current: MidiInputPort | null = null;
  let lastKey: string | null = null;
  let batch: InputEvent[] = [];
  let scheduled = false;
  const listeners = new Set<(events: readonly InputEvent[]) => void>();
  const devicesListeners = new Set<() => void>();
  const lostListeners = new Set<(deviceId: string) => void>();

  const inputs = (): MidiInputPort[] => {
    const list: MidiInputPort[] = [];
    access?.inputs.forEach((port) => {
      if (port.state === 'disconnected') return;
      if (HIDDEN_PORTS.some((re) => re.test(port.name ?? ''))) return;
      list.push(port);
    });
    return list;
  };

  const flush = () => {
    scheduled = false;
    const events = batch;
    batch = [];
    if (events.length) for (const listener of listeners) listener(events);
  };

  const onMessage = (event: MidiMessage) => {
    const data = event.data;
    if (!data || data.length === 0) return;
    // Одно и то же событие может прийти дважды (onmidimessage и addEventListener).
    const key = `${Array.from(data).join(',')}@${event.timeStamp}`;
    if (key === lastKey) return;
    lastKey = key;
    const t = event.timeStamp > 0 ? event.timeStamp : performance.now();
    const decoded = decodeMidiMessage(data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, t);
    if (!decoded) return; // Active Sensing, Clock и прочее приложению не нужны
    batch.push(decoded);
    if (!scheduled) {
      scheduled = true;
      nextFrame(flush);
    }
  };

  const detach = () => {
    if (!current) return;
    current.onmidimessage = null;
    current.removeEventListener?.('midimessage', onMessage);
    current = null;
  };

  const onStateChange = (event: MidiStateEvent) => {
    const port = event.port;
    if (port?.type === 'input' && current && port.id === current.id && port.state === 'disconnected') {
      const id = current.id;
      detach();
      for (const listener of lostListeners) listener(id);
    }
    for (const listener of devicesListeners) listener();
  };

  return {
    supported: requestMidi !== undefined,
    hasAccess: () => access !== null,
    async requestAccess() {
      if (access) return;
      if (!requestMidi) throw new Error('В этом браузере нет Web MIDI');
      access = await requestMidi({ sysex: false });
      access.onstatechange = onStateChange;
      for (const listener of devicesListeners) listener();
    },
    async listDevices(): Promise<MidiDevice[]> {
      return inputs().map((port) => ({
        id: port.id,
        name: port.name || 'MIDI-устройство',
        manufacturer: port.manufacturer ?? '',
        transport: 'usb',
      }));
    },
    async connect(deviceId) {
      const port = inputs().find((p) => p.id === deviceId);
      if (!port) throw new Error(`Нет MIDI-входа ${deviceId}`);
      detach();
      current = port;
      lastKey = null;
      port.onmidimessage = onMessage;
      port.addEventListener?.('midimessage', onMessage);
      await port.open?.().catch(() => {});
    },
    async disconnect() {
      detach();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onDevicesChanged(listener) {
      devicesListeners.add(listener);
      return () => devicesListeners.delete(listener);
    },
    onConnectionLost(listener) {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
  };
}
