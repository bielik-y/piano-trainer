import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

import { cx } from './cx';
import s from './overlays.module.css';

export type MenuItem = { label: string; icon?: ReactNode; danger?: boolean; onSelect: () => void };

/**
 * Меню «⋯» шторки произведения. Рисуется внутри позиционированного контейнера (шторки): под меню —
 * прозрачная вуаль на весь контейнер, тап по ней только закрывает меню и ничего не нажимает.
 */
export function Menu({ items, onClose, style }: { items: readonly MenuItem[]; onClose: () => void; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.querySelector('button')?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div className={s.menuVeil} onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className={s.menu}
        style={style}
        role="menu"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={cx(item.danger && s.danger)}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
