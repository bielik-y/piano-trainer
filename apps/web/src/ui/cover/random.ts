import type { PieceCover } from '@piano/contracts';

import { COVER_KINDS, COVER_TINTS } from './palette';

/** Обложка по умолчанию из `hue` пьесы — та же функция, что в API и RN (сюжет по шестидесяткам, цвет `hue % 10`). */
export { coverFromHue } from '@piano/contracts';

export const sameCover = (a: PieceCover, b: PieceCover) => a.kind === b.kind && a.tint === b.tint;

/**
 * Случайная пара «сюжет + цвет» для кнопки «Случайно»; `except` (текущая обложка) не выпадает никогда.
 * Выбираем из 59 оставшихся пар, а не перебрасываем кубик, — все они равновероятны.
 */
export function randomCover(except?: PieceCover): PieceCover {
  const total = COVER_KINDS.length * COVER_TINTS.length;
  const k = except ? COVER_KINDS.indexOf(except.kind) : -1;
  const t = except ? COVER_TINTS.indexOf(except.tint) : -1;
  const skip = k >= 0 && t >= 0 ? k * COVER_TINTS.length + t : -1;
  let n = Math.floor(Math.random() * (skip >= 0 ? total - 1 : total));
  if (skip >= 0 && n >= skip) n += 1;
  return {
    kind: COVER_KINDS[Math.floor(n / COVER_TINTS.length)]!,
    tint: COVER_TINTS[n % COVER_TINTS.length]!,
  };
}
