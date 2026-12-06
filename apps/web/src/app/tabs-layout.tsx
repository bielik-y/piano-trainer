import { Outlet } from 'react-router';

import { AddSheetProvider, useOpenAddSheet } from '@/features/library/add-sheet';
import { useInstrument } from '@/services/midi/instrument';
import { Dock } from '@/ui/dock';
import { STATUS_DOT } from '@/ui/status';

/**
 * Вкладки «Сегодня», «Библиотека», «Профиль» с таб-баром и кнопкой «+» (шторка «Новое произведение»).
 * Точка на вкладке «Профиль» повторяет статус подключения пианино.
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
  const state = useInstrument((s) => s.state);
  return <Dock onAdd={openAdd} profileDot={STATUS_DOT[state]} />;
}
