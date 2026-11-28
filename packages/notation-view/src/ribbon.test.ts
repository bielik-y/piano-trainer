import { describe, expect, it } from 'vitest';
import { viewModeFor } from './paging';
import { AUTO_STOP_SPEED, autoScrollStep, scrollLeftForMeasure, visibleBars, type AutoScrollState, type Bar } from './ribbon';

const W = 732; // ширина экрана

/** 10 тактов: у первого ещё ключ и размер (100 px), остальные по 366 px. */
const bars: Bar[] = Array.from({ length: 10 }, (_, i) =>
  i === 0 ? { x0: 0, x1: 466 } : { x0: 466 + (i - 1) * 366, x1: 466 + i * 366 },
);
const RIBBON = 466 + 9 * 366;

describe('видимые такты ленты', () => {
  it('такт 0 и больше половины такта 1', () => {
    expect(visibleBars(bars, 0, W)).toEqual({ first: 0, last: 1 });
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
  it('лента: такт у левого края, но не дальше конца', () => {
    expect(scrollLeftForMeasure(3, bars, RIBBON, W)).toBe(bars[3]!.x0);
    expect(scrollLeftForMeasure(9, bars, RIBBON, W)).toBe(RIBBON - W);
    expect(scrollLeftForMeasure(0, bars, RIBBON, W)).toBe(0);
    expect(scrollLeftForMeasure(-5, bars, RIBBON, W)).toBe(0);
  });
});

describe('режим показа', () => {
  it('сочетания настроек', () => {
    expect(viewModeFor('horizontal', 'pages')).toBe('pages');
    expect(viewModeFor('horizontal', 'ribbon')).toBe('ribbon');
    expect(viewModeFor('vertical', 'ribbon')).toBe('column');
    expect(viewModeFor('vertical', 'pages')).toBe('column');
  });
});

describe('плавная прокрутка по удержанию', () => {
  const run = (state: AutoScrollState, target: -1 | 0 | 1, ms: number, maxLeft = 10000) => {
    let s = { ...state, stopped: false };
    for (let t = 0; t < ms; t += 16) s = autoScrollStep(s, target, 16, 400, maxLeft);
    return s;
  };

  it('разгоняется плавно и выходит на заданную скорость', () => {
    const early = autoScrollStep({ x: 100, v: 0 }, 1, 16, 400, 10000);
    expect(early.v).toBeGreaterThan(0);
    expect(early.v).toBeLessThan(60); // не рывок
    const cruise = run({ x: 100, v: 0 }, 1, 2000);
    expect(cruise.v).toBeGreaterThan(395);
    expect(cruise.x).toBeGreaterThan(100 + 600);
  });

  it('после отпускания тормозит быстро и останавливается', () => {
    const moving = run({ x: 100, v: 0 }, 1, 1500);
    const stopped = run(moving, 0, 800);
    expect(stopped.v).toBe(0);
    expect(stopped.stopped).toBe(true);
    // тормозной путь небольшой
    expect(stopped.x - moving.x).toBeLessThan(80);
    expect(AUTO_STOP_SPEED).toBeGreaterThan(0);
  });

  it('назад: скорость отрицательная, лента не уходит левее нуля', () => {
    const s = run({ x: 50, v: 0 }, -1, 2000);
    expect(s.x).toBe(0);
    expect(s.v).toBe(0);
    expect(s.stopped).toBe(true);
  });

  it('вперёд: лента упирается в конец и останавливается', () => {
    const s = run({ x: 9900, v: 0 }, 1, 2000, 10000);
    expect(s.x).toBe(10000);
    expect(s.stopped).toBe(true);
  });

  it('не двигается, пока не нажали', () => {
    const s = autoScrollStep({ x: 500, v: 0 }, 0, 16, 400, 10000);
    expect(s.x).toBe(500);
    expect(s.stopped).toBe(true);
  });
});
