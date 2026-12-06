import { useEffect, useState } from 'react';

/**
 * Слой с анимацией появления и ухода: mounted — держать в DOM, shown — конечное («открытое») состояние.
 * Открытие: сначала монтируем в закрытом виде, на следующем кадре shown = true — CSS-переход доигрывает.
 * Закрытие: shown = false сразу, размонтируем через exitMs.
 */
export function usePresence(open: boolean, exitMs: number): { mounted: boolean; shown: boolean } {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (open) {
      if (!mounted) return;
      // Два кадра: первый — закрытое состояние уже нарисовано, второй — переход к открытому.
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setShown(false);
    if (!mounted) return;
    const timer = setTimeout(() => setMounted(false), exitMs);
    return () => clearTimeout(timer);
  }, [open, mounted, exitMs]);

  return { mounted, shown };
}
