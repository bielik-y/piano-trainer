import type { BottomTabBarProps } from 'expo-router/tabs';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LibraryIcon, PlusIcon, ProfileIcon, TodayIcon } from '@/components/icons';
import { Press, RoundButton } from '@/components/ui/controls';
import { caps, colors, fonts, shadows } from '@/theme/tokens';

const TABS: Record<string, { label: string; Icon: typeof TodayIcon }> = {
  index: { label: 'Сегодня', Icon: TodayIcon },
  library: { label: 'Библиотека', Icon: LibraryIcon },
  profile: { label: 'Профиль', Icon: ProfileIcon },
};

const BAR = 64;
/** Таб-бар и «+» стоят над полоской «домой»: низ = safe area + 8. */
const GAP = 8;

/** Сколько места оставить под таб-баром внизу списка: высота бара, отступ, safe area и запас. */
export function dockSpace(bottomInset: number) {
  return BAR + GAP + bottomInset + 24;
}

/** Совместимость: запас под таб-баром без учёта safe area. */
export const DOCK_SPACE = 140;

/** Таб-бар «Мягкого звука»: приподнятая панель с тремя вкладками и синий круг «+» справа. */
export function Dock({ state, navigateToTab, onAdd }: BottomTabBarProps & { onAdd: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.dock, { bottom: insets.bottom + GAP }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const tab = TABS[route.name];
          if (!tab) return null;
          const on = state.index === i;
          const color = on ? colors.blue : colors.ink3;
          return (
            <Press
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: on }}
              onPress={() => navigateToTab(route.key)}
              style={styles.tab}
            >
              <tab.Icon color={color} strokeWidth={1.6} />
              <Text style={[styles.tabText, { color }]} numberOfLines={1}>
                {tab.label}
              </Text>
            </Press>
          );
        })}
      </View>
      <AddButton onPress={onAdd} />
    </View>
  );
}

/** Синий круг «+». */
export function AddButton({ onPress }: { onPress: () => void }) {
  return (
    <RoundButton label="Добавить произведение" onPress={onPress} size={BAR}>
      <PlusIcon size={26} color="#fff" />
    </RoundButton>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  bar: {
    flex: 1,
    height: BAR,
    borderRadius: 24,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
    ...shadows.raised,
  },
  tab: {
    flex: 1,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  tabText: { ...caps(9, 0.12), fontFamily: fonts.bold },
});
