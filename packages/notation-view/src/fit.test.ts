import { describe, expect, it } from 'vitest';
import { FIT_SAFETY, HEIGHT_SAFETY, atScale, fitScale, pageWidths, widestPages, type ScoreMetrics } from './fit';

const metrics = (over: Partial<ScoreMetrics> = {}): ScoreMetrics => ({
  scale: 40,
  widths: [100, 100, 100, 100, 250],
  headerPx: 30,
  marginsPx: 20,
  staffTopPx: 50,
  heightPx: 200,
  spacingStaff: 16,
  ...over,
});

describe('pageWidths', () => {
  it('страница = поля + ключ + такты', () => {
    expect(pageWidths(metrics(), 1)).toEqual([150, 150, 150, 150, 300]);
    expect(pageWidths(metrics(), 2)).toEqual([250, 250, 300]);
  });
});

describe('widestPages', () => {
  it('самые широкие страницы, от широкой к узкой', () => {
    expect(widestPages(metrics(), 2, 2)).toEqual([2, 0]);
    expect(widestPages(metrics(), 1, 1)).toEqual([4]);
  });
});

describe('fitScale', () => {
  const base = { metrics: metrics(), perScreen: 2 as const, widthPx: 640, min: 24, max: 100 };

  it('самая широкая страница ровно помещается по ширине, с запасом', () => {
    // 300 px при масштабе 40 → в 640 px помещается масштаб 40 · 640 / 300, с запасом по ширине
    expect(fitScale(base)).toBe(Math.floor((40 * 640 * FIT_SAFETY) / 300));
  });

  it('высота экрана ограничивает масштаб', () => {
    expect(fitScale({ ...base, heightPx: 150 })).toBe(Math.floor((40 * 150 * HEIGHT_SAFETY) / 200));
  });

  it('не крупнее max и не мельче min', () => {
    expect(fitScale({ ...base, metrics: metrics({ widths: [10, 10] }), max: 70 })).toBe(70);
    expect(fitScale({ ...base, widthPx: 100 })).toBe(Math.max(24, Math.floor((40 * 100 * FIT_SAFETY) / 300)));
    expect(fitScale({ ...base, widthPx: 20 })).toBe(24);
  });

  it('без замеров ширины возвращает min', () => {
    expect(fitScale({ ...base, metrics: metrics({ widths: [] }) })).toBe(24);
  });
});

describe('atScale', () => {
  it('пересчитывает размер пропорционально масштабу', () => {
    expect(atScale(metrics(), 200, 60)).toBe(300);
  });
});
