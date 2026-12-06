import { useEffect } from 'react';

/**
 * Пока открыт хотя бы один слой (шторка, панель), страница под ним не прокручивается.
 * На iPhone одного overflow: hidden мало: затемнение ещё и не пропускает жест (touch-action: none).
 */
let open = 0;

export function useScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    open++;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      open--;
      if (open === 0) document.documentElement.style.overflow = '';
    };
  }, [active]);
}

/** Фокус в слой при открытии и обратно — туда, где он был, при закрытии. */
export function useFocusReturn(active: boolean, target: () => HTMLElement | null): void {
  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    target()?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
    // target читается один раз при открытии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
