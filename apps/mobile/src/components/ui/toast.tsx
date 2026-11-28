import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { caps, colors, fonts } from '@/theme/tokens';

type ToastAction = { label: string; onPress: () => void };
type Show = (message: string, action?: ToastAction, durationMs?: number) => void;

const ToastContext = createContext<Show>(() => {});

/** Короткое сообщение внизу экрана: тёмная плашка на 2,4 с; с действием («Отменить») — дольше. */
export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ message: string; action?: ToastAction; id: number } | null>(
    null,
  );
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const insets = useSafeAreaInsets();

  const show = useCallback<Show>((message, action, durationMs) => {
    clearTimeout(timer.current);
    setToast({ message, action, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), durationMs ?? (action ? 4500 : 2400));
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={FadeInDown.duration(300)}
          exiting={FadeOutDown.duration(300)}
          pointerEvents="box-none"
          accessibilityLiveRegion="polite"
          style={[styles.wrap, { bottom: insets.bottom + 110 }]}
        >
          <View style={styles.toast} pointerEvents={toast.action ? 'auto' : 'none'}>
            <Text style={styles.text}>{toast.message}</Text>
            {toast.action ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  clearTimeout(timer.current);
                  toast.action?.onPress();
                  setToast(null);
                }}
                style={styles.action}
              >
                <Text style={styles.actionText}>{toast.action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 52,
    maxWidth: 380,
    paddingVertical: 10,
    paddingLeft: 18,
    paddingRight: 8,
    borderRadius: 18,
    backgroundColor: colors.ink,
    boxShadow: '0px 12px 28px rgba(20,20,20,0.25)',
  },
  text: { flexShrink: 1, color: '#fff', fontFamily: fonts.medium, fontSize: 14, paddingRight: 10 },
  action: { height: 40, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center' },
  actionText: { ...caps(11, 0.2), fontFamily: fonts.bold, color: '#9DB4F5' },
});
