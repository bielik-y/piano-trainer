import { useEffect } from 'react';

type Sentinel = { release(): Promise<void> };
type WakeLockApi = { request(type: 'screen'): Promise<Sentinel> };

/**
 * Экран не гаснет, пока смонтирован компонент — через Screen Wake Lock API браузера.
 * useKeepAwake из expo-keep-awake в вебе падает, если уйти с экрана раньше, чем браузер выдал
 * блокировку («The wake lock … has not activated yet»), а в MIDIWeb так бывает. Здесь отказ и
 * отсутствие API не ошибка: экран просто может погаснуть, как обычно.
 */
export function useKeepAwake(): void {
  useEffect(() => {
    const api = (navigator as Navigator & { wakeLock?: WakeLockApi }).wakeLock;
    if (!api) return;
    let sentinel: Sentinel | null = null;
    let active = true;

    const acquire = () => {
      if (!active || document.visibilityState !== 'visible') return;
      api.request('screen').then(
        (s) => {
          if (active) sentinel = s;
          else void s.release().catch(() => {});
        },
        () => {},
      );
    };
    // Браузер снимает блокировку, когда страница уходит в фон: при возвращении просим снова.
    const onVisible = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => {});
    };
  }, []);
}
