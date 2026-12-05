import { useEffect, useState } from 'react';

export type Insets = { top: number; right: number; bottom: number; left: number };
export type Viewport = { width: number; height: number; insets: Insets };

/**
 * Безопасные зоны в px — те же, что в CSS (--safe-*: env() или подстановка для полного экрана MIDIWeb).
 * Из JS их не прочитать напрямую — меряем пустой блок.
 */
function measureInsets(): Insets {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;' +
    'padding:var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const insets = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  probe.remove();
  return insets;
}

function read(): Viewport {
  return { width: window.innerWidth, height: window.innerHeight, insets: measureInsets() };
}

/**
 * Размер окна и безопасные зоны (как useWindowDimensions и useSafeAreaInsets в RN). Меняется при
 * повороте телефона: и resize, и orientationchange (в некоторых встроенных браузерах приходит только он).
 */
export function useViewport(): Viewport {
  const [viewport, setViewport] = useState(read);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setViewport(read()));
      // Подстановка безопасных зон (services/safe-area.ts) обновляется с задержкой после поворота.
      setTimeout(() => setViewport(read()), 350);
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return viewport;
}
