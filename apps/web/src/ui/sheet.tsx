import { useCallback, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useDrag } from '@/hooks/use-drag';
import { usePresence } from '@/hooks/use-presence';

import { cx } from './cx';
import { useFocusReturn, useScrollLock } from './layer';
import s from './sheet.module.css';

type SheetProps = {
  open: boolean;
  onClose: () => void;
  /** Подпись диалога для экранного диктора. */
  label: string;
  children: ReactNode;
  /** Закреплённый ряд кнопок внизу («Ноты» и «Учить», «Отмена» и «Готово»). */
  footer?: ReactNode;
  /**
   * Шторка произведения: частичная (верх на 36 % высоты экрана) и во весь экран. Без него — по высоте
   * содержимого.
   */
  expandable?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  /** Открыта вложенная шторка: жест выключен. */
  locked?: boolean;
  /** Слой выше обычного: шторка поверх шторки. */
  nested?: boolean;
  bodyClassName?: string;
  /** Поверх всей шторки, вместе с закреплёнными кнопками: меню «⋯» со своей вуалью. */
  overlay?: ReactNode;
};

/** Пороги из apps/mobile: шторка произведения (piece/[id]) и обычная шторка (ui/sheet). */
const EXPANDABLE = { closeDy: 90, closeVy: 900, expandDy: -60, expandVy: -900 };
const SIMPLE = { closeDy: 120, closeVy: 800 };
const EXIT_MS = 400;

/**
 * Шторка «Мягкого звука». Закрывается тапом по затемнению, свайпом вниз, Escape или из кода
 * (open = false). Свайп — по всей шторке: вниз, когда содержимое прокручено к началу; у частичной ещё
 * вверх — во весь экран. Во весь экран вверх — всегда прокрутка содержимого.
 */
export function Sheet({
  open,
  onClose,
  label,
  children,
  footer,
  expandable = false,
  expanded: expandedProp,
  onExpandedChange,
  locked = false,
  nested = false,
  bodyClassName,
  overlay,
}: SheetProps) {
  const { mounted, shown } = usePresence(open, EXIT_MS);
  const [expandedState, setExpandedState] = useState(false);
  const expanded = expandable && (expandedProp ?? expandedState);
  const setExpanded = (v: boolean) => {
    setExpandedState(v);
    onExpandedChange?.(v);
  };
  const [drag, setDrag] = useState<number | null>(null);
  const sheetEl = useRef<HTMLElement | null>(null);
  const bodyEl = useRef<HTMLDivElement | null>(null);

  useScrollLock(open);
  useFocusReturn(open && mounted, () => sheetEl.current);

  const bindDrag = useDrag<HTMLElement>({
    axis: 'y',
    enabled: open && !locked,
    canStart: (sign) => {
      const atTop = (bodyEl.current?.scrollTop ?? 0) <= 1;
      if (expandable && !expanded) return true;
      return sign > 0 && atTop;
    },
    onMove: (dy) => {
      // Частичная тянется вверх (верхний край — не выше полного положения, это ограничивает CSS ниже);
      // остальные — только вниз.
      setDrag(expandable && !expanded ? dy : Math.max(0, dy));
    },
    onEnd: (dy, vy) => {
      setDrag(null);
      if (expandable) {
        if (dy > EXPANDABLE.closeDy || (dy > 0 && vy > EXPANDABLE.closeVy)) {
          if (expanded) setExpanded(false);
          else onClose();
        } else if (!expanded && (dy < EXPANDABLE.expandDy || vy < EXPANDABLE.expandVy)) {
          setExpanded(true);
        }
        return;
      }
      if (dy > SIMPLE.closeDy || vy > SIMPLE.closeVy) onClose();
    },
  });

  // Стабильный ref: иначе на каждой перерисовке во время протяжки обработчики пересоздавались бы.
  const sheetRef = useCallback(
    (el: HTMLElement | null) => {
      sheetEl.current = el;
      return bindDrag(el);
    },
    [bindDrag],
  );

  if (!mounted) return null;

  // Раскрывающаяся шторка двигается верхним краем (top), низ всегда прижат к краю экрана — как шторка iOS:
  // при протяжке и рывке вверх под ней не видно экрана. Обычная шторка едет целиком (transform).
  const fullTop = 'calc(var(--safe-top) + 8px)';
  const baseTop = expanded ? fullTop : '36dvh';
  const top = !expandable ? undefined : !shown ? '100dvh' : drag === null ? baseTop : `max(${fullTop}, calc(${baseTop} + ${drag}px))`;
  const transform = expandable ? undefined : !shown ? 'translateY(100%)' : `translateY(${drag ?? 0}px)`;

  return createPortal(
    <div className={cx(s.layer, nested && s.nested, shown && s.shown)}>
      <div className={s.scrim} onClick={onClose} aria-hidden="true" />
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cx(s.sheet, expandable && s.expandable, drag !== null && s.dragging)}
        style={{ top, transform, touchAction: expandable && !expanded ? 'none' : 'pan-y' }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        {expandable ? (
          <button type="button" className={s.handle} aria-label={expanded ? 'Свернуть' : 'Развернуть'} onClick={() => setExpanded(!expanded)}>
            <i />
          </button>
        ) : (
          <div className={s.handle} aria-hidden="true">
            <i />
          </div>
        )}
        <div
          ref={bodyEl}
          className={cx(s.body, expandable && !expanded && s.bodyLocked, !footer && s.noFooter, bodyClassName)}
        >
          {children}
        </div>
        {footer ? <div className={s.footer}>{footer}</div> : null}
        {overlay}
      </section>
    </div>,
    document.body,
  );
}

/** Шапка шторки: капс-подпись, заголовок 24 и действие справа («Закрыть»). */
export function SheetHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <div className={s.head}>
      <div>
        {eyebrow ? <div className="caps">{eyebrow}</div> : null}
        <h2 className={s.headTitle}>{title}</h2>
      </div>
      {action}
    </div>
  );
}
