import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, shadows } from '@/theme/tokens';

type SurfaceProps = {
  radius: number;
  /** raised — приподнятая (панель, строка), inset — вдавленная (поиск, поле, сегменты). */
  variant?: 'raised' | 'raisedSmall' | 'inset';
  /** Цвет поверхности: по умолчанию surface; вдавленные — цвета фона. */
  color?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

/**
 * Мягкая поверхность «Мягкого звука»: без обводки, форму задают две тени — светлая сверху слева
 * и тёплая снизу справа (или внутренние, если поверхность вдавлена).
 */
export function Surface({
  radius,
  variant = 'raised',
  color,
  style,
  contentStyle,
  children,
}: SurfaceProps) {
  const bg = color ?? (variant === 'inset' ? colors.bg : colors.surface);
  return (
    <View style={[{ borderRadius: radius, backgroundColor: bg }, shadows[variant], style]}>
      <View style={[{ borderRadius: radius }, contentStyle]}>{children}</View>
    </View>
  );
}

/** Совместимость: прежнее «стекло» теперь мягкая приподнятая поверхность. */
export function Glass({
  radius,
  fill = false,
  style,
  contentStyle,
  children,
}: {
  radius: number;
  from?: number;
  to?: number;
  blur?: number;
  fill?: boolean;
  shadow?: unknown;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  return (
    <Surface
      radius={radius}
      variant="raisedSmall"
      style={[fill && { flex: 1 }, style]}
      contentStyle={[fill && { flex: 1 }, contentStyle]}
    >
      {children}
    </Surface>
  );
}

/** Фон экрана: ровный тёплый молочный, без свечений. */
export function Background(_props: { tint?: string }) {
  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]}
      pointerEvents="none"
    />
  );
}
