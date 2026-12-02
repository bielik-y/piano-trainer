import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import type { ConnectionState } from '@/services/midi/instrument';
import type { MidiDevice, MidiTransport } from '@/services/midi/types';
import { caps, colors } from '@/theme/tokens';

export const TRANSPORT_LABELS: Record<MidiTransport, string> = {
  usb: 'Кабель USB',
  ble: 'Bluetooth MIDI',
  virtual: 'Экранная клавиатура',
};

const SHORT_TRANSPORT: Record<MidiTransport, string> = { usb: 'USB', ble: 'BT', virtual: 'экран' };

/** Цвет статуса: серый, синий, зелёный (успех), красный (ошибка) — DESIGN.md §12. */
export function statusColor(state: ConnectionState): { ink: string; tint: string } {
  switch (state) {
    case 'connecting':
      return { ink: colors.blue, tint: colors.blueTint };
    case 'connected':
      return { ink: colors.greenInk, tint: colors.greenTint };
    case 'lost':
      return { ink: colors.redInk, tint: colors.redTint };
    default:
      return { ink: colors.ink3, tint: colors.hairline };
  }
}

export function statusLabel(state: ConnectionState, device: MidiDevice | null): string {
  switch (state) {
    case 'connecting':
      return 'Подключается';
    case 'connected':
      return device ? `Подключено · ${SHORT_TRANSPORT[device.transport]}` : 'Подключено';
    case 'lost':
      return 'Связь потеряна';
    default:
      return 'Не подключено';
  }
}

/** Тег статуса с точкой; при подключении точка пульсирует. */
export function StatusTag({ state, device }: { state: ConnectionState; device: MidiDevice | null }) {
  const { ink, tint } = statusColor(state);
  return (
    <View style={[styles.tag, { backgroundColor: tint }]}>
      <StatusDot color={ink} pulse={state === 'connecting'} />
      <Text style={[styles.tagText, { color: ink }]}>{statusLabel(state, device)}</Text>
    </View>
  );
}

export function StatusDot({ color, pulse = false }: { color: string; pulse?: boolean }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = pulse
      ? withRepeat(withTiming(0.25, { duration: 700, easing: Easing.inOut(Easing.ease) }), -1, true)
      : withTiming(1, { duration: 150 });
  }, [pulse, opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, animated]} />;
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
  },
  tagText: caps(10.5, 0.16),
  dot: { width: 7, height: 7, borderRadius: 3.5 },
});
