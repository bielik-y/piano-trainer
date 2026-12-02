import { isBlackKey } from '@piano/practice-engine';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors } from '@/theme/tokens';

/** Ширина и высота чёрной клавиши относительно белой. */
const BLACK_WIDTH = 0.6;
const BLACK_HEIGHT = 0.62;

interface Props {
  /** Первая и последняя клавиша (MIDI), обе белые. */
  low: number;
  high: number;
  /** Нажатые клавиши: MIDI → сила нажатия. */
  pressed: ReadonlyMap<number, number>;
  height: number;
  /** Скругление нижних углов клавиш; у обзора 88 клавиш — 0. */
  keyRadius?: number;
  dimmed?: boolean;
  /** Клавиши нажимаются пальцем: экранная клавиатура для разработки. */
  onKeyDown?: (midi: number) => void;
  onKeyUp?: (midi: number) => void;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Клавиатура пианино из View: белые клавиши делят ширину поровну, чёрные лежат поверх
 * на стыках. Нажатая клавиша синяя, тем насыщеннее, чем сильнее удар.
 */
export function PianoKeys({
  low,
  high,
  pressed,
  height,
  keyRadius = 6,
  dimmed = false,
  onKeyDown,
  onKeyUp,
  style,
  children,
}: Props) {
  const keys = range(low, high);
  const whites = keys.filter((midi) => !isBlackKey(midi));
  const whiteWidth = 100 / whites.length;
  const interactive = Boolean(onKeyDown);

  const keyHandlers = (midi: number) =>
    interactive
      ? { onPressIn: () => onKeyDown?.(midi), onPressOut: () => onKeyUp?.(midi) }
      : { disabled: true };

  return (
    <View
      style={[
        styles.keyboard,
        { height, opacity: dimmed ? 0.45 : 1, pointerEvents: interactive ? 'auto' : 'none' },
        style,
      ]}
    >
      <View style={styles.whiteRow}>
        {whites.map((midi, index) => (
          <Pressable
            key={midi}
            {...keyHandlers(midi)}
            style={[
              styles.white,
              index === whites.length - 1 && styles.lastWhite,
              {
                borderBottomLeftRadius: keyRadius,
                borderBottomRightRadius: keyRadius,
                backgroundColor: pressedColor(pressed.get(midi), colors.surface),
              },
            ]}
          />
        ))}
      </View>
      {keys.map((midi) => {
        if (!isBlackKey(midi)) return null;
        // Чёрная клавиша стоит на стыке белой слева от неё и следующей.
        const whitesBefore = whites.filter((white) => white < midi).length;
        return (
          <Pressable
            key={midi}
            {...keyHandlers(midi)}
            style={[
              styles.black,
              {
                left: `${(whitesBefore - BLACK_WIDTH / 2) * whiteWidth}%`,
                width: `${BLACK_WIDTH * whiteWidth}%`,
                height: `${BLACK_HEIGHT * 100}%`,
                borderBottomLeftRadius: keyRadius * 0.6,
                borderBottomRightRadius: keyRadius * 0.6,
                backgroundColor: pressedColor(pressed.get(midi), colors.ink),
              },
            ]}
          />
        );
      })}
      {children}
    </View>
  );
}

/** Доля ширины клавиатуры от её левого края до левого края клавиши midi (0–1). */
export function keyOffset(low: number, high: number, midi: number): number {
  const whites = range(low, high).filter((key) => !isBlackKey(key));
  const before = whites.filter((white) => white < midi).length;
  return (isBlackKey(midi) ? before - BLACK_WIDTH / 2 : before) / whites.length;
}

function range(low: number, high: number): number[] {
  return Array.from({ length: high - low + 1 }, (_, i) => low + i);
}

/** Синий с насыщенностью по силе удара; не нажата — цвет клавиши. */
function pressedColor(velocity: number | undefined, idle: string): string {
  if (velocity === undefined) return idle;
  const alpha = 0.45 + 0.55 * Math.min(1, velocity / 127);
  return `rgba(30,79,216,${alpha.toFixed(2)})`;
}

const styles = StyleSheet.create({
  keyboard: { position: 'relative', overflow: 'hidden' },
  whiteRow: { flex: 1, flexDirection: 'row' },
  white: {
    flex: 1,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(60,50,35,0.18)',
  },
  lastWhite: { borderRightWidth: 0 },
  black: { position: 'absolute', top: 0 },
});
