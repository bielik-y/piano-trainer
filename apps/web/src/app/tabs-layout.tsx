import { NavLink, Outlet } from 'react-router';

import styles from './tabs-layout.module.css';

/** Порядок и подписи — как в Dock приложения apps/mobile. */
const TABS = [
  { to: '/today', label: 'Сегодня' },
  { to: '/', label: 'Библиотека' },
  { to: '/profile', label: 'Профиль' },
] as const;

/**
 * Вкладки «Сегодня», «Библиотека», «Профиль». Каркас этапа 1: простая навигация;
 * таб-бар с кнопкой «+» по макету — этап 2 (docs/WEB_PLAN.md).
 */
export function TabsLayout() {
  return (
    <>
      <Outlet />
      <nav className={styles.tabs} aria-label="Разделы">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end
            className={({ isActive }) => (isActive ? `${styles.tab} ${styles.active}` : styles.tab)}
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </>
  );
}
