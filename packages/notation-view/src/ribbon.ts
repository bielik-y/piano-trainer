/**
 * Окна в длинной горизонтальной ленте нот: «1,5 такта» (docs/NOTES_SCREEN_PLAN.md §2.4) и «Лента».
 * Чистый TS без DOM: координаты тактов ленты приходят из WebView, здесь только арифметика.
 *
 * Лента — вся пьеса одной системой слева направо. Окно шириной width показывает её кусок [left, left + width].
 * Со второго окна слева лежит закреплённая колонка шириной pinned (ключ, знаки, размер), она закрывает
 * начало окна, поэтому новые ноты видны в [left + pinned, left + width]. Следующее окно начинается там, где
 * кончилось видимое прежнему: шаг = width − pinned, ничего не пропускается и не повторяется.
 */

export interface Bar {
  /** Левый и правый край такта в ленте, px. */
  x0: number;
  x1: number;
}

/** Такт считается видимым, если на экране больше этого числа px (или половина узкого такта). */
export const MIN_VISIBLE_PX = 28;

/** Сдвиг между соседними окнами. */
export function windowStep(width: number, pinned: number): number {
  return Math.max(width - pinned, width / 2);
}

/** Сколько окон в ленте длиной ribbonWidth. */
export function windowCount(ribbonWidth: number, width: number, pinned: number): number {
  if (ribbonWidth <= width) return 1;
  return Math.ceil((ribbonWidth - width) / windowStep(width, pinned)) + 1;
}

/** Левый край окна k; последнее окно упирается в конец ленты. */
export function windowLeft(k: number, ribbonWidth: number, width: number, pinned: number): number {
  const count = windowCount(ribbonWidth, width, pinned);
  const safe = Math.min(Math.max(0, Math.trunc(k)), count - 1);
  return Math.min(safe * windowStep(width, pinned), Math.max(0, ribbonWidth - width));
}

/** Закреплённая колонка видна со второго окна. */
export function isPinnedVisible(k: number): boolean {
  return k > 0;
}

export interface Visible {
  first: number;
  last: number;
}

/**
 * Такты, видимые в [from, to] (индексы с 0). Если ни один не набрал порога (очень широкий такт),
 * берётся тот, что занимает больше всего места.
 */
export function visibleBars(bars: readonly Bar[], from: number, to: number): Visible | null {
  if (bars.length === 0) return null;
  let first = -1;
  let last = -1;
  let best = -1;
  let bestOverlap = -1;
  bars.forEach((bar, i) => {
    const overlap = Math.min(bar.x1, to) - Math.max(bar.x0, from);
    if (overlap > bestOverlap) {
      best = i;
      bestOverlap = overlap;
    }
    if (overlap > Math.min(MIN_VISIBLE_PX, (bar.x1 - bar.x0) / 2)) {
      if (first < 0) first = i;
      last = i;
    }
  });
  if (first < 0) return { first: best, last: best };
  return { first, last };
}

/** Такты, видимые в окне k (с учётом закреплённой колонки). */
export function visibleInWindow(
  k: number,
  bars: readonly Bar[],
  ribbonWidth: number,
  width: number,
  pinned: number,
): Visible | null {
  const left = windowLeft(k, ribbonWidth, width, pinned);
  const covered = isPinnedVisible(k) ? pinned : 0;
  return visibleBars(bars, left + covered, left + width);
}

/** Окно, в котором такт index стоит у левого края видимой части (или как можно ближе к нему). */
export function windowForMeasure(
  index: number,
  bars: readonly Bar[],
  ribbonWidth: number,
  width: number,
  pinned: number,
): number {
  const bar = bars[Math.min(Math.max(0, Math.trunc(index)), bars.length - 1)];
  if (!bar) return 0;
  const count = windowCount(ribbonWidth, width, pinned);
  const step = windowStep(width, pinned);
  const k = Math.floor((bar.x0 + MIN_VISIBLE_PX - pinned) / step);
  return Math.min(Math.max(0, k), count - 1);
}

/** Куда прокрутить свободную ленту, чтобы такт index оказался у левого края. */
export function scrollLeftForMeasure(index: number, bars: readonly Bar[], ribbonWidth: number, width: number): number {
  const bar = bars[Math.min(Math.max(0, Math.trunc(index)), bars.length - 1)];
  if (!bar) return 0;
  return Math.min(Math.max(0, bar.x0), Math.max(0, ribbonWidth - width));
}
