import { Link, useLocation } from 'react-router';

import { NextButton } from './controls';
import s from './dock.module.css';
import { LibraryIcon, PlusIcon, ProfileIcon, TodayIcon } from './icons';

const TABS = [
  { to: '/today', label: 'Сегодня', Icon: TodayIcon },
  { to: '/', label: 'Библиотека', Icon: LibraryIcon },
  { to: '/profile', label: 'Профиль', Icon: ProfileIcon },
] as const;

/**
 * Таб-бар «Мягкого звука»: «Сегодня», «Библиотека», «Профиль» и синяя кнопка «+» справа.
 * profileDot — цвет точки статуса инструмента на вкладке «Профиль» (нет — точки нет).
 */
export function Dock({ onAdd, profileDot }: { onAdd: () => void; profileDot?: string }) {
  const { pathname } = useLocation();
  // Шторка произведения (/piece/…) открыта поверх библиотеки — вкладка остаётся активной.
  const active = (to: string) => (to === '/' ? pathname === '/' || pathname.startsWith('/piece/') : pathname === to);
  return (
    <>
      <nav className={s.dock} aria-label="Разделы">
        {TABS.map(({ to, label, Icon }) => (
          <Link key={to} to={to} className={s.tab} aria-current={active(to) ? 'page' : undefined}>
            <Icon size={22} />
            {label}
            {to === '/profile' && profileDot ? <span className={s.dot} style={{ background: profileDot }} aria-hidden="true" /> : null}
          </Link>
        ))}
      </nav>
      <NextButton label="Добавить произведение" className={s.fab} onClick={onAdd}>
        <PlusIcon size={26} />
      </NextButton>
    </>
  );
}
