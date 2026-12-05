import { Outlet } from 'react-router';

import { AddSheetProvider, useOpenAddSheet } from '@/features/library/add-sheet';
import { Dock } from '@/ui/dock';

/**
 * Вкладки «Сегодня», «Библиотека», «Профиль» с таб-баром и кнопкой «+» (шторка «Новое произведение»).
 * Точка статуса инструмента на вкладке «Профиль» — этап 5 (docs/WEB_PLAN.md).
 */
export function TabsLayout() {
  return (
    <AddSheetProvider>
      <Outlet />
      <DockWithAdd />
    </AddSheetProvider>
  );
}

function DockWithAdd() {
  const openAdd = useOpenAddSheet();
  return <Dock onAdd={openAdd} />;
}
