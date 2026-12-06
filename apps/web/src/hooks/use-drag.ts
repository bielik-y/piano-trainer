import { useCallback, useRef } from 'react';

export type DragOptions = {
  axis: 'x' | 'y';
  /** Сколько пройти по своей оси, чтобы жест начался (RN activeOffset). */
  activation?: number;
  /** Ушли по другой оси дальше этого раньше начала — жест не наш (RN failOffset). */
  cancelCross?: number;
  /** Можно ли начать в эту сторону (+1 — вниз/вправо). Вызывается в момент начала. */
  canStart?: (sign: 1 | -1) => boolean;
  onStart?: () => void;
  /** Сдвиг от точки касания по своей оси, px. */
  onMove: (delta: number) => void;
  /** Сдвиг и скорость (px/с, по последним 100 мс). */
  onEnd: (delta: number, velocity: number) => void;
  enabled?: boolean;
};

type Sample = { t: number; v: number };

/** Скорость по последним 100 мс движения, px/с. */
export function velocityOf(samples: readonly Sample[]): number {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  let first = last;
  for (let i = samples.length - 1; i >= 0; i--) {
    const s = samples[i]!;
    if (last.t - s.t > 100) break;
    first = s;
  }
  const dt = last.t - first.t;
  return dt > 0 ? ((last.v - first.v) / dt) * 1000 : 0;
}

/**
 * Протяжка шторки или панели. Возвращает ref-колбэк для элемента.
 *
 * Пальцем — touch-события: на iPhone pointer-события обрываются pointercancel, как только браузер
 * решает, что это прокрутка, а touchmove приходит и дальше (отменяемый, пока прокрутка не началась).
 * Мышью и пером — pointer-события. После протяжки ближайший click гасится, чтобы отпускание над
 * кнопкой её не нажимало.
 */
export function useDrag<T extends HTMLElement>(options: DragOptions) {
  const opts = useRef(options);
  opts.current = options;

  return useCallback((el: T | null) => {
    if (!el) return;
    let state: { x0: number; y0: number; active: boolean; samples: Sample[]; delta: number } | null = null;
    let suppressClick = false;

    const begin = (x: number, y: number) => {
      if (opts.current.enabled === false) return;
      state = { x0: x, y0: y, active: false, samples: [], delta: 0 };
    };

    /** true — жест наш и событие надо погасить. */
    const move = (x: number, y: number, t: number): boolean => {
      if (!state) return false;
      const o = opts.current;
      const main = o.axis === 'y' ? y - state.y0 : x - state.x0;
      const cross = o.axis === 'y' ? x - state.x0 : y - state.y0;
      if (!state.active) {
        if (Math.abs(cross) > (o.cancelCross ?? 24) && Math.abs(cross) > Math.abs(main)) {
          state = null;
          return false;
        }
        if (Math.abs(main) < (o.activation ?? 8)) return false;
        if (o.canStart && !o.canStart(main > 0 ? 1 : -1)) {
          state = null;
          return false;
        }
        state.active = true;
        // Мышью протяжка начинается как выделение текста: снимаем его.
        window.getSelection()?.removeAllRanges();
        o.onStart?.();
      }
      state.delta = main;
      state.samples.push({ t, v: main });
      if (state.samples.length > 20) state.samples.shift();
      o.onMove(main);
      return true;
    };

    const end = () => {
      if (state?.active) {
        suppressClick = true;
        setTimeout(() => (suppressClick = false), 0);
        opts.current.onEnd(state.delta, velocityOf(state.samples));
      }
      state = null;
    };

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t) {
        state = null;
        return;
      }
      begin(t.clientX, t.clientY);
    };
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (move(t.clientX, t.clientY, e.timeStamp) && e.cancelable) e.preventDefault();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      begin(e.clientX, e.clientY);
      const onMove = (ev: PointerEvent) => {
        if (move(ev.clientX, ev.clientY, ev.timeStamp)) ev.preventDefault();
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        end();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    };

    const onClick = (e: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('click', onClick, true);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('click', onClick, true);
    };
  }, []);
}
