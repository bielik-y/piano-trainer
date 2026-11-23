import type { Orientation } from '@piano/notation-view/paging';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackIcon } from '@/components/icons';
import { IconButton, InkButton } from '@/components/ui/controls';
import { colors, fonts } from '@/theme/tokens';

type Props = {
  /** Режим, выбранный в настройках: просим повернуть телефон так, чтобы он ему соответствовал. */
  wanted: Orientation;
  onBack: () => void;
  onSettings: () => void;
};

/**
 * Плашка «Поверните телефон» поверх экрана «Ноты» (docs/NOTES_SCREEN_PLAN.md §2.1).
 * Закрывает ноты целиком; кнопка «Настройки» позволяет сменить режим, не поворачивая телефон.
 */
export function RotateNotice({ wanted, onBack, onSettings }: Props) {
  const insets = useSafeAreaInsets();
  const horizontal = wanted === 'horizontal';
  const title = horizontal ? 'Поверните телефон горизонтально' : 'Поверните телефон вертикально';
  const text = horizontal
    ? 'В этом режиме ноты листаются стрелками и занимают всю ширину экрана.'
    : 'В этом режиме ноты идут сверху вниз, как в PDF.';

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <BlurView intensity={28} tint="light" style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={['rgba(238,241,247,0.7)', 'rgba(214,226,255,0.88)']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.back, { top: Math.max(insets.top, 8) + 8, left: Math.max(insets.left, 8) + 8 }]}>
        <IconButton label="Назад" onPress={onBack}>
          <BackIcon size={20} />
        </IconButton>
      </View>
      <View style={styles.center}>
        <PhoneIcon toLandscape={horizontal} />
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.text}>{text}</Text>
        <InkButton label="Настройки" onPress={onSettings} />
      </View>
    </View>
  );
}

/** Телефон, который поворачивается на 90° (2,6 с, повтор). «Уменьшение движения» оставляет его неподвижным. */
function PhoneIcon({ toLandscape }: { toLandscape: boolean }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(toLandscape ? 0 : 90);

  useEffect(() => {
    const from = toLandscape ? 0 : 90;
    const to = toLandscape ? 90 : 0;
    const ease = Easing.bezier(0.45, 0, 0.25, 1);
    if (reduced) {
      cancelAnimation(turn);
      turn.value = to; // сразу показываем, как держать телефон
      return;
    }
    turn.value = from;
    turn.value = withRepeat(
      withSequence(
        withDelay(500, withTiming(to, { duration: 900, easing: ease })),
        withDelay(500, withTiming(from, { duration: 700, easing: ease })),
      ),
      -1,
    );
    return () => cancelAnimation(turn);
  }, [toLandscape, reduced, turn]);

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));

  return (
    <View style={styles.phoneBox} accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.phone, style]}>
        <View style={styles.speaker} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { position: 'absolute' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 32 },
  phoneBox: { width: 96, height: 96, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  phone: {
    width: 46,
    height: 78,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: colors.ink,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
  },
  speaker: { marginTop: 6, width: 14, height: 3, borderRadius: 2, backgroundColor: colors.ink },
  title: { fontFamily: fonts.extrabold, fontSize: 22, color: colors.ink, textAlign: 'center' },
  text: {
    maxWidth: 360,
    marginBottom: 6,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: colors.ink2,
    textAlign: 'center',
  },
});
