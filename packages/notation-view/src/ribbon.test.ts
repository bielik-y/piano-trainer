import { describe, expect, it } from 'vitest';
import { effectivePerScreen, viewModeFor } from './paging';
import {
  scrollLeftForMeasure,
  visibleBars,
  visibleInWindow,
  windowCount,
  windowForMeasure,
  windowLeft,
  windowStep,
  type Bar,
} from './ribbon';

const W = 732; // ширина окна
const P = 100; // закреплённая колонка

/** 10 тактов: у первого ещё ключ и размер (100 px), остальные по 366 px. */
const bars: Bar[] = Array.from({ length: 10 }, (_, i) =>
  i === 0 ? { x0: 0, x1: 466 } : { x0: 466 + (i - 1) * 366, x1: 466 + i * 366 },
);
const RIBBON = 466 + 9 * 366;

describe('окна ленты', () => {
  it('шаг — видимая ширина без закреплённой колонки', () => {
    expect(windowStep(W, P)).toBe(632);
    expect(windowStep(W, 0)).toBe(W);
    expect(windowStep(W, 700)).toBe(W / 2); // нелепо широкая колонка не обнуляет шаг
  });

  it('число окон и левые края; последнее окно упирается в конец ленты', () => {
    expect(windowCount(RIBBON, W, P)).toBe(6);
    expect(windowLeft(0, RIBBON, W, P)).toBe(0);
    expect(windowLeft(1, RIBBON, W, P)).toBe(632);
    expect(windowLeft(5, RIBBON, W, P)).toBe(RIBBON - W);
    expect(windowLeft(99, RIBBON, W, P)).toBe(RIBBON - W);
    expect(windowLeft(-3, RIBBON, W, P)).toBe(0);
  });

  it('лента короче окна — одно окно', () => {
    expect(windowCount(500, W, P)).toBe(1);
    expect(windowLeft(3, 500, W, P)).toBe(0);
  });

  it('новые окна не пропускают и не повторяют ноты: видимые части стыкуются', () => {
    for (let k = 0; k < 4; k++) {
      const endOfThis = windowLeft(k, RIBBON, W, P) + W;
      const startOfNext = windowLeft(k + 1, RIBBON, W, P) + P;
      expect(startOfNext).toBe(endOfThis);
    }
  });
});

describe('видимые такты', () => {
  it('первое окно: такт 0 и больше половины такта 1', () => {
    expect(visibleInWindow(0, bars, RIBBON, W, P)).toEqual({ first: 0, last: 1 });
  });

  it('со второго окна колонка закрывает начало: такт, лежащий под ней, не считается', () => {
    // видно [732, 1364]: такт 1 {466..832} виден на 100 px, такт 3 {1198..1564} — на 166
    expect(visibleInWindow(1, bars, RIBBON, W, P)).toEqual({ first: 1, last: 3 });
  });

  it('такт, торчащий меньше порога, не считается видимым', () => {
    expect(visibleBars(bars, 0, 480)).toEqual({ first: 0, last: 0 }); // такт 1 виден на 14 px
    expect(visibleBars(bars, 0, 500)).toEqual({ first: 0, last: 1 }); // на 34 px — уже виден
  });

  it('очень широкий такт на весь экран всё равно возвращается', () => {
    expect(visibleBars([{ x0: 0, x1: 5000 }], 1000, 1732)).toEqual({ first: 0, last: 0 });
  });

  it('нет тактов — нет видимых', () => {
    expect(visibleBars([], 0, W)).toBeNull();
  });
});

describe('переход к такту', () => {
  it('такт попадает в видимую часть своего окна', () => {
    for (let m = 0; m < bars.length; m++) {
      const k = windowForMeasure(m, bars, RIBBON, W, P);
      const visible = visibleInWindow(k, bars, RIBBON, W, P);
      expect(visible, `такт ${m}`).not.toBeNull();
      expect(m).toBeGreaterThanOrEqual(visible!.first);
      expect(m).toBeLessThanOrEqual(visible!.last);
    }
  });

  it('первый такт — первое окно, неверный индекс зажимается', () => {
    expect(windowForMeasure(0, bars, RIBBON, W, P)).toBe(0);
    expect(windowForMeasure(-5, bars, RIBBON, W, P)).toBe(0);
    expect(windowForMeasure(99, bars, RIBBON, W, P)).toBe(windowCount(RIBBON, W, P) - 1);
  });

  it('лента: такт у левого края, но не дальше конца', () => {
    expect(scrollLeftForMeasure(3, bars, RIBBON, W)).toBe(bars[3]!.x0);
    expect(scrollLeftForMeasure(9, bars, RIBBON, W)).toBe(RIBBON - W);
    expect(scrollLeftForMeasure(0, bars, RIBBON, W)).toBe(0);
  });
});

describe('режим показа', () => {
  it('сочетания настроек', () => {
    expect(viewModeFor('horizontal', 2, 'pages')).toBe('pages');
    expect(viewModeFor('horizontal', 1, 'pages')).toBe('pages');
    expect(viewModeFor('horizontal', 1.5, 'pages')).toBe('window');
    expect(viewModeFor('horizontal', 2, 'ribbon')).toBe('ribbon');
    expect(viewModeFor('horizontal', 1.5, 'ribbon')).toBe('ribbon');
    expect(viewModeFor('vertical', 1.5, 'ribbon')).toBe('column');
    expect(viewModeFor('vertical', 1, 'pages')).toBe('column');
  });

  it('1,5 для страниц считается как 2', () => {
    expect(effectivePerScreen(1.5)).toBe(2);
    expect(effectivePerScreen(1)).toBe(1);
  });
});
