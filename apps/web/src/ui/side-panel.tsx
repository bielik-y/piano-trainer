import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useDrag } from '@/hooks/use-drag';
import { usePresence } from '@/hooks/use-presence';

import { cx } from './cx';
import { useFocusReturn, useScrollLock } from './layer';
import s from './overlays.module.css';

/** Пороги из apps/mobile (ui/side-panel): закрыть, если протянули вправо на 80 px или быстро. */
const CLOSE_DX = 80;
const CLOSE_VX = 700;

/**
 * Правая панель горизонтальных «Нот»: молочная, 340, скругление 28, внутри безопасной зоны.
 * Закрывается тапом по затемнению или полоске слева, свайпом вправо, Escape или из кода.
 */
export function SidePanel({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const { mounted, shown } = usePresence(open, 400);
  const [drag, setDrag] = useState<number | null>(null);
  const panelEl = useRef<HTMLElement | null>(null);

  useScrollLock(open);
  useFocusReturn(open && mounted, () => panelEl.current);

  const bindDrag = useDrag<HTMLElement>({
    axis: 'x',
    activation: 10,
    cancelCross: 14,
    enabled: open,
    canStart: (sign) => sign > 0,
    onMove: (dx) => setDrag(Math.max(0, dx)),
    onEnd: (dx, vx) => {
      setDrag(null);
      if (dx > CLOSE_DX || vx > CLOSE_VX) onClose();
    },
  });
  const panelRef = useCallback(
    (el: HTMLElement | null) => {
      panelEl.current = el;
      return bindDrag(el);
    },
    [bindDrag],
  );

  if (!mounted) return null;
  return createPortal(
    <div className={cx(s.sideLayer, shown && s.sideShown)}>
      <div className={s.sideScrim} onClick={onClose} aria-hidden="true" />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cx(s.side, drag !== null && s.dragging)}
        style={{ '--drag': `${drag ?? 0}px` } as CSSProperties}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <button type="button" className={s.grip} aria-label="Закрыть настройки — потяните вправо" onClick={onClose}>
          <i />
        </button>
        <div className={s.sideBody}>{children}</div>
      </section>
    </div>,
    document.body,
  );
}
