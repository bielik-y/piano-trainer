import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { loadNotationBundle, type NotationBundle } from './bundle';
import type { HostToViewMessage, ViewToHostMessage } from './bridge';

export type NotationViewHandle = {
  /** Отправить сообщение в iframe. До сообщения ready сообщения копятся и уходят по порядку. */
  post(message: HostToViewMessage): void;
};

type Props = {
  ref?: Ref<NotationViewHandle>;
  /** Сообщения бандла нот, включая ready и error. */
  onMessage: (message: ViewToHostMessage) => void;
  /** Бандл не открылся: нужен перезапуск (remount) компонента. */
  onFailure: (reason: string) => void;
  /** Подготовка бандла закончена: сколько она заняла. */
  onBundleLoaded?: (bundle: NotationBundle) => void;
  /** Содержимое прокручивается пальцем (вертикальный режим). */
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Веб-версия NotationView: тот же бандл Verovio (packages/notation-view), но в iframe, а мост —
 * window.postMessage с тем же протоколом (protocol.ts). Только рисует; решения принимает экран.
 */
export function NotationView({ ref, onMessage, onFailure, onBundleLoaded, scroll = false, style }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const queue = useRef<HostToViewMessage[]>([]);
  const [bundle, setBundle] = useState<NotationBundle | null>(null);

  // Колбэки держим в ref: родитель может менять их каждый рендер, а мост — нет.
  const handlers = useRef({ onMessage, onFailure, onBundleLoaded });
  handlers.current = { onMessage, onFailure, onBundleLoaded };

  const send = (message: HostToViewMessage) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(message), '*');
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

  useEffect(() => {
    const handleMessage = (event: MessageEvent<unknown>) => {
      // Только сообщения своего iframe: на странице их может быть несколько.
      if (event.source !== frame.current?.contentWindow || typeof event.data !== 'string') return;
      let message: ViewToHostMessage;
      try {
        message = JSON.parse(event.data) as ViewToHostMessage;
      } catch {
        return;
      }
      if (message.type === 'ready') {
        ready.current = true;
        for (const queued of queue.current.splice(0)) send(queued);
      }
      handlers.current.onMessage(message);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  if (!bundle) return null;

  return (
    <View style={[{ backgroundColor: 'transparent', overflow: 'hidden' }, style]}>
      <iframe
        ref={frame}
        src={bundle.uri}
        title="Ноты"
        scrolling={scroll ? 'yes' : 'no'}
        onError={() => handlers.current.onFailure('Не удалось открыть экран нот')}
        style={{ border: 0, width: '100%', height: '100%', background: 'transparent' }}
      />
    </View>
  );
}
