/** Масштаб Verovio для горизонтального режима (docs/NOTES_SCREEN_PLAN.md §3). */
export const DEFAULT_SCALE = 50;

/**
 * Убирает подпись партии («Piano») слева от нотоносцев: у Verovio нет для неё опции,
 * но MusicXML позволяет скрыть её атрибутом print-object="no".
 */
export function hidePartNames(musicXml: string): string {
  return musicXml.replace(/<part-name\b(?![^>]*print-object)([^>]*)>/g, '<part-name print-object="no"$1>');
}

/** То, что нужно от VerovioToolkit; позволяет подставлять его в тестах. */
export interface ToolkitLike {
  setOptions(options: Record<string, unknown>): void;
  select(selection: Record<string, unknown>): boolean | number;
  redoLayout(options?: Record<string, unknown>): void;
  renderToSVG(page?: number): string;
}

export interface RenderRequest {
  /** Индексы MeasureInfo.index с 0, включительно. */
  fromMeasure: number;
  toMeasure: number;
  widthPx: number;
  scale?: number;
}

/**
 * Рисует диапазон тактов одной страницей SVG шириной ровно widthPx.
 *
 * Растяжение на ширину: pageWidth = ширинаPx × 100 / scale, breaks 'auto' и
 * minLastJustification 0 (иначе единственная строка не растягивается).
 * Высоту нотоносца задаёт только scale. Индексы measureRange в Verovio с 1.
 */
export function renderRange(toolkit: ToolkitLike, req: RenderRequest): string {
  const scale = req.scale ?? DEFAULT_SCALE;
  toolkit.setOptions({
    scale,
    pageWidth: Math.round((req.widthPx * 100) / scale),
    pageHeight: 60000,
    adjustPageHeight: true,
    breaks: 'auto',
    minLastJustification: 0,
    header: 'none',
    footer: 'none',
    svgViewBox: true,
  });
  if (!toolkit.select({ measureRange: `${req.fromMeasure + 1}-${req.toMeasure + 1}` })) {
    throw new Error(`Не удалось выбрать такты ${req.fromMeasure}–${req.toMeasure}`);
  }
  toolkit.redoLayout();
  return toolkit.renderToSVG(1);
}
