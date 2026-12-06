import type { HostToViewMessage, ViewToHostMessage } from '@piano/notation-view/protocol';
import { useEffect, useImperativeHandle, useRef, type CSSProperties, type Ref } from 'react';

export type { HostToViewMessage, ViewToHostMessage };

export type NotationHandle = {
  /** Отправить сообщение бандлу нот. До его ready сообщения копятся и уходят по порядку. */
  post(message: HostToViewMessage): void;
};

/** Адрес бандла нот (apps/web/scripts/ensure-notation.mjs); ?v меняется вместе с содержимым. */
export const NOTATION_URL = `/notation/index.html?v=${__NOTATION_VERSION__}`;

/** Сколько ждать ready от бандла, прежде чем считать, что он не открылся. */
const READY_TIMEOUT_MS = 30_000;

type Props = {
  ref?: Ref<NotationHandle>;
  /** Сообщения бандла, включая ready и error. */
  onMessage: (message: ViewToHostMessage) => void;
  /** Бандл не открылся: нужен перезапуск (новый key у компонента). */
  onFailure: (reason: string) => void;
  /** Содержимое прокручивается само (колонка строк, лента, слишком высокая страница). */
  scroll?: boolean;
  style?: CSSProperties;
};

/**
 * Нотный стан: бандл Verovio (packages/notation-view) в iframe, мост — window.postMessage с протоколом
 * protocol.ts. Только рисует и сообщает, что нарисовал; решения принимает экран.
 */
export function NotationFrame({ ref, onMessage, onFailure, scroll = false, style }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const queue = useRef<HostToViewMessage[]>([]);

  // Колбэки в ref: родитель может менять их каждый рендер, а мост — нет.
  const handlers = useRef({ onMessage, onFailure });
  handlers.current = { onMessage, onFailure };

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
    const handle = (event: MessageEvent<unknown>) => {
      // Только сообщения своего iframe: на странице бывают и чужие (расширения, другие окна).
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
    window.addEventListener('message', handle);
    const timer = setTimeout(() => {
      if (!ready.current) handlers.current.onFailure('Не удалось открыть ноты: экран нот не ответил');
    }, READY_TIMEOUT_MS);
    return () => {
      window.removeEventListener('message', handle);
      clearTimeout(timer);
    };
  }, []);

  return (
    <iframe
      ref={frame}
      src={NOTATION_URL}
      title="Ноты"
      scrolling={scroll ? 'yes' : 'no'}
      onError={() => handlers.current.onFailure('Не удалось открыть ноты')}
      style={{ display: 'block', border: 0, width: '100%', height: '100%', background: 'transparent', ...style }}
    />
  );
}
