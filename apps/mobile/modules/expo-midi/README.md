# expo-midi

Локальный Expo-модуль для приёма MIDI с цифрового пианино. Только iOS (решение 2026-12-01, [INSTRUMENT_PLAN.md](../../../../docs/INSTRUMENT_PLAN.md)); Android — позже.

- `ios/ExpoMidiModule.swift` — CoreMIDI: клиент, входной порт по протоколу MIDI 1.0, список источников, подключение одного источника, приём сообщений.
- `index.ts` — типы и `ExpoMidi` (через `requireOptionalNativeModule`: в Expo Go модуля нет, там `null`).
- JS-обёртка, которая реализует `NoteInput`, — `src/services/midi/native.ts`.

## API

| Что | Описание |
|---|---|
| `listDevices()` | Источники MIDI: `id` (kMIDIPropertyUniqueID), `name`, `manufacturer`, `transport` (`usb`/`ble`/`virtual`). Офлайн-источники и «Network Session» скрыты |
| `connect(id)` / `disconnect()` | Подключение одного источника за раз |
| `now()` | Текущее время на шкале меток, мс |
| `onMidiMessages` | `{ deviceId, messages: [status, data1, data2, t][] }` — только Note On/Off и Control Change |
| `onDevicesChanged` | `{ devices }` — после любого изменения набора устройств |
| `onConnectionStateChanged` | `{ state: connected/disconnected/lost, deviceId }`; `lost` — подключённый источник пропал (выдернули кабель) |

## Время

`t` — метка пакета CoreMIDI (`MIDITimeStamp`, тики `mach_absolute_time`), переведённая в миллисекунды через `mach_timebase_info`. Нулевая метка значит «сейчас» и заменяется текущим временем. Привязка к аудио-часам — в режиме в темпе (ROADMAP 4.3).

## Сборка

Нативный код попадает в приложение только через dev-сборку (`eas build --profile development --platform ios`); после правок Swift сборку нужно повторить. Симулятор не видит USB MIDI — проверка только на iPhone.
