import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackIcon, ChevronRightIcon } from '@/components/icons';
import { IconButton, InkButton, Press } from '@/components/ui/controls';
import { Background, Surface } from '@/components/ui/glass';
import { KeyCheck } from '@/features/instrument/key-check';
import { StatusTag, TRANSPORT_LABELS } from '@/features/instrument/status';
import { useInstrument } from '@/services/midi/instrument';
import type { MidiDevice } from '@/services/midi/types';
import { colors, radius, shadows, space, type } from '@/theme/tokens';

/** Экран «Инструмент»: статус подключения, выбор устройства, проверка клавиш (DESIGN.md §12). */
export default function InstrumentScreen() {
  const insets = useSafeAreaInsets();
  const device = useInstrument((s) => s.device);
  const state = useInstrument((s) => s.state);
  const error = useInstrument((s) => s.error);
  const connect = useInstrument((s) => s.connect);
  const disconnect = useInstrument((s) => s.disconnect);

  return (
    <View style={styles.container}>
      <Background />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 },
        ]}
      >
        <View style={styles.header}>
          <IconButton label="Назад" onPress={() => router.back()}>
            <BackIcon size={18} />
          </IconButton>
          <Text style={[type.pageTitle, { color: colors.ink }]}>Инструмент</Text>
        </View>

        <Surface radius={radius.panel} contentStyle={styles.statusPanel}>
          <StatusTag state={state} device={device} />
          <Text style={[type.section, { color: colors.ink }]}>
            {device?.name ?? 'Пианино не подключено'}
          </Text>
          {device ? (
            <Text style={[type.secondary, { color: colors.ink2 }]}>
              {[device.manufacturer, TRANSPORT_LABELS[device.transport]].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
          {error ? <Text style={[type.secondary, { color: colors.redInk }]}>{error}</Text> : null}
          {state === 'lost' && device ? (
            <View style={styles.actions}>
              <InkButton label="Повторить" tone="primary" onPress={() => void connect(device)} />
              <InkButton label="Отключить" tone="plain" onPress={() => void disconnect()} />
            </View>
          ) : state === 'connected' || state === 'connecting' ? (
            <View style={styles.actions}>
              <InkButton label="Отключить" tone="plain" onPress={() => void disconnect()} />
            </View>
          ) : null}
        </Surface>

        {state === 'disconnected' ? <DeviceList /> : null}

        <KeyCheck />
      </ScrollView>
    </View>
  );
}

/** Найденные устройства: тап подключает. */
function DeviceList() {
  const devices = useInstrument((s) => s.devices);
  const nativeAvailable = useInstrument((s) => s.nativeAvailable);
  const connect = useInstrument((s) => s.connect);
  const refresh = useInstrument((s) => s.refresh);
  const pianos = devices.filter((d) => d.transport !== 'virtual');

  return (
    <View style={styles.section}>
      <Text style={[type.eyebrow, { color: colors.ink3 }]}>Устройства</Text>
      {devices.map((device) => (
        <DeviceRow key={device.id} device={device} onPress={() => void connect(device)} />
      ))}
      {pianos.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[type.secondary, { color: colors.ink2 }]}>
            {nativeAvailable
              ? 'Пианино не найдено. Подключите его кабелем к разъёму USB TO HOST через переходник с OTG — оно появится здесь само.'
              : 'В этой сборке нет модуля MIDI (например, в Expo Go): пианино подключится в dev-сборке. Пока можно проверить экранную клавиатуру.'}
          </Text>
          {nativeAvailable ? (
            <InkButton label="Обновить" tone="plain" onPress={() => void refresh()} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function DeviceRow({ device, onPress }: { device: MidiDevice; onPress: () => void }) {
  const subtitle =
    device.transport === 'virtual'
      ? 'Для разработки без пианино'
      : [device.manufacturer, TRANSPORT_LABELS[device.transport]].filter(Boolean).join(' · ');
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`Подключить: ${device.name}`}
      onPress={onPress}
      style={[styles.row, shadows.raisedSmall]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.cardTitle, { color: colors.ink }]}>{device.name}</Text>
        <Text style={[type.small, { color: colors.ink3 }]}>{subtitle}</Text>
      </View>
      <ChevronRightIcon size={16} color={colors.ink3} />
    </Press>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: space.gutter, gap: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusPanel: { padding: 18, gap: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  section: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: radius.row,
    backgroundColor: colors.surface,
  },
  empty: { gap: 12 },
});
