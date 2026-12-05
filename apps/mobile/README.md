# @piano/mobile

> **Заморожено с 2026-12-04.** Основной клиент — веб-приложение [`apps/web`](../web) (React + Vite, MIDIWeb Browser на iPhone, Web MIDI по USB): нативную сборку для iPhone без Mac не собрать. Здесь остаются нативный модуль `expo-midi` и образец поведения, по которому переносился веб-клиент; новые функции сюда не добавляем. План и решения — [docs/WEB_PLAN.md](../../docs/WEB_PLAN.md).

Expo-приложение (iOS + Android). Нужен **development build**, Expo Go не подойдёт: модуль MIDI нативный.

```bash
pnpm --filter @piano/mobile start     # dev-сервер
pnpm --filter @piano/mobile ios       # локальная сборка (нужен macOS)
pnpm --filter @piano/mobile android
```

Нативные зависимости добавляются только через `npx expo install <pkg>` (см. AGENTS.md).
