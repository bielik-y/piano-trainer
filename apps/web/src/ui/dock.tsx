import { NavLink } from 'react-router';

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
  return (
    <>
      <nav className={s.dock} aria-label="Разделы">
        {TABS.map(({ to, label, Icon }) => (
          <NavLink key={to} to={to} end className={s.tab}>
            <Icon size={22} />
            {label}
            {to === '/profile' && profileDot ? <span className={s.dot} style={{ background: profileDot }} aria-hidden="true" /> : null}
          </NavLink>
        ))}
      </nav>
      <NextButton label="Добавить произведение" className={s.fab} onClick={onAdd}>
        <PlusIcon size={26} />
      </NextButton>
    </>
  );
}
