/**
 * Точка входа бандла WebView: Verovio рисует страницы по сообщениям моста (src/protocol.ts).
 * Горизонтально: страницы по 1–2 такта (src/paging.ts), соседние рисуются заранее.
 * Вертикально: колонка строк по 1–2 такта, строки рисуются по мере прокрутки.
 */
import { readMeasures } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { pageCount, pageRange, type Orientation, type PerScreen } from './paging';
import type { HostToViewMessage, RenderedTimings, ViewToHostMessage } from './protocol';
import { applyLayout, prepareMusicXml, renderMeasures, type Layout } from './render';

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
  perScreen: PerScreen;
  orientation: Orientation;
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

  const target = document.getElementById('score');
  if (!target) throw new Error('Нет контейнера #score');
  const domStarted = performance.now();
  target.classList.remove('page-in');
  target.innerHTML = entry.svg;
  const heightPx = Math.ceil(target.getBoundingClientRect().height);
  target.classList.add('page-in'); // анимация проявления запускается заново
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
  return layout?.orientation === 'vertical';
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
    if (!isVertical() || !column || scrollFrame) return;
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
  lastPosition = -1;
  const target = scoreElement();
  target.innerHTML = '';
  target.classList.remove('page-in');
  window.scrollTo(0, 0);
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
      layout = {
        widthPx: message.widthPx,
        scale: message.scale,
        perScreen: message.perScreen,
        orientation: message.orientation ?? 'horizontal',
      };
      epoch++;
      cache.clear();
      resetView();
      document.documentElement.dataset.mode = layout.orientation;
      applyLayout(tk, layout);
      return;
    }
    case 'goToPage':
      if (isVertical()) showLine(message.page);
      else show(message.page);
      return;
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
