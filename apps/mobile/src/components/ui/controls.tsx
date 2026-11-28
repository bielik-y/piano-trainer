import { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { PlayIcon } from '@/components/icons';
import type { CardStatus } from '@/features/library/queries';
import { caps, colors, fonts, shadows } from '@/theme/tokens';

/** Нажатие с лёгким уменьшением, как :active в макете. */
export function Press({
  style,
  scale = 0.97,
  ...props
}: PressableProps & { style?: StyleProp<ViewStyle>; scale?: number }) {
  return (
    <Pressable {...props} style={({ pressed }) => [style, pressed && { transform: [{ scale }] }]} />
  );
}

/** Круглая синяя кнопка с треугольником (оставлена для совместимости). */
export function PlayButton({
  size = 44,
  label,
  onPress,
}: {
  size?: number;
  label: string;
  onPress?: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      scale={0.9}
      onPress={onPress}
      style={[styles.round, { width: size, height: size, borderRadius: size / 2 }]}
    >
      <PlayIcon size={size > 50 ? 24 : 16} />
    </Press>
  );
}

const TAG_LABELS: Record<Exclude<CardStatus, null>, string> = {
  new: 'Новое',
  digitizing: 'Оцифровка',
  failed: 'Ошибка',
};

/** Тег статуса — пилюля-капс: «Новое» — синий 10 %, «Оцифровка» — сплошной синий с пульсом, «Ошибка» — красный 10 %. */
export function Tag({ status }: { status: Exclude<CardStatus, null> }) {
  const label = TAG_LABELS[status];
  if (status === 'digitizing') {
    return (
      <View style={[styles.tag, { backgroundColor: colors.blue }]}>
        <PulseDot />
        <Text style={[styles.tagText, { color: '#fff' }]}>{label}</Text>
      </View>
    );
  }
  const isNew = status === 'new';
  return (
    <View style={[styles.tag, { backgroundColor: isNew ? colors.blueTint : colors.redTint }]}>
      <Text style={[styles.tagText, { color: isNew ? colors.blue : colors.redInk }]}>{label}</Text>
    </View>
  );
}

function PulseDot() {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.3, { duration: 600 }), -1, true);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.dot, style]} />;
}

/** Тег «2 ош.» — такты с ошибками распознавания. */
export function ErrorBadge({ count, label }: { count: number; label: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: colors.redTint }]} accessibilityLabel={label}>
      <Text style={[styles.tagText, { color: colors.redInk }]}>{count} ош.</Text>
    </View>
  );
}

/** Тонкая синяя полоса прогресса на тёплой линии. */
export function ProgressBar({ fraction, height = 3 }: { fraction: number; height?: number }) {
  const target = Math.min(1, Math.max(0, fraction));
  // Заполнение плавно доезжает до нового значения; при «Уменьшении движения» Reanimated ставит его сразу.
  const value = useSharedValue(target);
  useEffect(() => {
    value.value = withTiming(target, { duration: 420, easing: Easing.out(Easing.cubic) });
  }, [target, value]);
  const fill = useAnimatedStyle(() => ({ width: `${value.value * 100}%` }));
  return (
    <View style={[styles.bar, { height, borderRadius: height }]}>
      <Animated.View style={[styles.fill, { borderRadius: height }, fill]} />
    </View>
  );
}

/** Круглая приподнятая кнопка 44: назад, «Ещё», закрыть, настройки. */
export function IconButton({
  label,
  onPress,
  onPressIn,
  onPressOut,
  size = 44,
  disabled = false,
  children,
}: {
  label: string;
  onPress?: () => void;
  /** Касание началось и закончилось: для кнопок «удерживайте» (лента). */
  onPressIn?: () => void;
  onPressOut?: () => void;
  size?: number;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      hitSlop={6}
      scale={0.92}
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        disabled ? styles.iconOff : styles.iconBtn,
      ]}
    >
      {children}
    </Press>
  );
}

/** Большой синий круг: «Дальше» на экране нот и «+» в таб-баре. */
export function RoundButton({
  label,
  onPress,
  onPressIn,
  onPressOut,
  size = 64,
  disabled = false,
  children,
}: {
  label: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  size?: number;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      scale={0.92}
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        disabled ? styles.iconOff : styles.round,
      ]}
    >
      {children}
    </Press>
  );
}

/** Чип выбора — пилюля-капс: выбранный синий, остальные приподнятые. */
export function Chip({
  label,
  on,
  onPress,
  disabled = false,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, on ? styles.chipOn : shadows.raisedSmall, disabled && { opacity: 0.4 }]}
    >
      <Text style={[styles.chipText, { color: on ? '#fff' : colors.ink2 }]}>{label}</Text>
    </Press>
  );
}

/** Сегменты в вдавленной дорожке: выбранный — синяя пилюля. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <View
      style={[styles.seg, shadows.inset]}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Press
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: o.disabled }}
            disabled={o.disabled}
            onPress={() => onChange(o.value)}
            scale={0.97}
            style={[styles.segBtn, on && styles.segOn, o.disabled && { opacity: 0.4 }]}
          >
            <Text style={[styles.segText, { color: on ? '#fff' : colors.ink2 }]}>{o.label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

/**
 * Кнопка-пилюля с подписью капсом. primary — синяя (главное действие), plain — приподнятая (вторичное),
 * red — красная. Высота 44, у крупных кнопок шторки — 54 (size="large").
 */
export function InkButton({
  label,
  icon,
  onPress,
  disabled,
  tone = 'ink',
  size = 'regular',
  style,
}: {
  label: string;
  icon?: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  /** ink и primary — синяя, plain — приподнятая, red — красная. */
  tone?: 'ink' | 'primary' | 'red' | 'plain';
  size?: 'regular' | 'large';
  style?: StyleProp<ViewStyle>;
}) {
  const plain = tone === 'plain';
  const bg = plain ? colors.surface : tone === 'red' ? colors.red : colors.blue;
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.inkBtn,
        { height: size === 'large' ? 54 : 44, backgroundColor: bg, opacity: disabled ? 0.5 : 1 },
        plain ? shadows.raisedSmall : shadows.blue,
        style,
      ]}
    >
      {icon}
      <Text style={[styles.inkText, { color: plain ? colors.ink : '#fff' }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  round: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
    ...shadows.blueRound,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    height: 22,
    paddingHorizontal: 9,
    borderRadius: 999,
  },
  tagText: { ...caps(9, 0.2), fontFamily: fonts.bold },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#fff' },
  bar: { backgroundColor: colors.hairline, overflow: 'hidden' },
  fill: { height: '100%', minWidth: 3, backgroundColor: colors.blue },
  iconBtn: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.raisedSmall,
  },
  iconOff: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: 'rgba(60,50,35,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    height: 34,
    minWidth: 48,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: colors.blue, boxShadow: '0px 6px 14px rgba(30,79,216,0.32)' },
  chipText: { ...caps(11, 0.2), fontFamily: fonts.bold },
  seg: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 999, backgroundColor: colors.bg },
  segBtn: {
    flex: 1,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segOn: { backgroundColor: colors.blue, boxShadow: '0px 6px 14px rgba(30,79,216,0.3)' },
  segText: { fontFamily: fonts.bold, fontSize: 13 },
  inkBtn: {
    paddingHorizontal: 20,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  inkText: { ...caps(12, 0.22), fontFamily: fonts.bold },
});
