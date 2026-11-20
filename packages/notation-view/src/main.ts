/**
 * Точка входа бандла WebView: Verovio рисует страницы по сообщениям моста (src/protocol.ts).
 * Страницы листаются по 1–2 такта (src/paging.ts); соседние страницы рисуются заранее.
 */
import { readMeasures } from '@piano/score-core';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { pageCount, pageRange, type PerScreen } from './paging';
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
      if (layout) applyLayout(tk, layout);
      post({ type: 'loaded', measureCount, measures, loadMs: Math.round(performance.now() - loadStarted) });
      return;
    }
    case 'setLayout': {
      const tk = requireToolkit();
      if (!(message.widthPx > 0)) throw new Error(`Некорректная ширина ${message.widthPx}`);
      layout = { widthPx: message.widthPx, scale: message.scale, perScreen: message.perScreen };
      epoch++;
      cache.clear();
      applyLayout(tk, layout);
      return;
    }
    case 'goToPage':
      show(message.page);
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
