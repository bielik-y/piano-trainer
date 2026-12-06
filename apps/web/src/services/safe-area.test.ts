import { describe, expect, it } from 'vitest';

import { fallbackInsets } from './safe-area';

const ZERO = { top: 0, right: 0, bottom: 0, left: 0 };
const IPHONE_14 = { width: 390, height: 844 };

describe('безопасные зоны в полном экране MIDIWeb', () => {
  it('iPhone 14 во весь экран, env() — нули: вертикально 47 сверху и 34 снизу, горизонтально 28 сверху (жест шторки), 47 по бокам и 21 снизу', () => {
    expect(fallbackInsets(ZERO, IPHONE_14, { width: 390, height: 844 }, true)).toEqual({ top: 47, right: 0, bottom: 34, left: 0 });
    expect(fallbackInsets(ZERO, IPHONE_14, { width: 844, height: 390 }, true)).toEqual({ top: 28, right: 47, bottom: 21, left: 47 });
  });

  it('не во весь экран (панели браузера видны) — подстановки нет', () => {
    expect(fallbackInsets(ZERO, IPHONE_14, { width: 390, height: 660 }, true)).toEqual(ZERO);
  });

  it('браузер сам сообщает зоны — подстановки нет', () => {
    expect(fallbackInsets({ top: 47, right: 0, bottom: 34, left: 0 }, IPHONE_14, { width: 390, height: 844 }, true)).toEqual(ZERO);
  });

  it('не iPhone или iPhone без выреза (SE) — подстановки нет', () => {
    expect(fallbackInsets(ZERO, IPHONE_14, { width: 390, height: 844 }, false)).toEqual(ZERO);
    expect(fallbackInsets(ZERO, { width: 375, height: 667 }, { width: 375, height: 667 }, true)).toEqual(ZERO);
  });

  it('iPhone 15 Pro (остров): 59', () => {
    expect(fallbackInsets(ZERO, { width: 393, height: 852 }, { width: 852, height: 393 }, true).left).toBe(59);
  });
});
