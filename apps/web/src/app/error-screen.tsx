import { isRouteErrorResponse, useRouteError } from 'react-router';

import { useTitle } from '@/hooks/use-title';
import { Button, Screen, ScreenHeader } from '@/ui';

import s from './placeholder-screen.module.css';

/**
 * Что-то упало при отрисовке экрана или маршрута: вместо стандартной страницы React Router —
 * понятный экран и выход на библиотеку. Подробности ошибки — только в разработке.
 */
export function ErrorScreen() {
  const error = useRouteError();
  useTitle('Ошибка');
  const detail = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? `${error.message}\n${error.stack ?? ''}`
      : String(error);
  return (
    <Screen label="Ошибка">
      <ScreenHeader eyebrow="Ошибка" title="Что-то пошло не так" />
      <div className={s.card}>
        <p className={s.text}>Экран не открылся. Попробуйте обновить страницу или вернуться к библиотеке — ваши ноты на месте.</p>
        <div className={s.actions}>
          <Button hug size="md" onClick={() => window.location.assign('/')}>
            На главную
          </Button>
          <Button hug size="md" tone="sec" onClick={() => window.location.reload()}>
            Обновить
          </Button>
        </div>
        {import.meta.env.DEV ? <pre className={s.detail}>{detail}</pre> : null}
      </div>
    </Screen>
  );
}
