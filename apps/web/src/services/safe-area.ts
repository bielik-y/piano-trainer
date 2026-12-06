/**
 * Безопасные зоны в полноэкранном режиме MIDIWeb Browser. В нём страница занимает весь экран — под вырез,
 * «остров» и скруглённые углы, — но env(safe-area-inset-*) возвращает 0. Тогда отступы подставляем сами
 * по модели iPhone (её выдаёт размер экрана в pt). CSS берёт большее из env() и подстановки (tokens.css),
 * так что в обычном режиме и в браузерах, которые зоны сообщают, ничего не меняется.
 */

type Insets = { top: number; right: number; bottom: number; left: number };

/**
 * Отступ у выреза или «острова» по размеру экрана (короткая × длинная сторона, pt): вертикально — сверху,
 * горизонтально — слева и справа. Значения — safeAreaInsets этих моделей; где у одного размера разные
 * модели, берётся больший отступ.
 */
const NOTCH_BY_SCREEN: Record<string, number> = {
  '375x812': 50, // X, XS, 11 Pro (44); 12 mini, 13 mini (50)
  '414x896': 48, // XR, 11 (48); XS Max, 11 Pro Max (44)
  '390x844': 47, // 12, 12 Pro, 13, 13 Pro, 14, 16e
  '428x926': 47, // 12 Pro Max, 13 Pro Max, 14 Plus
  '393x852': 59, // 14 Pro, 15, 15 Pro, 16
  '430x932': 59, // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  '402x874': 62, // 16 Pro, 17 Pro
  '440x956': 62, // 16 Pro Max, 17 Pro Max
};
/** Полоска «домой»: вертикально и горизонтально. */
const HOME_PORTRAIT = 34;
const HOME_LANDSCAPE = 21;
/**
 * Горизонтально сверху выреза нет, но у верхнего края iOS ловит жест «шторки» (Пункт управления, уведомления):
 * тап по кнопке у самого края уходит системе. Кнопки на экране нот стоят на 16 px от верха — сдвигаем их ниже
 * этой полосы.
 */
const SYSTEM_EDGE_LANDSCAPE = 28;

const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Что сообщает сам браузер. */
function measureEnv(): Insets {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;' +
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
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

/** Подстановка для текущего окна; ноль, если она не нужна. Отдельно от DOM — для тестов. */
export function fallbackInsets(env: Insets, screen: { width: number; height: number }, window: { width: number; height: number }, iPhone: boolean): Insets {
  if (!iPhone || env.top || env.right || env.bottom || env.left) return ZERO;
  const short = Math.min(screen.width, screen.height);
  const long = Math.max(screen.width, screen.height);
  const notch = NOTCH_BY_SCREEN[`${short}x${long}`];
  if (!notch) return ZERO;
  const landscape = window.width > window.height;
  // Полный экран: окно страницы — во весь экран (допуск — пара pt на округление).
  const fills = landscape ? window.width >= long - 2 && window.height >= short - 2 : window.height >= long - 2 && window.width >= short - 2;
  if (!fills) return ZERO;
  return landscape
    ? { top: SYSTEM_EDGE_LANDSCAPE, right: notch, bottom: HOME_LANDSCAPE, left: notch }
    : { top: notch, right: 0, bottom: HOME_PORTRAIT, left: 0 };
}

function apply() {
  const iPhone = /iPhone/.test(navigator.userAgent);
  const fix = fallbackInsets(measureEnv(), { width: window.screen.width, height: window.screen.height }, { width: window.innerWidth, height: window.innerHeight }, iPhone);
  const root = document.documentElement.style;
  root.setProperty('--safe-top-fix', `${fix.top}px`);
  root.setProperty('--safe-right-fix', `${fix.right}px`);
  root.setProperty('--safe-bottom-fix', `${fix.bottom}px`);
  root.setProperty('--safe-left-fix', `${fix.left}px`);
}

/** Следить за окном: вход в полный экран и выход из него, поворот. Вызывается один раз при запуске. */
export function installSafeAreaFallback(): void {
  apply();
  let raf = 0;
  const update = () => {
    cancelAnimationFrame(raf);
    // Размер окна после поворота и смены режима устанавливается не сразу.
    raf = requestAnimationFrame(apply);
    setTimeout(apply, 300);
  };
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
}
