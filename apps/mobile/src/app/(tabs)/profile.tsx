import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChevronRightIcon } from '@/components/icons';
import { Press } from '@/components/ui/controls';
import { Background } from '@/components/ui/glass';
import { StatusTag } from '@/features/instrument/status';
import { useInstrument } from '@/services/midi/instrument';
import { colors, radius, shadows, space, type } from '@/theme/tokens';

/**
 * Профиль. Пока — вход на экран «Инструмент»; карточка инструмента в четырёх состояниях
 * и статистика — следующие шаги (ROADMAP, фаза 4.1).
 */
export default function ProfileScreen() {
  const device = useInstrument((s) => s.device);
  const state = useInstrument((s) => s.state);

  return (
    <View style={styles.container}>
      <Background />
      <SafeAreaView style={styles.safeArea}>
        <Text style={[type.pageTitle, { color: colors.ink }]}>Профиль</Text>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Инструмент"
          onPress={() => router.push('/instrument')}
          style={[styles.row, shadows.raisedSmall]}
        >
          <View style={{ flex: 1, gap: 8 }}>
            <Text style={[type.cardTitle, { color: colors.ink }]}>
              {device?.name ?? 'Инструмент'}
            </Text>
            <StatusTag state={state} device={device} />
          </View>
          <ChevronRightIcon size={16} color={colors.ink3} />
        </Press>
        <Text style={[type.small, { color: colors.ink3 }]}>Статистика · скоро</Text>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, padding: space.gutter, gap: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: radius.row,
    backgroundColor: colors.surface,
  },
});
