/**
 * Масштаб нот под пьесу (docs/REDESIGN.md §5, правило 13). Пьеса один раз раскладывается одной строкой без
 * растяжения (замеры — main.ts, measureScore); по «естественной» ширине тактов выбирается самый крупный масштаб,
 * при котором самая широкая страница (строка) ещё помещается в экран. Масштаб один на всю пьесу: при листании
 * размер нот не меняется. Чистые функции, без DOM.
 */
import { pageCount, pageRange, type PerScreen } from './paging';

/** Замеры пьесы, разложенной одной строкой при масштабе scale (все размеры — px при этом масштабе). */
export interface ScoreMetrics {
  scale: number;
  /** Ширина каждого такта без ключа и знаков в начале строки. */
  widths: number[];
  /** Ключ, знаки и размер в начале каждой страницы (строки). */
  headerPx: number;
  /** Поля страницы Verovio слева и справа вместе. */
  marginsPx: number;
  /** Верхняя линия верхнего нотоносца от верха страницы: учитывает самое высокое, что есть над станом во всей пьесе. */
  staffTopPx: number;
  /** Высота страницы: учитывает и самое высокое, и самое низкое во всей пьесе. */
  heightPx: number;
  /** Расстояние между нотоносцами (половины межстрочия), которого хватает самому тесному месту пьесы. */
  spacingStaff: number;
}

/** Ширина каждой страницы при масштабе замеров, px. */
export function pageWidths(metrics: ScoreMetrics, perScreen: PerScreen): number[] {
  const count = pageCount(metrics.widths.length, perScreen);
  const widths: number[] = [];
  for (let page = 0; page < count; page++) {
    const { first, last } = pageRange(page, metrics.widths.length, perScreen);
    let sum = metrics.marginsPx + metrics.headerPx;
    for (let i = first; i <= last; i++) sum += metrics.widths[i] ?? 0;
    widths.push(sum);
  }
  return widths;
}

/** Номера самых широких страниц, от широкой к узкой: их проверяем отрисовкой. */
export function widestPages(metrics: ScoreMetrics, perScreen: PerScreen, n: number): number[] {
  return pageWidths(metrics, perScreen)
    .map((width, page) => ({ width, page }))
    .sort((a, b) => b.width - a.width)
    .slice(0, n)
    .map((p) => p.page);
}

/** Запас по ширине: оценка ширины страницы по замерам одной строки чуть меньше настоящей. */
export const FIT_SAFETY = 0.96;
/** Запас по высоте: высота пересчитывается из замеров пропорционально, а округления Verovio добавляют до 1,5 %. */
export const HEIGHT_SAFETY = 0.97;

export interface FitRequest {
  metrics: ScoreMetrics;
  perScreen: PerScreen;
  /** Ширина нот на экране, px. */
  widthPx: number;
  /** Высота, в которую ноты должны поместиться целиком (горизонтальные страницы), px; без неё — только по ширине. */
  heightPx?: number;
  /** Мельче этого не делаем, даже если страница не помещается. */
  min: number;
  /** Крупнее этого не делаем: у очень редких пьес масштаб иначе вырос бы без меры. */
  max: number;
}

/**
 * Самый крупный масштаб, при котором самая широкая страница помещается по ширине, а система — по высоте.
 * Не меньше min (так было до подбора), не больше max. Целое число.
 */
export function fitScale({ metrics, perScreen, widthPx, heightPx, min, max }: FitRequest): number {
  const widest = Math.max(0, ...pageWidths(metrics, perScreen));
  if (!(widest > 0) || !(widthPx > 0)) return min;
  const byWidth = (metrics.scale * widthPx * FIT_SAFETY) / widest;
  const byHeight =
    heightPx && heightPx > 0 && metrics.heightPx > 0
      ? (metrics.scale * heightPx * HEIGHT_SAFETY) / metrics.heightPx
      : Infinity;
  return Math.floor(Math.max(min, Math.min(byWidth, byHeight, max)));
}

/** Пересчёт размера из замеров на другой масштаб, px. */
export function atScale(metrics: ScoreMetrics, px: number, scale: number): number {
  return (px * scale) / metrics.scale;
}
