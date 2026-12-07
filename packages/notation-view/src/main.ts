/**
 * Точка входа бандла WebView: Verovio рисует страницы по сообщениям моста (src/protocol.ts).
 * Три режима (ViewMode в src/paging.ts):
 * pages — страницы по 1–3 такта, соседние рисуются заранее, смена страницы сдвигом 550 мс;
 * column — вертикальная колонка строк, строки рисуются по мере прокрутки;
 * ribbon — вся пьеса лентой со свободной горизонтальной прокруткой (src/ribbon.ts).
 */
import { readMeasures, type MeasureInfo } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import {
  pageCount,
  pageForMeasure,
  pageRange,
  viewModeFor,
  type Density,
  type Flip,
  type Orientation,
  type PerScreen,
  type ViewMode,
} from './paging';
import { autoScrollStep, scrollLeftForMeasure, visibleBars, type Bar } from './ribbon';
import { atScale, fitScale, widestPages, type ScoreMetrics } from './fit';
import { installFonts } from './fonts';
import { createPracticeView, installPracticeStyles } from './practice';
import { PRACTICE_LOAD_OPTIONS, readPracticeIndex } from './practice-score';
import type { HostToViewMessage, RenderedTimings, ViewToHostMessage } from './protocol';
import {
  DEFAULT_SCALE,
  PAGE_MARGIN,
  SPACING_STAFF,
  applyLayout,
  applyMeasureLayout,
  fixPageHeight,
  removeSideMargins,
  prepareMusicXml,
  renderMeasures,
  systemCount,
  type Layout,
} from './render';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(data: string): void };
  }
}

/** Ответ хосту: в приложении — через WebView, в веб-версии — родительской странице iframe. */
function post(message: ViewToHostMessage) {
  const data = JSON.stringify(message);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(data);
  else if (window.parent !== window) window.parent.postMessage(data, '*');
}

/** Сколько нарисованных страниц держим в памяти: текущая, соседние и немного про запас. */
const CACHE_PAGES = 6;

interface PageLayout extends Layout {
  /** Тактов на странице (строке) для расчёта страниц; в режимах window и ribbon не используется. */
  perScreen: PerScreen;
  density: Density;
  orientation: Orientation;
  flip: Flip;
  mode: ViewMode;
  reduceMotion: boolean;
  /** Что прислал экран: масштаб (нижняя граница подбора) и высота области нот. */
  requested: { scale: number; heightPx?: number };
  /**
   * Режим страниц: верхняя линия верхнего стана на одной высоте на всех страницах и одна высота страницы
   * на всю пьесу — при листании станы не прыгают (fit.ts, ScoreMetrics).
   */
  align: { staffTopPx: number; heightPx: number } | null;
}

interface CachedPage {
  svg: string;
  layoutMs: number;
  svgMs: number;
}

let toolkit: VerovioToolkit | null = null;
/** Подсветка режима практики: переживает перерисовку страниц (refresh после каждой вставки SVG). */
const practice = createPracticeView();
let measureCount = 0;
/** Номер и размер каждого такта: для подписей строк и чтобы не повторять размер в начале страницы. */
let measureInfos: MeasureInfo[] = [];

/**
 * Размер печатается в начале страницы или строки, только если он там меняется (docs/REDESIGN.md §5а):
 * иначе «4/4» на каждой строке читается как смена размера. Текущий размер всегда виден в шапке экрана.
 */
function hideRepeatedMeter(el: Element | null, first: number) {
  if (!el || first <= 0) return;
  const cur = measureInfos[first]?.timeSig;
  const prev = measureInfos[first - 1]?.timeSig;
  if (!cur || !prev || cur.beats !== prev.beats || cur.beatType !== prev.beatType) return;
  el.querySelector('g.measure')
    ?.querySelectorAll<SVGGElement>('g.meterSig')
    .forEach((g) => g.setAttribute('visibility', 'hidden'));
}
let layout: PageLayout | null = null;
/** Замеры пьесы для подбора масштаба: undefined — ещё не мерили, null — не получилось (масштаб как прислан). */
let metrics: ScoreMetrics | null | undefined;
/** Меняется при каждой новой раскладке и загрузке: устаревшая предрисовка по нему останавливается. */
let epoch = 0;
let currentPage = 0;
const cache = new Map<number, CachedPage>();
/** Сообщений, которые пришли, но ещё не обработаны: предрисовка уступает им дорогу. */
let pending = 0;

function requireToolkit(): VerovioToolkit {
  if (!toolkit) throw new Error('Verovio ещё не загружен');
  return toolkit;
}

function requireLayout(): PageLayout {
  if (!layout) throw new Error('Раскладка не задана: сначала setLayout');
  return layout;
}

function remember(page: number, entry: CachedPage) {
  cache.delete(page);
  cache.set(page, entry);
  while (cache.size > CACHE_PAGES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Рисует страницу в Verovio (без вставки в документ). */
function draw(page: number): CachedPage {
  const tk = requireToolkit();
  const { perScreen } = requireLayout();
  const range = pageRange(page, measureCount, perScreen);
  const { svg, timings } = renderMeasures(tk, range.first, range.last);
  return { svg, layoutMs: timings.layoutMs, svgMs: timings.svgMs };
}

function show(page: number) {
  const { perScreen } = requireLayout();
  const count = pageCount(measureCount, perScreen);
  if (count === 0) throw new Error('В пьесе нет тактов');
  if (page < 0 || page >= count) throw new Error(`Страница ${page} вне диапазона 0–${count - 1}`);

  const started = performance.now();
  const hit = cache.get(page);
  const entry = hit ?? draw(page);
  remember(page, entry);

  const domStarted = performance.now();
  const range = pageRange(page, measureCount, perScreen);
  const heightPx = placePage(entry.svg, Math.sign(page - currentPage), range.first);
  practice.refresh();
  const domMs = Math.round(performance.now() - domStarted);

  currentPage = page;
  const timings: RenderedTimings = {
    layoutMs: hit ? 0 : entry.layoutMs,
    svgMs: hit ? 0 : entry.svgMs,
    domMs,
    cached: Boolean(hit),
  };
  post({
    type: 'rendered',
    fromMeasure: range.first,
    toMeasure: range.last,
    renderMs: Math.round(performance.now() - started),
    heightPx,
    scale: requireLayout().scale,
    timings,
  });
  post({ type: 'position', page, pageCount: count, firstMeasure: range.first, lastMeasure: range.last });
  schedulePrefetch();
}

/** Рисуем соседние страницы в простое: сначала вперёд, потом назад. Любое новое сообщение прерывает работу. */
function schedulePrefetch() {
  const mine = epoch;
  const { perScreen } = requireLayout();
  const count = pageCount(measureCount, perScreen);
  const wanted = [currentPage + 1, currentPage - 1, currentPage + 2].filter((p) => p >= 0 && p < count);

  const step = () => {
    if (mine !== epoch || pending > 0) return;
    const page = wanted.shift();
    if (page === undefined) return;
    if (!cache.has(page)) {
      try {
        remember(page, draw(page));
      } catch {
        return; // предрисовка необязательна; ошибку покажет настоящий показ страницы
      }
    }
    // Между страницами отдаём поток: так успевают прийти сообщения от нажатия стрелки.
    setTimeout(step, 0);
  };
  setTimeout(step, 30);
}

// ───────────────────────── масштаб под пьесу (fit.ts) ─────────────────────────

/** Масштаб замеров; размеры на другом масштабе пересчитываются пропорционально. */
const MEASURE_SCALE = 40;
/** Крупнее этого не бывает (у редких пьес ограничивает высота экрана), мельче — не делаем. */
const MAX_SCALE = 100;
const MIN_SCALE = 24;
/** Три такта в строке на узком вертикальном экране: мельче этого не делаем. */
const MIN_COLUMN_SCALE = 14;

/** Центр линии нотоносца по вертикали, px. */
const lineY = (r: DOMRect) => r.top + r.height / 2;

/**
 * Раскладывает пьесу одной строкой без растяжения и меряет её в скрытом контейнере: естественную ширину тактов,
 * ключ в начале строки, место над верхним станом и под нижним, расстояние между станами. В одной строке Verovio
 * раздвигает станы под самое тесное место всей пьесы, а сверху и снизу оставляет место под самое высокое и самое
 * низкое — поэтому этих замеров хватает любой странице.
 */
function measureScore(tk: VerovioToolkit): ScoreMetrics | null {
  if (measureCount === 0) return null;
  applyMeasureLayout(tk, MEASURE_SCALE);
  if (!tk.select({ measureRange: `1-${measureCount}` })) return null;
  tk.redoLayout();
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;left:-400000px;top:0;visibility:hidden;pointer-events:none';
  box.innerHTML = tk.renderToSVG(1);
  document.body.appendChild(box);
  try {
    const outer = box.querySelector<SVGSVGElement>(':scope > svg');
    if (!outer) return null;
    const vb = outer.viewBox.baseVal;
    outer.style.cssText = `display:block;width:${vb.width}px;height:${vb.height}px;max-width:none;overflow:visible`;
    const origin = outer.getBoundingClientRect();
    const measures = [...box.querySelectorAll('g.measure')];
    if (measures.length !== measureCount) return null;

    const x0: number[] = [];
    const x1: number[] = [];
    const lead: number[] = [];
    for (const m of measures) {
      const line = m.querySelector('g.staff > path');
      if (!line) return null;
      const r = line.getBoundingClientRect();
      x0.push(r.left - origin.left);
      x1.push(r.right - origin.left);
      const layer = m.querySelector('g.layer');
      lead.push(layer ? Math.max(0, layer.getBoundingClientRect().left - r.left) : 0);
    }
    // Ключ, знаки и размер есть только у первого такта строки: это то, на что его начало длиннее обычного.
    const rest = lead.slice(1).sort((a, b) => a - b);
    const typical = rest.length > 0 ? rest[Math.floor(rest.length / 2)]! : 0;
    const headerPx = Math.max(0, lead[0]! - typical);
    const widths = x0.map((x, i) => x1[i]! - x - (i === 0 ? headerPx : 0));
    // Слева — поле страницы и фигурная скобка (до начала линий), справа — поле страницы.
    const marginsPx = x0[0]! + (PAGE_MARGIN * MEASURE_SCALE) / 100;

    const staffLines = (staff: Element) =>
      [...staff.querySelectorAll(':scope > path')].map((p) => p.getBoundingClientRect());
    const staves = [...measures[0]!.querySelectorAll(':scope > g.staff')].map(staffLines);
    const top = staves[0];
    if (!top || top.length === 0) return null;
    const staffTopPx = Math.min(...top.map((r) => r.top)) - origin.top;
    // Расстояние между станами в половинах межстрочия, как его считает Verovio (spacingStaff).
    let spacingStaff = SPACING_STAFF;
    for (let i = 1; i < staves.length; i++) {
      const upper = staves[i - 1]!;
      const lower = staves[i]!;
      if (upper.length < 2 || lower.length === 0) continue;
      const upperTop = Math.min(...upper.map(lineY));
      const upperBottom = Math.max(...upper.map(lineY));
      const halfSpace = (upperBottom - upperTop) / (upper.length - 1) / 2;
      const gap = Math.min(...lower.map(lineY)) - upperBottom;
      if (halfSpace > 0) spacingStaff = Math.max(spacingStaff, Math.round(gap / halfSpace));
    }
    return {
      scale: MEASURE_SCALE,
      widths,
      headerPx,
      marginsPx,
      staffTopPx,
      heightPx: vb.height,
      spacingStaff: Math.min(48, spacingStaff),
    };
  } finally {
    box.remove();
  }
}

/**
 * Режим страниц и колонка строк по 3 такта: подбирает масштаб под пьесу и применяет раскладку. Самые широкие
 * страницы (строки) рисуются сразу и остаются в кэше: если какая-то не легла в одну строку, масштаб уменьшается
 * на единицу, пока не ляжет. В режиме страниц заодно считает общие для пьесы верх стана и высоту страницы
 * (alignPage). В колонке высота не ограничена, а масштаб из настроек — потолок.
 */
function fitLayout(tk: VerovioToolkit, l: PageLayout) {
  if (metrics === undefined) metrics = measureScore(tk);
  const m = metrics;
  const pages = l.mode === 'pages';
  l.scale = l.requested.scale;
  l.spacingStaff = undefined;
  l.compactVertical = pages;
  l.align = null;
  if (!m) {
    applyLayout(tk, l);
    return;
  }
  if (pages) l.spacingStaff = m.spacingStaff;
  const min = pages ? MIN_SCALE : MIN_COLUMN_SCALE;
  let scale = fitScale({
    metrics: m,
    perScreen: l.perScreen,
    widthPx: l.widthPx,
    heightPx: pages ? l.requested.heightPx : undefined,
    min,
    max: pages ? MAX_SCALE : l.requested.scale,
  });
  const check = widestPages(m, l.perScreen, 3);
  for (let attempt = 0; attempt < 12; attempt++) {
    l.scale = scale;
    applyLayout(tk, l);
    cache.clear();
    let fits = true;
    for (const page of check) {
      const entry = draw(page);
      remember(page, entry);
      if (systemCount(entry.svg) > 1) {
        fits = false;
        break;
      }
    }
    if (fits || scale <= min) break;
    scale -= 1;
  }
  if (!pages) return;
  l.align = {
    staffTopPx: Math.round(atScale(m, m.staffTopPx, scale)),
    heightPx: Math.ceil(atScale(m, m.heightPx, scale)),
  };
}

/**
 * Лента: ноты не должны выходить за высоту экрана, иначе их пришлось бы прокручивать по вертикали. Масштаб из
 * настроек — потолок, по высоте он уменьшается по замерам пьесы. Расстояние между станами берётся из замеров,
 * одно на все куски ленты.
 */
/** Ширина куска ленты (три такта), px: чем больше тактов на экране, тем уже кусок и плотнее ноты. */
function ribbonChunkWidth(l: PageLayout): number {
  return Math.round((CHUNK_MEASURES * l.widthPx) / l.perScreen);
}

function fitRibbon(tk: VerovioToolkit, l: PageLayout) {
  if (metrics === undefined) metrics = measureScore(tk);
  const m = metrics;
  l.scale = l.requested.scale;
  l.spacingStaff = undefined;
  l.compactVertical = true;
  l.align = null;
  if (!m) {
    applyLayout(tk, l);
    return;
  }
  l.spacingStaff = m.spacingStaff;
  // «Тактов на экране» задаёт плотность: кусок из трёх тактов растягивается на 3 / N ширины экрана. Масштаб — самый
  // крупный, при котором самый широкий кусок ложится в эту ширину в одну строку и лента влезает в высоту.
  const chunkW = ribbonChunkWidth(l);
  let scale = fitScale({
    metrics: m,
    perScreen: CHUNK_MEASURES,
    widthPx: chunkW,
    heightPx: l.requested.heightPx,
    min: MIN_SCALE,
    max: MAX_SCALE,
  });
  const check = widestPages(m, CHUNK_MEASURES, 3);
  for (let attempt = 0; attempt < 12; attempt++) {
    l.scale = scale;
    applyLayout(tk, { ...l, widthPx: chunkW });
    removeSideMargins(tk, l.spacingStaff);
    let fits = true;
    for (const page of check) {
      const range = pageRange(page, measureCount, CHUNK_MEASURES);
      if (systemCount(renderMeasures(tk, range.first, range.last).svg) > 1) {
        fits = false;
        break;
      }
    }
    if (fits || scale <= MIN_SCALE) break;
    scale -= 1;
  }
  applyLayout(tk, l);
}

/**
 * Применяет раскладку. Подбор масштаба и выравнивание — в режиме страниц; в колонке строк подбор нужен только
 * при трёх тактах в строке (иначе строка ломается на две), строки по 1–2 такта остаются как были.
 */
function layoutFor(tk: VerovioToolkit, l: PageLayout) {
  if (l.mode === 'pages' || (l.mode === 'column' && l.perScreen === 3)) fitLayout(tk, l);
  else if (l.mode === 'ribbon') fitRibbon(tk, l);
  else {
    l.scale = l.requested.scale;
    l.spacingStaff = undefined;
    l.compactVertical = false;
    l.align = null;
    applyLayout(tk, l);
  }
}

/**
 * Режим страниц: сдвигает ноты страницы вниз так, чтобы верхняя линия верхнего стана была на общей для пьесы
 * высоте, и задаёт общую высоту страницы. Сдвиг — padding страницы, а не margin нот: margin схлопнулся бы с
 * родителем. Возвращает высоту страницы, px.
 */
function alignPage(el: HTMLElement): number {
  const align = layout?.align;
  const svg = el.querySelector<SVGSVGElement>(':scope > svg');
  if (!align || !svg) return Math.ceil(el.getBoundingClientRect().height);
  const staff = el.querySelector('g.staff');
  const lines = staff ? [...staff.querySelectorAll(':scope > path')].map((p) => p.getBoundingClientRect()) : [];
  let pad = 0;
  if (lines.length > 0) {
    const own = Math.min(...lines.map((r) => r.top)) - el.getBoundingClientRect().top;
    pad = Math.max(0, Math.round(align.staffTopPx - own));
  }
  const height = Math.max(align.heightPx, Math.ceil(svg.getBoundingClientRect().height) + pad);
  el.style.boxSizing = 'border-box';
  el.style.paddingTop = `${pad}px`;
  el.style.height = `${height}px`;
  return height;
}

// ───────────────────────── вертикальный режим: колонка строк ─────────────────────────

/** Строки рисуются в полосе от этого числа высот экрана выше экрана до этого же числа ниже. */
const BAND_ABOVE = 1;
const BAND_BELOW = 2;
/** Строки дальше этого от верхней освобождаем: высота остаётся, SVG уходит из памяти. */
const KEEP_LINES = 14;

interface Column {
  lines: HTMLElement[];
}

let column: Column | null = null;
let lastPosition = -1;

function isVertical(): boolean {
  return layout?.mode === 'column';
}

function scoreElement(): HTMLElement {
  const target = document.getElementById('score');
  if (!target) throw new Error('Нет контейнера #score');
  return target;
}

/** Рисует строку колонки (если ещё не нарисована); возвращает, была ли она готова. */
function renderLine(index: number): { wasDrawn: boolean; entry: CachedPage | null; heightPx: number } {
  const el = column?.lines[index];
  if (!el) throw new Error(`Нет строки ${index}`);
  if (el.dataset.drawn) return { wasDrawn: true, entry: null, heightPx: el.offsetHeight };
  const entry = draw(index);
  const before = el.offsetHeight;
  el.innerHTML = entry.svg;
  const first = pageRange(index, measureCount, requireLayout().perScreen).first;
  hideRepeatedMeter(el, first);
  // Номер такта над строкой рисует экран (у Verovio номера скрыты): «Такт 5».
  el.dataset.label = `Такт ${measureInfos[first]?.number ?? first + 1}`;
  el.style.height = 'auto';
  const heightPx = Math.ceil(el.getBoundingClientRect().height);
  el.style.height = `${heightPx}px`; // фиксируем: после освобождения SVG высота остаётся
  el.dataset.drawn = '1';
  delete el.dataset.evicted;
  practice.refresh();
  // Строка выше экрана выросла или уменьшилась: сдвигаем прокрутку, чтобы ноты на экране не прыгали.
  if (before > 0 && el.offsetTop + before <= window.scrollY) window.scrollBy(0, heightPx - before);
  retuneEstimates();
  return { wasDrawn: false, entry, heightPx };
}

/** Высота ненарисованных строк — среднее по нарисованным; строки выше экрана сдвигают прокрутку на разницу. */
function retuneEstimates() {
  const lines = column?.lines ?? [];
  let sum = 0;
  let drawn = 0;
  for (const el of lines) {
    if (el.dataset.drawn) {
      sum += el.offsetHeight;
      drawn++;
    }
  }
  if (drawn === 0) return;
  const estimate = Math.round(sum / drawn);
  const scrollY = window.scrollY;
  // Сначала меряем всё при прежней раскладке, потом меняем: иначе смещение строк искажает проверку «выше экрана».
  const changes: { el: HTMLElement; delta: number; above: boolean }[] = [];
  for (const el of lines) {
    if (el.dataset.drawn || el.dataset.evicted) continue;
    const before = el.offsetHeight;
    if (before === estimate) continue;
    changes.push({ el, delta: estimate - before, above: el.offsetTop + before <= scrollY });
  }
  let shift = 0;
  for (const { el, delta, above } of changes) {
    el.style.height = `${estimate}px`;
    if (above) shift += delta;
  }
  if (shift !== 0) window.scrollBy(0, shift);
}

/** Заготовки строк. Первая рисуется сразу: её высота — оценка для остальных. */
function buildColumn(): { wasDrawn: boolean; entry: CachedPage | null; heightPx: number } {
  const { perScreen } = requireLayout();
  const count = pageCount(measureCount, perScreen);
  const target = scoreElement();
  target.innerHTML = '';
  target.classList.remove('page-in');
  const lines: HTMLElement[] = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = 'line';
    target.appendChild(el);
    lines.push(el);
  }
  column = { lines };
  lastPosition = -1;
  const first = renderLine(0);
  for (const el of lines) if (!el.dataset.drawn) el.style.height = `${first.heightPx}px`;
  return first;
}

/** Верхняя видимая строка: первая, нижний край которой ниже верха экрана. */
function topLine(): number {
  const lines = column?.lines ?? [];
  // Запас 6 px: прокрутка бывает дробной, а после выравнивания по строке предыдущая не должна считаться верхней.
  const y = window.scrollY + 6;
  for (let i = 0; i < lines.length; i++) {
    const el = lines[i]!;
    if (el.offsetTop + el.offsetHeight > y) return i;
  }
  return Math.max(0, lines.length - 1);
}

function postPosition(page: number, force = false) {
  if (!force && page === lastPosition) return;
  lastPosition = page;
  const { perScreen } = requireLayout();
  const range = pageRange(page, measureCount, perScreen);
  post({
    type: 'position',
    page,
    pageCount: pageCount(measureCount, perScreen),
    firstMeasure: range.first,
    lastMeasure: range.last,
  });
}

/** Какую строку рисовать следующей: ближайшую к верхней, вниз раньше, чем вверх. */
function nextWantedLine(): number | undefined {
  if (!column) return undefined;
  const top = topLine();
  const from = window.scrollY - window.innerHeight * BAND_ABOVE;
  const to = window.scrollY + window.innerHeight * (1 + BAND_BELOW);
  let best: number | undefined;
  let bestDistance = Infinity;
  column.lines.forEach((el, i) => {
    if (el.dataset.drawn) return;
    if (el.offsetTop + el.offsetHeight < from || el.offsetTop > to) return;
    const distance = i >= top ? i - top : (top - i) * 2 - 0.5;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/** Освобождает SVG строк, далёких от верхней. */
function evictFarLines() {
  if (!column) return;
  const top = topLine();
  column.lines.forEach((el, i) => {
    if (el.dataset.drawn && Math.abs(i - top) > KEEP_LINES) {
      el.innerHTML = '';
      delete el.dataset.drawn;
      el.dataset.evicted = '1'; // высота настоящая, оценкой её не трогаем
    }
  });
}

/** Дорисовываем строки вокруг экрана в простое; новое сообщение или прокрутка прерывают и перезапускают. */
function scheduleColumnWork() {
  const mine = epoch;
  const step = () => {
    if (mine !== epoch || pending > 0 || !column) return;
    const next = nextWantedLine();
    if (next === undefined) {
      evictFarLines();
      return;
    }
    try {
      renderLine(next);
    } catch {
      return;
    }
    setTimeout(step, 0);
  };
  setTimeout(step, 30);
}

function showLine(page: number) {
  const { perScreen } = requireLayout();
  const count = pageCount(measureCount, perScreen);
  if (count === 0) throw new Error('В пьесе нет тактов');
  if (page < 0 || page >= count) throw new Error(`Строка ${page} вне диапазона 0–${count - 1}`);

  const started = performance.now();
  const fresh = !column;
  const built = column ? null : buildColumn();
  const result = built && page === 0 ? built : renderLine(page);
  const domStarted = performance.now();
  // Уже на нужной строке (например, её показала прокрутка) — не двигаем.
  if (topLine() !== page) {
    const el = column!.lines[page]!;
    window.scrollTo(0, el.offsetTop);
  }
  const domMs = Math.round(performance.now() - domStarted);

  const range = pageRange(page, measureCount, perScreen);
  const timings: RenderedTimings = {
    layoutMs: result.entry?.layoutMs ?? 0,
    svgMs: result.entry?.svgMs ?? 0,
    domMs,
    cached: result.wasDrawn && !fresh,
  };
  post({
    type: 'rendered',
    fromMeasure: range.first,
    toMeasure: range.last,
    renderMs: Math.round(performance.now() - started),
    heightPx: result.heightPx,
    scale: requireLayout().scale,
    timings,
  });
  postPosition(topLine(), true);
  scheduleColumnWork();
}

let scrollFrame = 0;
window.addEventListener(
  'scroll',
  () => {
    if (scrollFrame) return;
    if (layout?.mode === 'ribbon') {
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        // Видимое место дорисовываем сразу, не дожидаясь простоя: при быстрой прокрутке вправо иначе виден пустой экран.
        if (ribbon) {
          const x = window.scrollX;
          try {
            ensureChunks(ribbon, x - 40, x + requireLayout().widthPx + 40);
          } catch {
            // ошибку покажет следующий показ; прокрутку не ломаем
          }
        }
        postRibbonScroll();
        scheduleRibbonWork();
      });
      return;
    }
    if (!isVertical() || !column) return;
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = 0;
      if (!column) return;
      postPosition(topLine());
      scheduleColumnWork();
    });
  },
  { passive: true },
);

function resetView() {
  resetAuto();
  column = null;
  ribbon = null;
  lastPosition = -1;
  finishSlide();
  const target = scoreElement();
  target.innerHTML = '';
  target.classList.remove('page-in');
  window.scrollTo(0, 0);
}

// ───────────────────── смена страницы: сдвиг 550 мс ─────────────────────

const SLIDE_MS = 550;
const SLIDE_EASE = 'cubic-bezier(.2,.9,.2,1)';

let slide: { old: HTMLElement; animations: Animation[] } | null = null;

/** Обрывает сдвиг: старая страница убирается, новая остаётся на месте. */
function finishSlide() {
  if (!slide) return;
  for (const a of slide.animations) a.cancel();
  slide.old.remove();
  slide = null;
}

/**
 * Показывает страницу в #score и возвращает её высоту в px. direction ≠ 0 — сдвиг с предыдущей страницы
 * (+1: новая выезжает справа). Без предыдущей страницы или при «Уменьшении движения» — без сдвига.
 */
function placePage(svg: string, direction: number, first: number): number {
  const target = scoreElement();
  finishSlide();
  const prev = target.querySelector<HTMLElement>(':scope > .pg');
  const next = document.createElement('div');
  next.className = 'pg';
  next.innerHTML = svg;
  hideRepeatedMeter(next, first);
  const reduce = layout?.reduceMotion === true;
  if (!prev || direction === 0 || reduce || typeof next.animate !== 'function') {
    target.replaceChildren(next);
    if (!reduce && !prev) next.classList.add('page-in'); // первая страница просто проявляется
    return alignPage(next);
  }
  Object.assign(prev.style, { position: 'absolute', top: '0', left: '0', width: '100%' });
  target.appendChild(next);
  const heightPx = alignPage(next);
  const dir = Math.sign(direction);
  const options = { duration: SLIDE_MS, easing: SLIDE_EASE, fill: 'both' as const };
  const out = prev.animate(
    [{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 100}%)` }],
    options,
  );
  const into = next.animate(
    [{ transform: `translateX(${dir * 100}%)` }, { transform: 'translateX(0)' }],
    options,
  );
  slide = { old: prev, animations: [out, into] };
  into.onfinish = () => {
    if (slide?.animations[1] === into) finishSlide();
  };
  return heightPx;
}

// ───────────────────── «Лента» (свободная прокрутка) ─────────────────────
//
// Лента — вся пьеса слева направо из кусков по CHUNK_MEASURES тактов. Каждый кусок рисуется страницей шириной
// шириной 3 / N экрана (N — «тактов на экране»: Verovio растягивает такты на всю страницу), поэтому на экране
// помещается ровно N тактов,
// как бы плотно ни была написана пьеса. Кусок рисуется, когда подходит к экрану; пока не нарисован — пустое место
// ожидаемой ширины. У каждого куска в начале свои скрипичный и басовый ключи и знаки: при прокрутке они видны
// всегда, как в начале каждой строки в печатных нотах; размер повторяется, только если он меняется.
// Нотоносцы всех кусков на одной высоте (fixPageHeight).

const CHUNK_MEASURES = 3;

interface Chunk {
  first: number;
  last: number;
  el: HTMLElement;
  /** Левый край и ожидаемая ширина в ленте, px. */
  left: number;
  width: number;
  drawn: boolean;
}

interface Ribbon {
  strip: HTMLElement;
  chunks: Chunk[];
  /** Положение каждого такта; у ненарисованных кусков оценка, у нарисованных — по браузеру. */
  bars: Bar[];
  widthPx: number;
  heightPx: number;
  /** Высота первой линии нотоносца в первом куске: по ней выравниваются остальные. */
  staffTop: number;
  /** Лента уже показана хотя бы раз: дальнейшие переходы можно анимировать. */
  current: number;
}

let ribbon: Ribbon | null = null;

/** Рисует кусок ленты; возвращает замеры Verovio (для первого куска они идут в rendered). */
function drawChunk(r: Ribbon, index: number): { layoutMs: number; svgMs: number } | null {
  const chunk = r.chunks[index];
  if (!chunk || chunk.drawn) return null;
  const current = requireLayout();
  const { svg, timings } = renderMeasures(requireToolkit(), chunk.first, chunk.last);
  chunk.el.innerHTML = svg;
  const svgEl = chunk.el.querySelector<SVGSVGElement>(':scope > svg');
  if (!svgEl) throw new Error('Verovio не вернул SVG куска ленты');
  svgEl.style.width = `${ribbonChunkWidth(current)}px`;
  svgEl.style.height = `${r.heightPx}px`;
  svgEl.style.maxWidth = 'none';
  // Ключи и знаки остаются; размер, который не поменялся, не повторяем.
  hideRepeatedMeter(chunk.el, chunk.first);
  // Нотоносцы соседних кусков на одной высоте: сверху у кусков бывает разное (темп, высокие ноты).
  chunk.el.style.top = '0px';
  const firstLine = chunk.el.querySelector('g.staff > path');
  if (firstLine) {
    const own = firstLine.getBoundingClientRect().top - chunk.el.getBoundingClientRect().top;
    chunk.el.style.top = `${Math.round(r.staffTop - own)}px`;
  }
  const base = chunk.el.getBoundingClientRect().left;
  chunk.el.querySelectorAll('g.measure').forEach((measure, j) => {
    const bar = r.bars[chunk.first + j];
    if (!bar) return;
    const edge = (measure.querySelector('g.staff > path') ?? measure).getBoundingClientRect();
    bar.x0 = chunk.left + Math.round(edge.left - base);
    bar.x1 = chunk.left + Math.round(edge.right - base);
  });
  addBarNumbers(chunk, r.staffTop - parseFloat(chunk.el.style.top || '0'));
  chunk.drawn = true;
  practice.refresh();
  return timings;
}

/**
 * Номера тактов над тактовыми чертами ленты — ориентир, какой это такт. Через N тактов, где N — «тактов на
 * экране»: 1 — над каждым, 2 — 1, 3, 5…, 3 — 1, 4, 7…; номер из нот («0» у затакта, «12a»).
 * staffTop — верхняя линия нотоносца в координатах куска.
 */
function addBarNumbers(chunk: Chunk, staffTop: number) {
  const every = Math.max(1, Math.round(requireLayout().perScreen));
  const box = chunk.el.getBoundingClientRect();
  // То, что может торчать над станом у тактовой черты: ключ в начале куска, высокие ноты, знаки.
  const glyphs = [...chunk.el.querySelectorAll('g.clef, g.keySig, g.meterSig, g.note, g.rest, g.accid')].map(
    (g) => g.getBoundingClientRect(),
  );
  chunk.el.querySelectorAll('g.measure').forEach((measure, j) => {
    const index = chunk.first + j;
    if (index % every !== 0) return;
    const edge = (measure.querySelector('g.staff > path') ?? measure).getBoundingClientRect();
    const label = document.createElement('span');
    label.className = 'rb-num';
    label.textContent = measureInfos[index]?.number ?? String(index + 1);
    label.style.left = `${Math.round(edge.left - box.left)}px`;
    label.style.top = `${Math.round(staffTop)}px`;
    chunk.el.appendChild(label);
    // Цифра стоит над станом; если там уже что-то есть (верх скрипичного ключа), поднимаем её выше этого.
    const own = label.getBoundingClientRect();
    const above = glyphs
      .filter((g) => g.right > own.left && g.left < own.right && g.top < box.top + staffTop)
      .reduce((top, g) => Math.min(top, g.top - box.top), staffTop);
    if (above < staffTop) label.style.top = `${Math.round(above)}px`;
  });
}

/** Рисует (сразу) куски, которые пересекают отрезок ленты [from, to]. */
function ensureChunks(r: Ribbon, from: number, to: number) {
  r.chunks.forEach((chunk, i) => {
    if (!chunk.drawn && chunk.left + chunk.width >= from && chunk.left <= to) drawChunk(r, i);
  });
}

/** Строит ленту: пустые места под все куски и первый кусок; по нему узнаём высоту и ширину колонки ключа. */
function ensureRibbon(): Ribbon {
  if (ribbon) return ribbon;
  const tk = requireToolkit();
  const current = requireLayout();
  const started = performance.now();
  const width = current.widthPx;
  const count = Math.ceil(measureCount / CHUNK_MEASURES);

  const target = scoreElement();
  finishSlide();
  target.innerHTML = '<div class="rb-view"><div class="rb-strip"></div></div>';
  const view = target.querySelector<HTMLElement>('.rb-view')!;
  const strip = target.querySelector<HTMLElement>('.rb-strip')!;

  // Первый кусок: раскладка на ширину куска, высота подгоняется под ноты.
  const chunkWidth = ribbonChunkWidth(current);
  applyLayout(tk, {
    widthPx: chunkWidth,
    scale: current.scale,
    compactVertical: true,
    spacingStaff: current.spacingStaff,
  });
  removeSideMargins(tk, current.spacingStaff);
  const first = document.createElement('div');
  first.className = 'rb-chunk';
  first.style.left = '0px';
  first.style.width = `${chunkWidth}px`;
  strip.appendChild(first);
  const lastOfFirst = Math.min(CHUNK_MEASURES, measureCount) - 1;
  const rendered = renderMeasures(tk, 0, lastOfFirst);
  const domStarted = performance.now();
  first.innerHTML = rendered.svg;
  const svgEl = first.querySelector<SVGSVGElement>(':scope > svg');
  if (!svgEl) throw new Error('Verovio не вернул SVG ленты');
  svgEl.style.width = `${chunkWidth}px`;
  svgEl.style.maxWidth = 'none';
  const heightPx = Math.ceil(svgEl.getBoundingClientRect().height);
  svgEl.style.height = `${heightPx}px`;
  // Остальные куски — той же высоты, иначе нотоносцы окажутся на разном уровне.
  fixPageHeight(tk, svgEl.viewBox.baseVal.height);

  const topLine = first.querySelector('g.staff > path');
  const staffTop = topLine ? Math.round(topLine.getBoundingClientRect().top - first.getBoundingClientRect().top) : 0;
  // Куски одной ширины: у каждого свой ключ, обрезать нечего.

  const chunks: Chunk[] = [];
  for (let i = 0; i < count; i++) {
    const firstMeasure = i * CHUNK_MEASURES;
    const lastMeasure = Math.min(firstMeasure + CHUNK_MEASURES, measureCount) - 1;
    const el = i === 0 ? first : document.createElement('div');
    const left = i * chunkWidth;
    const w = chunkWidth;
    if (i > 0) {
      el.className = 'rb-chunk';
      el.style.left = `${left}px`;
      el.style.width = `${w}px`;
      strip.appendChild(el);
    }
    el.style.height = `${heightPx}px`;
    chunks.push({ first: firstMeasure, last: lastMeasure, el, left, width: w, drawn: false });
  }
  const widthPx = count * chunkWidth;
  strip.style.width = `${widthPx}px`;
  strip.style.height = `${heightPx}px`;
  // Окно WebView выше нот (запас на случай выбросов в других кусках): ноты по центру, документ ровно в высоту
  // окна — по вертикали ленту сдвинуть нельзя.
  const viewHeight = Math.max(heightPx, window.innerHeight);
  strip.style.top = `${Math.round((viewHeight - heightPx) / 2)}px`;
  view.style.height = `${viewHeight}px`;

  // Оценка положения тактов до отрисовки: поровну внутри куска.
  const bars: Bar[] = [];
  for (const chunk of chunks) {
    const n = chunk.last - chunk.first + 1;
    for (let j = 0; j < n; j++) {
      bars.push({
        x0: Math.round(chunk.left + (chunk.width * j) / n),
        x1: Math.round(chunk.left + (chunk.width * (j + 1)) / n),
      });
    }
  }

  ribbon = { strip, chunks, bars, widthPx, heightPx, staffTop, current: -1 };
  const r = ribbon;
  // Границы тактов первого куска — по браузеру.
  chunks[0]!.drawn = false;
  const base = first.getBoundingClientRect().left;
  first.querySelectorAll('g.measure').forEach((measure, j) => {
    const bar = bars[j];
    if (!bar) return;
    const edge = (measure.querySelector('g.staff > path') ?? measure).getBoundingClientRect();
    bar.x0 = Math.round(edge.left - base);
    bar.x1 = Math.round(edge.right - base);
  });
  addBarNumbers(chunks[0]!, staffTop);
  chunks[0]!.drawn = true;

  post({
    type: 'rendered',
    fromMeasure: 0,
    toMeasure: Math.max(0, measureCount - 1),
    renderMs: Math.round(performance.now() - started),
    heightPx,
    scale: current.scale,
    timings: {
      layoutMs: rendered.timings.layoutMs,
      svgMs: rendered.timings.svgMs,
      domMs: Math.round(performance.now() - domStarted),
      cached: false,
    },
  });
  return r;
}

function postRibbonPosition(page: number, visible: { first: number; last: number } | null, force = false) {
  if (!visible) return;
  const maxLeft = Math.max(0, (ribbon?.widthPx ?? 0) - requireLayout().widthPx);
  const atStart = window.scrollX <= 2;
  const atEnd = window.scrollX >= maxLeft - 2;
  const key = (visible.first * 100000 + visible.last * 10 + (page % 10)) * 4 + (atStart ? 1 : 0) + (atEnd ? 2 : 0);
  if (!force && key === lastPosition) return;
  lastPosition = key;
  post({
    type: 'position',
    page,
    pageCount: measureCount,
    firstMeasure: visible.first,
    lastMeasure: visible.last,
    atStart,
    atEnd,
  });
}

/** Ближайший к экрану ненарисованный кусок: вперёд раньше, чем назад. */
function nextWantedChunk(r: Ribbon): number | undefined {
  const width = requireLayout().widthPx;
  const x = window.scrollX;
  const from = x - width * 1.5;
  const to = x + width * 3;
  const focus = x + width / 2;
  let best: number | undefined;
  let bestDistance = Infinity;
  r.chunks.forEach((chunk, i) => {
    if (chunk.drawn || chunk.left + chunk.width < from || chunk.left > to) return;
    const middle = chunk.left + chunk.width / 2;
    const distance = middle >= focus ? middle - focus : (focus - middle) * 1.5;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}

/** Дорисовываем куски вокруг экрана в простое; новое сообщение прерывает. */
function scheduleRibbonWork() {
  const mine = epoch;
  const step = () => {
    if (mine !== epoch || pending > 0 || !ribbon) return;
    const next = nextWantedChunk(ribbon);
    if (next === undefined) return;
    try {
      drawChunk(ribbon, next);
    } catch {
      return;
    }
    setTimeout(step, 0);
  };
  setTimeout(step, 30);
}

/** «Лента»: прокрутить так, чтобы такт index оказался у левого края. */
function scrollRibbonTo(index: number) {
  const r = ensureRibbon();
  const width = requireLayout().widthPx;
  const left = scrollLeftForMeasure(index, r.bars, r.widthPx, width);
  ensureChunks(r, left, left + width);
  // Плавно — только на близкое расстояние: по пути далёкие куски ещё не нарисованы.
  const near = Math.abs(left - window.scrollX) <= width * 2;
  const smooth = layout?.reduceMotion !== true && r.current >= 0 && near;
  r.current = 0;
  window.scrollTo({ left, top: 0, behavior: smooth ? 'smooth' : 'auto' });
  postRibbonScroll(true);
  scheduleRibbonWork();
}

// ── «Лента»: плавная прокрутка, пока в приложении удерживается кнопка ──

/** Скорость при удержании: около 0,9 такта в секунду, но не меньше 0,3 и не больше 0,7 ширины экрана в секунду. */
const AUTO_BARS_PER_SECOND = 0.9;
/** Если за это время не пришло подтверждение «держу», лента сама тормозит (касание могло оборваться). */
const AUTO_BEAT_TIMEOUT_MS = 280;

const auto = { target: 0 as -1 | 0 | 1, x: 0, v: 0, last: 0, beat: 0, frame: 0 };

function resetAuto() {
  auto.target = 0;
  auto.v = 0;
  if (auto.frame) cancelAnimationFrame(auto.frame);
  auto.frame = 0;
}

function autoFrame(now: number) {
  auto.frame = 0;
  const r = ribbon;
  if (!r || layout?.mode !== 'ribbon') {
    auto.v = 0;
    return;
  }
  const width = requireLayout().widthPx;
  const dt = Math.min(64, now - auto.last);
  auto.last = now;
  if (auto.target !== 0 && now - auto.beat > AUTO_BEAT_TIMEOUT_MS) auto.target = 0;
  // Ленту сдвинули пальцем — продолжаем от её настоящего места.
  if (Math.abs(window.scrollX - auto.x) > 3) auto.x = window.scrollX;
  const next = autoScrollStep(
    { x: auto.x, v: auto.v },
    auto.target,
    dt,
    Math.min(width * 0.7, Math.max(width * 0.3, (ribbonChunkWidth(requireLayout()) / CHUNK_MEASURES) * AUTO_BARS_PER_SECOND)),
    Math.max(0, r.widthPx - width),
  );
  auto.x = next.x;
  auto.v = next.v;
  if (next.x !== window.scrollX) window.scrollTo(next.x, 0);
  // Браузер не пустил дальше (край документа): едем в никуда — останавливаемся.
  if (next.v !== 0 && Math.abs(window.scrollX - next.x) > 2) {
    auto.v = 0;
    auto.target = 0;
    return;
  }
  if (next.stopped && auto.target === 0) return;
  if (next.stopped) auto.target = 0; // упёрлись в край
  auto.frame = requestAnimationFrame(autoFrame);
}

function autoScroll(direction: -1 | 0 | 1) {
  if (layout?.mode !== 'ribbon' || !ribbon) return;
  auto.target = direction;
  if (direction === 0) return;
  auto.beat = performance.now();
  if (!auto.frame) {
    auto.last = auto.beat;
    auto.x = window.scrollX;
    auto.frame = requestAnimationFrame(autoFrame);
  }
}

// Ленту схватили пальцем — своя прокрутка прекращается сразу.
window.addEventListener(
  'touchstart',
  () => {
    auto.target = 0;
    auto.v = 0;
  },
  { passive: true },
);

/** Какие такты видны при текущей горизонтальной прокрутке ленты. */
function postRibbonScroll(force = false) {
  if (!ribbon) return;
  const width = requireLayout().widthPx;
  const visible = visibleBars(ribbon.bars, window.scrollX, window.scrollX + width);
  postRibbonPosition(visible?.first ?? 0, visible, force);
}

function handle(message: HostToViewMessage) {
  switch (message.type) {
    case 'load': {
      const tk = requireToolkit();
      const loadStarted = performance.now();
      tk.setOptions(PRACTICE_LOAD_OPTIONS);
      if (!tk.loadData(prepareMusicXml(message.musicXml))) throw new Error('Verovio не смог загрузить MusicXML');
      const measures = readMeasures(message.musicXml);
      practice.clear();
      // Индекс для практики — до раскладки: после выбора тактов timemap Verovio неполный (practice-score.ts).
      const practiceStarted = performance.now();
      const index = message.practice ? readPracticeIndex(tk, measures) : null;
      const practiceMs = Math.round(performance.now() - practiceStarted);
      practice.setMeasureIds(index?.measureIds ?? []);
      measureInfos = measures;
      measureCount = measures.length;
      metrics = undefined;
      epoch++;
      cache.clear();
      currentPage = 0;
      resetView();
      if (layout) layoutFor(tk, layout);
      post({ type: 'loaded', measureCount, measures, loadMs: Math.round(performance.now() - loadStarted) });
      if (index) post({ type: 'practiceScore', score: index.score, ms: practiceMs });
      return;
    }
    case 'setLayout': {
      const tk = requireToolkit();
      if (!(message.widthPx > 0)) throw new Error(`Некорректная ширина ${message.widthPx}`);
      const orientation = message.orientation ?? 'horizontal';
      const flip = message.flip ?? 'pages';
      const requested = { scale: message.scale ?? DEFAULT_SCALE, heightPx: message.heightPx };
      layout = {
        widthPx: message.widthPx,
        scale: requested.scale,
        perScreen: message.perScreen,
        density: message.perScreen,
        orientation,
        flip,
        mode: viewModeFor(orientation, flip),
        reduceMotion: message.reduceMotion === true,
        requested,
        align: null,
      };
      epoch++;
      cache.clear();
      resetView();
      document.documentElement.dataset.mode = layout.mode;
      practice.setReduceMotion(layout.reduceMotion);
      layoutFor(tk, layout);
      return;
    }
    case 'goToPage':
      switch (requireLayout().mode) {
        case 'column':
          showLine(message.page);
          break;
        case 'ribbon':
          scrollRibbonTo(message.page); // у ленты нет страниц: page здесь — такт
          break;
        default:
          show(message.page);
      }
      return;
    case 'autoScroll':
      autoScroll(message.direction);
      return;
    case 'goToMeasure': {
      const current = requireLayout();
      const last = Math.max(0, measureCount - 1);
      const index = Math.min(Math.max(0, Math.trunc(message.index)), last);
      switch (current.mode) {
        case 'column':
          showLine(pageForMeasure(index, measureCount, current.perScreen));
          break;
        case 'ribbon':
          scrollRibbonTo(index);
          break;
        default:
          show(pageForMeasure(index, measureCount, current.perScreen));
      }
      return;
    }
    case 'setPractice':
      practice.setOn(message.on);
      return;
    case 'practiceCursor':
      practice.cursor(message.ids, message.taken);
      return;
    case 'practiceHit':
      practice.hit(message.ids);
      return;
    case 'practiceMiss':
      practice.miss(message.ids, message.ghost);
      return;
    case 'practiceClear':
      practice.clear();
      return;
    default:
      throw new Error(`Not implemented: ${message.type}`);
  }
}

installFonts();
installPracticeStyles();

// Режим практики: тап по нотам — такт и нота под пальцем; куда ставить курсор, решает экран.
document.addEventListener('click', (e) => {
  if (!practice.isOn()) return;
  const hit = practice.hitTest(e.clientX, e.clientY);
  if (hit) post({ type: 'tap', ...hit });
});

// Очередь начинается с загрузки WASM: сообщения, пришедшие раньше, ждут её конца и идут строго по порядку.
let queue: Promise<void> = createVerovioModule()
  .then((module) => {
    toolkit = new VerovioToolkit(module);
    post({ type: 'ready', verovioVersion: toolkit.getVersion() });
  })
  .catch((err: unknown) => {
    post({ type: 'error', message: `Verovio не загрузился: ${err instanceof Error ? err.message : String(err)}` });
  });

const onMessage = (e: Event) => {
  const data = (e as MessageEvent<unknown>).data;
  // Сообщения протокола — всегда JSON-строка; остальное (расширения браузера и т. п.) не наше.
  if (typeof data !== 'string') return;
  pending++;
  queue = queue.then(() => {
    try {
      handle(JSON.parse(data) as HostToViewMessage);
    } catch (err) {
      post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      pending--;
    }
  });
};
// react-native-webview доставляет сообщения на document (Android) и window (iOS)
window.addEventListener('message', onMessage);
document.addEventListener('message', onMessage);
