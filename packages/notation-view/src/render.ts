/** Масштаб Verovio для горизонтального режима (docs/NOTES_SCREEN_PLAN.md §3). */
export const DEFAULT_SCALE = 50;

/**
 * Убирает подпись партии («Piano») слева от нотоносцев: у Verovio нет для неё опции,
 * но MusicXML позволяет скрыть её атрибутом print-object="no".
 */
export function hidePartNames(musicXml: string): string {
  return musicXml.replace(/<part-name\b(?![^>]*print-object)([^>]*)>/g, '<part-name print-object="no"$1>');
}

/**
 * Если число нотоносцев (<staves>) объявлено не в первом такте, Verovio не создаёт
 * нижние нотоносцы вовсе («Staff 2 cannot be found») — так бывает у результата OMR,
 * когда первая страница распознана одной строкой. Переносим объявление в первый такт
 * (вместе с ключом нижнего нотоносца и фигурной скобкой, внутрь первого блока <attributes>), чтобы оба стана рисовались с начала.
 * Причину чиним и в omr-worker, это — защита на стороне экрана.
 */
export function normalizeStaves(musicXml: string): string {
  const staves = [...musicXml.matchAll(/<staves>\s*(\d+)\s*<\/staves>/g)].map((m) => Number(m[1]));
  const count = Math.max(0, ...staves);
  if (count < 2) return musicXml;

  const first = /(<measure\b[^>]*>)([\s\S]*?)<\/measure>/.exec(musicXml);
  if (!first || /<staves>/.test(first[2]!)) return musicXml;
  const firstAttributes = /<attributes>[\s\S]*?<\/attributes>/.exec(first[2]!);
  if (!firstAttributes) return musicXml;

  const clefs = [...Array(count - 1).keys()]
    .map((i) => i + 2)
    .map((n) => {
      const found = new RegExp(`<clef\\s+number="${n}"[^>]*>[\\s\\S]*?</clef>`).exec(musicXml);
      return found ? found[0] : `<clef number="${n}"><sign>F</sign><line>4</line></clef>`;
    })
    .join('');
  // Verovio учитывает <staves> только внутри самого первого блока <attributes> партии.
  const insert = `<staves>${count}</staves><part-symbol>brace</part-symbol>${clefs}`;
  const closeAt = first.index + first[1]!.length + firstAttributes.index + firstAttributes[0].length - '</attributes>'.length;
  return musicXml.slice(0, closeAt) + insert + musicXml.slice(closeAt);
}

/** Всё, что нужно сделать с MusicXML перед загрузкой в Verovio. */
export function prepareMusicXml(musicXml: string): string {
  return hidePartNames(normalizeStaves(musicXml));
}

/** То, что нужно от VerovioToolkit; позволяет подставлять его в тестах. */
export interface ToolkitLike {
  setOptions(options: Record<string, unknown>): void;
  select(selection: Record<string, unknown>): boolean | number;
  redoLayout(options?: Record<string, unknown>): void;
  renderToSVG(page?: number): string;
}

export interface Layout {
  widthPx: number;
  /** Масштаб Verovio; по умолчанию DEFAULT_SCALE. */
  scale?: number;
}

export interface RenderRequest extends Layout {
  /** Индексы MeasureInfo.index с 0, включительно. */
  fromMeasure: number;
  toMeasure: number;
}

export interface RenderTimings {
  /** select + redoLayout: Verovio раскладывает выбранные такты. */
  layoutMs: number;
  /** renderToSVG: построение строки SVG. */
  svgMs: number;
}

/**
 * Параметры страницы под ширину widthPx. Вызывается один раз на раскладку, а не на страницу.
 *
 * Растяжение на ширину: pageWidth = ширинаPx × 100 / scale, breaks 'auto' и
 * minLastJustification 0 (иначе единственная строка не растягивается).
 * Высоту нотоносца задаёт только scale.
 */
export function applyLayout(toolkit: ToolkitLike, layout: Layout): void {
  const scale = layout.scale ?? DEFAULT_SCALE;
  toolkit.setOptions({
    scale,
    pageWidth: Math.round((layout.widthPx * 100) / scale),
    pageHeight: 60000,
    adjustPageHeight: true,
    breaks: 'auto',
    minLastJustification: 0,
    header: 'none',
    footer: 'none',
    svgViewBox: true,
  });
}

/**
 * Куски ленты стыкуются вплотную: без боковых полей страницы система занимает всю ширину куска.
 * Расстояние между нотоносцами увеличено, чтобы оно не зависело от содержимого куска (динамика, высокие ноты):
 * иначе нижние нотоносцы соседних кусков разойдутся по высоте.
 */
export function removeSideMargins(toolkit: ToolkitLike): void {
  toolkit.setOptions({ pageMarginLeft: 0, pageMarginRight: 0, spacingStaff: 24 });
}

/**
 * Куски ленты одной высоты: после первого куска (его высота подогнана под ноты) фиксируем высоту страницы.
 * Вертикальное выравнивание нотоносцев делает main.ts по первой линии.
 */
export function fixPageHeight(toolkit: ToolkitLike, pageHeightUnits: number): void {
  toolkit.setOptions({ adjustPageHeight: false, pageHeight: Math.ceil(pageHeightUnits) });
}

/** Рисует такты fromMeasure…toMeasure одной страницей SVG; раскладка уже применена (applyLayout). Индексы measureRange в Verovio с 1. */
export function renderMeasures(
  toolkit: ToolkitLike,
  fromMeasure: number,
  toMeasure: number,
  now: () => number = () => performance.now(),
): { svg: string; timings: RenderTimings } {
  const t0 = now();
  if (!toolkit.select({ measureRange: `${fromMeasure + 1}-${toMeasure + 1}` })) {
    throw new Error(`Не удалось выбрать такты ${fromMeasure}–${toMeasure}`);
  }
  toolkit.redoLayout();
  const t1 = now();
  const svg = toolkit.renderToSVG(1);
  const t2 = now();
  return { svg, timings: { layoutMs: Math.round(t1 - t0), svgMs: Math.round(t2 - t1) } };
}

/** Раскладка и рисование одним вызовом (тесты, отладка). */
export function renderRange(toolkit: ToolkitLike, req: RenderRequest): string {
  applyLayout(toolkit, req);
  return renderMeasures(toolkit, req.fromMeasure, req.toMeasure).svg;
}
