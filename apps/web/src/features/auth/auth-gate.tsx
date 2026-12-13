import { Outlet } from 'react-router';

import { useAttemptSync } from '@/features/progress/queries';
import { useTitle } from '@/hooks/use-title';
import { Button, Screen, ScreenHeader } from '@/ui';

import ps from '../../app/placeholder-screen.module.css';
import s from './login.module.css';
import { LoginScreen } from './login-screen';
import { useSession } from './queries';

/**
 * Всё приложение — только после входа по почте: библиотека и прогресс принадлежат пользователю.
 * Пока сессия неизвестна — пустой фон; сервер недоступен и сессии в кэше нет — экран «Нет связи».
 */
export function AuthGate() {
  const session = useSession();
  if (session.data) return session.data.user ? <SignedIn /> : <LoginScreen />;
  if (session.isError) return <OfflineScreen onRetry={() => void session.refetch()} retrying={session.isFetching} />;
  return <div className={s.splash} aria-busy="true" />;
}

/** Приложение после входа: в фоне досылаются неотправленные попытки разучивания. */
function SignedIn() {
  useAttemptSync();
  return <Outlet />;
}

function OfflineScreen({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  useTitle('Нет связи');
  return (
    <Screen label="Нет связи">
      <ScreenHeader eyebrow="Вход" title="Нет связи с сервером" />
      <div className={ps.card}>
        <p className={ps.text}>Не получилось узнать, выполнен ли вход. Проверьте, что сервер запущен и телефон в той же сети.</p>
        <div className={ps.actions}>
          <Button hug size="md" disabled={retrying} onClick={onRetry}>
            {retrying ? 'Проверяем…' : 'Повторить'}
          </Button>
        </div>
      </div>
    </Screen>
  );
}
