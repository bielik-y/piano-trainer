/**
 * Мост с WebView нотного стана. Протокол общий с packages/notation-view.
 * Реализация: bundle.ts (файл бандла из ассетов) и notation-view.tsx (WebView + очередь сообщений).
 */
export type { HighlightState, HostToViewMessage, ViewToHostMessage } from '@piano/notation-view/protocol';
