import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { caps, colors, fonts, shadows } from '@/theme/tokens';

/** Высота зоны нажатия: полоска тонкая, попасть в неё пальцем должно быть легко. */
export const SCRUB_HEIGHT = 40;
const BAR = 3;
const LABEL_W = 76;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type Props = {
  /** Заполнение полоски: доля пьесы до конца видимых тактов. */
  fraction: number;
  /** Сколько тактов в пьесе. */
  count: number;
  /** Подпись такта по индексу (номер из нот: «0» у затакта, «12a»). */
  labelFor: (index: number) => string;
  /** Перейти к такту с этим индексом. */
  onSeek: (index: number) => void;
  /** Для VoiceOver: шаг вперёд (1) или назад (−1). */
  onStep: (direction: -1 | 1) => void;
  /** Для VoiceOver: где мы сейчас («Такты 10–12 из 92»). */
  valueText: string;
};

/**
 * Полоска прогресса по тактам, она же перемотка (горизонтальный экран «Ноты»): тап по месту на полоске
 * переносит к такту в этом месте, протяжка двигает заполнение и показывает номер такта над пальцем, ноты
 * переезжают при отпускании (иначе Verovio перерисовывал бы страницы на каждом движении).
 */
export function ProgressScrub({ fraction, count, labelFor, onSeek, onStep, valueText }: Props) {
  const width = useSharedValue(0);
  const shown = useSharedValue(clamp01(fraction));
  const dragging = useRef(false);
  const target = useRef<number | null>(null);
  const [label, setLabel] = useState<{ x: number; text: string } | null>(null);

  // Пока палец на полоске, заполнение ведёт палец; после — плавно доезжает до положения нот.
  useEffect(() => {
    if (dragging.current) return;
    shown.value = withTiming(clamp01(fraction), { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [fraction, shown]);

  const indexAt = (x: number) =>
    Math.min(count - 1, Math.max(0, Math.floor((x / Math.max(width.value, 1)) * count)));
  const follow = (x: number) => {
    if (count <= 0) return;
    const i = indexAt(x);
    target.current = i;
    shown.value = (i + 1) / count;
    setLabel({ x: Math.min(Math.max(x, 0), width.value), text: labelFor(i) });
  };

  // Pan с нулевым порогом ловит и тап, и протяжку; переход — в onFinalize, он приходит в обоих случаях.
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => {
      dragging.current = true;
      follow(e.x);
    })
    .onUpdate((e) => follow(e.x))
    .onFinalize(() => {
      dragging.current = false;
      setLabel(null);
      const i = target.current;
      target.current = null;
      if (i !== null) onSeek(i);
    });

  const fill = useAnimatedStyle(() => ({ width: `${shown.value * 100}%` }));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.zone}
        onLayout={(e) => {
          width.value = e.nativeEvent.layout.width;
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Положение в пьесе"
        accessibilityValue={{ text: valueText }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      >
        <View style={styles.bar}>
          <Animated.View style={[styles.fill, fill]} />
        </View>
        {label ? (
          <View pointerEvents="none" style={[styles.label, { left: label.x - LABEL_W / 2 }]}>
            <Text style={styles.labelCaps}>Такт</Text>
            <Text style={styles.labelNum}>{label.text}</Text>
          </View>
        ) : null}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  zone: { height: SCRUB_HEIGHT, justifyContent: 'center' },
  bar: { height: BAR, borderRadius: BAR, backgroundColor: colors.hairline, overflow: 'hidden' },
  fill: { height: BAR, minWidth: BAR, borderRadius: BAR, backgroundColor: colors.blue },
  label: {
    position: 'absolute',
    bottom: SCRUB_HEIGHT / 2 + 10,
    width: LABEL_W,
    height: 28,
    borderRadius: 999,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    ...shadows.raisedSmall,
  },
  labelCaps: { ...caps(9, 0.22), color: colors.ink3 },
  labelNum: { fontFamily: fonts.bold, fontSize: 12, color: colors.ink, fontVariant: ['tabular-nums'] },
});
