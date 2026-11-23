/**
 * Протокол моста React Native ⇄ WebView (Verovio).
 * Импортируется обеими сторонами: apps/mobile (services/notation) и этим бандлом.
 * См. docs/ARCHITECTURE.md §6.5.
 */
import type { MeasureInfo, Staff } from '@piano/score-core';
import type { Orientation, PerScreen } from './paging';

/** Из чего сложилось время показа страницы (для замеров на телефоне). */
export interface RenderedTimings {
  /** Verovio раскладывает такты (select + redoLayout); 0 для страницы из кэша. */
  layoutMs: number;
  /** Verovio строит SVG; 0 для страницы из кэша. */
  svgMs: number;
  /** Браузер вставляет SVG и считает высоту. */
  domMs: number;
  /** Страница была нарисована заранее. */
  cached: boolean;
}

export type HighlightState = 'correct' | 'wrong' | 'missed' | 'cursor';

/** RN → WebView */
export type HostToViewMessage =
  | { type: 'load'; musicXml: string }
  /**
   * Раскладка нот: ширина виджета, масштаб Verovio (по умолчанию 50), сколько тактов на странице (строке)
   * и режим. horizontal — по одной странице, WebView по высоте ровно с нотами; vertical — колонка строк,
   * WebView занимает отведённую высоту и прокручивается сам. Сбрасывает кэш и колонку.
   * Саму страницу рисует следующий goToPage.
   */
  | { type: 'setLayout'; widthPx: number; scale?: number; perScreen: PerScreen; orientation?: Orientation }
  /**
   * Показать страницу page (с 0) текущей раскладки; ответ — rendered и position.
   * В вертикальном режиме страница — строка колонки: прокручивает её к верху экрана.
   */
  | { type: 'goToPage'; page: number }
  | { type: 'showRange'; fromMeasure: number; toMeasure: number; staves: Staff[] }
  | { type: 'showAll'; staves: Staff[] }
  | { type: 'highlight'; ids: string[]; state: HighlightState }
  | { type: 'clearHighlights' }
  | { type: 'setTheme'; theme: 'light' | 'dark' };

/** WebView → RN */
export type ViewToHostMessage =
  | { type: 'ready'; verovioVersion: string }
  /**
   * measures — номер и размер каждого такта: из них шапка экрана берёт «Такт 5» и «4/4».
   * loadMs — сколько Verovio разбирал MusicXML (для замеров на телефоне).
   */
  | { type: 'loaded'; measureCount: number; measures: MeasureInfo[]; loadMs: number }
  /**
   * Страница показана. heightPx — высота нот при текущей ширине: по ней RN задаёт высоту WebView.
   * renderMs — сколько заняло показать страницу (из кэша — почти ноль); timings — из чего оно сложилось.
   */
  | {
      type: 'rendered';
      fromMeasure: number;
      toMeasure: number;
      renderMs: number;
      heightPx: number;
      timings: RenderedTimings;
    }
  /**
   * Какие такты теперь на экране. В горизонтальном режиме это подтверждение, в вертикальном — главный источник:
   * пользователь прокручивает сам, page — верхняя видимая строка.
   */
  | { type: 'position'; page: number; pageCount: number; firstMeasure: number; lastMeasure: number }
  | { type: 'error'; message: string };
