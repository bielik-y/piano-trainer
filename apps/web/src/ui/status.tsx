import s from './status.module.css';
import { cx } from './cx';

/** Состояние подключения — как в сторе instrument приложения apps/mobile. */
export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'lost';

const LABELS: Record<ConnectionState, string> = {
  disconnected: 'Не подключено',
  connecting: 'Подключается',
  connected: 'Подключено · USB',
  lost: 'Связь потеряна',
};

/** Цвет точки на вкладке «Профиль»; у «Не подключено» точки нет. */
export const STATUS_DOT: Record<ConnectionState, string | undefined> = {
  disconnected: undefined,
  connecting: 'var(--blue)',
  connected: 'var(--green)',
  lost: 'var(--red)',
};

export function StatusTag({ state }: { state: ConnectionState }) {
  return (
    <span className={cx(s.status, s[state])} role="status">
      <i aria-hidden="true" />
      {LABELS[state]}
    </span>
  );
}
