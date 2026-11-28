/**
 * Протокол моста React Native ⇄ WebView (Verovio).
 * Импортируется обеими сторонами: apps/mobile (services/notation) и этим бандлом.
 * См. docs/ARCHITECTURE.md §6.5.
 */
import type { MeasureInfo, Staff } from '@piano/score-core';
import type { Density, Flip, Orientation } from './paging';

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
  | {
      type: 'setLayout';
      widthPx: number;
      /**
       * Масштаб Verovio. В режимах страниц и колонки это нижняя граница: WebView подбирает масштаб под пьесу
       * (fit.ts) — самый крупный, при котором самая широкая страница помещается по ширине, а в горизонтальном
       * виде ещё и по высоте heightPx. В колонке строк и ленте — масштаб как есть.
       */
      scale?: number;
      /** Высота, в которую ноты горизонтальной страницы должны поместиться целиком, px. */
      heightPx?: number;
      /** Тактов на странице: 1–3 (вертикально — в строке). */
      perScreen: Density;
      orientation?: Orientation;
      /** ribbon — свободная горизонтальная лента вместо страниц (только горизонтально). */
      flip?: Flip;
      /** «Уменьшение движения»: страницы меняются без анимации. */
      reduceMotion?: boolean;
    }
  /**
   * Показать такт index (с 0) в текущем режиме: страницу или строку с ним, окно ленты, прокрутку ленты.
   * Ответ — position. Так экран переходит к такту и сохраняет место при смене настроек.
   */
  | { type: 'goToMeasure'; index: number }
  /**
   * Показать страницу page (с 0) текущей раскладки; ответ — rendered и position.
   * В вертикальном режиме страница — строка колонки: прокручивает её к верху экрана.
   */
  | { type: 'goToPage'; page: number }
  /**
   * «Лента»: плавная прокрутка, пока кнопка удерживается. direction ±1 — ехать (сообщение нужно повторять каждые
   * ~100 мс: без него лента сама остановится через 280 мс, если касание оборвалось), 0 — остановиться.
   */
  | { type: 'autoScroll'; direction: -1 | 0 | 1 }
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
   * Страница показана. heightPx — высота нот при текущей ширине: по ней RN задаёт высоту WebView. В режиме
   * страниц она одна на всю пьесу (станы выровнены), поэтому WebView при листании не меняет высоту.
   * renderMs — сколько заняло показать страницу (из кэша — почти ноль); timings — из чего оно сложилось.
   * scale — масштаб, которым на самом деле нарисованы ноты (после подбора под пьесу).
   */
  | {
      type: 'rendered';
      fromMeasure: number;
      toMeasure: number;
      renderMs: number;
      heightPx: number;
      scale?: number;
      timings: RenderedTimings;
    }
  /**
   * Какие такты теперь на экране. В горизонтальном режиме это подтверждение, в вертикальном — главный источник:
   * пользователь прокручивает сам, page — верхняя видимая строка.
   */
  | {
      type: 'position';
      page: number;
      pageCount: number;
      firstMeasure: number;
      lastMeasure: number;
      /** Только в «Ленте»: прокручена до самого начала или до самого конца. */
      atStart?: boolean;
      atEnd?: boolean;
    }
  | { type: 'error'; message: string };
