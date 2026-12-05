import { useEffect } from 'react';

const APP = 'Piano Trainer';

/**
 * Заголовок вкладки браузера: «Библиотека · Piano Trainer»; без названия — просто «Piano Trainer».
 * Уходя, экран возвращает прежний заголовок: закрыли шторку пьесы — снова «Библиотека».
 */
export function useTitle(title: string | null | undefined): void {
  useEffect(() => {
    const previous = document.title;
    document.title = title ? `${title} · ${APP}` : APP;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
