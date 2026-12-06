import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { cx } from './cx';
import s from './overlays.module.css';

export type ToastAction = { label: string; onPress: () => void };
type Show = (message: string, action?: ToastAction, durationMs?: number) => void;

/** Длительности из apps/mobile: 2,4 с, с действием («Отменить») — 4,5 с, как у мягкого удаления. */
export const TOAST_MS = 2400;
export const TOAST_ACTION_MS = 4500;
const EXIT_MS = 300;

const ToastContext = createContext<Show>(() => {});

/** Короткое сообщение внизу экрана. Новое заменяет предыдущее. */
export function useToast(): Show {
  return useContext(ToastContext);
}

type Toast = { id: number; message: string; action?: ToastAction; leaving: boolean };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const hide = useCallback(() => {
    clear();
    setToast((t) => (t ? { ...t, leaving: true } : t));
    timers.current.push(setTimeout(() => setToast(null), EXIT_MS));
  }, []);

  const show = useCallback<Show>(
    (message, action, durationMs) => {
      clear();
      setToast({ id: Date.now(), message, action, leaving: false });
      timers.current.push(setTimeout(hide, durationMs ?? (action ? TOAST_ACTION_MS : TOAST_MS)));
    },
    [hide],
  );

  useEffect(() => clear, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {createPortal(
        <div className={s.toastWrap} aria-live="polite">
          {toast ? (
            <div key={toast.id} className={cx(s.toast, toast.leaving && s.toastOut)} role="status">
              <span>{toast.message}</span>
              {toast.action ? (
                <button
                  type="button"
                  className={s.toastAction}
                  onClick={() => {
                    toast.action?.onPress();
                    hide();
                  }}
                >
                  {toast.action.label}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
