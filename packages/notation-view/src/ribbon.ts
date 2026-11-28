/**
 * «Лента» — вся пьеса одной системой слева направо со свободной горизонтальной прокруткой
 * (docs/NOTES_SCREEN_PLAN.md §2.4). Чистый TS без DOM: координаты тактов ленты приходят из WebView,
 * здесь только арифметика.
 */

export interface Bar {
  /** Левый и правый край такта в ленте, px. */
  x0: number;
  x1: number;
}

/** Такт считается видимым, если на экране больше этого числа px (или половина узкого такта). */
export const MIN_VISIBLE_PX = 28;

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

/** Куда прокрутить свободную ленту, чтобы такт index оказался у левого края. */
export function scrollLeftForMeasure(index: number, bars: readonly Bar[], ribbonWidth: number, width: number): number {
  const bar = bars[Math.min(Math.max(0, Math.trunc(index)), bars.length - 1)];
  if (!bar) return 0;
  return Math.min(Math.max(0, bar.x0), Math.max(0, ribbonWidth - width));
}

// ───────────── плавная прокрутка по удержанию кнопки ─────────────

/** Как быстро лента набирает скорость и тормозит после отпускания, постоянные времени, мс. */
export const AUTO_RAMP_UP_MS = 260;
export const AUTO_RAMP_DOWN_MS = 110;
/** Ниже этой скорости (px/с) торможение считается законченным. */
export const AUTO_STOP_SPEED = 12;

export interface AutoScrollState {
  /** Положение ленты (дробное), px. */
  x: number;
  /** Скорость, px/с, со знаком. */
  v: number;
}

/**
 * Один кадр плавной прокрутки: скорость экспоненциально идёт к target × speed (плавный разгон), после
 * отпускания (target 0) — к нулю. Лента не выходит за [0, maxLeft]; упёршись в край, останавливается.
 * stopped — прокрутка закончилась, кадры можно не продолжать.
 */
export function autoScrollStep(
  state: AutoScrollState,
  target: -1 | 0 | 1,
  dtMs: number,
  speed: number,
  maxLeft: number,
): AutoScrollState & { stopped: boolean } {
  const tau = target === 0 ? AUTO_RAMP_DOWN_MS : AUTO_RAMP_UP_MS;
  let v = state.v + (target * speed - state.v) * (1 - Math.exp(-dtMs / tau));
  if (target === 0 && Math.abs(v) < AUTO_STOP_SPEED) return { x: state.x, v: 0, stopped: true };
  const x = Math.min(Math.max(0, state.x + (v * dtMs) / 1000), Math.max(0, maxLeft));
  if ((x <= 0 && v < 0) || (x >= maxLeft && v > 0)) v = 0;
  return { x, v, stopped: v === 0 };
}
