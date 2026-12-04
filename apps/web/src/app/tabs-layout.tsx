import { Outlet } from 'react-router';

import { Dock } from '@/ui/dock';
import { useToast } from '@/ui/toast';

/**
 * Вкладки «Сегодня», «Библиотека», «Профиль» с таб-баром и кнопкой «+».
 * Шторка «Новое произведение» и точка статуса инструмента — этапы 3 и 5 (docs/WEB_PLAN.md).
 */
export function TabsLayout() {
  const toast = useToast();
  return (
    <>
      <Outlet />
      <Dock onAdd={() => toast('Добавление нот — следующий этап веб-клиента')} />
    </>
  );
}
