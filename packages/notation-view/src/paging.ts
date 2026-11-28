/**
 * Листание страницами по 1, 2 или 3 такта (горизонтальный режим, docs/NOTES_SCREEN_PLAN.md §2.3–2.4).
 * Чистый TS без DOM и Verovio: им пользуются и экран в React Native, и бандл WebView.
 * Все индексы тактов — MeasureInfo.index, с 0.
 */
import type { MeasureInfo, TimeSignature } from '@piano/score-core';

export type PerScreen = 1 | 2 | 3;

/** Как показываем ноты: горизонтально — страницы, вертикально — колонка строк («как PDF»). */
export type Orientation = 'horizontal' | 'vertical';

/** «Тактов на экране» (вертикально — «в строке») в настройках. */
export type Density = PerScreen;

/** «Листание» в настройках: стрелки или горизонтальная лента (только горизонтально). */
export type Flip = 'pages' | 'ribbon';

/**
 * Как экран устроен на самом деле: pages — страницы по 1–3 такта; column — вертикальная колонка строк;
 * ribbon — свободная горизонтальная прокрутка длинной ленты.
 */
export type ViewMode = 'pages' | 'column' | 'ribbon';

export function viewModeFor(orientation: Orientation, flip: Flip): ViewMode {
  if (orientation === 'vertical') return 'column';
  return flip === 'ribbon' ? 'ribbon' : 'pages';
}

/**
 * Масштаб Verovio (docs/REDESIGN.md, «Масштаб нот по режимам»): ноты как можно крупнее, рамок нет.
 * Горизонтально: 1 такт — 64 (межстрочие ≈ 11,5 px), лента — 56, 2 такта — 46, 3 такта — 36: плотные такты
 * иначе не помещаются по ширине. Выше масштаба, при котором пара нотоносцев с запасом под высокие ноты
 * не влезает в высоту heightPx, не поднимаемся: экран нот не прокручивается.
 * Вертикально: 1 такт в строке — 46, 2 такта — 34, 3 такта — 26 (до этого масштаб в колонке строк WebView ещё
 * уменьшает, чтобы три такта легли в одну строку).
 * В режиме страниц это нижняя граница и запасное значение: WebView подбирает масштаб под пьесу (fit.ts).
 */
export function scaleFor(
  orientation: Orientation,
  perScreen: Density,
  widthPx: number,
  heightPx?: number,
  flip: Flip = 'pages',
): number {
  if (orientation === 'vertical') return perScreen === 1 ? 46 : perScreen === 2 ? 34 : 26;
  const base = flip === 'ribbon' ? 56 : perScreen === 1 ? 64 : perScreen === 2 ? 46 : 36;
  // Узкий горизонтальный виджет (планшет в сплит-экране и т. п.) — мельче.
  const byWidth = widthPx < 480 ? Math.min(base, 40) : base;
  // Система из двух нотоносцев с запасом сверху и снизу занимает около 4,6 px высоты на единицу масштаба.
  const byHeight = heightPx && heightPx > 0 ? Math.floor(heightPx / 4.6) : byWidth;
  return Math.max(28, Math.min(byWidth, byHeight));
}

/** Ориентация экрана устройства по размерам окна. Квадрат считаем вертикальной. */
export function deviceOrientation(width: number, height: number): Orientation {
  return width > height ? 'horizontal' : 'vertical';
}

/** Плашка «Поверните телефон»: выбран режим, а устройство держат иначе. */
export function needsRotation(chosen: Orientation, width: number, height: number): boolean {
  return chosen !== deviceOrientation(width, height);
}

export interface PageRange {
  first: number;
  last: number;
}

/** Сколько страниц в пьесе; у пустой пьесы их нет. */
export function pageCount(measureCount: number, perScreen: PerScreen): number {
  return measureCount <= 0 ? 0 : Math.ceil(measureCount / perScreen);
}

/** Такты страницы. Страница вне диапазона зажимается; последняя страница может быть короче. */
export function pageRange(page: number, measureCount: number, perScreen: PerScreen): PageRange {
  const count = pageCount(measureCount, perScreen);
  if (count === 0) throw new Error('В пьесе нет тактов');
  const safe = Math.min(Math.max(0, Math.trunc(page)), count - 1);
  const first = safe * perScreen;
  return { first, last: Math.min(first + perScreen - 1, measureCount - 1) };
}

/** Страница, на которой находится такт. Такт вне пьесы зажимается к первому или последнему. */
export function pageForMeasure(index: number, measureCount: number, perScreen: PerScreen): number {
  const count = pageCount(measureCount, perScreen);
  if (count === 0) return 0;
  const safe = Math.min(Math.max(0, Math.trunc(index)), measureCount - 1);
  return Math.floor(safe / perScreen);
}

/**
 * Страница после смены «Тактов на экране»: остаёмся на том же первом видимом такте.
 * Переход с 2 на 1 оставляет первый такт пары, с 1 на 2 может показать его второй половиной пары.
 */
export function repage(
  page: number,
  from: PerScreen,
  to: PerScreen,
  measureCount: number,
): number {
  const { first } = pageRange(page, measureCount, from);
  return pageForMeasure(first, measureCount, to);
}

export type MeasureLookup = { ok: true; index: number } | { ok: false; hint: string };

/**
 * «Перейти к такту»: введённый номер → индекс такта. Сравнение со строкой MeasureInfo.number,
 * поэтому находятся затакт «0» и такты вида «12a». Если такта с таким номером нет — подсказка с границами.
 */
export function resolveMeasureInput(text: string, measures: readonly MeasureInfo[]): MeasureLookup {
  const first = measures[0];
  const last = measures[measures.length - 1];
  if (!first || !last) return { ok: false, hint: 'В пьесе нет тактов' };
  const hint = `В пьесе такты с ${first.number} по ${last.number}`;
  const wanted = text.trim().toLowerCase();
  if (wanted === '') return { ok: false, hint };
  const found = measures.find((m) => m.number.toLowerCase() === wanted);
  return found ? { ok: true, index: found.index } : { ok: false, hint };
}

export interface PageHeader {
  /** «Такт» или «Такты». */
  caption: string;
  /** «5» или «5–6». */
  value: string;
  /** «Такт 5» или «Такты 5–6». */
  label: string;
  /** Размер первого видимого такта: при смене размера внутри страницы показываем его. */
  timeSig: TimeSignature;
}

/** Подписи шапки экрана для видимых тактов. */
export function headerFor(range: PageRange, measures: readonly MeasureInfo[]): PageHeader | null {
  const first = measures[range.first];
  const last = measures[range.last];
  if (!first || !last) return null;
  const single = range.first === range.last;
  const caption = single ? 'Такт' : 'Такты';
  const value = single ? first.number : `${first.number}–${last.number}`;
  return { caption, value, label: `${caption} ${value}`, timeSig: first.timeSig };
}
