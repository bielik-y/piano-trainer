import type { InputEvent } from '@piano/practice-engine';
import { describe, expect, it, vi } from 'vitest';

import { createWebMidiInput, type MidiAccessLike, type MidiInputPort, type MidiMessage } from './web-midi';

/** Поддельный MIDI-вход: шлёт сообщения обоими способами, как это делают замены Web MIDI на iOS. */
function fakePort(id: string, name: string): MidiInputPort & { emit(bytes: number[], t: number): void } {
  const listeners = new Set<(e: MidiMessage) => void>();
  const port = {
    id,
    name,
    manufacturer: 'Yamaha',
    state: 'connected' as 'connected' | 'disconnected',
    onmidimessage: null as ((e: MidiMessage) => void) | null,
    addEventListener: (_: 'midimessage', l: (e: MidiMessage) => void) => void listeners.add(l),
    removeEventListener: (_: 'midimessage', l: (e: MidiMessage) => void) => void listeners.delete(l),
    open: vi.fn(async () => {}),
    emit(bytes: number[], t: number) {
      const event = { data: new Uint8Array(bytes), timeStamp: t };
      port.onmidimessage?.(event);
      for (const l of listeners) l(event);
    },
  };
  return port;
}

function setup() {
  const piano = fakePort('in-1', 'Digital Piano');
  const virtualPort = fakePort('in-2', 'MIDIWeb In');
  const access: MidiAccessLike = {
    inputs: { forEach: (cb) => [piano, virtualPort].forEach(cb) },
    onstatechange: null,
  };
  const request = vi.fn(async () => access);
  const input = createWebMidiInput(request);
  return { piano, access, request, input };
}

const flushFrame = () => new Promise((r) => setTimeout(r, 30));

describe('Web MIDI', () => {
  it('без доступа устройств нет; после запроса — пианино без портов MIDIWeb', async () => {
    const { input, request } = setup();
    expect(input.supported).toBe(true);
    expect(await input.listDevices()).toEqual([]);
    await input.requestAccess();
    expect(request).toHaveBeenCalledWith({ sysex: false });
    expect(await input.listDevices()).toEqual([{ id: 'in-1', name: 'Digital Piano', manufacturer: 'Yamaha', transport: 'usb' }]);
  });

  it('ноты и педаль приходят пачкой за кадр, повторы одного сообщения отсекаются, Active Sensing — нет', async () => {
    const { input, piano } = setup();
    await input.requestAccess();
    const batches: (readonly InputEvent[])[] = [];
    input.subscribe((events) => batches.push(events));
    await input.connect('in-1');
    expect(piano.open).toHaveBeenCalled();
    piano.emit([0x90, 60, 100], 10); // каждый emit доходит дважды: onmidimessage и addEventListener
    piano.emit([0xfe], 11);
    piano.emit([0xb0, 64, 127], 12);
    piano.emit([0x90, 60, 0], 13); // Note On с силой 0 — отпускание
    await flushFrame();
    expect(batches).toEqual([
      [
        { type: 'on', midi: 60, velocity: 100, t: 10 },
        { type: 'pedal', value: 127, t: 12 },
        { type: 'off', midi: 60, velocity: 0, t: 13 },
      ],
    ]);
  });

  it('после отключения события не приходят', async () => {
    const { input, piano } = setup();
    await input.requestAccess();
    const listener = vi.fn();
    input.subscribe(listener);
    await input.connect('in-1');
    await input.disconnect();
    piano.emit([0x90, 62, 90], 20);
    await flushFrame();
    expect(listener).not.toHaveBeenCalled();
  });

  it('выдернули кабель — «связь потеряна» и обновление списка', async () => {
    const { input, piano, access } = setup();
    await input.requestAccess();
    const lost = vi.fn();
    const changed = vi.fn();
    input.onConnectionLost(lost);
    input.onDevicesChanged(changed);
    await input.connect('in-1');
    piano.state = 'disconnected';
    access.onstatechange?.({ port: { id: 'in-1', type: 'input', state: 'disconnected' } });
    expect(lost).toHaveBeenCalledWith('in-1');
    expect(changed).toHaveBeenCalled();
    expect(await input.listDevices()).toEqual([]);
  });

  it('в браузере без Web MIDI — supported = false, запрос доступа — ошибка', async () => {
    const original = (navigator as unknown as Record<string, unknown>).requestMIDIAccess;
    delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess;
    const input = createWebMidiInput();
    expect(input.supported).toBe(false);
    await expect(input.requestAccess()).rejects.toThrow('нет Web MIDI');
    if (original) (navigator as unknown as Record<string, unknown>).requestMIDIAccess = original;
  });
});
