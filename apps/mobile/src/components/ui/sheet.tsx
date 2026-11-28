import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, shadows } from '@/theme/tokens';

const EASE = Easing.bezier(0.2, 0.9, 0.2, 1);
const HIDDEN = 900;

type Props = { open: boolean; onClose: () => void; label: string; children: React.ReactNode };

/**
 * Шторка «Мягкого звука»: тёплое затемнение, молочная панель на всю ширину со скруглением 32 сверху,
 * въезжает снизу; закрывается тапом по затемнению, свайпом вниз или из кода (open = false).
 * Низ содержимого — над полоской «домой» (safe area + 12).
 */
export function Sheet({ open, onClose, label, children }: Props) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(open);
  const y = useSharedValue(HIDDEN);
  const scrim = useSharedValue(0);

  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      y.value = withTiming(0, { duration: 550, easing: EASE });
      scrim.value = withTiming(1, { duration: 400 });
    } else {
      scrim.value = withTiming(0, { duration: 350 });
      y.value = withTiming(HIDDEN, { duration: 450, easing: EASE }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [open, mounted, y, scrim]);

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((e) => {
      y.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 800) runOnJS(onClose)();
      else y.value = withTiming(0, { duration: 300, easing: EASE });
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: scrim.value }));

  if (!mounted) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, scrimStyle]}>
        <Pressable
          accessibilityLabel="Закрыть"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, styles.scrim]}
        />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.anchor}
        pointerEvents="box-none"
      >
        <GestureDetector gesture={pan}>
          <Animated.View
            accessibilityViewIsModal
            accessibilityLabel={label}
            style={[styles.sheet, { paddingBottom: insets.bottom + 12 }, sheetStyle]}
          >
            <View style={styles.handle} />
            {children}
          </Animated.View>
        </GestureDetector>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(40,32,20,0.18)' },
  anchor: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    backgroundColor: colors.bg,
    paddingTop: 10,
    paddingHorizontal: 18,
    ...shadows.sheet,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(60,50,35,0.2)',
    alignSelf: 'center',
    marginBottom: 14,
  },
});
