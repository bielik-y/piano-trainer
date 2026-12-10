import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';

import { AuthGate } from '@/features/auth/auth-gate';
import { InstrumentScreen, ProfileScreen } from '@/features/instrument/instrument-screens';
import { PieceSheetRoute } from '@/features/library/piece-sheet';
import { NotesScreen } from '@/features/notes/notes-screen';
import { PracticeScreen } from '@/features/practice/practice-screen';
import { LibraryScreen } from '@/routes/library';

import { ErrorScreen } from './error-screen';
import { PlaceholderScreen } from './placeholder-screen';
import { TabsLayout } from './tabs-layout';

/**
 * Маршруты — те же, что у expo-router в apps/mobile (адреса в вебе совпадают). Экраны, которые ещё
 * не перенесены, — заглушки с этапом из docs/WEB_PLAN.md.
 */
export const routes: RouteObject[] = [
  {
    // Корень: ловит ошибки отрисовки любого маршрута и без входа по почте показывает экран входа.
    element: <AuthGate />,
    errorElement: <ErrorScreen />,
    children: [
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
          { path: 'profile', element: <ProfileScreen /> },
        ],
      },
      { path: 'instrument', element: <InstrumentScreen /> },
      {
        path: 'piece/:id/notes',
        element: <NotesScreen />,
      },
      // «Учить»: режим ожидания поверх экрана нот (docs/PRACTICE_WAIT_PLAN.md).
      { path: 'piece/:id/practice', element: <PracticeScreen /> },
      {
        path: 'lesson',
        element: (
          <PlaceholderScreen
            title="Урок дня"
            text="Шаги мини-урока: повторение, сложные места, новый фрагмент."
            phase="Фаза 6"
            back="/today"
          />
        ),
      },
      // Витрина дизайн-системы и замеры — только в разработке; в сборку — лишь с VITE_DEV_PAGES=1.
      ...(import.meta.env.DEV || import.meta.env.VITE_DEV_PAGES === '1'
        ? [
            { path: 'dev/ui', lazy: async () => ({ Component: (await import('@/routes/dev-ui')).DevUiScreen }) },
            { path: 'dev/covers', lazy: async () => ({ Component: (await import('@/routes/dev-covers')).DevCoversScreen }) },
            { path: 'dev/engine', lazy: async () => ({ Component: (await import('@/routes/dev-engine')).DevEngineScreen }) },
          ]
        : []),
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
