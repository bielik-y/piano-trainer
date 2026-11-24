/**
 * Точка входа бандла WebView: Verovio рисует страницы по сообщениям моста (src/protocol.ts).
 * Четыре режима (ViewMode в src/paging.ts):
 * pages — страницы по 1–2 такта, соседние рисуются заранее, смена страницы сдвигом 550 мс;
 * column — вертикальная колонка строк, строки рисуются по мере прокрутки;
 * window — вся пьеса лентой, окна по 1,5 такта с закреплённым ключом (src/ribbon.ts);
 * ribbon — та же лента со свободной горизонтальной прокруткой.
 */
import { readMeasures } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import {
  effectivePerScreen,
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
import {
  isPinnedVisible,
  scrollLeftForMeasure,
  visibleBars,
  visibleInWindow,
  windowCount,
  windowForMeasure,
  windowLeft,
  type Bar,
} from './ribbon';
import type { HostToViewMessage, RenderedTimings, ViewToHostMessage } from './protocol';
import {
  DEFAULT_SCALE,
  applyLayout,
  fixPageHeight,
  removeSideMargins,
  prepareMusicXml,
  renderMeasures,
  type Layout,
} from './render';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(data: string): void };
  }
}

function post(message: ViewToHostMessage) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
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
}

interface CachedPage {
  svg: string;
  layoutMs: number;
  svgMs: number;
}

let toolkit: VerovioToolkit | null = null;
let measureCount = 0;
let layout: PageLayout | null = null;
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
  const heightPx = placePage(entry.svg, Math.sign(page - currentPage));
  const domMs = Math.round(performance.now() - domStarted);

  currentPage = page;
  const range = pageRange(page, measureCount, perScreen);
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
  el.style.height = 'auto';
  const heightPx = Math.ceil(el.getBoundingClientRect().height);
  el.style.height = `${heightPx}px`; // фиксируем: после освобождения SVG высота остаётся
  el.dataset.drawn = '1';
  delete el.dataset.evicted;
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
function placePage(svg: string, direction: number): number {
  const target = scoreElement();
  finishSlide();
  const prev = target.querySelector<HTMLElement>(':scope > .pg');
  const next = document.createElement('div');
  next.className = 'pg';
  next.innerHTML = svg;
  const reduce = layout?.reduceMotion === true;
  if (!prev || direction === 0 || reduce || typeof next.animate !== 'function') {
    target.replaceChildren(next);
    if (!reduce && !prev) next.classList.add('page-in'); // первая страница просто проявляется
    return Math.ceil(next.getBoundingClientRect().height);
  }
  prev.style.cssText = 'position:absolute;top:0;left:0;width:100%';
  target.appendChild(next);
  const heightPx = Math.ceil(next.getBoundingClientRect().height);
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

// ───────────────────── лента: «1,5 такта» (окна) и «Лента» (прокрутка) ─────────────────────
//
// Лента — вся пьеса слева направо из кусков по CHUNK_MEASURES тактов. Каждый кусок рисуется страницей шириной
// в две ширины окна (Verovio растягивает такты на всю страницу), поэтому в окне помещается около 1,5 такта,
// как бы плотно ни была написана пьеса. Кусок рисуется, когда подходит к экрану; пока не нарисован — пустое место
// ожидаемой ширины. У кусков после первого повторный ключ, знаки и размер обрезаются, ноты продолжаются сплошной
// строкой. Нотоносцы всех кусков на одной высоте (fixPageHeight).

const CHUNK_MEASURES = 3;
/** Зазор между закреплённой колонкой и первой нотой, px. */
const PIN_GAP = 6;
/** Зазор между местом обрезки куска и его первой нотой, px (примерно как от тактовой черты до ноты). */
const CROP_GAP = 14;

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
  pin: HTMLElement | null;
  chunks: Chunk[];
  /** Положение каждого такта; у ненарисованных кусков оценка, у нарисованных — по браузеру. */
  bars: Bar[];
  widthPx: number;
  heightPx: number;
  /** Высота первой линии нотоносца в первом куске: по ней выравниваются остальные. */
  staffTop: number;
  pinned: number;
  windows: number;
  current: number;
  left: number;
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
  svgEl.style.width = `${current.widthPx * 2}px`;
  svgEl.style.height = `${r.heightPx}px`;
  svgEl.style.maxWidth = 'none';
  if (index > 0) {
    // Первые ключ, знаки и размер куска уже нарисованы закреплённой колонкой или предыдущим куском.
    const layer = chunk.el.querySelector('g.measure g.layer');
    const box = svgEl.getBoundingClientRect();
    const crop = layer ? Math.max(0, Math.round(layer.getBoundingClientRect().left - box.left - CROP_GAP)) : 0;
    svgEl.style.marginLeft = `${-crop}px`;
  }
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
  chunk.drawn = true;
  return timings;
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

  // Первый кусок: раскладка на две ширины окна, высота подгоняется под ноты.
  applyLayout(tk, { widthPx: width * 2, scale: current.scale });
  removeSideMargins(tk);
  const first = document.createElement('div');
  first.className = 'rb-chunk';
  first.style.left = '0px';
  first.style.width = `${width * 2}px`;
  strip.appendChild(first);
  const lastOfFirst = Math.min(CHUNK_MEASURES, measureCount) - 1;
  const rendered = renderMeasures(tk, 0, lastOfFirst);
  const domStarted = performance.now();
  first.innerHTML = rendered.svg;
  const svgEl = first.querySelector<SVGSVGElement>(':scope > svg');
  if (!svgEl) throw new Error('Verovio не вернул SVG ленты');
  svgEl.style.width = `${width * 2}px`;
  svgEl.style.maxWidth = 'none';
  const heightPx = Math.ceil(svgEl.getBoundingClientRect().height);
  svgEl.style.height = `${heightPx}px`;
  // Остальные куски — той же высоты, иначе нотоносцы окажутся на разном уровне.
  fixPageHeight(tk, svgEl.viewBox.baseVal.height);

  const origin = first.getBoundingClientRect().left;
  const topLine = first.querySelector('g.staff > path');
  const staffTop = topLine ? Math.round(topLine.getBoundingClientRect().top - first.getBoundingClientRect().top) : 0;
  const layer = first.querySelector('g.measure g.layer');
  const header = layer ? Math.max(0, Math.round(layer.getBoundingClientRect().left - origin)) : 0;
  const crop = Math.max(0, header - CROP_GAP);
  const chunkWidth = width * 2 - crop;

  const chunks: Chunk[] = [];
  for (let i = 0; i < count; i++) {
    const firstMeasure = i * CHUNK_MEASURES;
    const lastMeasure = Math.min(firstMeasure + CHUNK_MEASURES, measureCount) - 1;
    const el = i === 0 ? first : document.createElement('div');
    const left = i === 0 ? 0 : width * 2 + (i - 1) * chunkWidth;
    const w = i === 0 ? width * 2 : chunkWidth;
    if (i > 0) {
      el.className = 'rb-chunk';
      el.style.left = `${left}px`;
      el.style.width = `${w}px`;
      strip.appendChild(el);
    }
    el.style.height = `${heightPx}px`;
    chunks.push({ first: firstMeasure, last: lastMeasure, el, left, width: w, drawn: false });
  }
  const widthPx = count === 0 ? 0 : width * 2 + (count - 1) * chunkWidth;
  strip.style.width = `${widthPx}px`;
  strip.style.height = `${heightPx}px`;
  view.style.height = `${heightPx}px`;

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

  // Закреплённая колонка (только «1,5 такта»): начало первой системы до первой ноты.
  let pinned = 0;
  let pin: HTMLElement | null = null;
  const inner = svgEl.querySelector('svg.definition-scale');
  if (current.mode === 'window' && inner && header - PIN_GAP > 20 && header - PIN_GAP < width / 2) {
    pinned = header - PIN_GAP;
    inner.setAttribute('id', 'rb-inner');
    pin = document.createElement('div');
    pin.className = 'rb-pin';
    pin.style.width = `${pinned}px`;
    pin.style.height = `${heightPx}px`;
    // Вторая «копия» первой системы без копирования DOM: <use> рисует её, обрезанную по ширине колонки.
    pin.innerHTML =
      `<svg width="${pinned}" height="${heightPx}" style="display:block;overflow:hidden">` +
      `<use href="#rb-inner" xlink:href="#rb-inner" width="${width * 2}" height="${heightPx}"></use></svg>`;
    view.appendChild(pin);
  }

  ribbon = {
    strip,
    pin,
    chunks,
    bars,
    widthPx,
    heightPx,
    staffTop,
    pinned,
    windows: windowCount(widthPx, width, pinned),
    current: -1,
    left: 0,
  };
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
  chunks[0]!.drawn = true;

  post({
    type: 'rendered',
    fromMeasure: 0,
    toMeasure: Math.max(0, measureCount - 1),
    renderMs: Math.round(performance.now() - started),
    heightPx,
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
  const key = visible.first * 100000 + visible.last * 10 + (page % 10);
  if (!force && key === lastPosition) return;
  lastPosition = key;
  post({
    type: 'position',
    page,
    pageCount: layout?.mode === 'window' ? (ribbon?.windows ?? 1) : measureCount,
    firstMeasure: visible.first,
    lastMeasure: visible.last,
  });
}

/** Ближайший к экрану ненарисованный кусок: вперёд раньше, чем назад. */
function nextWantedChunk(r: Ribbon): number | undefined {
  const width = requireLayout().widthPx;
  const x = layout?.mode === 'window' ? r.left : window.scrollX;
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

/** «1,5 такта»: показать окно k ленты; сдвиг анимируется, закреплённая колонка появляется со второго окна. */
function showWindow(k: number) {
  const r = ensureRibbon();
  const width = requireLayout().widthPx;
  const safe = Math.min(Math.max(0, Math.trunc(k)), r.windows - 1);
  const left = windowLeft(safe, r.widthPx, width, r.pinned);
  ensureChunks(r, left, left + width);
  const shown = r.current >= 0;
  if (shown && safe !== r.current && layout?.reduceMotion !== true && typeof r.strip.animate === 'function') {
    const from = new DOMMatrix(getComputedStyle(r.strip).transform).m41;
    r.strip.animate(
      [{ transform: `translate3d(${from}px,0,0)` }, { transform: `translate3d(${-left}px,0,0)` }],
      { duration: SLIDE_MS, easing: SLIDE_EASE },
    );
  }
  r.strip.style.transform = `translate3d(${-left}px,0,0)`;
  r.left = left;
  r.current = safe;
  r.pin?.classList.toggle('on', isPinnedVisible(safe));
  postRibbonPosition(safe, visibleInWindow(safe, r.bars, r.widthPx, width, r.pinned), true);
  scheduleRibbonWork();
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
      if (!tk.loadData(prepareMusicXml(message.musicXml))) throw new Error('Verovio не смог загрузить MusicXML');
      const measures = readMeasures(message.musicXml);
      measureCount = measures.length;
      epoch++;
      cache.clear();
      currentPage = 0;
      resetView();
      if (layout) applyLayout(tk, layout);
      post({ type: 'loaded', measureCount, measures, loadMs: Math.round(performance.now() - loadStarted) });
      return;
    }
    case 'setLayout': {
      const tk = requireToolkit();
      if (!(message.widthPx > 0)) throw new Error(`Некорректная ширина ${message.widthPx}`);
      const orientation = message.orientation ?? 'horizontal';
      const flip = message.flip ?? 'pages';
      layout = {
        widthPx: message.widthPx,
        scale: message.scale,
        perScreen: effectivePerScreen(message.perScreen),
        density: message.perScreen,
        orientation,
        flip,
        mode: viewModeFor(orientation, message.perScreen, flip),
        reduceMotion: message.reduceMotion === true,
      };
      epoch++;
      cache.clear();
      resetView();
      document.documentElement.dataset.mode = layout.mode;
      applyLayout(tk, layout);
      return;
    }
    case 'goToPage':
      switch (requireLayout().mode) {
        case 'column':
          showLine(message.page);
          break;
        case 'window':
          showWindow(message.page);
          break;
        case 'ribbon':
          scrollRibbonTo(message.page); // у ленты нет страниц: page здесь — такт
          break;
        default:
          show(message.page);
      }
      return;
    case 'goToMeasure': {
      const current = requireLayout();
      const last = Math.max(0, measureCount - 1);
      const index = Math.min(Math.max(0, Math.trunc(message.index)), last);
      switch (current.mode) {
        case 'column':
          showLine(pageForMeasure(index, measureCount, current.perScreen));
          break;
        case 'window': {
          const r = ensureRibbon();
          showWindow(windowForMeasure(index, r.bars, r.widthPx, current.widthPx, r.pinned));
          break;
        }
        case 'ribbon':
          scrollRibbonTo(index);
          break;
        default:
          show(pageForMeasure(index, measureCount, current.perScreen));
      }
      return;
    }
    default:
      throw new Error(`Not implemented: ${message.type}`);
  }
}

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
  const data = (e as MessageEvent<string>).data;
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
