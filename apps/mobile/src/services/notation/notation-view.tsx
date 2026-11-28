import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { loadNotationBundle, type NotationBundle } from './bundle';
import type { HostToViewMessage, ViewToHostMessage } from './bridge';

export type NotationViewHandle = {
  /** Отправить сообщение в WebView. До сообщения ready сообщения копятся и уходят по порядку. */
  post(message: HostToViewMessage): void;
};

type Props = {
  ref?: Ref<NotationViewHandle>;
  /** Сообщения WebView, включая ready и error. */
  onMessage: (message: ViewToHostMessage) => void;
  /** Бандл не открылся или WebView упал: нужен перезапуск (remount) компонента. */
  onFailure: (reason: string) => void;
  /** Подготовка файла бандла закончена: сколько она заняла. */
  onBundleLoaded?: (bundle: NotationBundle) => void;
  /** Пальцем можно прокручивать содержимое WebView (вертикальный режим). */
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * WebView с бандлом Verovio и типизированным мостом (packages/notation-view/src/protocol.ts).
 * Только рисует; решения (какие такты показать, что в шапке) принимает экран.
 */
export function NotationView({ ref, onMessage, onFailure, onBundleLoaded, scroll = false, style }: Props) {
  // WebView<unknown>: у типов библиотеки параметр по умолчанию undefined, и пропсы превращаются в never.
  const webview = useRef<WebView<unknown>>(null);
  const ready = useRef(false);
  const queue = useRef<HostToViewMessage[]>([]);
  const [bundle, setBundle] = useState<NotationBundle | null>(null);

  // Колбэки держим в ref: родитель может менять их каждый рендер, а мост — нет.
  const handlers = useRef({ onMessage, onFailure, onBundleLoaded });
  handlers.current = { onMessage, onFailure, onBundleLoaded };

  const send = (message: HostToViewMessage) => {
    webview.current?.postMessage(JSON.stringify(message));
  };

  useImperativeHandle(ref, () => ({
    post(message) {
      if (ready.current) send(message);
      else queue.current.push(message);
    },
  }));

  useEffect(() => {
    let cancelled = false;
    loadNotationBundle().then(
      (b) => {
        if (cancelled) return;
        setBundle(b);
        handlers.current.onBundleLoaded?.(b);
      },
      (e: unknown) => {
        if (!cancelled) handlers.current.onFailure(`Не удалось подготовить экран нот: ${String(e)}`);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const handleMessage = (event: WebViewMessageEvent) => {
    let message: ViewToHostMessage;
    try {
      message = JSON.parse(event.nativeEvent.data) as ViewToHostMessage;
    } catch {
      return; // не наше сообщение
    }
    if (message.type === 'ready') {
      ready.current = true;
      for (const queued of queue.current.splice(0)) send(queued);
    }
    handlers.current.onMessage(message);
  };

  if (!bundle) return null;

  return (
    <WebView<unknown>
      ref={webview}
      source={{ uri: bundle.uri }}
      originWhitelist={['*']}
      allowFileAccess
      allowingReadAccessToURL={bundle.readAccessDir}
      javaScriptEnabled
      scrollEnabled={scroll}
      bounces={false}
      // Один жест — одна ось: лента не дрожит по вертикали, колонка строк — по горизонтали.
      directionalLockEnabled
      overScrollMode="never"
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      setSupportMultipleWindows={false}
      style={[{ backgroundColor: 'transparent' }, style]}
      onMessage={handleMessage}
      onError={(e) => handlers.current.onFailure(`WebView: ${e.nativeEvent.description}`)}
      onHttpError={(e) => handlers.current.onFailure(`WebView: HTTP ${e.nativeEvent.statusCode}`)}
      // iOS убивает веб-процесс при нехватке памяти — 8 МБ бандл с WASM тяжёлый.
      onContentProcessDidTerminate={() =>
        handlers.current.onFailure('Экран нот остановлен системой (не хватило памяти)')
      }
      onRenderProcessGone={() => handlers.current.onFailure('Экран нот остановлен системой')}
    />
  );
}
