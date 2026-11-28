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

import { colors } from '@/theme/tokens';

const EASE = Easing.bezier(0.2, 0.9, 0.2, 1);
const WIDTH = 340;
const HIDDEN = WIDTH + 80;

type Props = { open: boolean; onClose: () => void; label: string; children: React.ReactNode };

/**
 * Правая панель горизонтальных «Нот»: молочная, 340 pt, скругление 28, внутри безопасной зоны.
 * Закрывается тапом по затемнению, свайпом вправо (за полоску слева или по панели) или из кода.
 */
export function SidePanel({ open, onClose, label, children }: Props) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(open);
  const x = useSharedValue(HIDDEN);
  const scrim = useSharedValue(0);

  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (open) {
      x.value = withTiming(0, { duration: 500, easing: EASE });
      scrim.value = withTiming(1, { duration: 350 });
    } else {
      scrim.value = withTiming(0, { duration: 300 });
      x.value = withTiming(HIDDEN, { duration: 400, easing: EASE }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [open, mounted, x, scrim]);

  const pan = Gesture.Pan()
    .activeOffsetX(10)
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      x.value = Math.max(0, e.translationX);
    })
    .onEnd((e) => {
      if (e.translationX > 80 || e.velocityX > 700) runOnJS(onClose)();
      else x.value = withTiming(0, { duration: 300, easing: EASE });
    });

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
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
            style={[
              styles.panel,
              {
                marginTop: Math.max(insets.top, 10),
                marginBottom: Math.max(insets.bottom, 10) + 2,
                marginRight: Math.max(insets.right, 10),
              },
              panelStyle,
            ]}
          >
            <View style={styles.grip} accessibilityElementsHidden>
              <View style={styles.gripBar} />
            </View>
            <View style={{ flex: 1 }}>{children}</View>
          </Animated.View>
        </GestureDetector>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(40,32,20,0.16)' },
  anchor: { flex: 1, alignItems: 'flex-end' },
  panel: {
    flex: 1,
    width: WIDTH,
    flexDirection: 'row',
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: colors.bg,
    boxShadow: '-14px 0px 40px rgba(120,105,85,0.25)',
  },
  grip: { width: 20, alignItems: 'center', justifyContent: 'center' },
  gripBar: { width: 5, height: 40, borderRadius: 3, backgroundColor: 'rgba(60,50,35,0.2)' },
});
