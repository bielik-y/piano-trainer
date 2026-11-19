/**
 * Протокол моста React Native ⇄ WebView (Verovio).
 * Импортируется обеими сторонами: apps/mobile (services/notation) и этим бандлом.
 * См. docs/ARCHITECTURE.md §6.5.
 */
import type { MeasureInfo, Staff } from '@piano/score-core';

export type HighlightState = 'correct' | 'wrong' | 'missed' | 'cursor';

/** RN → WebView */
export type HostToViewMessage =
  | { type: 'load'; musicXml: string }
  /**
   * Нарисовать такты fromMeasure…toMeasure (индексы MeasureInfo.index с 0, включительно)
   * на ширину widthPx. scale — масштаб Verovio (по умолчанию 50: горизонтальный режим).
   * Временное сообщение дня 1 (docs/NOTES_SCREEN_PLAN.md §6): позже его заменят setLayout/goToPage.
   */
  | { type: 'render'; fromMeasure: number; toMeasure: number; widthPx: number; scale?: number }
  | { type: 'showRange'; fromMeasure: number; toMeasure: number; staves: Staff[] }
  | { type: 'showAll'; staves: Staff[] }
  | { type: 'highlight'; ids: string[]; state: HighlightState }
  | { type: 'clearHighlights' }
  | { type: 'setTheme'; theme: 'light' | 'dark' };

/** WebView → RN */
export type ViewToHostMessage =
  | { type: 'ready'; verovioVersion: string }
  /** measures — номер и размер каждого такта: из них шапка экрана берёт «Такт 5» и «4/4». */
  | { type: 'loaded'; measureCount: number; measures: MeasureInfo[] }
  /** heightPx — высота нарисованных нот при ширине widthPx: по ней RN задаёт высоту WebView. */
  | { type: 'rendered'; fromMeasure: number; toMeasure: number; renderMs: number; heightPx: number }
  | { type: 'error'; message: string };
