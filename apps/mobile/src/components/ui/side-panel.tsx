import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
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
const WIDTH = 352;
const HIDDEN = WIDTH + 80;

type Props = { open: boolean; onClose: () => void; label: string; children: React.ReactNode };

/**
 * Правая панель для широкого экрана (горизонтальные «Ноты»): та же стеклянная «шторка», что и снизу,
 * но въезжает справа, 352 pt, скругление 32. Закрывается тапом по скриму или из кода (open = false).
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
      x.value = withTiming(0, { duration: 550, easing: EASE });
      scrim.value = withTiming(1, { duration: 400 });
    } else {
      scrim.value = withTiming(0, { duration: 350 });
      x.value = withTiming(HIDDEN, { duration: 450, easing: EASE }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [open, mounted, x, scrim]);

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
        >
          <BlurView intensity={12} tint="light" style={StyleSheet.absoluteFill} />
        </Pressable>
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.anchor}
        pointerEvents="box-none"
      >
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={label}
          style={[
            styles.panel,
            {
              marginTop: Math.max(insets.top, 8),
              marginBottom: Math.max(insets.bottom, 8),
              marginRight: Math.max(insets.right, 8),
            },
            panelStyle,
          ]}
        >
          <BlurView intensity={80} tint="light" style={StyleSheet.absoluteFill} />
          <LinearGradient
            colors={['rgba(255,255,255,0.88)', 'rgba(244,246,251,0.94)']}
            style={StyleSheet.absoluteFill}
          />
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(20,30,60,0.2)' },
  anchor: { flex: 1, alignItems: 'flex-end' },
  panel: {
    flex: 1,
    width: WIDTH,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#fff',
    shadowColor: colors.shadow,
    shadowOpacity: 0.2,
    shadowRadius: 30,
    shadowOffset: { width: -20, height: 0 },
  },
});
