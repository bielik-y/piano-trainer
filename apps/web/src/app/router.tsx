import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';

import { PieceSheetRoute } from '@/features/library/piece-sheet';
import { LibraryScreen } from '@/routes/library';

import { PlaceholderScreen } from './placeholder-screen';
import { TabsLayout } from './tabs-layout';

/**
 * Маршруты — те же, что у expo-router в apps/mobile (адреса в вебе совпадают). Экраны, которые ещё
 * не перенесены, — заглушки с этапом из docs/WEB_PLAN.md.
 */
export const routes: RouteObject[] = [
  {
    element: <TabsLayout />,
    children: [
      // Шторка произведения — вложенный маршрут поверх списка: /piece/<id> или /piece/job:<id>.
      { path: '/', element: <LibraryScreen />, children: [{ path: 'piece/:id', element: <PieceSheetRoute /> }] },
      {
        path: 'today',
        element: (
          <PlaceholderScreen
            title="Сегодня"
            text="Мини-урок дня, стрик и кнопка «Начать»."
            phase="Фаза 6: стрики и мини-уроки"
          />
        ),
      },
      {
        path: 'profile',
        element: <PlaceholderScreen title="Профиль" text="Инструмент и статистика." phase="Веб-клиент, этап 5" />,
      },
    ],
  },
  {
    path: 'instrument',
    element: (
      <PlaceholderScreen
        title="Инструмент"
        text="Подключение пианино через Web MIDI и проверка клавиш."
        phase="Веб-клиент, этап 5"
      />
    ),
  },
  {
    path: 'piece/:id/notes',
    element: <PlaceholderScreen title="Ноты" text="Чтение нот по тактам." phase="Веб-клиент, этап 4" />,
  },
  {
    path: 'piece/:id/practice',
    element: (
      <PlaceholderScreen
        title="Практика"
        text="Режим ожидания и режим в темпе, подсветка нот, метроном, прослушивание."
        phase="Фаза 4: режим игры через MIDI"
      />
    ),
  },
  {
    path: 'lesson',
    element: (
      <PlaceholderScreen
        title="Урок дня"
        text="Шаги мини-урока: повторение, сложные места, новый фрагмент."
        phase="Фаза 6"
      />
    ),
  },
  // Витрина дизайн-системы — только в разработке, в сборку не попадает.
  ...(import.meta.env.DEV
    ? [{ path: 'dev/ui', lazy: async () => ({ Component: (await import('@/routes/dev-ui')).DevUiScreen }) }]
    : []),
  { path: '*', element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter(routes);
